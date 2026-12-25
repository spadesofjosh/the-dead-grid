import { MAP_CONFIG, worldToLatLon, latLonToWorld, haversineKm } from "./config.js";
import { SECTOR_OWNER_OVERRIDES, determineStartingOwner, classifyRegionName } from "./factions.js";
import { TOWNS } from "./towns.js";

const SQRT3 = Math.sqrt(3);

export const HEX_DIRS = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

function seededNoise(q, r, salt = 0) {
  const n = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

// Specific real-world mineral, hydro, salvage & agricultural zones
const RESOURCE_ZONES = {
  iron: [
    { lat: 52.94, lon: -66.91, r: 44, peak: 98 }, // Labrador City / Wabush / Fermont / Bloom Lake
    { lat: 52.35, lon: -67.35, r: 30, peak: 82 }, // Fire Lake / Mont-Wright corridor
    { lat: 54.80, lon: -66.82, r: 45, peak: 94 }, // Schefferville / Knob Lake iron trough
    { lat: 53.90, lon: -66.85, r: 34, peak: 72 }, // Mid-Trough corridor
    { lat: 47.63, lon: -52.95, r: 18, peak: 42 }, // Historic Bell Island iron beds
  ],
  gold: [
    { lat: 48.37, lon: -57.15, r: 30, peak: 94 }, // Valentine Lake Gold Belt (NL)
    { lat: 48.96, lon: -55.12, r: 34, peak: 92 }, // Appleton / Queensway Belt (Central NL)
    { lat: 49.94, lon: -56.18, r: 26, peak: 84 }, // Baie Verte / Ming Mine Belt
    { lat: 45.05, lon: -62.25, r: 28, peak: 72 }, // Moose River / Goldboro Belt (NS)
  ],
  coal: [
    { lat: 46.16, lon: -60.06, r: 38, peak: 98 }, // Sydney / Glace Bay / Donkin Basin
    { lat: 46.23, lon: -61.30, r: 22, peak: 70 }, // Inverness / Port Hood
    { lat: 45.57, lon: -62.66, r: 24, peak: 76 }, // Pictou / Stellarton Basin
    { lat: 46.08, lon: -66.07, r: 24, peak: 64 }, // Minto Coalfield (NB)
  ],
  hydro: [
    { lat: 53.53, lon: -64.01, r: 48, peak: 100 }, // Churchill Falls
    { lat: 53.25, lon: -61.10, r: 42, peak: 96 },  // Muskrat Falls / Gull Island
    { lat: 50.65, lon: -68.73, r: 58, peak: 98 },  // Manicouagan / Manic-5
    { lat: 49.45, lon: -68.40, r: 36, peak: 86 },  // Outardes / Lower Manic
    { lat: 50.90, lon: -63.50, r: 38, peak: 84 },  // Romaine Hydro Complex
    { lat: 47.99, lon: -55.79, r: 34, peak: 94 },  // Bay d'Espoir
    { lat: 49.17, lon: -57.43, r: 30, peak: 88 },  // Deer Lake / Grand Lake
    { lat: 48.93, lon: -55.66, r: 26, peak: 74 },  // Exploits River
    { lat: 47.05, lon: -67.74, r: 28, peak: 74 },  // Grand Falls (NB)
    { lat: 45.96, lon: -66.86, r: 26, peak: 72 },  // Mactaquac
  ],
  copper: [
    { lat: 44.65, lon: -63.57, r: 42, peak: 98 }, // Halifax Exclusion Zone salvage
    { lat: 47.56, lon: -52.71, r: 36, peak: 92 }, // St. John's Metro salvage
    { lat: 45.27, lon: -66.06, r: 32, peak: 86 }, // Saint John industrial yards
    { lat: 46.09, lon: -64.78, r: 28, peak: 80 }, // Moncton rail & industrial yards
    { lat: 50.21, lon: -66.38, r: 28, peak: 82 }, // Sept-Îles port & smelter
    { lat: 48.42, lon: -71.06, r: 34, peak: 84 }, // Saguenay industrial salvage
    { lat: 48.96, lon: -65.50, r: 26, peak: 88 }, // Murdochville (Gaspé Copper)
    { lat: 47.48, lon: -65.89, r: 26, peak: 82 }, // Bathurst / Brunswick Mine
  ],
  arable: [
    { lat: 46.38, lon: -63.20, r: 72, peak: 96 }, // Prince Edward Island
    { lat: 45.05, lon: -64.65, r: 42, peak: 92 }, // Annapolis Valley (NS)
    { lat: 46.85, lon: -67.85, r: 54, peak: 88 }, // Aroostook / Upper Saint John Valley
    { lat: 49.08, lon: -57.62, r: 28, peak: 78 }, // Humber Valley (NL)
    { lat: 47.65, lon: -69.65, r: 40, peak: 80 }, // Bas-Saint-Laurent shore
  ],
};

function sampleZonePeak(lat, lon, zones) {
  let best = 0;
  for (const z of zones) {
    const d = haversineKm(lat, lon, z.lat, z.lon);
    if (d <= z.r) {
      const falloff = 1 - (d / z.r) * 0.35;
      best = Math.max(best, Math.round(z.peak * falloff));
    }
  }
  return best;
}

export class HexGrid {
  constructor() {
    this.radius = MAP_CONFIG.hexRadius;
    this.tiles = [];
    this.tileMap = new Map();
    this.sectorMap = new Map(); // sectorNum -> tile
    this.powerLinks = [];       // Active transmission corridors
  }

  axialToWorld(q, r) {
    return {
      x: this.radius * SQRT3 * (q + r / 2),
      z: this.radius * 1.5 * r,
    };
  }

  worldToAxial(wx, wz) {
    const qf = ((SQRT3 / 3) * wx - (1 / 3) * wz) / this.radius;
    const rf = ((2 / 3) * wz) / this.radius;
    return this.cubeRound(qf, rf, -qf - rf);
  }

  cubeRound(x, y, z) {
    let rx = Math.round(x);
    let ry = Math.round(y);
    let rz = Math.round(z);
    const dx = Math.abs(rx - x);
    const dy = Math.abs(ry - y);
    const dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    return { q: rx, r: ry };
  }

  getTileAtWorld(wx, wz) {
    const { q, r } = this.worldToAxial(wx, wz);
    return this.tileMap.get(`${q},${r}`) || null;
  }

  getNeighbors(tile) {
    return HEX_DIRS.map((d) => this.tileMap.get(`${tile.q + d.q},${tile.r + d.r}`) || null);
  }

  buildFromDEM(sampleElev) {
    this.tiles = [];
    this.tileMap.clear();
    this.sectorMap.clear();
    this.powerLinks = [];

    const halfW = MAP_CONFIG.worldWidth / 2;
    const halfH = MAP_CONFIG.worldHeight / 2;
    const rMax = Math.ceil(halfH / (1.5 * this.radius)) + 2;
    const qRange = Math.ceil(halfW / (SQRT3 * this.radius)) + 4;

    let idCounter = 1;

    for (let r = -rMax; r <= rMax; r++) {
      const qOffset = -Math.floor(r / 2);
      for (let q = qOffset - qRange; q <= qOffset + qRange; q++) {
        const { x, z } = this.axialToWorld(q, r);
        if (Math.abs(x) > halfW - 4 || Math.abs(z) > halfH - 4) continue;

        let landHits = 0;
        let elevSum = 0;
        const centerElev = sampleElev(x, z);
        if (centerElev > 0.8) {
          landHits++;
          elevSum += centerElev;
        }
        for (let i = 0; i < 6; i++) {
          const ang = (Math.PI / 3) * i;
          const sx = x + Math.cos(ang) * this.radius * 0.55;
          const sz = z + Math.sin(ang) * this.radius * 0.55;
          const e = sampleElev(sx, sz);
          if (e > 0.8) {
            landHits++;
            elevSum += e;
          }
        }

        if (landHits < 2) continue;

        const avgElev = elevSum / landHits;
        const isCoastal = landHits < 7;
        const { lat, lon } = worldToLatLon(x, z);
        const isOuterFog = lon < -70.6 || lat < 43.2 || (lat > 59.8 && lon < -66.5);

        const region = classifyRegionName(lat, lon);
        const tileId = idCounter++;
        const sectorNum = idCounter; // Exact match to displayed "Sector N"

        let owner = isOuterFog ? null : determineStartingOwner(lat, lon);
        if (!isOuterFog && SECTOR_OWNER_OVERRIDES[sectorNum]) {
          owner = SECTOR_OWNER_OVERRIDES[sectorNum];
        }

        const coastalMod = isCoastal ? 12 : 0;
        const latFactor = Math.max(0, Math.min(1, (lat - 43.5) / 16.5));
        const elevPenalty = Math.min(25, avgElev / 35);
        const winterStartDay = Math.round(355 - latFactor * 72 - elevPenalty + coastalMod);
        const winterEndDay = Math.round(80 + latFactor * 88 + elevPenalty - coastalMod * 0.6);

        const terrain = this.classifyTerrain(lat, lon, avgElev, isCoastal, region);
        const resources = this.generateResources(q, r, lat, lon, avgElev, isCoastal, terrain);
        const population = this.estimateRuralPopulation(q, r, lat, owner, terrain, region, isCoastal, isOuterFog);

        const tile = {
          id: tileId,
          sectorNum,
          q,
          r,
          x,
          z,
          lat,
          lon,
          isOuterFog,
          static: {
            name: `${region.split(" ")[0]} Sector ${sectorNum}`,
            region,
            terrain,
            elevation: Math.round(avgElev),
            isCoastal,
            winterStartDay,
            winterEndDay,
            winterDays: 365 - winterStartDay + winterEndDay,
            town: null,
            settlements: [],
            landmark: null,
          },
          dynamic: {
            owner,
            population,
            powerMW: 0,
            powerDemandMW: +(population / 650).toFixed(1),
            gridConnected: false,
            resources,
          },
        };

        this.tiles.push(tile);
        this.tileMap.set(`${q},${r}`, tile);
        this.sectorMap.set(sectorNum, tile);
      }
    }

    // Bind towns & landmarks (supports exact `bindSector` such as Gull Island -> Sector 540)
    const sortedTowns = [...TOWNS].sort((a, b) => a.tier - b.tier);
    const townToTile = new Map();

    for (const town of sortedTowns) {
      let best = null;

      if (town.bindSector && this.sectorMap.has(town.bindSector)) {
        best = this.sectorMap.get(town.bindSector);
        // Sync town coordinates directly to the exact bound sector center
        town.lat = best.lat;
        town.lon = best.lon;
      } else {
        const pos = latLonToWorld(town.lat, town.lon);
        let bestDist = Infinity;
        for (const t of this.tiles) {
          const d = Math.hypot(t.x - pos.x, t.z - pos.z);
          if (d < bestDist) {
            bestDist = d;
            best = t;
          }
        }
        if (bestDist > this.radius * 3.8) best = null;
      }

      if (!best) continue;

      townToTile.set(town.name, best);
      best.static.settlements.push(town);

      if (!best.static.town) {
        best.static.town = town;
        best.static.name = town.name;
      }

      if (town.landmarkType && !best.static.landmark) {
        best.static.landmark = {
          name: town.name,
          type: town.landmarkType,
          note: town.note || `${town.name} regional facility.`,
        };
      }

      // Apply town-level polity ownership unless locked by explicit sector override
      if (town.forceOwner && !best.isOuterFog && !SECTOR_OWNER_OVERRIDES[best.sectorNum]) {
        best.dynamic.owner = town.forceOwner;
      }

      if (!best.isOuterFog) {
        best.dynamic.population += town.pop || 250;
        best.dynamic.powerDemandMW = +(best.dynamic.population / 520).toFixed(1);

        if (town.landmarkType === "dam") {
          best.dynamic.resources.hydro = Math.max(best.dynamic.resources.hydro, 96);
          if (town.name.includes("Bay d'Espoir") || town.name.includes("Gull Island")) {
            best.dynamic.powerMW = 0; // Dormant / unbuilt mega-project
          } else if (town.name.includes("Deer Lake")) {
            best.dynamic.powerMW = 45;
            best.dynamic.gridConnected = true;
          } else if (town.name.includes("Muskrat")) {
            best.dynamic.powerMW = 18;
          } else {
            best.dynamic.powerMW = 72;
          }
        } else if (town.landmarkType === "airbase") {
          best.dynamic.powerMW = Math.max(best.dynamic.powerMW, 14);
        } else if (town.landmarkType === "wind") {
          best.dynamic.powerMW = Math.max(best.dynamic.powerMW, 8);
        }
      }
    }

    // Wire starting live transmission corridors (Deer Lake -> Corner Brook)
    const deerLakeTile = townToTile.get("Deer Lake");
    const cornerBrookTile = townToTile.get("Corner Brook");
    if (deerLakeTile && cornerBrookTile) {
      deerLakeTile.dynamic.powerMW = 25;   // Retains 25 MW locally
      cornerBrookTile.dynamic.powerMW = 20; // Receives 20 MW over the Deer Lake line
      deerLakeTile.dynamic.gridConnected = true;
      cornerBrookTile.dynamic.gridConnected = true;

      this.powerLinks.push({
        id: "deer_lake_corner_brook",
        name: "Deer Lake – Corner Brook 69kV Corridor",
        fromTile: deerLakeTile,
        toTile: cornerBrookTile,
        transferMW: 20,
        active: true,
      });
    }

    return this.tiles;
  }

  classifyTerrain(lat, lon, elev, isCoastal, region) {
    if (region === "Halifax Exclusion Zone") return "Urban Ruins";
    if (lat > 56.0 || elev > 620) return "Subarctic Tundra";
    if (elev > 340) return "Highlands & Barrens";
    if (sampleZonePeak(lat, lon, RESOURCE_ZONES.arable) >= 75) return "Fertile Farmland";
    if (isCoastal && lat < 52.5 && lon > -60.0) return "Rocky Outport Coast";
    if (lat > 50.5) return "Boreal Taiga";
    return "Mixed Forest";
  }

  generateResources(q, r, lat, lon, elev, isCoastal, terrain) {
    const n1 = seededNoise(q, r, 1);
    const n2 = seededNoise(q, r, 2);
    const n3 = seededNoise(q, r, 3);

    const iron = sampleZonePeak(lat, lon, RESOURCE_ZONES.iron);
    const gold = sampleZonePeak(lat, lon, RESOURCE_ZONES.gold);
    const coal = sampleZonePeak(lat, lon, RESOURCE_ZONES.coal);
    const hydroZone = sampleZonePeak(lat, lon, RESOURCE_ZONES.hydro);
    const copperZone = sampleZonePeak(lat, lon, RESOURCE_ZONES.copper);
    const arableZone = sampleZonePeak(lat, lon, RESOURCE_ZONES.arable);

    return {
      timber:
        terrain.includes("Forest") || terrain.includes("Taiga")
          ? Math.round(45 + n1 * 50)
          : Math.round(5 + n1 * 18),
      arable:
        arableZone > 0
          ? arableZone
          : lat < 49.0 && elev < 200
          ? Math.round(18 + n2 * 28)
          : Math.round(n2 * 10),
      fish: isCoastal ? Math.round(45 + n3 * 55) : 0,
      hydro: hydroZone > 0 ? hydroZone : Math.round(n1 * 28),
      copper: copperZone > 0 ? copperZone : Math.round(4 + n2 * 22),
      coal,
      iron,
      gold,
    };
  }

  estimateRuralPopulation(q, r, lat, owner, terrain, region, isCoastal, isOuterFog) {
    if (isOuterFog) return 0;
    const rand = seededNoise(q, r, 9);

    // Far northern Labrador & Nunavik wilderness starts empty outside actual communities
    if (lat > 54.6) return 0;
    if (lat > 53.6) {
      if (!isCoastal) return rand > 0.85 ? Math.round(4 + rand * 8) : 0;
      return rand > 0.55 ? Math.round(6 + rand * 14) : 0;
    }

    let base = isCoastal ? 45 + rand * 110 : 10 + rand * 40;
    if (region === "Avalon & Eastern NL") base *= 2.2;
    else if (region === "Prince Edward Island") base *= 2.0;
    else if (terrain === "Subarctic Tundra") base = 0;
    if (!owner && region !== "Halifax Exclusion Zone") base *= 0.65;
    return Math.round(base);
  }
}
