import { haversineKm } from "./config.js";

/**
 * All playable regional powers in the North Atlantic post-flare world.
 * Territories use geographic control zones evaluated in priority order,
 * leaving Central NL, Halifax, and interior NS/NB as ungoverned frontiers.
 */
export const FACTIONS = {
  cla: {
    id: "cla",
    name: "Central Labrador Association",
    shortName: "Central Labrador",
    color: "#d99b26",
    capital: { name: "Happy Valley-Goose Bay", lat: 53.30, lon: -60.36 },
    archetype: "CFL Co. Technocrats & 5-Wing Junta",
    zones: [
      { lat: 53.30, lon: -60.36, r: 48 }, // HV-GB / 5-Wing
      { lat: 53.20, lon: -61.50, r: 58 }, // Churchill River / Muskrat
      { lat: 53.53, lon: -64.01, r: 85 }, // Churchill Falls / Smallwood
    ],
  },
  innu: {
    id: "innu",
    name: "The Innu Nation",
    shortName: "Innu Nation",
    color: "#3aa675",
    capital: { name: "Sheshatshiu", lat: 53.52, lon: -60.14 },
    archetype: "Stewards of the Labrador Interior",
    zones: [
      { lat: 53.58, lon: -60.15, r: 30 }, // Sheshatshiu / NWR
      { lat: 55.90, lon: -61.20, r: 46 }, // Natuashish outpost
      { lat: 54.45, lon: -62.40, r: 105 }, // Central-north interior
      { lat: 52.50, lon: -62.70, r: 105 }, // Southern interior / Gull Island skirmish zone
    ],
  },
  nunatsiavut: {
    id: "nunatsiavut",
    name: "Nunatsiavut",
    shortName: "Nunatsiavut",
    color: "#4392cf",
    capital: { name: "Nain", lat: 56.54, lon: -61.69 },
    archetype: "Northern Coastal Confederacy",
    zones: [
      { lat: 54.18, lon: -58.43, r: 48 }, // Rigolet
      { lat: 55.25, lon: -59.70, r: 75 }, // Makkovik / Hopedale
      { lat: 56.60, lon: -61.80, r: 115 }, // Nain
      { lat: 58.65, lon: -64.50, r: 220 }, // Torngats & Eastern Nunavik
    ],
  },
  iron_rail: {
    id: "iron_rail",
    name: "Iron Rail Syndicate",
    shortName: "Iron Rail Syndicate",
    color: "#9e543a",
    capital: { name: "Labrador City", lat: 52.94, lon: -66.91 },
    archetype: "Heavy-Haul Rail & Mining Guild",
    zones: [
      { lat: 52.94, lon: -66.91, r: 85 }, // Lab City / Wabush / Fermont
      { lat: 54.80, lon: -66.82, r: 72 }, // Schefferville
      { lat: 51.60, lon: -66.55, r: 75 }, // Rail corridor
      { lat: 50.25, lon: -66.38, r: 70 }, // Sept-Îles deep port
    ],
  },
  manicouagan: {
    id: "manicouagan",
    name: "Manicouagan Bastion",
    shortName: "Manicouagan",
    color: "#6b73b8",
    capital: { name: "Baie-Comeau", lat: 49.22, lon: -68.15 },
    archetype: "Crater Hydro Fortress",
    zones: [
      { lat: 51.20, lon: -68.70, r: 98 }, // Crater / Manic-5
      { lat: 49.30, lon: -68.25, r: 78 }, // Baie-Comeau / Côte-Nord
    ],
  },
  st_lawrence: {
    id: "st_lawrence",
    name: "St. Lawrence Wardens",
    shortName: "St. Lawrence Wardens",
    color: "#4a647a",
    capital: { name: "Rimouski", lat: 48.45, lon: -68.52 },
    archetype: "Estuary Quarantine Patrol",
    zones: [
      { lat: 48.40, lon: -68.60, r: 72 }, // Rimouski / Rivière-du-Loup
      { lat: 48.35, lon: -70.45, r: 95 }, // Saguenay Fjord / Tadoussac
    ],
  },
  gtfc: {
    id: "gtfc",
    name: "Grenfell Trappers' & Fishermen's Confed.",
    shortName: "Grenfell Confed.",
    color: "#c97a3d",
    capital: { name: "Port Hope Simpson", lat: 52.55, lon: -56.30 },
    archetype: "Strait of Belle Isle Gatekeepers",
    zones: [
      { lat: 52.55, lon: -56.30, r: 85 }, // Charlottetown NL / Port Hope Simpson
      { lat: 53.55, lon: -56.50, r: 65 }, // Cartwright / Black Tickle
      { lat: 51.25, lon: -56.10, r: 78 }, // St. Anthony / Northern Peninsula
      { lat: 50.70, lon: -57.20, r: 34 }, // Port au Choix
    ],
  },
  west_coast: {
    id: "west_coast",
    name: "West Coast Federation",
    shortName: "West Coast Fed.",
    color: "#2b9eb3",
    capital: { name: "Corner Brook", lat: 48.95, lon: -57.95 },
    archetype: "Deer Lake Hydro & Gulf Powerhouse",
    zones: [
      { lat: 49.05, lon: -57.85, r: 70 }, // Corner Brook / Deer Lake
      { lat: 48.55, lon: -58.65, r: 58 }, // Port au Port / Stephenville
      { lat: 47.75, lon: -59.05, r: 55 }, // Port aux Basques
    ],
  },
  gander_junta: {
    id: "gander_junta",
    name: "Gander Airfield Junta",
    shortName: "Gander Junta",
    color: "#7a8552",
    capital: { name: "Gander", lat: 48.95, lon: -54.61 },
    archetype: "Central Runway Garrison",
    zones: [{ lat: 48.95, lon: -54.61, r: 32 }],
  },
  avalon: {
    id: "avalon",
    name: "Avalon-Newfoundland Republic",
    shortName: "Avalon Republic",
    color: "#3c7dd9",
    capital: { name: "St. John's", lat: 47.56, lon: -52.71 },
    archetype: "Government House Civic Remnant",
    zones: [
      { lat: 47.45, lon: -53.15, r: 85 }, // St. John's / Avalon / Southern Shore
      { lat: 48.12, lon: -53.95, r: 38 }, // Clarenville
    ],
  },
  south_coast: {
    id: "south_coast",
    name: "South Coast League & Saint-Pierre",
    shortName: "South Coast League",
    color: "#9a6bc7",
    capital: { name: "Saint-Pierre", lat: 46.78, lon: -56.18 },
    archetype: "Maritime Mercantilists & HF Relays",
    zones: [
      { lat: 47.05, lon: -55.55, r: 62 }, // Saint-Pierre & Burin / Marystown
      { lat: 47.55, lon: -56.05, r: 38 }, // Connaigre Coast
    ],
  },
  cape_breton: {
    id: "cape_breton",
    name: "Cape Breton Coal Syndicate",
    shortName: "Cape Breton Coal",
    color: "#c44545",
    capital: { name: "Sydney", lat: 46.14, lon: -60.19 },
    archetype: "Hand-Mined Coal Workers' Union",
    zones: [
      { lat: 46.20, lon: -60.55, r: 82 }, // Cape Breton Island
    ],
    bounds: { minLat: 45.45, maxLat: 47.15, minLon: -61.60, maxLon: -59.60 },
  },
  pei: {
    id: "pei",
    name: "PEI Agrarian Commonwealth",
    shortName: "PEI Commonwealth",
    color: "#e0b341",
    capital: { name: "Charlottetown", lat: 46.24, lon: -63.13 },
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
    archetype: "Coastal Brotherhood Cooperative",
    zones: [
      { lat: 47.70, lon: -65.10, r: 58 }, // Acadian Peninsula / Bathurst
      { lat: 46.85, lon: -65.10, r: 52 }, // Miramichi / Kent Shore
    ],
  },
  gaspe: {
    id: "gaspe",
    name: "Gaspé Timber Federation",
    shortName: "Gaspé Federation",
    color: "#528c4a",
    capital: { name: "Gaspé", lat: 48.83, lon: -64.48 },
    archetype: "Forestry & Coastal Watch",
    zones: [
      { lat: 48.85, lon: -65.70, r: 108 },
    ],
    bounds: { minLat: 48.00, maxLat: 49.40, minLon: -67.60, maxLon: -64.00 },
  },
  gulf_freeholders: {
    id: "gulf_freeholders",
    name: "Gulf Freeholders",
    shortName: "Gulf Freeholders",
    color: "#d4739a",
    capital: { name: "Cap-aux-Meules", lat: 47.38, lon: -61.85 },
    archetype: "Salt Monopoly & Open Waters",
    zones: [
      { lat: 49.50, lon: -63.00, r: 118 }, // Anticosti Island
      { lat: 47.38, lon: -61.85, r: 42 },  // Magdalen Islands
    ],
    bounds: { minLat: 47.10, maxLat: 50.00, minLon: -64.70, maxLon: -61.20 },
  },
  madawaska: {
    id: "madawaska",
    name: "Madawaska & Aroostook Republic",
    shortName: "Madawaska Rep.",
    color: "#8fa844",
    capital: { name: "Edmundston", lat: 47.37, lon: -68.33 },
    archetype: "Inland Valley Agrarians",
    zones: [{ lat: 47.35, lon: -68.35, r: 72 }],
  },
  saint_john: {
    id: "saint_john",
    name: "Saint John Directorate",
    shortName: "Saint John Dir.",
    color: "#b85d8e",
    capital: { name: "Saint John", lat: 45.27, lon: -66.06 },
    archetype: "Refinery & Fundy Fuel Hegemon",
    zones: [{ lat: 45.25, lon: -66.25, r: 62 }],
  },
};

