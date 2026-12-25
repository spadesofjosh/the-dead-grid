import { MapEngine } from "./mapEngine.js";
import { FACTIONS } from "./factions.js";
import { dayOfYearToDateStr } from "./config.js";
import {
  BUILDINGS,
  POWER_LINE_COST,
  isTileInWinter,
  canClaimTile,
  getClaimCost,
  getAvailableBuildings,
  findPowerSourceNeighbor,
  canAfford,
} from "./economy.js";
import { Simulation } from "./simulation.js";

const loadingScreen = document.getElementById("loading-screen");
const loadingBar = document.getElementById("loading-bar");
const loadingStatus = document.getElementById("loading-status");
const tooltip = document.getElementById("hover-tooltip");
const inspector = document.getElementById("inspector-panel");
const resourceLegend = document.getElementById("resource-legend");
const toastEl = document.getElementById("toast-msg");

const engine = new MapEngine(
  document.getElementById("map-container"),
  document.getElementById("labels-layer")
);

let sim = null;
let activeTab = "polities";
let selectedTileRef = null;
let lastFrame = performance.now();
let toastTimer = null;

function showToast(msg, isError = false) {
  toastEl.textContent = msg;
  toastEl.className = isError ? "toast show error" : "toast show";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3200);
}

function fmtDelta(val) {
  const n = Math.round(val);
  const cls = n > 0 ? "pos" : n < 0 ? "neg" : "flat";
  return `<em class="${cls}">${n >= 0 ? "+" : ""}${n}</em>`;
}

function fmtCost(cost) {
  return Object.entries(cost)
    .map(([k, v]) => `${v} ${k[0].toUpperCase() + k.slice(1)}`)
    .join(" • ");
}

async function boot() {
  const grid = await engine.init((pct, msg) => {
    loadingBar.style.width = `${Math.round(pct)}%`;
    loadingStatus.textContent = msg;
  });

  sim = new Simulation(grid);
  sim.onUpdate = () => refreshHUD();
  sim.onMapDirty = () => {
    engine.refreshMapState();
    if (selectedTileRef) renderTileInspector(selectedTileRef);
  };

  bindUI();
  refreshHUD();
  requestAnimationFrame(gameLoop);

  loadingScreen.classList.add("fade-out");
  setTimeout(() => loadingScreen.remove(), 550);
}

function gameLoop(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;

  if (sim && sim.update(dt)) {
    engine.setDayOfYear(sim.dayOfYear);
  }
  requestAnimationFrame(gameLoop);
}

function refreshHUD() {
  if (!sim) return;

  // Date & Speed buttons
  document.getElementById("sim-date").textContent = `${sim.getDateString()} • ${sim.getSeasonName()}`;
  document.querySelectorAll(".spd-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.speed) === sim.speed);
  });

  // Top Resource HUD
  const resBar = document.getElementById("player-resources");
  const promptPill = document.getElementById("select-prompt-pill");
  if (!sim.playerFactionId) {
    resBar.classList.add("hidden");
    promptPill.classList.remove("hidden");
  } else {
    promptPill.classList.add("hidden");
    resBar.classList.remove("hidden");
    const pf = sim.factions[sim.playerFactionId];
    const netMW = +(pf.powerGenMW - pf.powerDemandMW).toFixed(1);
    resBar.innerHTML = `
      <div class="res-pill"><span class="rl">FOOD</span><strong>${pf.stock.food}</strong>${fmtDelta(pf.net.food)}</div>
      <div class="res-pill"><span class="rl">FUEL</span><strong>${pf.stock.fuel}</strong>${fmtDelta(pf.net.fuel)}</div>
      <div class="res-pill"><span class="rl">TIMBER</span><strong>${pf.stock.timber}</strong>${fmtDelta(pf.net.timber)}</div>
      <div class="res-pill"><span class="rl">METALS</span><strong>${pf.stock.metals}</strong>${fmtDelta(pf.net.metals)}</div>
      <div class="res-pill"><span class="rl">GRID</span><strong>${Math.round(pf.powerGenMW)}/${Math.round(pf.powerDemandMW)} MW</strong><em class="${netMW >= 0 ? "pos" : "neg"}">${netMW >= 0 ? "+" : ""}${netMW}</em></div>
      <div class="res-pill"><span class="rl">COHESION</span><strong>${Math.round(pf.cohesion)}%</strong></div>
    `;
  }

  renderLeftPanelTab();
  renderChronicle();
  if (selectedTileRef) renderTileInspector(selectedTileRef);
}

