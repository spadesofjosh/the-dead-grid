import { haversineKm } from "./config.js";

/**
 * Exact sector-number ownership overrides (matches displayed "Sector N").
 */
export const SECTOR_OWNER_OVERRIDES = {
  538: "cla",
  484: "cla",
  476: "cla",
  734: "iron_rail",
  735: "iron_rail",
  447: "iron_rail",
  474: "iron_rail",
  331: "innu",
  783: "manicouagan",
  808: "manicouagan",
};

/**
 * Playable regional powers with explicit `labelPos` anchors positioned over
 * each faction's core territory so power titles never collide with each other.
 */
export const FACTIONS = {
  cla: {
    id: "cla",
    name: "Central Labrador Association",
    shortName: "Central Labrador",
    color: "#d99b26",
    capital: { name: "Happy Valley-Goose Bay", lat: 53.30, lon: -60.36 },
    labelPos: { lat: 53.35, lon: -63.10 },
    archetype: "CFL Co. Technocrats & 5-Wing Junta",
    zones: [
      { lat: 53.30, lon: -60.36, r: 44 },
      { lat: 53.20, lon: -61.50, r: 58 },
      { lat: 53.53, lon: -64.01, r: 85 },
    ],
  },
  innu: {
    id: "innu",
    name: "The Innu Nation",
    shortName: "Innu Nation",
    color: "#3aa675",
    capital: { name: "Sheshatshiu / North West River", lat: 53.52, lon: -60.14 },
    labelPos: { lat: 54.65, lon: -62.45 },
    archetype: "Stewards of the Labrador Interior",
    zones: [
      { lat: 53.62, lon: -60.12, r: 34 }, // Sheshatshiu / North West River
      { lat: 55.90, lon: -61.20, r: 46 }, // Natuashish outpost
      { lat: 54.96, lon: -66.22, r: 42 }, // Kawawachikamach near Schefferville
      { lat: 50.22, lon: -61.78, r: 52 }, // Nutashkuan / Natashquan coastal enclave
      { lat: 54.45, lon: -62.40, r: 105 },
      { lat: 52.50, lon: -62.70, r: 105 },
    ],
  },
  nunatsiavut: {
    id: "nunatsiavut",
    name: "Nunatsiavut",
    shortName: "Nunatsiavut",
    color: "#4392cf",
    capital: { name: "Nain", lat: 56.54, lon: -61.69 },
    labelPos: { lat: 57.60, lon: -63.20 },
    archetype: "Northern Coastal Confederacy",
    zones: [
      { lat: 54.18, lon: -58.43, r: 48 },
      { lat: 55.25, lon: -59.70, r: 75 },
      { lat: 56.60, lon: -61.80, r: 115 },
      { lat: 58.65, lon: -64.50, r: 220 },
    ],
  },
  iron_rail: {
    id: "iron_rail",
    name: "Iron Rail Syndicate",
    shortName: "Iron Rail Syndicate",
    color: "#b85c3c",
    capital: { name: "Labrador West", lat: 52.94, lon: -66.91 },
    labelPos: { lat: 52.65, lon: -67.15 },
    archetype: "Heavy-Haul Rail & Mining Guild",
    zones: [
      { lat: 52.94, lon: -66.91, r: 85 },
      { lat: 54.80, lon: -66.82, r: 62 }, // Schefferville (leaves Kawawachikamach NE to Innu)
      { lat: 51.60, lon: -66.55, r: 75 },
      { lat: 50.25, lon: -66.38, r: 70 },
    ],
  },
  manicouagan: {
    id: "manicouagan",
    name: "Manicouagan Bastion",
    shortName: "Manicouagan",
    color: "#6b73b8",
    capital: { name: "Baie-Comeau", lat: 49.22, lon: -68.15 },
    labelPos: { lat: 50.85, lon: -68.75 },
    archetype: "Crater Hydro Fortress",
    zones: [
      { lat: 51.20, lon: -68.70, r: 98 },
      { lat: 49.30, lon: -68.25, r: 78 },
    ],
  },
  st_lawrence: {
    id: "st_lawrence",
    name: "St. Lawrence Wardens",
    shortName: "St. Lawrence Wardens",
    color: "#527694",
    capital: { name: "Rimouski", lat: 48.45, lon: -68.52 },
    labelPos: { lat: 48.55, lon: -69.55 },
    archetype: "Estuary Quarantine Patrol",
    zones: [
      { lat: 48.40, lon: -68.60, r: 72 },
      { lat: 48.35, lon: -70.45, r: 95 },
    ],
  },
  gtfc: {
    id: "gtfc",
    name: "Grenfell Trappers' & Fishermen's Confed.",
    shortName: "Grenfell Confed.",
    color: "#d4813f",
    capital: { name: "Port Hope Simpson", lat: 52.55, lon: -56.30 },
    labelPos: { lat: 52.20, lon: -56.10 },
    archetype: "Strait of Belle Isle Gatekeepers",
    zones: [
      { lat: 52.55, lon: -56.30, r: 85 },
      { lat: 53.55, lon: -56.50, r: 65 },
      { lat: 51.25, lon: -56.10, r: 78 },
      { lat: 50.70, lon: -57.20, r: 34 },
    ],
  },
  west_coast: {
    id: "west_coast",
    name: "West Coast Federation",
    shortName: "West Coast Fed.",
    color: "#2ca8bf",
    capital: { name: "Corner Brook", lat: 48.95, lon: -57.95 },
    labelPos: { lat: 48.75, lon: -58.35 },
    archetype: "Deer Lake Hydro & Gulf Powerhouse",
    zones: [
      { lat: 49.05, lon: -57.85, r: 70 },
      { lat: 48.55, lon: -58.65, r: 58 },
      { lat: 47.75, lon: -59.05, r: 55 },
    ],
  },
  gander_junta: {
    id: "gander_junta",
    name: "Gander Airfield Junta",
    shortName: "Gander Junta",
    color: "#8b995a",
    capital: { name: "Gander", lat: 48.95, lon: -54.61 },
    labelPos: { lat: 49.25, lon: -54.35 },
    archetype: "Central Runway Garrison",
    zones: [{ lat: 48.95, lon: -54.61, r: 32 }],
  },
  avalon: {
    id: "avalon",
    name: "Avalon-Newfoundland Republic",
    shortName: "Avalon Republic",
    color: "#3f84e5",
    capital: { name: "St. John's Metro", lat: 47.56, lon: -52.71 },
    labelPos: { lat: 47.45, lon: -52.85 },
    archetype: "Government House Civic Remnant",
    zones: [
      { lat: 47.45, lon: -53.15, r: 85 },
      { lat: 48.12, lon: -53.95, r: 38 },
    ],
  },
  south_coast: {
    id: "south_coast",
    name: "South Coast League & Saint-Pierre",
    shortName: "South Coast League",
    color: "#a374d1",
    capital: { name: "Saint-Pierre", lat: 46.78, lon: -56.18 },
    labelPos: { lat: 46.95, lon: -55.75 },
    archetype: "Maritime Mercantilists & HF Relays",
    zones: [
      { lat: 47.05, lon: -55.55, r: 62 },
      { lat: 47.55, lon: -56.05, r: 38 },
    ],
  },
  cape_breton: {
    id: "cape_breton",
    name: "Cape Breton Coal Syndicate",
    shortName: "Cape Breton Coal",
    color: "#d14b4b",
    capital: { name: "Sydney Metro", lat: 46.14, lon: -60.19 },
    labelPos: { lat: 46.15, lon: -59.95 },
    archetype: "Hand-Mined Coal Workers' Union",
    zones: [{ lat: 46.20, lon: -60.55, r: 82 }],
    bounds: { minLat: 45.45, maxLat: 47.15, minLon: -61.60, maxLon: -59.60 },
  },
  pei: {
    id: "pei",
    name: "PEI Agrarian Commonwealth",
    shortName: "PEI Commonwealth",
    color: "#e6b945",
    capital: { name: "Charlottetown Metro", lat: 46.24, lon: -63.13 },
    labelPos: { lat: 46.50, lon: -63.45 },
    archetype: "Gulf Breadbasket Under Migration Strain",
    zones: [
      { lat: 46.25, lon: -62.70, r: 44 },
      { lat: 46.50, lon: -63.80, r: 48 },
    ],
    bounds: { minLat: 45.92, maxLat: 47.10, minLon: -64.48, maxLon: -61.90 },
  },
  acadia: {
    id: "acadia",
    name: "Acadian Fishers' Commune",
    shortName: "Acadian Commune",
    color: "#43b59f",
    capital: { name: "Caraquet", lat: 47.79, lon: -64.94 },
    labelPos: { lat: 47.35, lon: -65.25 },
    archetype: "Coastal Brotherhood Cooperative",
    zones: [
      { lat: 47.70, lon: -65.10, r: 58 },
      { lat: 46.85, lon: -65.10, r: 52 },
    ],
  },
  gaspe: {
    id: "gaspe",
    name: "Gaspé Timber Federation",
    shortName: "Gaspé Federation",
    color: "#57964e",
    capital: { name: "Gaspé", lat: 48.83, lon: -64.48 },
    labelPos: { lat: 48.75, lon: -65.85 },
    archetype: "Forestry & Coastal Watch",
    zones: [{ lat: 48.85, lon: -65.70, r: 108 }],
    bounds: { minLat: 48.00, maxLat: 49.40, minLon: -67.60, maxLon: -64.00 },
  },
  gulf_freeholders: {
    id: "gulf_freeholders",
    name: "Gulf Freeholders",
    shortName: "Gulf Freeholders",
    color: "#d978a0",
    capital: { name: "Cap-aux-Meules", lat: 47.38, lon: -61.85 },
    labelPos: { lat: 49.55, lon: -63.00 },
    archetype: "Salt Monopoly & Open Waters",
    zones: [
      { lat: 49.50, lon: -63.00, r: 118 }, // Anticosti Island
      { lat: 47.38, lon: -61.85, r: 42 },  // Magdalen Islands
      { lat: 50.28, lon: -63.60, r: 58 },  // Havre-Saint-Pierre & Mingan shore
    ],
    bounds: { minLat: 47.10, maxLat: 50.65, minLon: -64.80, maxLon: -61.10 },
  },
  madawaska: {
    id: "madawaska",
    name: "Madawaska & Aroostook Republic",
    shortName: "Madawaska Rep.",
    color: "#98b347",
    capital: { name: "Edmundston", lat: 47.37, lon: -68.33 },
    labelPos: { lat: 47.15, lon: -68.40 },
    archetype: "Inland Valley Agrarians",
    zones: [{ lat: 47.35, lon: -68.35, r: 72 }],
  },
  saint_john: {
    id: "saint_john",
    name: "Saint John Directorate",
    shortName: "Saint John Dir.",
    color: "#c26397",
    capital: { name: "Saint John Metro", lat: 45.27, lon: -66.06 },
    labelPos: { lat: 45.25, lon: -66.45 },
    archetype: "Refinery & Fundy Fuel Hegemon",
    zones: [{ lat: 45.25, lon: -66.25, r: 62 }],
  },
};