/**
 * Key 3D landmark structures across the map.
 * Types: 'dam' | 'airbase' | 'city' | 'mine' | 'outport' | 'port' | 'ruin' | 'wind'
 */
export const LANDMARKS = [
  { name: "Churchill Falls Generating Station", type: "dam", lat: 53.53, lon: -64.01, note: "5,428 MW pre-flare giant; CFL Co. fighting to keep partial turbines online." },
  { name: "5-Wing Goose Bay", type: "airbase", lat: 53.32, lon: -60.42, note: "Only full-scale defence airbase in the North Atlantic. HQ of the military junta." },
  { name: "Muskrat Falls / Gull Island", type: "dam", lat: 53.25, lon: -60.77, note: "Contested Lower Churchill corridor between the CLA and Innu scouts." },
  { name: "Labrador West Iron Mines", type: "mine", lat: 52.94, lon: -66.91, note: "Massive iron ore pits & heavy rail depot feeding Sept-Îles." },
  { name: "Sept-Îles Rail Port", type: "port", lat: 50.21, lon: -66.38, note: "Deep-water terminus of the Iron Rail Syndicate." },
  { name: "Manic-5 Crater Dam", type: "dam", lat: 50.65, lon: -68.73, note: "Daniel-Johnson multi-arch dam powering the Manicouagan Bastion." },
  { name: "Nain Coastal Hub", type: "outport", lat: 56.54, lon: -61.69, note: "Cold-hardened capital of Nunatsiavut with off-grid micro-diesels." },
  { name: "Natuashish Outpost", type: "outport", lat: 55.91, lon: -61.18, note: "Strategic northern Innu stronghold bordering Nunatsiavut." },
  { name: "Port Hope Simpson", type: "outport", lat: 52.55, lon: -56.30, note: "GTFC hub guarding timber routes and the Strait of Belle Isle." },
  { name: "Deer Lake Hydro & Corner Brook", type: "dam", lat: 49.17, lon: -57.43, note: "Compact, reliable hydro power fueling the West Coast Federation." },
  { name: "Port au Port Wind Array", type: "wind", lat: 48.55, lon: -58.85, note: "Damaged wind turbines currently under painstaking repair." },
  { name: "Bay d'Espoir Hydro Station", type: "dam", lat: 47.99, lon: -55.79, note: "Dormant 613 MW heart of Newfoundland; key to Central gold mines & Avalon." },
  { name: "Central NL Gold Belt", type: "mine", lat: 48.95, lon: -55.65, note: "Rich gold veins idling in ungoverned territory until power arrives." },
  { name: "Gander International Airfield", type: "airbase", lat: 48.94, lon: -54.57, note: "Runways occupied by a scrappy central Newfoundland military junta." },
  { name: "St. John's Government House", type: "city", lat: 47.56, lon: -52.71, note: "Seat of the Avalon Republic; premier hospitals but severe diesel shortages." },
  { name: "Free Port of Saint-Pierre", type: "port", lat: 46.78, lon: -56.18, note: "Harbour & long-range HF radio dishes listening to Europe across the fog." },
  { name: "Sydney Hand-Dug Coalfields", type: "mine", lat: 46.14, lon: -60.19, note: "Migrant-worked coal seams keeping Atlantic Canada from freezing." },
  { name: "Halifax Exclusion Zone", type: "ruin", lat: 44.65, lon: -63.57, note: "Lawless, gang-ridden ruins holding coveted naval drydocks and salvage." },
  { name: "Charlottetown Granaries", type: "city", lat: 46.24, lon: -63.13, note: "Agrarian export hub strained by continuous mainland migration." },
  { name: "Saint John Refinery & Lepreau", type: "port", lat: 45.27, lon: -66.06, note: "Remaining fuel cracking tanks and guarded CANDU reactor." },
];

// Evaluation order matters where territories border closely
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

/** Determine initial controlling faction ID (or null for ungoverned frontier) */
export function determineStartingOwner(lat, lon) {
  // Keep Halifax explicitly ungoverned
  if (haversineKm(lat, lon, 44.65, -63.57) < 55) return null;

  for (const id of PRIORITY_ORDER) {
    const f = FACTIONS[id];
    if (f.bounds) {
      const b = f.bounds;
      if (lat < b.minLat || lat > b.maxLat || lon < b.minLon || lon > b.maxLon) {
        continue;
      }
    }
    for (const z of f.zones) {
      if (haversineKm(lat, lon, z.lat, z.lon) <= z.r) {
        return id;
      }
    }
  }
  return null;
}

/** Label the geographic sub-region for any tile (including ungoverned zones) */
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
