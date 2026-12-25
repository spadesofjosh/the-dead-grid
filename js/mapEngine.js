import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { MAP_CONFIG, TILES_X, TILES_Y, latLonToWorld } from "./config.js";
import { FACTIONS } from "./factions.js";
import { TOWNS } from "./towns.js";
import { HexGrid } from "./tileGrid.js";

export class MapEngine {
  constructor(container, labelsLayer) {
    this.container = container;
    this.labelsLayer = labelsLayer;
    this.grid = new HexGrid();

    this.layerMode = "political";
    this.dayOfYear = 315; // Start in mid-November (Nov 11, 2042)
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

    onProgress?.(82, "Generating internal tiles, towns & resource belts...");
    this.grid.buildFromDEM((wx, wz) => this.sampleElevation(wx, wz));

    onProgress?.(90, "Building 3D topography, seasonal lighting & structures...");
    this.createOverlayCanvas();
    this.buildTerrainMesh();
    this.buildLandmarkAndTownModels();
    this.buildMapLabels();
    this.setDayOfYear(this.dayOfYear);
    this.redrawOverlay();

    this.bindInputs();
    this.resetCamera(false);
    this.animate();

    onProgress?.(100, "Grid online.");
    return this.grid;
  }

  setupScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x091624);

    const w = this.container.clientWidth;
    const h = this.container.clientHeight;

    this.camera = new THREE.PerspectiveCamera(42, w / h, 1, 2200);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 24;
    this.controls.maxDistance = 540;
    this.controls.minPolarAngle = 0.22;
    this.controls.maxPolarAngle = 1.18;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };

    this.ambientLight = new THREE.AmbientLight(0xd4e4f7, 1.05);
    this.scene.add(this.ambientLight);
    this.sunLight = new THREE.DirectionalLight(0xfff4df, 1.5);
    this.sunLight.position.set(180, 260, 140);
    this.scene.add(this.sunLight);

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
        jobs.push({ dx, dy, url: MAP_CONFIG.demUrl(z, MAP_CONFIG.tileXMin + dx, MAP_CONFIG.tileYMin + dy) });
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
    ctx.fillStyle = "#102840";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const jobs = [];
    for (let dy = 0; dy < ny; dy++) {
      for (let dx = 0; dx < nx; dx++) {
        jobs.push({ dx, dy, url: MAP_CONFIG.satUrl(MAP_CONFIG.satZoom, startX + dx, startY + dy) });
      }
    }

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
      onProgress?.(35 + (done / jobs.length) * 46, `Stitching satellite imagery (${done}/${jobs.length})...`);
    }

    // Keep default NoColorSpace so ShaderMaterial receives true sRGB directly (fixes dark crushed map!)
    this.satTex = new THREE.CanvasTexture(canvas);
    this.satTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.satTex.needsUpdate = true;
  }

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
      pos.setY(i, this.worldYForElevation(this.sampleElevation(wx, wz)));
    }
    geo.computeVertexNormals();

    this.terrainUniforms = {
      uSatTex: { value: this.satTex },
      uHeightTex: { value: this.heightTex },
      uOverlayTex: { value: this.overlayTex },
      uOverlayStrength: { value: 1.0 },
      uShowFog: { value: 1.0 },
      uTexel: { value: new THREE.Vector2(1 / this.demW, 1 / this.demH) },
      // Dynamic Seasonal Lighting & Weather Uniforms
      uSunDir: { value: new THREE.Vector3(0.55, 0.78, 0.35).normalize() },
      uSunColor: { value: new THREE.Color(1.0, 0.96, 0.9) },
      uBrightness: { value: 1.25 },
      uWinterFactor: { value: 0.45 },
      uAutumnFactor: { value: 0.25 },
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

        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uBrightness;
        uniform float uWinterFactor;
        uniform float uAutumnFactor;

        varying vec2 vUv;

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

          // Brighten raw satellite base gently so deep boreal forests show lush topographic detail
          vec3 satLifted = pow(max(sat, vec3(0.001)), vec3(0.86)) * 1.18;

          // Topographic hillshade driven by dynamic seasonal sun direction
          float hL = texture2D(uHeightTex, vUv - vec2(uTexel.x, 0.0)).r;
          float hR = texture2D(uHeightTex, vUv + vec2(uTexel.x, 0.0)).r;
          float hD = texture2D(uHeightTex, vUv - vec2(0.0, uTexel.y)).r;
          float hU = texture2D(uHeightTex, vUv + vec2(0.0, uTexel.y)).r;

          vec3 normal = normalize(vec3((hL - hR) * 15.0, 1.0, (hD - hU) * 15.0));
          float ndl = max(dot(normal, normalize(uSunDir)), 0.0);
          float shade = (0.58 + ndl * 0.68) * uBrightness;

          // Subtle autumn warmth in temperate latitudes
          float nPatch = noise(vUv * 18.0) * 0.14 + noise(vUv * 42.0) * 0.06;
          float temperateMask = (1.0 - smoothstep(0.45, 0.72, vUv.y)) * isLand;
          vec3 autumnTint = vec3(1.14, 0.96, 0.76);
          vec3 landBase = mix(satLifted, satLifted * autumnTint, uAutumnFactor * temperateMask * 0.65);

          // Dynamic seasonal snow sweep (north-to-south + high elevations first)
          float snowScore = uWinterFactor * 1.12 + (vUv.y - 0.48) * 0.62 + h * 0.58 + nPatch;
          float snowMask = smoothstep(0.68, 0.98, snowScore) * isLand;
          vec3 snowAlbedo = vec3(0.78, 0.84, 0.90);
          landBase = mix(landBase, snowAlbedo, snowMask * 0.72);

          vec3 landCol = landBase * shade * uSunColor;

          // Rich North Atlantic bathymetry + subtle winter sea-ice sheen in northern coastal waters
          vec3 deepOcean = vec3(0.07, 0.17, 0.29);
          vec3 shallowOcean = satLifted * vec3(0.78, 0.92, 1.06);
          vec3 oceanCol = mix(shallowOcean, deepOcean, clamp(depth * 0.68 + 0.14, 0.0, 0.78)) * (0.78 + 0.30 * uBrightness);

          float iceScore = uWinterFactor * 1.05 + (vUv.y - 0.55) * 0.75 + (1.0 - depth) * 0.25 + nPatch * 0.8;
          float seaIce = smoothstep(0.95, 1.28, iceScore) * (1.0 - isLand);
          oceanCol = mix(oceanCol, vec3(0.60, 0.72, 0.82), seaIce * 0.55);

          // Crisp shoreline highlight
          float coastEdge = abs(isLand - 0.5);
          float shoreGlow = (1.0 - smoothstep(0.0, 0.48, coastEdge)) * 0.18;
          vec3 baseCol = mix(oceanCol, landCol, isLand) + vec3(shoreGlow * 0.65, shoreGlow * 0.85, shoreGlow);

          // Blend political/data overlay strictly onto land pixels
          vec4 ov = texture2D(uOverlayTex, vUv);
          float ovAlpha = ov.a * uOverlayStrength * isLand;
          vec3 col = mix(baseCol, ov.rgb, ovAlpha);

          // Organic outer Fog of War
          if (uShowFog > 0.5) {
            float n = noise(vUv * 12.0) * 0.045 + noise(vUv * 28.0) * 0.02;
            float fogW = 1.0 - smoothstep(0.04 + n, 0.22 + n, vUv.x);
            float fogS = 1.0 - smoothstep(0.03 + n, 0.18 + n, vUv.y);
            float fogE = smoothstep(0.88 - n, 0.99 - n, vUv.x);
            float fogN = smoothstep(0.90 - n, 0.99 - n, vUv.y);
            float fog = clamp(max(max(fogW, fogS), max(fogE * 0.7, fogN * 0.75)), 0.0, 0.93);
            vec3 fogColor = vec3(0.08, 0.12, 0.17);
            col = mix(col, fogColor, fog);
          }

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `,
    });

    this.terrainMesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.terrainMesh);
  }

  /** Update dynamic sunlight, brightness, snow cover & autumn color for day of year (1-365) */
  setDayOfYear(day) {
    this.dayOfYear = ((day - 1) % 365 + 365) % 365 + 1;
    const rad = ((this.dayOfYear - 35) / 365) * Math.PI * 2; // Peak winter ~Feb 4
    const winterFactor = 0.5 + 0.5 * Math.cos(rad); // 1 = Feb, 0 = Aug
    const summerFactor = 1.0 - winterFactor;

    // Autumn peaks around Oct 12 (day 285)
    const autDist = Math.abs(this.dayOfYear - 285);
    const autumnFactor = Math.max(0, 1 - autDist / 52);

    // Sun altitude shifts high in summer, crisp low southern angle in winter
    const sunY = 0.46 + summerFactor * 0.48;
    const sunZ = 0.68 - summerFactor * 0.42;
    const sunX = 0.42 + autumnFactor * 0.28;
    const sunDir = new THREE.Vector3(sunX, sunY, sunZ).normalize();

    // Brightness stays vivid & readable year-round, brighter in summer, crisper cool tone in winter
    const brightness = 0.94 + summerFactor * 0.34 - autumnFactor * 0.06;

    const r = 0.96 + summerFactor * 0.08 + autumnFactor * 0.12;
    const g = 1.00 + summerFactor * 0.06 - autumnFactor * 0.04;
    const b = 1.08 - summerFactor * 0.04 - autumnFactor * 0.16;

    if (this.terrainUniforms) {
      this.terrainUniforms.uSunDir.value.copy(sunDir);
      this.terrainUniforms.uSunColor.value.setRGB(r, g, b);
      this.terrainUniforms.uBrightness.value = brightness;
      this.terrainUniforms.uWinterFactor.value = winterFactor;
      this.terrainUniforms.uAutumnFactor.value = autumnFactor;
    }

    // Match 3D structure lighting to terrain
    this.sunLight.position.copy(sunDir).multiplyScalar(320);
    this.sunLight.color.setRGB(Math.min(1, r), Math.min(1, g), Math.min(1, b));
    this.sunLight.intensity = 1.15 + summerFactor * 0.55;
    this.ambientLight.intensity = 0.82 + summerFactor * 0.32;
  }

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

    const hexCorners = (tile) => {
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 180) * (60 * i - 30);
        pts.push([
          toCX(tile.x + this.grid.radius * Math.cos(ang)),
          toCY(tile.z + this.grid.radius * Math.sin(ang)),
        ]);
      }
      return pts;
    };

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

      if (this.options.showGrid) {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < 6; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
        ctx.strokeStyle = "rgba(235, 246, 255, 0.16)";
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }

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
            ctx.beginPath();
            ctx.moveTo(pts[dir][0], pts[dir][1]);
            ctx.lineTo(pts[(dir + 1) % 6][0], pts[(dir + 1) % 6][1]);
            ctx.strokeStyle = faction.color;
            ctx.lineWidth = 4.2;
            ctx.stroke();
          }
        }
      }
    }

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

    drawHighlight(this.hoveredTile, "rgba(255,255,255,0.9)", "rgba(255,255,255,0.2)", 3.0);
    drawHighlight(this.selectedTile, "#ffd166", "rgba(255,209,102,0.28)", 4.8);

    this.overlayTex.needsUpdate = true;
  }

  getTileFillStyle(tile) {
    if (this.layerMode === "political") {
      if (tile.static.region === "Halifax Exclusion Zone") return "rgba(195, 42, 42, 0.42)";
      if (!tile.dynamic.owner) return "rgba(15, 22, 30, 0.08)";
      return this.hexToRgba(FACTIONS[tile.dynamic.owner].color, 0.34);
    }

    if (this.layerMode === "winter") {
      const t = Math.max(0, Math.min(1, (tile.static.winterDays - 85) / 165));
      const r = Math.round(52 + t * 185);
      const g = Math.round(158 + t * 88);
      const b = Math.round(125 + t * 130);
      return `rgba(${r}, ${g}, ${b}, 0.54)`;
    }

    if (this.layerMode === "resources") {
      const res = tile.dynamic.resources;
      // Distinct, unambiguous colors (Gold ONLY means high Gold veins!)
      if (tile.dynamic.powerMW > 0) return "rgba(34, 211, 238, 0.68)";  // Bright Cyan: Active Power Grid
      if (res.gold >= 50) return "rgba(245, 192, 46, 0.72)";            // True Gold: High Gold Veins
      if (res.iron >= 50) return "rgba(217, 102, 52, 0.68)";            // Deep Rust: Specific Iron Belt
      if (res.coal >= 50) return "rgba(224, 68, 68, 0.68)";             // Crimson: Coal Seams
      if (res.hydro >= 65) return "rgba(59, 130, 246, 0.62)";           // Deep Azure: Major Hydro Basin
      if (res.copper >= 65) return "rgba(240, 140, 48, 0.60)";          // Copper Orange: Tech Salvage
      if (res.arable >= 70) return "rgba(92, 196, 82, 0.54)";           // Lush Green: Prime Farmland
      return "rgba(15, 24, 34, 0.08)";
    }
    return null;
  }

  hexToRgba(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }

  buildLandmarkAndTownModels() {
    this.landmarksGroup.clear();

    const townDotGeo = new THREE.CylinderGeometry(0.42, 0.58, 0.55, 6);
    const townMat = new THREE.MeshStandardMaterial({ color: 0xd9e4f0, roughness: 0.6 });
    const labTownMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.5 });

    for (const t of TOWNS) {
      const { x, z } = latLonToWorld(t.lat, t.lon);
      const elev = this.sampleElevation(x, z);
      const y = this.worldYForElevation(Math.max(8, elev));
      const g = new THREE.Group();
      g.position.set(x, y, z);

      if (t.landmarkType === "dam") {
        const wall = new THREE.Mesh(
          new THREE.BoxGeometry(3.0, 1.4, 1.0),
          new THREE.MeshStandardMaterial({ color: 0xd8e2ec, roughness: 0.5 })
        );
        wall.position.y = 0.7;
        const glow = new THREE.Mesh(
          new THREE.SphereGeometry(0.52, 10, 10),
          new THREE.MeshBasicMaterial({ color: 0x22d3ee })
        );
        glow.position.y = 1.95;
        g.add(wall, glow);
      } else if (t.landmarkType === "airbase") {
        const runway = new THREE.Mesh(
          new THREE.BoxGeometry(3.6, 0.24, 0.85),
          new THREE.MeshStandardMaterial({ color: 0x45505c })
        );
        runway.position.y = 0.12;
        const tower = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.42, 1.9, 8),
          new THREE.MeshStandardMaterial({ color: 0xe5a93c })
        );
        tower.position.set(0.85, 0.95, 0.75);
        g.add(runway, tower);
      } else if (t.landmarkType === "city" || t.landmarkType === "ruin") {
        const col = t.landmarkType === "ruin" ? 0xc94a4a : 0x7ab4f5;
        for (let i = 0; i < 3; i++) {
          const h = 1.1 + i * 0.6;
          const b = new THREE.Mesh(
            new THREE.BoxGeometry(0.8, h, 0.8),
            new THREE.MeshStandardMaterial({ color: col, roughness: 0.45 })
          );
          b.position.set((i - 1) * 0.88, h / 2, (i % 2) * 0.45);
          g.add(b);
        }
      } else if (t.landmarkType === "mine") {
        const headframe = new THREE.Mesh(
          new THREE.ConeGeometry(1.05, 2.2, 4),
          new THREE.MeshStandardMaterial({ color: 0xd97448, roughness: 0.6 })
        );
        headframe.position.y = 1.1;
        g.add(headframe);
      } else if (t.landmarkType === "wind") {
        const mast = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.2, 2.8, 6),
          new THREE.MeshStandardMaterial({ color: 0xf4f8fc })
        );
        mast.position.y = 1.4;
        g.add(mast);
      } else if (t.landmarkType === "port" || t.landmarkType === "outport") {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.26, 0.42, 1.7, 8),
          new THREE.MeshStandardMaterial({ color: 0xecf2f8 })
        );
        post.position.y = 0.85;
        const top = new THREE.Mesh(
          new THREE.SphereGeometry(0.36, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xffc857 })
        );
        top.position.y = 1.9;
        g.add(post, top);
      } else {
        // Compact 3D marker for regular towns (slightly taller for Tier 1/2)
        const scale = t.tier === 1 ? 1.55 : t.tier === 2 ? 1.15 : t.tier === 3 ? 0.85 : 0.65;
        const m = new THREE.Mesh(townDotGeo, t.priorityLab ? labTownMat : townMat);
        m.scale.set(scale, scale, scale);
        m.position.y = 0.28 * scale;
        g.add(m);
      }

      this.landmarksGroup.add(g);
    }
  }

  /**
   * Build prioritized label registry with screen-space AABB collision rejection
   * so town names NEVER overlap regional power names or each other.
   */
  buildMapLabels() {
    this.labelsLayer.innerHTML = "";
    this.labelElements = [];

    // Tier 1: Regional Power titles (use explicit non-overlapping labelPos, fade out on close zoom)
    for (const f of Object.values(FACTIONS)) {
      const anchor = f.labelPos || f.capital;
      const { x, z } = latLonToWorld(anchor.lat, anchor.lon);
      const y = this.worldYForElevation(Math.max(10, this.sampleElevation(x, z))) + 3.6;

      const el = document.createElement("div");
      el.className = "map-label faction";
      el.textContent = f.shortName;
      el.style.borderBottom = `2px solid ${f.color}`;
      this.labelsLayer.appendChild(el);

      this.labelElements.push({
        el,
        kind: "faction",
        priority: 100,
        minDist: 78,  // Gracefully hand off to towns when zoomed close
        maxDist: 620,
        estW: f.shortName.length * 7.8 + 16,
        estH: 22,
        pos: new THREE.Vector3(x, y, z),
      });
    }

    // Tier 2–4: Towns & Strategic Landmarks
    for (const t of TOWNS) {
      const { x, z } = latLonToWorld(t.lat, t.lon);
      const y = this.worldYForElevation(Math.max(8, this.sampleElevation(x, z))) + (t.landmarkType ? 2.5 : 1.4);

      const el = document.createElement("div");
      const isLandmark = Boolean(t.landmarkType);
      el.className = isLandmark
        ? "map-label landmark"
        : t.tier <= 2
        ? "map-label town-major"
        : "map-label town-minor";
      el.textContent = t.name;
      this.labelsLayer.appendChild(el);

      // Give Northern Labrador communities higher visibility & priority as requested
      let priority = 35;
      let maxDist = 115;
      if (isLandmark || t.tier === 1) {
        priority = 86;
        maxDist = 310;
      } else if (t.priorityLab) {
        priority = 78;
        maxDist = 275;
      } else if (t.tier === 2) {
        priority = 66;
        maxDist = 210;
      } else if (t.tier === 3) {
        priority = 48;
        maxDist = 148;
      }

      this.labelElements.push({
        el,
        kind: "town",
        priority,
        minDist: 0,
        maxDist,
        estW: t.name.length * (isLandmark || t.tier <= 2 ? 6.4 : 5.8) + 14,
        estH: isLandmark ? 20 : 16,
        pos: new THREE.Vector3(x, y, z),
      });
    }

    // Highest priority placed first during collision check
    this.labelElements.sort((a, b) => b.priority - a.priority);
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

    const placed = []; // Array of { x1, y1, x2, y2 }
    const padX = 6;
    const padY = 4;

    for (const item of this.labelElements) {
      if (camDist > item.maxDist || camDist < item.minDist) {
        item.el.style.opacity = "0";
        continue;
      }

      const p = item.pos.clone().project(this.camera);
      if (p.z > 1 || p.x < -1.05 || p.x > 1.05 || p.y < -1.05 || p.y > 1.05) {
        item.el.style.opacity = "0";
        continue;
      }

      const sx = (p.x * 0.5 + 0.5) * w;
      const sy = (-p.y * 0.5 + 0.5) * h;
      const hw = item.estW * 0.5 + padX;
      const hh = item.estH * 0.5 + padY;

      const rect = { x1: sx - hw, y1: sy - hh, x2: sx + hw, y2: sy + hh };

      let overlaps = false;
      for (let i = 0; i < placed.length; i++) {
        const b = placed[i];
        if (rect.x1 < b.x2 && rect.x2 > b.x1 && rect.y1 < b.y2 && rect.y2 > b.y1) {
          overlaps = true;
          break;
        }
      }

      if (overlaps) {
        item.el.style.opacity = "0";
        continue;
      }

      placed.push(rect);
      item.el.style.left = `${sx}px`;
      item.el.style.top = `${sy}px`;

      // Smooth fade when faction labels approach close-zoom handoff
      if (item.kind === "faction" && camDist < 105) {
        item.el.style.opacity = String(Math.max(0, (camDist - 78) / 27));
      } else {
        item.el.style.opacity = "1";
      }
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

  flyToLatLon(lat, lon, dist = 105) {
    const { x, z } = latLonToWorld(lat, lon);
    const startTarget = this.controls.target.clone();
    const endTarget = new THREE.Vector3(x, 0, z);
    const startPos = this.camera.position.clone();
    const endPos = new THREE.Vector3(x + dist * 0.14, dist * 0.72, z + dist * 0.68);
    this.flyAnim = { startTarget, endTarget, startPos, endPos, t: 0 };
  }

  resetCamera(animate = true) {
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
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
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
