import { haversineKm } from "./config.js";
import { FACTIONS } from "./factions.js";

/**
 * Unique lore-driven starting traits & stockpiles for each regional power.
 * coldFactor < 1 means reduced winter heating demand & cold attrition.
 */
export const FACTION_TRAITS = {
  cla: {
    coldFactor: 0.65,
    start: { food: 180, fuel: 160, timber: 220, metals: 150, cohesion: 72 },
    objective: "Balance 5-Wing & CFL Co., expand the Churchill grid, and resolve Gull Island.",
  },
  innu: {
    coldFactor: 0.50,
    start: { food: 220, fuel: 170, timber: 260, metals: 85, cohesion: 82 },
    objective: "Protect the Labrador interior, hold Gull Island, and build off-grid resilience.",
  },
  nunatsiavut: {
    coldFactor: 0.42,
    start: { food: 240, fuel: 150, timber: 140, metals: 90, cohesion: 86 },
    objective: "Maintain self-sufficient northern coastal communities and trade southward.",
  },
  iron_rail: {
    coldFactor: 0.72,
    start: { food: 140, fuel: 180, timber: 150, metals: 380, cohesion: 74 },
    objective: "Leverage Labrador Trough iron & rail steel to secure food and hydro power.",
  },
  manicouagan: {
    coldFactor: 0.70,
    start: { food: 160, fuel: 160, timber: 200, metals: 210, cohesion: 76 },
    objective: "Use Manic-5 megawatts to dominate Côte-Nord fabrication and trade.",
  },
  st_lawrence: {
    coldFactor: 0.80,
    start: { food: 190, fuel: 170, timber: 180, metals: 180, cohesion: 71 },
    objective: "Guard the western estuary from the fog and forge a Gulf defence coalition.",
  },
  gtfc: {
    coldFactor: 0.62,
    start: { food: 250, fuel: 170, timber: 240, metals: 110, cohesion: 80 },
    objective: "Control Strait of Belle Isle trade and link South Labrador with the Northern Peninsula.",
  },
  west_coast: {
    coldFactor: 0.78,
    start: { food: 240, fuel: 190, timber: 240, metals: 175, cohesion: 81 },
    objective: "Expand the Deer Lake–Corner Brook grid, repair Port au Port wind, and project Gulf power.",
  },
  gander_junta: {
    coldFactor: 0.85,
    start: { food: 130, fuel: 150, timber: 140, metals: 145, cohesion: 64 },
    objective: "Secure central Newfoundland outports and tap into the gold belt before rivals arrive.",
  },
  avalon: {
    coldFactor: 0.85,
    start: { food: 260, fuel: 95, timber: 150, metals: 240, cohesion: 66 },
    objective: "Survive the St. John's diesel crisis by importing coal/fuel or reaching Bay d'Espoir.",
  },
  south_coast: {
    coldFactor: 0.80,
    start: { food: 230, fuel: 175, timber: 150, metals: 170, cohesion: 79 },
    objective: "Leverage Saint-Pierre's HF radios & Marystown yards to restore Bay d'Espoir.",
  },
  cape_breton: {
    coldFactor: 0.82,
    start: { food: 135, fuel: 360, timber: 140, metals: 190, cohesion: 68 },
    objective: "Keep the hand-dug coal flowing across the Gulf and feed your migrant miners.",
  },
  pei: {
    coldFactor: 0.84,
    start: { food: 440, fuel: 120, timber: 120, metals: 95, cohesion: 76 },
    objective: "Export surplus grain while managing continuous migration from the mainland.",
  },
  acadia: {
    coldFactor: 0.80,
    start: { food: 260, fuel: 165, timber: 230, metals: 120, cohesion: 84 },
    objective: "Unite coastal outports through cooperative fisheries and peaceful Gulf trade.",
  },
  gaspe: {
    coldFactor: 0.78,
    start: { food: 210, fuel: 185, timber: 340, metals: 145, cohesion: 78 },
    objective: "Supply timber and Murdochville copper across the Gulf of St. Lawrence.",
  },
  gulf_freeholders: {
    coldFactor: 0.76,
    start: { food: 240, fuel: 160, timber: 130, metals: 130, cohesion: 82 },
    objective: "Guard the Magdalen salt monopoly and keep Gulf sea lanes open.",
  },
  madawaska: {
    coldFactor: 0.82,
    start: { food: 340, fuel: 150, timber: 250, metals: 105, cohesion: 79 },
    objective: "Defend the upper Saint John valley breadbasket along the southern fog.",
  },
  saint_john: {
    coldFactor: 0.84,
    start: { food: 175, fuel: 340, timber: 175, metals: 225, cohesion: 73 },
    objective: "Use refinery stocks to dominate Fundy trade and prepare to pacify Halifax.",
  },
};

