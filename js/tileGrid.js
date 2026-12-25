import { MAP_CONFIG, worldToLatLon, latLonToWorld, haversineKm } from "./config.js";
import { LANDMARKS, determineStartingOwner, classifyRegionName } from "./factions.js";

const SQRT3 = Math.sqrt(3);

// Pointy-top hex neighbor offsets aligned with edges 0..5 (E, SE, SW, W, NW, NE)
export const HEX_DIRS = [
  { q: 1, r: 0 },   // Edge 0 -> 1 (East)
  { q: 0, r: 1 },   // Edge 1 -> 2 (Southeast)
  { q: -1, r: 1 },  // Edge 2 -> 3 (Southwest)
  { q: -1, r: 0 },  // Edge 3 -> 4 (West)
  { q: 0, r: -1 },  // Edge 4 -> 5 (Northwest)
  { q: 1, r: -1 },  // Edge 5 -> 0 (Northeast)
];

function seededNoise(q, r, salt = 0) {
  const n = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

export class HexGrid {
  constructor() {
    this.radius = MAP_CONFIG.hexRadius;
    this.tiles = [];
    this.tileMap = new Map(); // key `${q},${r}` -> tile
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

  /**
   * Build all land hex tiles by sampling the real elevation heightmap.
   * sampleElev(wx, wz) returns elevation in meters (<= 0 is ocean).
   */
  buildFromDEM(sampleElev) {
    this.tiles = [];
    this.tileMap.clear();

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

        // Sample center + 6 inner points to detect land & coastal boundaries accurately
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

        // Keep hex if at least 2 sample points are real land (captures islands like PEI & Magdalens!)
        if (landHits < 2) continue;

        const avgElev = elevSum / landHits;
        const isCoastal = landHits < 7;
        const { lat, lon } = worldToLatLon(x, z);

        // Determine if tile lies in the deep outer Fog of War edge
        const isOuterFog = lon < -70.6 || lat < 43.2 || (lat > 59.8 && lon < -66.5);

        const region = classifyRegionName(lat, lon);
        const owner = isOuterFog ? null : determineStartingOwner(lat, lon);

        // Static climate calculation (realistic freeze-up / thaw dates by latitude, elevation & coast)
        const coastalMod = isCoastal ? 12 : 0;
        const latFactor = Math.max(0, Math.min(1, (lat - 43.5) / 16.5));
        const elevPenalty = Math.min(25, avgElev / 35);
        // Freeze-up: roughly Oct 10 (day 283) in far north to Dec 28 (day 362) in south
        const winterStartDay = Math.round(355 - latFactor * 72 - elevPenalty + coastalMod);
        // Spring thaw: roughly Mar 20 (day 79) in south to Jun 18 (day 169) in far north
        const winterEndDay = Math.round(80 + latFactor * 88 + elevPenalty - coastalMod * 0.6);

        const terrain = this.classifyTerrain(lat, lon, avgElev, isCoastal, region);
        const resources = this.generateResources(q, r, lat, lon, avgElev, isCoastal, terrain, region);
        const population = this.estimatePopulation(q, r, owner, terrain, region, isCoastal, isOuterFog);

        const tile = {
          id: idCounter++,
          q,
          r,
          x,
          z,
          lat,
          lon,
          isOuterFog,
          // Static properties
          static: {
            name: `${region.split(" ")[0]} Sector ${idCounter}`,
            region,
            terrain,
            elevation: Math.round(avgElev),
            isCoastal,
            winterStartDay,
            winterEndDay,
            winterDays: (365 - winterStartDay) + winterEndDay,
            landmark: null,
          },
          // Dynamic simulation properties
          dynamic: {
            owner,
            population,
            powerMW: 0,
            powerDemandMW: +(population / 650).toFixed(1),
            resources,
          },
        };

        this.tiles.push(tile);
        this.tileMap.set(`${q},${r}`, tile);
      }
    }

    // Bind real-world landmarks to their nearest land tile
    for (const lm of LANDMARKS) {
      const pos = latLonToWorld(lm.lat, lm.lon);
      let best = null;
      let bestDist = Infinity;
      for (const t of this.tiles) {
        const d = Math.hypot(t.x - pos.x, t.z - pos.z);
        if (d < bestDist) {
          bestDist = d;
          best = t;
        }
      }
      if (best && bestDist < this.radius * 3.5) {
        best.static.landmark = lm;
        best.static.name = lm.name;
        // Boost dynamic stats for key sites
        if (lm.type === "dam") {
          best.dynamic.resources.hydro = 100;
          best.dynamic.powerMW = lm.name.includes("Bay d'Espoir") ? 0 : lm.name.includes("Deer Lake") ? 45 : 65;
        } else if (lm.type === "city") {
          best.dynamic.population += 2400;
          best.dynamic.powerDemandMW = +(best.dynamic.population / 420).toFixed(1);
        } else if (lm.type === "mine") {
          best.dynamic.population += 650;
          if (lm.name.includes("Coal")) best.dynamic.resources.coal = 95;
          if (lm.name.includes("Iron")) best.dynamic.resources.iron = 98;
          if (lm.name.includes("Gold")) best.dynamic.resources.gold = 92;
        } else if (lm.type === "airbase") {
          best.dynamic.population += 800;
          best.dynamic.powerMW = 12;
        } else if (lm.type === "ruin") {
          best.dynamic.population = 1400;
          best.dynamic.resources.copper = 96;
        }
      }
    }

    return this.tiles;
  }

  classifyTerrain(lat, lon, elev, isCoastal, region) {
    if (region === "Halifax Exclusion Zone") return "Urban Ruins";
    if (lat > 56.0 || elev > 620) return "Subarctic Tundra";
    if (elev > 340) return "Highlands & Barrens";
    if (region === "Prince Edward Island" || (lat < 47.6 && lon < -67.2 && elev < 240)) return "Fertile Farmland";
    if (isCoastal && lat < 52.5 && lon > -60.0) return "Rocky Outport Coast";
    if (lat > 50.5) return "Boreal Taiga";
    return "Mixed Forest";
  }

  generateResources(q, r, lat, lon, elev, isCoastal, terrain, region) {
    const n1 = seededNoise(q, r, 1);
    const n2 = seededNoise(q, r, 2);
    const n3 = seededNoise(q, r, 3);

    return {
      timber: terrain.includes("Forest") || terrain.includes("Taiga") ? Math.round(45 + n1 * 55) : Math.round(5 + n1 * 20),
      arable: terrain === "Fertile Farmland" ? Math.round(75 + n2 * 25) : lat < 49.5 && elev < 200 ? Math.round(20 + n2 * 35) : Math.round(n2 * 10),
      fish: isCoastal ? Math.round(45 + n3 * 55) : 0,
      hydro: elev > 180 && lat > 47.5 ? Math.round(20 + n1 * 60) : Math.round(n1 * 18),
      copper: region.includes("Halifax") || region.includes("Avalon") ? Math.round(40 + n2 * 50) : Math.round(5 + n2 * 28),
      coal: region === "Cape Breton Island" ? Math.round(65 + n3 * 35) : 0,
      iron: region === "Labrador Trough & Shield" ? Math.round(60 + n1 * 40) : 0,
      gold: region === "Central Newfoundland Frontier" && n3 > 0.55 ? Math.round(45 + n2 * 50) : 0,
    };
  }

  estimatePopulation(q, r, owner, terrain, region, isCoastal, isOuterFog) {
    if (isOuterFog) return 0;
    const rand = seededNoise(q, r, 9);
    let base = isCoastal ? 90 + rand * 220 : 18 + rand * 75;
    if (region === "Avalon & Eastern NL") base *= 3.8;
    else if (region === "Prince Edward Island") base *= 3.2;
    else if (region === "Cape Breton Island") base *= 2.4;
    else if (region === "Halifax Exclusion Zone") base *= 2.6;
    else if (terrain === "Subarctic Tundra") base *= 0.25;
    if (!owner && region !== "Halifax Exclusion Zone") base *= 0.65;
    return Math.round(base);
  }
}
