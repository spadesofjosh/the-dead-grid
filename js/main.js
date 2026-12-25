import { MapEngine } from "./mapEngine.js";
import { FACTIONS } from "./factions.js";
import { dayOfYearToDateStr } from "./config.js";

const loadingScreen = document.getElementById("loading-screen");
const loadingBar = document.getElementById("loading-bar");
const loadingStatus = document.getElementById("loading-status");
const tooltip = document.getElementById("hover-tooltip");
const inspector = document.getElementById("inspector-panel");
const resourceLegend = document.getElementById("resource-legend");

const seasonSlider = document.getElementById("season-slider");
const seasonLabel = document.getElementById("season-date");
const seasonPlayBtn = document.getElementById("btn-season-play");

const engine = new MapEngine(
  document.getElementById("map-container"),
  document.getElementById("labels-layer")
);

let simDay = 315; // Mid-November start
let simYear = 2042;
let isPlayingSeason = false;
let lastFrameTime = performance.now();

function getSeasonName(day) {
  if (day >= 335 || day < 75) return "Winter";
  if (day < 155) return "Spring";
  if (day < 255) return "Summer";
  return "Autumn";
}

function updateSeasonUI(day) {
  const d = Math.round(day);
  seasonSlider.value = d;
  seasonLabel.textContent = `${dayOfYearToDateStr(d)} ${simYear} • ${getSeasonName(d)}`;
  engine.setDayOfYear(d);
}

function seasonTick(now) {
  const dt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  if (isPlayingSeason) {
    simDay += dt * 18; // ~20 seconds per full year cycle
    if (simDay > 365) {
      simDay -= 365;
      simYear++;
    }
    updateSeasonUI(simDay);
  }
  requestAnimationFrame(seasonTick);
}

async function boot() {
  const grid = await engine.init((pct, msg) => {
    loadingBar.style.width = `${Math.round(pct)}%`;
    loadingStatus.textContent = msg;
  });

  const activeTiles = grid.tiles.filter((t) => !t.isOuterFog);
  const totalPop = activeTiles.reduce((sum, t) => sum + t.dynamic.population, 0);
  document.getElementById("stat-tiles").textContent = activeTiles.length.toLocaleString();
  document.getElementById("stat-factions").textContent = Object.keys(FACTIONS).length;
  document.getElementById("stat-pop").textContent = `~${Math.round(totalPop / 1000)}k`;

  buildFactionDirectory(activeTiles);
  bindUI();
  updateSeasonUI(simDay);
  requestAnimationFrame(seasonTick);

  loadingScreen.classList.add("fade-out");
  setTimeout(() => loadingScreen.remove(), 550);
}

function buildFactionDirectory(tiles) {
  const list = document.getElementById("faction-list");
  list.innerHTML = "";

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
  document.querySelectorAll(".layer-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".layer-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const layer = btn.dataset.layer;
      engine.setLayer(layer);
      resourceLegend.classList.toggle("hidden", layer !== "resources");
    });
  });

  // Dynamic Season Lighting Controls
  seasonSlider.addEventListener("input", (e) => {
    simDay = Number(e.target.value);
    updateSeasonUI(simDay);
  });

  seasonPlayBtn.addEventListener("click", () => {
    isPlayingSeason = !isPlayingSeason;
    seasonPlayBtn.textContent = isPlayingSeason ? "❚❚" : "▶";
    seasonPlayBtn.classList.toggle("active", isPlayingSeason);
  });

  document.getElementById("opt-grid").addEventListener("change", (e) => engine.setOption("showGrid", e.target.checked));
  document.getElementById("opt-landmarks").addEventListener("change", (e) => engine.setOption("showLandmarks", e.target.checked));
  document.getElementById("opt-labels").addEventListener("change", (e) => engine.setOption("showLabels", e.target.checked));
  document.getElementById("opt-fog").addEventListener("change", (e) => engine.setOption("showFog", e.target.checked));
  document.getElementById("btn-reset-cam").addEventListener("click", () => engine.resetCamera(true));
  document.getElementById("insp-close").addEventListener("click", () => inspector.classList.add("hidden"));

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
    const town = tile.static.town;
    if (tile.static.landmark) {
      const metroLine = town?.metro ? `<div class="metro-sub">Includes: ${town.metro}</div>` : "";
      lmBox.innerHTML = `<strong>${tile.static.landmark.type.toUpperCase()} STRUCTURE</strong>${tile.static.landmark.note}${metroLine}`;
      lmBox.classList.remove("hidden");
    } else if (town) {
      const others = tile.static.settlements.slice(1).map((s) => s.name);
      const extras = [town.metro, ...others].filter(Boolean).join(", ");
      lmBox.innerHTML = `<strong>SETTLEMENT (${town.prov})</strong>${town.note || "Regional community & trade point."}${
        extras ? `<div class="metro-sub">Communities: ${extras}</div>` : ""
      }`;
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
    document.getElementById("insp-power").textContent = `${tile.dynamic.powerMW} / ${tile.dynamic.powerDemandMW} MW (${
      netPower >= 0 ? "+" : ""
    }${netPower})`;

    const resDefs = [
      ["Gold Veins", "gold", "#f5c02e"],
      ["Iron Ore", "iron", "#d96634"],
      ["Coal Seams", "coal", "#e04444"],
      ["Hydro Potential", "hydro", "#3b82f6"],
      ["Copper & Salvage", "copper", "#f08c30"],
      ["Arable Land", "arable", "#5cc452"],
      ["Fisheries", "fish", "#4da6ff"],
      ["Timber", "timber", "#4ca66b"],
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