/**
 * Tile infrastructure blueprints players & AI can construct.
 */
export const BUILDINGS = {
  fishery: {
    id: "fishery",
    name: "Coastal Fishery & Smokehouse",
    cost: { timber: 35, metals: 10 },
    output: { food: 14 },
    upkeep: {},
    powerMW: 0,
    canBuild: (t) => t.static.isCoastal && t.dynamic.resources.fish >= 30,
    desc: "+14 Food/wk from coastal catches.",
  },
  farm: {
    id: "farm",
    name: "Cold-Frame Farmstead",
    cost: { timber: 35, metals: 12 },
    output: { food: 16 },
    upkeep: {},
    powerMW: 0,
    canBuild: (t) => t.dynamic.resources.arable >= 22,
    desc: "+16 Food/wk (reduced in winter).",
  },
  sawmill: {
    id: "sawmill",
    name: "Logging & Firewood Camp",
    cost: { timber: 20, metals: 12 },
    output: { timber: 16, fuel: 9 },
    upkeep: {},
    powerMW: 0,
    canBuild: (t) => t.dynamic.resources.timber >= 30,
    desc: "+16 Timber & +9 Heating Fuel/wk.",
  },
  mine: {
    id: "mine",
    name: "Extraction Pit / Shaft",
    cost: { timber: 45, metals: 25 },
    output: { metals: 18, fuel: 14 },
    upkeep: { food: 4 },
    powerMW: 0,
    canBuild: (t) =>
      t.dynamic.resources.iron >= 40 ||
      t.dynamic.resources.coal >= 40 ||
      t.dynamic.resources.gold >= 40,
    desc: "Extracts Coal (+Fuel), Iron, or Gold (+Metals/Cohesion).",
  },
  salvage: {
    id: "salvage",
    name: "Copper & Tech Salvage Yard",
    cost: { timber: 30, metals: 10 },
    output: { metals: 16 },
    upkeep: {},
    powerMW: 0,
    canBuild: (t) => t.dynamic.resources.copper >= 30,
    desc: "+16 Metals & Scrap Copper/wk.",
  },
  micro_hydro: {
    id: "micro_hydro",
    name: "Run-of-River Micro-Hydro",
    cost: { timber: 45, metals: 55 },
    output: {},
    upkeep: {},
    powerMW: 14,
    canBuild: (t) => t.dynamic.resources.hydro >= 42,
    desc: "+14 MW reliable clean power.",
  },
  wind_repair: {
    id: "wind_repair",
    name: "Rewound Wind Array",
    cost: { timber: 30, metals: 45 },
    output: {},
    upkeep: {},
    powerMW: 9,
    canBuild: (t) => t.static.isCoastal || t.static.elevation >= 260,
    desc: "+9 MW clean power on windy ridges/coasts.",
  },
  diesel_gen: {
    id: "diesel_gen",
    name: "Salvaged Diesel Station",
    cost: { timber: 25, metals: 35 },
    output: {},
    upkeep: { fuel: 9 },
    powerMW: 12,
    canBuild: () => true,
    desc: "+12 MW emergency power (-9 Fuel/wk).",
  },
  mega_restore: {
    id: "mega_restore",
    name: "Black-Start Mega-Hydro",
    cost: { timber: 110, metals: 150, fuel: 40 },
    output: {},
    upkeep: {},
    powerMW: 85,
    canBuild: (t) =>
      t.static.landmark?.type === "dam" &&
      (t.static.name.includes("Bay d'Espoir") || t.static.name.includes("Gull Island")),
    desc: "Restores a dormant regional titan (+85 MW).",
  },
};

export function createFactionState(id) {
  const trait = FACTION_TRAITS[id] || {
    coldFactor: 0.8,
    start: { food: 200, fuel: 160, timber: 180, metals: 130, cohesion: 75 },
    objective: "Stabilize your region and rebuild civilization.",
  };

  return {
    id,
    name: FACTIONS[id].name,
    shortName: FACTIONS[id].shortName,
    color: FACTIONS[id].color,
    archetype: FACTIONS[id].archetype,
    coldFactor: trait.coldFactor,
    objective: trait.objective,
    stock: {
      food: trait.start.food,
      fuel: trait.start.fuel,
      timber: trait.start.timber,
      metals: trait.start.metals,
    },
    net: { food: 0, fuel: 0, timber: 0, metals: 0 },
    cohesion: trait.start.cohesion,
    powerGenMW: 0,
    powerDemandMW: 0,
    totalPop: 0,
    tileCount: 0,
    relations: {},
  };
}

