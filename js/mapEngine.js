import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { MAP_CONFIG, TILES_X, TILES_Y, latLonToWorld } from "./config.js";
import { FACTIONS, LANDMARKS } from "./factions.js";
import { HexGrid, HEX_DIRS } from "./tileGrid.js";

export class MapEngine {
  constructor(container, labelsLayer) {
    this.container = container;
    this.labelsLayer = labelsLayer;
    this.grid = new HexGrid();

    this.layerMode = "political";
    this.options = {
      showGrid: true,
      showLandmarks: true,
      showLabels: true,
      showFog: true,
    };

    this.hoveredTile = null;
    this.selectedTile = null;
    this.onTileHover = null;
    this.onTileSelect = null;

    this.keysDown = new Set();
    this.flyAnim = null;
    this.labelElements = [];
  }

  async init(onProgress) {
    this.setupScene();
    onProgress?.(5, "Loading AWS Terrarium 3D elevation tiles...");
    await this.loadDEM(onProgress);

    onProgress?.(35, "Streaming high-resolution Esri satellite imagery...");
    await this.loadSatellite(onProgress);

    onProgress?.(82, "Generating internal regional tiles & climate grid...");
    this.grid.buildFromDEM((wx, wz) => this.sampleElevation(wx, wz));

    onProgress?.(90, "Constructing 3D topography mesh & border shaders...");
    this.createOverlayCanvas();
    this.buildTerrainMesh();
    this.buildLandmarkModels();
    this.buildMapLabels();
    this.redrawOverlay();

    this.bindInputs();
    this.resetCamera(false);
    this.animate();

    onProgress?.(100, "Grid online.");
    return this.grid;
  }

  setupScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x071019);

    const w = this.container.clientWidth;
    const h = this.container.clientHeight;

    this.camera = new THREE.PerspectiveCamera(42, w / h, 1, 2200);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.container.appendChild(this.renderer.domElement);

    // Strategy-game controls: Left = Pan, Right = Rotate/Tilt, Wheel = Zoom
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 26;
    this.controls.maxDistance = 540;
    this.controls.minPolarAngle = 0.22;
    this.controls.maxPolarAngle = 1.18;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };

    // Lighting for 3D landmark models
    this.scene.add(new THREE.AmbientLight(0xbcd3eb, 0.75));
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.35);
    sun.position.set(180, 260, 140);
    this.scene.add(sun);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.landmarksGroup = new THREE.Group();
    this.scene.add(this.landmarksGroup);
  }

  loadImageCORS(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  async loadDEM(onProgress) {
    const z = MAP_CONFIG.demZoom;
    const w = TILES_X * 256;
    const h = TILES_Y * 256;
    this.demW = w;
    this.demH = h;

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const jobs = [];
    for (let dy = 0; dy < TILES_Y; dy++) {
      for (let dx = 0; dx < TILES_X; dx++) {
        const tx = MAP_CONFIG.tileXMin + dx;
        const ty = MAP_CONFIG.tileYMin + dy;
        jobs.push({ dx, dy, url: MAP_CONFIG.demUrl(z, tx, ty) });
      }
    }

    let done = 0;
    await Promise.all(
      jobs.map(async (j) => {
        const img = await this.loadImageCORS(j.url);
        if (img) ctx.drawImage(img, j.dx * 256, j.dy * 256, 256, 256);
        done++;
        onProgress?.(5 + (done / jobs.length) * 28, `Loading 3D elevation tiles (${done}/${jobs.length})...`);
      })
    );

    const imgData = ctx.getImageData(0, 0, w, h).data;
    this.elevArray = new Float32Array(w * h);

    // Pack decoded height + crisp land mask + ocean depth into a DataTexture for artifact-free GLSL shading
    const packed = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const r = imgData[i * 4];
      const g = imgData[i * 4 + 1];
      const b = imgData[i * 4 + 2];
      const elev = r * 256 + g + b / 256 - 32768;
      this.elevArray[i] = elev;

      const isLand = elev > 0.6;
      const normLand = isLand ? Math.min(255, Math.max(0, (elev / 1600) * 255)) : 0;
      const normDepth = !isLand ? Math.min(255, Math.max(0, (-elev / 2000) * 255)) : 0;

      packed[i * 4] = normLand;
      packed[i * 4 + 1] = isLand ? 255 : 0;
      packed[i * 4 + 2] = normDepth;
      packed[i * 4 + 3] = 255;
    }

    this.heightTex = new THREE.DataTexture(packed, w, h, THREE.RGBAFormat);
    this.heightTex.flipY = true;
    this.heightTex.minFilter = THREE.LinearFilter;
    this.heightTex.magFilter = THREE.LinearFilter;
    this.heightTex.needsUpdate = true;
  }

  async loadSatellite(onProgress) {
    const scale = Math.pow(2, MAP_CONFIG.satZoom - MAP_CONFIG.demZoom);
    const nx = TILES_X * scale;
    const ny = TILES_Y * scale;
    const startX = MAP_CONFIG.tileXMin * scale;
    const startY = MAP_CONFIG.tileYMin * scale;

    const canvas = document.createElement("canvas");
    canvas.width = nx * 256;
    canvas.height = ny * 256;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#0e2236";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const jobs = [];
    for (let dy = 0; dy < ny; dy++) {
      for (let dx = 0; dx < nx; dx++) {
        jobs.push({
          dx,
          dy,
          url: MAP_CONFIG.satUrl(MAP_CONFIG.satZoom, startX + dx, startY + dy),
        });
      }
    }

    // Batch requests 16 at a time to keep loading brisk without throttling
    const batchSize = 16;
    let done = 0;
    for (let i = 0; i < jobs.length; i += batchSize) {
      const slice = jobs.slice(i, i + batchSize);
      await Promise.all(
        slice.map(async (j) => {
          const img = await this.loadImageCORS(j.url);
          if (img) ctx.drawImage(img, j.dx * 256, j.dy * 256, 256, 256);
          done++;
        })
      );
      onProgress?.(
        35 + (done / jobs.length) * 46,
        `Stitching satellite imagery (${done}/${jobs.length})...`
      );
    }

    this.satTex = new THREE.CanvasTexture(canvas);
    this.satTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.satTex.colorSpace = THREE.SRGBColorSpace;
    this.satTex.needsUpdate = true;
  }

  /** Sample exact elevation in meters at any 3D world (wx, wz) */
  sampleElevation(wx, wz) {
    const u = wx / MAP_CONFIG.worldWidth + 0.5;
    const v = wz / MAP_CONFIG.worldHeight + 0.5;
    if (u < 0 || u > 1 || v < 0 || v > 1) return -500;
    const px = Math.min(this.demW - 1, Math.max(0, Math.floor(u * this.demW)));
    const py = Math.min(this.demH - 1, Math.max(0, Math.floor(v * this.demH)));
    return this.elevArray[py * this.demW + px];
  }

  worldYForElevation(elev) {
    if (elev <= 0.6) return 0;
    return MAP_CONFIG.coastStepHeight + elev * MAP_CONFIG.elevationScale;
  }

  createOverlayCanvas() {
    this.overlayCanvas = document.createElement("canvas");
    this.overlayCanvas.width = 1600;
    this.overlayCanvas.height = 2400;
    this.overlayCtx = this.overlayCanvas.getContext("2d");

    this.overlayTex = new THREE.CanvasTexture(this.overlayCanvas);
    this.overlayTex.anisotropy = 4;
    this.overlayTex.needsUpdate = true;
  }

  buildTerrainMesh() {
    const geo = new THREE.PlaneGeometry(
      MAP_CONFIG.worldWidth,
      MAP_CONFIG.worldHeight,
      MAP_CONFIG.meshSegX,
      MAP_CONFIG.meshSegY
    );
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const elev = this.sampleElevation(wx, wz);
      pos.setY(i, this.worldYForElevation(elev));
    }
    geo.computeVertexNormals();

    this.terrainUniforms = {
      uSatTex: { value: this.satTex },
      uHeightTex: { value: this.heightTex },
      uOverlayTex: { value: this.overlayTex },
      uOverlayStrength: { value: 1.0 },
      uShowFog: { value: 1.0 },
      uTexel: { value: new THREE.Vector2(1 / this.demW, 1 / this.demH) },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.terrainUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uSatTex;
        uniform sampler2D uHeightTex;
        uniform sampler2D uOverlayTex;
        uniform float uOverlayStrength;
        uniform float uShowFog;
        uniform vec2 uTexel;
        varying vec2 vUv;

        // Simple value noise for organic outer Fog of War edge
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec3 sat = texture2D(uSatTex, vUv).rgb;
          vec4 hData = texture2D(uHeightTex, vUv);
          float h = hData.r;
          float isLand = smoothstep(0.35, 0.65, hData.g);
          float depth = hData.b;

          // Compute crisp topographic hillshade from packed heightmap
          float hL = texture2D(uHeightTex, vUv - vec2(uTexel.x, 0.0)).r;
          float hR = texture2D(uHeightTex, vUv + vec2(uTexel.x, 0.0)).r;
          float hD = texture2D(uHeightTex, vUv - vec2(0.0, uTexel.y)).r;
          float hU = texture2D(uHeightTex, vUv + vec2(0.0, uTexel.y)).r;

          vec3 normal = normalize(vec3((hL - hR) * 14.0, 1.0, (hD - hU) * 14.0));
          vec3 sunDir = normalize(vec3(0.55, 0.78, 0.35));
          float shade = clamp(dot(normal, sunDir), 0.32, 1.25);

          // Enhance ocean bathymetry & subtle cold Atlantic tone
          vec3 deepOcean = vec3(0.04, 0.10, 0.17);
          vec3 oceanCol = mix(sat * vec3(0.75, 0.85, 0.96), deepOcean, clamp(depth * 0.75 + 0.15, 0.0, 0.82));
          vec3 landCol = sat * shade;

          // Subtle coastal shoreline rim
          float coastEdge = abs(isLand - 0.5);
          float shoreGlow = (1.0 - smoothstep(0.0, 0.48, coastEdge)) * 0.16;

          vec3 baseCol = mix(oceanCol, landCol, isLand) + vec3(shoreGlow * 0.6, shoreGlow * 0.8, shoreGlow);

          // Blend political/data overlay strictly onto land pixels (zero bleed into sea!)
          vec4 ov = texture2D(uOverlayTex, vUv);
          float ovAlpha = ov.a * uOverlayStrength * isLand;
          vec3 col = mix(baseCol, ov.rgb, ovAlpha);

          // Organic outer Fog of War fading smoothly beyond western Quebec, Maine & deep Atlantic
          if (uShowFog > 0.5) {
            float n = noise(vUv * 12.0) * 0.045 + noise(vUv * 28.0) * 0.02;
            float fogW = 1.0 - smoothstep(0.04 + n, 0.22 + n, vUv.x);
            float fogS = 1.0 - smoothstep(0.03 + n, 0.18 + n, vUv.y);
            float fogE = smoothstep(0.88 - n, 0.99 - n, vUv.x);
            float fogN = smoothstep(0.90 - n, 0.99 - n, vUv.y);
            float fog = clamp(max(max(fogW, fogS), max(fogE * 0.7, fogN * 0.75)), 0.0, 0.94);

            vec3 fogColor = vec3(0.07, 0.10, 0.14);
            col = mix(col, fogColor, fog);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.terrainMesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.terrainMesh);
  }

  /** Draw political fills, crisp faction borders, hex grid & highlights to overlay texture */
  redrawOverlay() {
    const ctx = this.overlayCtx;
    const W = this.overlayCanvas.width;
    const H = this.overlayCanvas.height;
    ctx.clearRect(0, 0, W, H);

    if (this.layerMode === "geography") {
      this.terrainUniforms.uOverlayStrength.value = 0.0;
      this.overlayTex.needsUpdate = true;
      return;
    }

    this.terrainUniforms.uOverlayStrength.value = 1.0;

    const sx = W / MAP_CONFIG.worldWidth;
    const sy = H / MAP_CONFIG.worldHeight;
    const toCX = (wx) => (wx + MAP_CONFIG.worldWidth / 2) * sx;
    const toCY = (wz) => (wz + MAP_CONFIG.worldHeight / 2) * sy;

    // Helper: 6 corner vertices of a pointy-top hex in canvas coords
    const hexCorners = (tile) => {
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 180) * (60 * i - 30);
        const wx = tile.x + this.grid.radius * Math.cos(ang);
        const wz = tile.z + this.grid.radius * Math.sin(ang);
        pts.push([toCX(wx), toCY(wz)]);
      }
      return pts;
    };

    // Pass 1: Tile interior fills
    for (const tile of this.grid.tiles) {
      if (tile.isOuterFog) continue;
      const pts = hexCorners(tile);
      const fill = this.getTileFillStyle(tile);
      if (fill) {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < 6; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      }

      // Subtle internal tile grid
      if (this.options.showGrid) {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < 6; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
        ctx.strokeStyle = "rgba(220, 238, 255, 0.14)";
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }

    // Pass 2: Bold political faction borders
    if (this.layerMode === "political") {
      ctx.lineCap = "round";
      for (const tile of this.grid.tiles) {
        if (!tile.dynamic.owner || tile.isOuterFog) continue;
        const faction = FACTIONS[tile.dynamic.owner];
        const pts = hexCorners(tile);
        const neighbors = this.grid.getNeighbors(tile);

        for (let dir = 0; dir < 6; dir++) {
          const nb = neighbors[dir];
          if (!nb || nb.dynamic.owner !== tile.dynamic.owner) {
            const p1 = pts[dir];
            const p2 = pts[(dir + 1) % 6];
            ctx.beginPath();
            ctx.moveTo(p1[0], p1[1]);
            ctx.lineTo(p2[0], p2[1]);
            ctx.strokeStyle = faction.color;
            ctx.lineWidth = 4.2;
            ctx.stroke();
          }
        }
      }
    }

    // Pass 3: Hover & Selection highlights
    const drawHighlight = (tile, stroke, fill, width) => {
      if (!tile) return;
      const pts = hexCorners(tile);
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < 6; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    };

    drawHighlight(this.hoveredTile, "rgba(255,255,255,0.85)", "rgba(255,255,255,0.18)", 3.0);
    drawHighlight(this.selectedTile, "#ffd166", "rgba(255,209,102,0.28)", 4.8);

    this.overlayTex.needsUpdate = true;
  }

  getTileFillStyle(tile) {
    if (this.layerMode === "political") {
      if (tile.static.region === "Halifax Exclusion Zone") return "rgba(180, 35, 35, 0.36)";
      if (!tile.dynamic.owner) return "rgba(15, 22, 30, 0.14)";
      return this.hexToRgba(FACTIONS[tile.dynamic.owner].color, 0.36);
    }

    if (this.layerMode === "winter") {
      // Color by winter length: mild green-blue -> freezing deep ice blue/white
      const t = Math.max(0, Math.min(1, (tile.static.winterDays - 85) / 165));
      const r = Math.round(45 + t * 180);
      const g = Math.round(145 + t * 90);
      const b = Math.round(115 + t * 140);
      return `rgba(${r}, ${g}, ${b}, 0.52)`;
    }

    if (this.layerMode === "resources") {
      const res = tile.dynamic.resources;
      if (tile.dynamic.powerMW > 0) return "rgba(255, 214, 70, 0.58)";
      if (res.coal > 50) return "rgba(220, 65, 65, 0.55)";
      if (res.iron > 50) return "rgba(205, 115, 65, 0.55)";
      if (res.gold > 40) return "rgba(245, 195, 45, 0.55)";
      if (res.arable > 65) return "rgba(110, 200, 75, 0.50)";
      if (res.hydro > 55) return "rgba(65, 175, 245, 0.45)";
      return "rgba(20, 30, 42, 0.18)";
    }
    return null;
  }

  hexToRgba(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }

  /** Procedural miniature 3D structures (ready to upgrade to full GLTF/custom models later) */
  buildLandmarkModels() {
    this.landmarksGroup.clear();

    for (const lm of LANDMARKS) {
      const { x, z } = latLonToWorld(lm.lat, lm.lon);
      const y = this.worldYForElevation(Math.max(10, this.sampleElevation(x, z)));
      const g = new THREE.Group();
      g.position.set(x, y, z);

      if (lm.type === "dam") {
        const wall = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 1.5, 1.1),
          new THREE.MeshStandardMaterial({ color: 0xcfd9e3, roughness: 0.6 })
        );
        wall.position.y = 0.75;
        const glow = new THREE.Mesh(
          new THREE.SphereGeometry(0.55, 10, 10),
          new THREE.MeshBasicMaterial({ color: 0x52c7ff })
        );
        glow.position.y = 2.0;
        g.add(wall, glow);
      } else if (lm.type === "airbase") {
        const runway = new THREE.Mesh(
          new THREE.BoxGeometry(3.8, 0.25, 0.9),
          new THREE.MeshStandardMaterial({ color: 0x3b444d })
        );
        runway.position.y = 0.15;
        const tower = new THREE.Mesh(
          new THREE.CylinderGeometry(0.35, 0.45, 2.0, 8),
          new THREE.MeshStandardMaterial({ color: 0xe5a93c })
        );
        tower.position.set(0.9, 1.0, 0.8);
        g.add(runway, tower);
      } else if (lm.type === "city" || lm.type === "ruin") {
        const col = lm.type === "ruin" ? 0xb54444 : 0x7aaee8;
        for (let i = 0; i < 3; i++) {
          const h = 1.2 + i * 0.65;
          const b = new THREE.Mesh(
            new THREE.BoxGeometry(0.85, h, 0.85),
            new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })
          );
          b.position.set((i - 1) * 0.95, h / 2, (i % 2) * 0.5);
          g.add(b);
        }
      } else if (lm.type === "mine") {
        const headframe = new THREE.Mesh(
          new THREE.ConeGeometry(1.1, 2.4, 4),
          new THREE.MeshStandardMaterial({ color: 0xd97448, roughness: 0.7 })
        );
        headframe.position.y = 1.2;
        g.add(headframe);
      } else if (lm.type === "wind") {
        const mast = new THREE.Mesh(
          new THREE.CylinderGeometry(0.15, 0.22, 3.0, 6),
          new THREE.MeshStandardMaterial({ color: 0xf0f4f8 })
        );
        mast.position.y = 1.5;
        g.add(mast);
      } else {
        // Outport / Port lighthouse beacon
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.45, 1.8, 8),
          new THREE.MeshStandardMaterial({ color: 0xe6edf5 })
        );
        post.position.y = 0.9;
        const top = new THREE.Mesh(
          new THREE.SphereGeometry(0.38, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xffc857 })
        );
        top.position.y = 2.0;
        g.add(post, top);
      }

      this.landmarksGroup.add(g);
    }
  }

  buildMapLabels() {
    this.labelsLayer.innerHTML = "";
    this.labelElements = [];

    // Regional Power capital labels
    for (const f of Object.values(FACTIONS)) {
      const { x, z } = latLonToWorld(f.capital.lat, f.capital.lon);
      const y = this.worldYForElevation(Math.max(10, this.sampleElevation(x, z))) + 3.2;
      const el = document.createElement("div");
      el.className = "map-label faction";
      el.textContent = f.shortName;
      el.style.borderBottom = `2px solid ${f.color}`;
      this.labelsLayer.appendChild(el);
      this.labelElements.push({ el, pos: new THREE.Vector3(x, y, z), minDist: 0, maxDist: 600 });
    }

    // Landmark labels (visible when zoomed closer)
    for (const lm of LANDMARKS) {
      const { x, z } = latLonToWorld(lm.lat, lm.lon);
      const y = this.worldYForElevation(Math.max(10, this.sampleElevation(x, z))) + 2.6;
      const el = document.createElement("div");
      el.className = "map-label landmark";
      el.textContent = lm.name;
      this.labelsLayer.appendChild(el);
      this.labelElements.push({ el, pos: new THREE.Vector3(x, y, z), minDist: 0, maxDist: 230 });
    }
  }

  updateLabels() {
    if (!this.options.showLabels) {
      this.labelsLayer.style.display = "none";
      return;
    }
    this.labelsLayer.style.display = "block";
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const camDist = this.camera.position.distanceTo(this.controls.target);

    for (const item of this.labelElements) {
      if (camDist > item.maxDist) {
        item.el.style.opacity = "0";
        continue;
      }
      const p = item.pos.clone().project(this.camera);
      if (p.z > 1) {
        item.el.style.opacity = "0";
        continue;
      }
      const sx = (p.x * 0.5 + 0.5) * w;
      const sy = (-p.y * 0.5 + 0.5) * h;
      item.el.style.left = `${sx}px`;
      item.el.style.top = `${sy}px`;
      item.el.style.opacity = "1";
    }
  }

  setLayer(mode) {
    this.layerMode = mode;
    this.redrawOverlay();
  }

  setOption(key, val) {
    this.options[key] = val;
    if (key === "showGrid") this.redrawOverlay();
    if (key === "showLandmarks") this.landmarksGroup.visible = val;
    if (key === "showFog") this.terrainUniforms.uShowFog.value = val ? 1.0 : 0.0;
  }

  flyToLatLon(lat, lon, dist = 115) {
    const { x, z } = latLonToWorld(lat, lon);
    const startTarget = this.controls.target.clone();
    const endTarget = new THREE.Vector3(x, 0, z);
    const startPos = this.camera.position.clone();
    const endPos = new THREE.Vector3(x + dist * 0.15, dist * 0.72, z + dist * 0.68);
    this.flyAnim = { startTarget, endTarget, startPos, endPos, t: 0 };
  }

  resetCamera(animate = true) {
    // Frame Gulf of St. Lawrence, Newfoundland, Labrador & Maritimes cleanly
    const center = latLonToWorld(49.5, -60.8);
    if (!animate) {
      this.controls.target.set(center.x, 0, center.z);
      this.camera.position.set(center.x + 25, 250, center.z + 215);
      this.controls.update();
    } else {
      this.flyToLatLon(49.5, -60.8, 310);
    }
  }

  bindInputs() {
    const dom = this.renderer.domElement;
    let downX = 0;
    let downY = 0;

    dom.addEventListener("pointerdown", (e) => {
      downX = e.clientX;
      downY = e.clientY;
    });

    dom.addEventListener("pointermove", (e) => {
      const tile = this.pickTile(e.clientX, e.clientY);
      if (tile !== this.hoveredTile) {
        this.hoveredTile = tile;
        this.redrawOverlay();
      }
      this.onTileHover?.(tile, e.clientX, e.clientY);
    });

    dom.addEventListener("pointerup", (e) => {
      if (e.button !== 0) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return; // Ignore drag pan
      const tile = this.pickTile(e.clientX, e.clientY);
      this.selectedTile = tile;
      this.redrawOverlay();
      this.onTileSelect?.(tile);
    });

    window.addEventListener("keydown", (e) => this.keysDown.add(e.key.toLowerCase()));
    window.addEventListener("keyup", (e) => this.keysDown.delete(e.key.toLowerCase()));

    window.addEventListener("resize", () => {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });
  }

  pickTile(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.terrainMesh);
    if (!hits.length) return null;
    const p = hits[0].point;
    const tile = this.grid.getTileAtWorld(p.x, p.z);
    return tile && !tile.isOuterFog ? tile : null;
  }

  handleKeyboardPan() {
    if (!this.keysDown.size) return;
    const speed = Math.max(0.4, this.camera.position.distanceTo(this.controls.target) * 0.012);
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

    const move = new THREE.Vector3();
    if (this.keysDown.has("w") || this.keysDown.has("arrowup")) move.add(forward);
    if (this.keysDown.has("s") || this.keysDown.has("arrowdown")) move.sub(forward);
    if (this.keysDown.has("d") || this.keysDown.has("arrowright")) move.add(right);
    if (this.keysDown.has("a") || this.keysDown.has("arrowleft")) move.sub(right);

    if (move.lengthSq() > 0) {
      this.flyAnim = null;
      move.normalize().multiplyScalar(speed);
      this.camera.position.add(move);
      this.controls.target.add(move);
    }
  }

  animate() {
    requestAnimationFrame(() => this.animate());

    if (this.flyAnim) {
      this.flyAnim.t = Math.min(1, this.flyAnim.t + 0.045);
      const ease = 1 - Math.pow(1 - this.flyAnim.t, 3);
      this.controls.target.lerpVectors(this.flyAnim.startTarget, this.flyAnim.endTarget, ease);
      this.camera.position.lerpVectors(this.flyAnim.startPos, this.flyAnim.endPos, ease);
      if (this.flyAnim.t >= 1) this.flyAnim = null;
    }

    this.handleKeyboardPan();
    this.controls.update();
    this.updateLabels();
    this.renderer.render(this.scene, this.camera);
  }
}