function renderLeftPanelTab() {
  const container = document.getElementById("left-tab-content");

  if (activeTab === "polities") {
    const sorted = Object.values(sim.factions).sort((a, b) => b.totalPop - a.totalPop);
    container.innerHTML = sorted
      .map((f) => {
        const isMe = f.id === sim.playerFactionId;
        return `
          <div class="faction-item ${isMe ? "is-player" : ""}" data-fid="${f.id}">
            <div class="faction-swatch" style="background:${f.color}"></div>
            <div class="faction-meta">
              <div class="faction-name">${f.name}</div>
              <div class="faction-sub">${f.tileCount} tiles • Pop ${f.totalPop.toLocaleString()} • ${Math.round(f.powerGenMW)} MW</div>
            </div>
            <button class="lead-btn" data-lead="${f.id}">${isMe ? "Leading" : "Lead"}</button>
          </div>
        `;
      })
      .join("");

    container.querySelectorAll(".faction-item").forEach((row) => {
      row.addEventListener("click", (e) => {
        if (e.target.dataset.lead) return;
        const fac = FACTIONS[row.dataset.fid];
        engine.flyToLatLon(fac.capital.lat, fac.capital.lon, 95);
      });
    });

    container.querySelectorAll(".lead-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const fid = btn.dataset.lead;
        sim.selectPlayer(fid);
        const fac = FACTIONS[fid];
        engine.flyToLatLon(fac.capital.lat, fac.capital.lon, 105);
        switchTab("overview");
        if (sim.speed === 0) sim.setSpeed(1);
        showToast(`Now leading ${fac.name}.`);
      });
    });
    return;
  }

  if (!sim.playerFactionId) {
    container.innerHTML = `<div class="empty-msg">Select any regional power in the <strong>Polities</strong> tab to begin your campaign.</div>`;
    return;
  }

  const pf = sim.factions[sim.playerFactionId];

  if (activeTab === "overview") {
    const myTreaties = sim.treaties.filter(
      (t) => t.a === pf.id || t.b === pf.id
    );
    const treatyHTML = myTreaties.length
      ? myTreaties
          .map((t) => {
            const partnerId = t.a === pf.id ? t.b : t.a;
            const give = t.a === pf.id ? t.aGives : t.bGives;
            const get = t.a === pf.id ? t.bGives : t.aGives;
            return `<div class="treaty-row"><span>${sim.factions[partnerId].shortName}</span><strong>-${t.amount} ${give} / +${t.amount} ${get}</strong><em>${t.weeksLeft}w</em></div>`;
          })
          .join("")
      : `<div class="dim-note">No active trade treaties. Open Diplomacy to secure winter supplies.</div>`;

    container.innerHTML = `
      <div class="overview-card">
        <div class="ov-head">
          <span class="owner-dot" style="background:${pf.color}"></span>
          <div>
            <strong>${pf.name}</strong>
            <div class="ov-sub">${pf.archetype}</div>
          </div>
        </div>
        <p class="ov-obj">${pf.objective}</p>
        <div class="kv-grid">
          <div><span>Population</span><strong>${pf.totalPop.toLocaleString()}</strong></div>
          <div><span>Sectors Held</span><strong>${pf.tileCount}</strong></div>
          <div><span>Cold Tolerance</span><strong>${Math.round((1 - pf.coldFactor) * 100)}% Hardened</strong></div>
          <div><span>Cohesion</span><strong>${Math.round(pf.cohesion)}%</strong></div>
        </div>
      </div>

      <div class="sub-head">ACTIVE TRADE COMPACTS</div>
      <div class="treaty-list">${treatyHTML}</div>

      <div class="sub-head">QUICK ACTIONS</div>
      <div class="dim-note">Click any <strong>owned tile</strong> on the 3D map to construct farms, hydro, mines, or wire transmission lines. Click an adjacent <strong>ungoverned sector</strong> to claim it.</div>
    `;
    return;
  }

  if (activeTab === "diplomacy") {
    const others = Object.values(sim.factions)
      .filter((f) => f.id !== pf.id)
      .sort((a, b) => (pf.relations[b.id] || 0) - (pf.relations[a.id] || 0));

    container.innerHTML = `
      <div class="trade-picker">
        <label>Offer (18/wk)
          <select id="tr-give">
            <option value="food">Food</option>
            <option value="fuel">Fuel</option>
            <option value="timber">Timber</option>
            <option value="metals">Metals</option>
          </select>
        </label>
        <label>Request (18/wk)
          <select id="tr-get">
            <option value="fuel">Fuel</option>
            <option value="food">Food</option>
            <option value="metals">Metals</option>
            <option value="timber">Timber</option>
          </select>
        </label>
      </div>
      <div class="diplo-list">
        ${others
          .map((o) => {
            const rel = Math.round(pf.relations[o.id] || 0);
            const relCls = rel >= 20 ? "pos" : rel < 0 ? "neg" : "flat";
            const surplus = ["food", "fuel", "timber", "metals"]
              .filter((k) => o.net[k] > 8)
              .map((k) => k[0].toUpperCase() + k.slice(1))
              .join(", ") || "Tight";
            return `
              <div class="diplo-card">
                <div class="diplo-top">
                  <span class="owner-dot" style="background:${o.color}"></span>
                  <strong>${o.shortName}</strong>
                  <em class="${relCls}">${rel >= 0 ? "+" : ""}${rel}</em>
                </div>
                <div class="diplo-sub">Surplus: ${surplus}</div>
                <div class="diplo-btns">
                  <button class="mini-btn" data-trade="${o.id}">Propose Trade</button>
                  <button class="mini-btn" data-envoy="${o.id}">Envoy (-20 Food)</button>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    `;

    container.querySelectorAll("[data-trade]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const give = document.getElementById("tr-give").value;
        const get = document.getElementById("tr-get").value;
        const res = sim.playerProposeTrade(btn.dataset.trade, give, get, 18);
        showToast(res.reason, !res.ok);
      });
    });

    container.querySelectorAll("[data-envoy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const res = sim.playerImproveRelations(btn.dataset.envoy);
        showToast(res.ok ? "Envoy dispatched (+14 relations)." : res.reason, !res.ok);
      });
    });
  }
}

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });
  renderLeftPanelTab();
}

function renderChronicle() {
  const list = document.getElementById("chronicle-list");
  list.innerHTML = sim.chronicle
    .slice(0, 14)
    .map(
      (c) =>
        `<div class="chron-item ${c.kind}"><span class="cd">${c.date}</span> ${c.text}</div>`
    )
    .join("");
}

function renderTileInspector(tile) {
  selectedTileRef = tile;
  if (!tile) {
    inspector.classList.add("hidden");
    return;
  }

  const owner = tile.dynamic.owner ? FACTIONS[tile.dynamic.owner] : null;
  const winterNow = isTileInWinter(tile, sim.dayOfYear);

  document.getElementById("insp-region").textContent = `${tile.static.region} • Sector ${tile.sectorNum}`;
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
  document.getElementById("insp-coords").textContent = winterNow ? "FROZEN (Winter)" : "Open Season";
  document.getElementById("insp-winter-start").textContent = dayOfYearToDateStr(tile.static.winterStartDay);
  document.getElementById("insp-winter-end").textContent = dayOfYearToDateStr(tile.static.winterEndDay);

  document.getElementById("insp-pop").textContent = tile.dynamic.population.toLocaleString();
  const netPower = +(tile.dynamic.powerMW - tile.dynamic.powerDemandMW).toFixed(1);
  document.getElementById("insp-power").textContent = `${tile.dynamic.powerMW} / ${tile.dynamic.powerDemandMW} MW (${
    netPower >= 0 ? "+" : ""
  }${netPower})`;

  // Dynamic Resources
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

  // ================= TILE GAMEPLAY ACTIONS =================
  const actionsBox = document.getElementById("insp-actions");
  actionsBox.innerHTML = "";

  if (!sim.playerFactionId) {
    if (owner) {
      actionsBox.innerHTML = `<button class="action-btn primary" id="btn-lead-here">Lead ${owner.shortName}</button>`;
      document.getElementById("btn-lead-here").addEventListener("click", () => {
        sim.selectPlayer(owner.id);
        switchTab("overview");
        if (sim.speed === 0) sim.setSpeed(1);
      });
    } else {
      actionsBox.innerHTML = `<div class="dim-note">Pick a regional power on the left to claim frontier sectors and construct infrastructure.</div>`;
    }
    inspector.classList.remove("hidden");
    return;
  }

  const pf = sim.factions[sim.playerFactionId];

  // Case A: Ungoverned Frontier Tile -> Claim / Pacify
  if (!tile.dynamic.owner) {
    const check = canClaimTile(engine.grid, pf.id, tile);
    const cost = getClaimCost(tile);
    const affordable = canAfford(pf, cost);
    const isHalifax = tile.static.region === "Halifax Exclusion Zone";

    const btn = document.createElement("button");
    btn.className = "action-btn primary";
    btn.disabled = !check.ok || !affordable;
    btn.innerHTML = `
      <strong>${isHalifax ? "Pacify Halifax Sector" : "Claim Frontier Sector"} ${check.ok ? `(${check.method})` : ""}</strong>
      <span>${check.ok ? fmtCost(cost) : check.reason}</span>
    `;
    btn.addEventListener("click", () => {
      const r = sim.playerClaimTile(tile);
      showToast(r.ok ? `Claimed ${tile.static.name}!` : r.reason, !r.ok);
    });
    actionsBox.appendChild(btn);
  }
  // Case B: Owned by Player -> Installed Structures + Grid Line + Build Menu
  else if (tile.dynamic.owner === pf.id) {
    const built = tile.dynamic.buildings || [];
    if (built.length) {
      const tagRow = document.createElement("div");
      tagRow.className = "built-tags";
      tagRow.innerHTML = built
        .map((id) => `<span class="built-tag">${BUILDINGS[id].name}</span>`)
        .join("");
      actionsBox.appendChild(tagRow);
    }

    // String Transmission Line if adjacent to an energized owned tile
    const powerSource = findPowerSourceNeighbor(engine.grid, pf.id, tile);
    if (powerSource) {
      const lineBtn = document.createElement("button");
      lineBtn.className = "action-btn grid-btn";
      lineBtn.disabled = !canAfford(pf, POWER_LINE_COST);
      lineBtn.innerHTML = `
        <strong>⚡ Wire Grid from ${powerSource.static.name}</strong>
        <span>${fmtCost(POWER_LINE_COST)}</span>
      `;
      lineBtn.addEventListener("click", () => {
        const r = sim.playerBuildPowerLine(tile);
        showToast(r.ok ? `Grid connected to ${tile.static.name}!` : r.reason, !r.ok);
      });
      actionsBox.appendChild(lineBtn);
    }

    // Available tile buildings
    const avail = getAvailableBuildings(tile);
    for (const bp of avail) {
      const bBtn = document.createElement("button");
      bBtn.className = "action-btn";
      bBtn.disabled = !canAfford(pf, bp.cost);
      bBtn.innerHTML = `
        <strong>${bp.name}</strong>
        <span class="b-desc">${bp.desc}</span>
        <span>${fmtCost(bp.cost)}</span>
      `;
      bBtn.addEventListener("click", () => {
        const r = sim.playerBuild(tile, bp.id);
        showToast(r.ok ? `Built ${bp.name}!` : r.reason, !r.ok);
      });
      actionsBox.appendChild(bBtn);
    }
  }
  // Case C: Foreign Polity Tile -> Quick Diplomacy Jump
  else {
    const rel = Math.round(pf.relations[owner.id] || 0);
    actionsBox.innerHTML = `
      <div class="dim-note">Controlled by <strong>${owner.name}</strong> (Relations: ${rel >= 0 ? "+" : ""}${rel}).</div>
      <button class="action-btn" id="btn-open-diplo">Open Diplomacy & Trade</button>
    `;
    document.getElementById("btn-open-diplo").addEventListener("click", () => switchTab("diplomacy"));
  }

  inspector.classList.remove("hidden");
}

function bindUI() {
  // Map layer toggles
  document.querySelectorAll(".layer-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".layer-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const layer = btn.dataset.layer;
      engine.setLayer(layer);
      resourceLegend.classList.toggle("hidden", layer !== "resources");
    });
  });

  // Left Panel tabs
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  // Simulation Speed Controls
  document.querySelectorAll(".spd-btn").forEach((btn) => {
    btn.addEventListener("click", () => sim.setSpeed(Number(btn.dataset.speed)));
  });

  // Spacebar Pause/Resume + 1/2/3 speed hotkeys
  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.code === "Space") {
      e.preventDefault();
      sim.setSpeed(sim.speed === 0 ? 1 : 0);
    } else if (e.key === "1") sim.setSpeed(1);
    else if (e.key === "2") sim.setSpeed(2);
    else if (e.key === "3") sim.setSpeed(4);
  });

  document.getElementById("opt-grid").addEventListener("change", (e) => engine.setOption("showGrid", e.target.checked));
  document.getElementById("opt-landmarks").addEventListener("change", (e) => engine.setOption("showLandmarks", e.target.checked));
  document.getElementById("opt-labels").addEventListener("change", (e) => engine.setOption("showLabels", e.target.checked));
  document.getElementById("opt-fog").addEventListener("change", (e) => engine.setOption("showFog", e.target.checked));
  document.getElementById("btn-reset-cam").addEventListener("click", () => engine.resetCamera(true));
  document.getElementById("insp-close").addEventListener("click", () => {
    selectedTileRef = null;
    inspector.classList.add("hidden");
  });

  document.getElementById("btn-toggle-chron").addEventListener("click", () => {
    document.getElementById("chronicle-box").classList.toggle("collapsed");
  });

  engine.onTileHover = (tile, mx, my) => {
    if (!tile) {
      tooltip.classList.add("hidden");
      return;
    }
    const owner = tile.dynamic.owner ? FACTIONS[tile.dynamic.owner].shortName : "Ungoverned Frontier";
    tooltip.innerHTML = `
      <strong>${tile.static.name}</strong><br/>
      <span style="color:#9db4c9">${owner} • ${tile.static.terrain}</span><br/>
      Pop: ${tile.dynamic.population.toLocaleString()} • Power: ${tile.dynamic.powerMW} MW
    `;
    tooltip.style.left = `${mx + 14}px`;
    tooltip.style.top = `${my + 14}px`;
    tooltip.classList.remove("hidden");
  };

  engine.onTileSelect = (tile) => renderTileInspector(tile);
}

boot();