/** Accurate wrap-around check for whether a specific tile is frozen on `dayOfYear` */
export function isTileInWinter(tile, dayOfYear) {
  const ws = (((tile.static.winterStartDay - 1) % 365) + 365) % 365 + 1;
  const we = (((tile.static.winterEndDay - 1) % 365) + 365) % 365 + 1;
  if (ws > we) return dayOfYear >= ws || dayOfYear <= we;
  return dayOfYear >= ws && dayOfYear <= we;
}

export function getClaimCost(tile) {
  if (tile.static.region === "Halifax Exclusion Zone") {
    return { food: 90, timber: 80, metals: 95, fuel: 55 };
  }
  const hasTown = Boolean(tile.static.town);
  return {
    food: hasTown ? 45 : 25,
    timber: hasTown ? 45 : 30,
    metals: hasTown ? 25 : 10,
    fuel: 10,
  };
}

export function canAfford(factionState, cost) {
  for (const [k, v] of Object.entries(cost)) {
    if ((factionState.stock[k] || 0) < v) return false;
  }
  return true;
}

export function spendResources(factionState, cost) {
  for (const [k, v] of Object.entries(cost)) {
    factionState.stock[k] = Math.max(0, (factionState.stock[k] || 0) - v);
  }
}

/**
 * Checks if `factionId` can expand into ungoverned `tile` via direct land border
 * or coastal sea crossing (within 115 km).
 */
export function canClaimTile(grid, factionId, tile) {
  if (!tile || tile.isOuterFog) return { ok: false, reason: "Outside playable map." };
  if (tile.dynamic.owner) return { ok: false, reason: "Already governed by a polity." };

  const neighbors = grid.getNeighbors(tile);
  if (neighbors.some((n) => n && n.dynamic.owner === factionId)) {
    return { ok: true, method: "Overland" };
  }

  if (tile.static.isCoastal) {
    for (const t of grid.tiles) {
      if (t.dynamic.owner === factionId && t.static.isCoastal) {
        if (haversineKm(t.lat, t.lon, tile.lat, tile.lon) <= 115) {
          return { ok: true, method: "Coastal Expedition" };
        }
      }
    }
  }

  return { ok: false, reason: "Must border your territory or lie within 115 km by sea." };
}

export function claimTile(grid, factionState, tile) {
  const check = canClaimTile(grid, factionState.id, tile);
  if (!check.ok) return check;
  const cost = getClaimCost(tile);
  if (!canAfford(factionState, cost)) {
    return { ok: false, reason: "Insufficient stockpiles." };
  }
  spendResources(factionState, cost);
  tile.dynamic.owner = factionState.id;

  // Pacifying Halifax unlocks huge copper salvage & bonus cohesion
  if (tile.static.region === "Halifax Exclusion Zone") {
    factionState.stock.metals += 130;
    factionState.cohesion = Math.min(100, factionState.cohesion + 4);
  }
  return { ok: true, method: check.method };
}

export function getAvailableBuildings(tile) {
  const built = tile.dynamic.buildings || [];
  return Object.values(BUILDINGS).filter(
    (b) => !built.includes(b.id) && b.canBuild(tile)
  );
}

export function constructBuilding(factionState, tile, buildingId) {
  const bp = BUILDINGS[buildingId];
  if (!bp) return { ok: false, reason: "Unknown blueprint." };
  if (tile.dynamic.owner !== factionState.id) return { ok: false, reason: "Tile not owned." };
  if (!tile.dynamic.buildings) tile.dynamic.buildings = [];
  if (tile.dynamic.buildings.includes(buildingId)) return { ok: false, reason: "Already built here." };
  if (!bp.canBuild(tile)) return { ok: false, reason: "Tile geography unsuitable." };
  if (!canAfford(factionState, bp.cost)) return { ok: false, reason: "Insufficient resources." };

  spendResources(factionState, bp.cost);
  tile.dynamic.buildings.push(buildingId);
  return { ok: true, building: bp };
}

export const POWER_LINE_COST = { timber: 35, metals: 45 };

