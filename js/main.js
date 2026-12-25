import { MapEngine } from "./mapEngine.js";
import { FACTIONS } from "./factions.js";
import { dayOfYearToDateStr } from "./config.js";

const loadingScreen = document.getElementById("loading-screen");
const loadingBar = document.getElementById("loading-bar");
const loadingStatus = document.getElementById("loading-status");
const tooltip = document.getElementById("hover-tooltip");
const inspector = document.getElementById("inspector-panel");

const engine = new MapEngine(
  document.getElementById("map-container"),
  document.getElementById("labels-layer")
);

async function boot() {
  const grid = await engine.init((pct, msg) => {
    loadingBar.style.width = `${Math.round(pct)}%`;
    loadingStatus.textContent = msg;
  });

  // Populate top HUD stats
  const activeTiles = grid.tiles.filter((t) => !t.isOuterFog);
  const totalPop = activeTiles.reduce((sum, t) => sum + t.dynamic.population, 0);
  document.getElementById("stat-tiles").textContent = activeTiles.length.toLocaleString();
  document.getElementById("stat-factions").textContent = Object.keys(FACTIONS).length;
  document.getElementById("stat-pop").textContent = `~${Math.round(totalPop / 1000)}k`;

  buildFactionDirectory(activeTiles);
  bindUI();

  loadingScreen.classList.add("fade-out");
  setTimeout(() => loadingScreen.remove(), 550);
}

function buildFactionDirectory(tiles) {
  const list = document.getElementById("faction-list");
  list.innerHTML = "";

  // Count tiles & pop per faction
  const counts = {};
  for (const t of tiles) {
    const id = t.dynamic.owner;
    if (!id) continue;
    if (!counts[id]) counts[id] = { tiles: 0, pop: 0 };
    counts[id].tiles++;
    counts[id].pop += t.dynamic.population;
  }

  for (const f of Object.values(FACTIONS)) {
    const stat = counts[f.id] || { tiles: 0, pop: 0 };
    const row = document.createElement("div");
    row.className = "faction-item";
    row.innerHTML = `
      <div class="faction-swatch" style="background:${f.color}"></div>
      <div class="faction-meta">
        <div class="faction-name">${f.name}</div>
        <div class="faction-sub">${stat.tiles} tiles • Pop ${stat.pop.toLocaleString()}</div>
      </div>
    `;
    row.addEventListener("click", () => {
      engine.flyToLatLon(f.capital.lat, f.capital.lon, 95);
    });
    list.appendChild(row);
  }
}

function bindUI() {
  // Layer buttons
  document.querySelectorAll(".layer-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".layer-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      engine.setLayer(btn.dataset.layer);
    });
  });

  // Feature toggles
  document.getElementById("opt-grid").addEventListener("change", (e) => engine.setOption("showGrid", e.target.checked));
  document.getElementById("opt-landmarks").addEventListener("change", (e) => engine.setOption("showLandmarks", e.target.checked));
  document.getElementById("opt-labels").addEventListener("change", (e) => engine.setOption("showLabels", e.target.checked));
  document.getElementById("opt-fog").addEventListener("change", (e) => engine.setOption("showFog", e.target.checked));
  document.getElementById("btn-reset-cam").addEventListener("click", () => engine.resetCamera(true));
  document.getElementById("insp-close").addEventListener("click", () => inspector.classList.add("hidden"));

  // Hover tooltip
  engine.onTileHover = (tile, mx, my) => {
    if (!tile) {
      tooltip.classList.add("hidden");
      return;
    }
    const owner = tile.dynamic.owner ? FACTIONS[tile.dynamic.owner].shortName : "Ungoverned Frontier";
    tooltip.innerHTML = `
      <strong>${tile.static.name}</strong><br/>
      <span style="color:#9db4c9">${owner} • ${tile.static.terrain}</span><br/>
      Pop: ${tile.dynamic.population.toLocaleString()} • Elev: ${tile.static.elevation}m
    `;
    tooltip.style.left = `${mx + 14}px`;
    tooltip.style.top = `${my + 14}px`;
    tooltip.classList.remove("hidden");
  };

  // Click tile -> populate Inspector
  engine.onTileSelect = (tile) => {
    if (!tile) {
      inspector.classList.add("hidden");
      return;
    }
    const owner = tile.dynamic.owner ? FACTIONS[tile.dynamic.owner] : null;
    document.getElementById("insp-region").textContent = tile.static.region;
    document.getElementById("insp-title").textContent = tile.static.name;
    document.getElementById("insp-owner-name").textContent = owner ? owner.name : "Ungoverned Frontier";
    document.getElementById("insp-owner-dot").style.background = owner ? owner.color : "#6c7a89";

    const lmBox = document.getElementById("insp-landmark-box");
    if (tile.static.landmark) {
      lmBox.innerHTML = `<strong>${tile.static.landmark.type.toUpperCase()} STRUCTURE</strong>${tile.static.landmark.note}`;
      lmBox.classList.remove("hidden");
    } else {
      lmBox.classList.add("hidden");
    }

    document.getElementById("insp-terrain").textContent = tile.static.terrain;
    document.getElementById("insp-elev").textContent = `${tile.static.elevation} m`;
    document.getElementById("insp-coast").textContent = tile.static.isCoastal ? "Coastal / Harbour" : "Inland";
    document.getElementById("insp-coords").textContent = `${tile.lat.toFixed(2)}°N, ${Math.abs(tile.lon).toFixed(2)}°W`;
    document.getElementById("insp-winter-start").textContent = dayOfYearToDateStr(tile.static.winterStartDay);
    document.getElementById("insp-winter-end").textContent = dayOfYearToDateStr(tile.static.winterEndDay);

    document.getElementById("insp-pop").textContent = tile.dynamic.population.toLocaleString();
    const netPower = +(tile.dynamic.powerMW - tile.dynamic.powerDemandMW).toFixed(1);
    document.getElementById("insp-power").textContent = `${tile.dynamic.powerMW} / ${tile.dynamic.powerDemandMW} MW (${netPower >= 0 ? "+" : ""}${netPower})`;

    // Dynamic resources list
    const resDefs = [
      ["Timber", "timber", "#4ca66b"],
      ["Fisheries", "fish", "#4da6ff"],
      ["Arable Land", "arable", "#b5d651"],
      ["Hydro Potential", "hydro", "#38c6e8"],
      ["Scrap Copper", "copper", "#d98245"],
      ["Coal Seams", "coal", "#d94f4f"],
      ["Iron Ore", "iron", "#b3623e"],
      ["Gold Veins", "gold", "#f2c94c"],
    ];

    const resContainer = document.getElementById("insp-resources");
    resContainer.innerHTML = "";
    for (const [label, key, color] of resDefs) {
      const val = tile.dynamic.resources[key];
      if (!val || val < 5) continue;
      const row = document.createElement("div");
      row.className = "res-row";
      row.innerHTML = `
        <div class="res-row-top"><span>${label}</span><strong>${val}</strong></div>
        <div class="res-track"><div class="res-fill" style="width:${val}%;background:${color}"></div></div>
      `;
      resContainer.appendChild(row);
    }

    inspector.classList.remove("hidden");
  };
}

boot();