const PRIORITY_ORDER = [
  "gander_junta",
  "pei",
  "cape_breton",
  "gulf_freeholders",
  "south_coast",
  "avalon",
  "west_coast",
  "gtfc",
  "cla",
  "innu",
  "nunatsiavut",
  "iron_rail",
  "manicouagan",
  "st_lawrence",
  "gaspe",
  "acadia",
  "madawaska",
  "saint_john",
];

export function determineStartingOwner(lat, lon) {
  if (haversineKm(lat, lon, 44.65, -63.57) < 55) return null;

  for (const id of PRIORITY_ORDER) {
    const f = FACTIONS[id];
    if (f.bounds) {
      const b = f.bounds;
      if (lat < b.minLat || lat > b.maxLat || lon < b.minLon || lon > b.maxLon) continue;
    }
    for (const z of f.zones) {
      if (haversineKm(lat, lon, z.lat, z.lon) <= z.r) return id;
    }
  }
  return null;
}

export function classifyRegionName(lat, lon) {
  if (haversineKm(lat, lon, 44.65, -63.57) < 58) return "Halifax Exclusion Zone";
  if (lat > 54.8 && lon > -65.5) return "Northern Labrador & Torngats";
  if (lat > 51.8 && lon > -65.5) return "Central & Southern Labrador";
  if (lat > 51.5 && lon <= -65.5) return "Labrador Trough & Shield";
  if (lat >= 46.5 && lat <= 51.8 && lon > -59.6) {
    if (lon > -54.2 && lat < 48.4) return "Avalon & Eastern NL";
    if (lon < -57.0) return "Western Newfoundland";
    if (lat < 47.9 && lon <= -54.8) return "South Coast & Burin";
    return "Central Newfoundland Frontier";
  }
  if (lat >= 45.9 && lat <= 47.1 && lon >= -64.4 && lon <= -61.9) return "Prince Edward Island";
  if (lat >= 45.4 && lat <= 47.1 && lon >= -61.6 && lon <= -59.6) return "Cape Breton Island";
  if (lat >= 48.0 && lon >= -67.6 && lon <= -64.0) return "Gaspé Peninsula";
  if (lat >= 48.8 && lon < -64.5) return "Côte-Nord & Manicouagan";
  if (lat < 46.5 && lon > -66.0) return "Nova Scotia Interior";
  if (lat < 48.0 && lon > -68.5) return "New Brunswick Forests";
  return "Western Fog Frontier";
}