/** Find an adjacent owned powered tile to string a new transmission line from */
export function findPowerSourceNeighbor(grid, factionId, tile) {
  if (!tile || tile.dynamic.owner !== factionId) return null;
  if (tile.dynamic.powerMW > 0 && tile.dynamic.gridConnected) return null;

  const neighbors = grid.getNeighbors(tile);
  let best = null;
  for (const nb of neighbors) {
    if (!nb || nb.dynamic.owner !== factionId) continue;
    if (nb.dynamic.powerMW > 0) {
      const exists = grid.powerLinks.some(
        (l) =>
          (l.fromTile === nb && l.toTile === tile) ||
          (l.fromTile === tile && l.toTile === nb)
      );
      if (!exists && (!best || nb.dynamic.powerMW > best.dynamic.powerMW)) {
        best = nb;
      }
    }
  }
  return best;
}

export function buildPowerLine(grid, factionState, tile) {
  const source = findPowerSourceNeighbor(grid, factionState.id, tile);
  if (!source) return { ok: false, reason: "Requires an adjacent powered tile you control." };
  if (!canAfford(factionState, POWER_LINE_COST)) {
    return { ok: false, reason: "Need 35 Timber and 45 Metals (Copper)." };
  }

  spendResources(factionState, POWER_LINE_COST);
  grid.powerLinks.push({
    id: `line_${source.sectorNum}_${tile.sectorNum}`,
    name: `${source.static.name} – ${tile.static.name} Line`,
    fromTile: source,
    toTile: tile,
    active: true,
  });
  recalculatePowerGrids(grid);
  return { ok: true, source };
}

/**
 * Propagate electricity across physically connected transmission components.
 * Each tile generates its base MW + building MW, shared across linked owned tiles.
 */
export function recalculatePowerGrids(grid) {
  // Calculate raw local generation per tile
  const localGen = new Map();
  for (const t of grid.tiles) {
    if (t.dynamic.basePowerMW === undefined) {
      t.dynamic.basePowerMW = t.dynamic.powerMW || 0;
    }
    let gen = t.dynamic.basePowerMW;
    for (const bid of t.dynamic.buildings || []) {
      const bp = BUILDINGS[bid];
      if (bp?.powerMW) gen += bp.powerMW;
    }
    localGen.set(t, gen);
    t.dynamic.powerMW = gen;
    t.dynamic.gridConnected = gen > 0;
  }

  // Build adjacency graph from active transmission links belonging to the same owner
  const adj = new Map();
  for (const link of grid.powerLinks) {
    if (!link.active) continue;
    if (!link.fromTile.dynamic.owner || link.fromTile.dynamic.owner !== link.toTile.dynamic.owner) {
      continue;
    }
    if (!adj.has(link.fromTile)) adj.set(link.fromTile, []);
    if (!adj.has(link.toTile)) adj.set(link.toTile, []);
    adj.get(link.fromTile).push(link.toTile);
    adj.get(link.toTile).push(link.fromTile);
  }

  // Distribute pooled generation across each connected grid component
  const visited = new Set();
  for (const startTile of adj.keys()) {
    if (visited.has(startTile)) continue;
    const comp = [];
    const queue = [startTile];
    visited.add(startTile);

    while (queue.length) {
      const cur = queue.shift();
      comp.push(cur);
      for (const nb of adj.get(cur) || []) {
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }

    const totalGen = comp.reduce((s, t) => s + (localGen.get(t) || 0), 0);
    const totalDemand = comp.reduce((s, t) => s + Math.max(0.5, t.dynamic.powerDemandMW), 0);

    for (const t of comp) {
      const share = (Math.max(0.5, t.dynamic.powerDemandMW) / totalDemand) * totalGen;
      t.dynamic.powerMW = +share.toFixed(1);
      t.dynamic.gridConnected = totalGen > 0;
    }
  }
}

/**
 * Evaluate whether an AI polity accepts a bilateral weekly trade treaty.
 * Returns { accept: boolean, reason: string }
 */
export function evaluateTradeOffer(aiState, giveRes, getRes, amount, relation) {
  const aiNeeds = aiState.net[getRes] < 12 || aiState.stock[getRes] < 150;
  const aiHasSurplus = aiState.stock[giveRes] >= amount * 3 && aiState.net[giveRes] > -10;

  if (!aiHasSurplus) {
    return { accept: false, reason: `${aiState.shortName} cannot spare ${amount} ${giveRes}/wk.` };
  }
  if (relation < -25) {
    return { accept: false, reason: `Relations too hostile (${Math.round(relation)}).` };
  }
  if (!aiNeeds && relation < 25) {
    return { accept: false, reason: `${aiState.shortName} does not urgently need ${getRes}.` };
  }
  return { accept: true, reason: `${aiState.shortName} agrees to the mutual exchange.` };
}
