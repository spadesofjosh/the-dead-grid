// Geographic bounds & Web Mercator tile configuration
// Covers Labrador, Newfoundland, Gaspé, Eastern Quebec, Maritimes, Gulf of St. Lawrence & New England border

export const MAP_CONFIG = {
  // Base DEM zoom level: 4x6 tiles (1024 x 1536 px)
  // Lon: -73.125°W to -50.625°W | Lat: ~61.61°N down to ~40.98°N
  demZoom: 6,
  satZoom: 7, // 8x12 tiles (2048 x 3072 px) for crisp zoom-in detail
  tileXMin: 19,
  tileXMax: 22, // inclusive -> 4 tiles wide at Z6
  tileYMin: 18,
  tileYMax: 23, // inclusive -> 6 tiles tall at Z6

  // 3D world plane dimensions (proportional to 4:6 tile grid)
  worldWidth: 400,
  worldHeight: 600,

  // 3D terrain mesh resolution & height exaggeration
  meshSegX: 256,
  meshSegY: 384,
  elevationScale: 0.011, // Meters to 3D world height (makes Torngats & Long Range pop)
  coastStepHeight: 0.45, // Subtle step so shorelines stand out clearly

  // Hex tile radius in world units (~42 km across -> ~900-1000 land tiles)
  hexRadius: 6.0,

  // Tile servers (Free, Keyless, CORS-enabled)
  demUrl: (z, x, y) =>
    `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`,
  satUrl: (z, x, y) =>
    `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
};

export const TILES_X = MAP_CONFIG.tileXMax - MAP_CONFIG.tileXMin + 1;
export const TILES_Y = MAP_CONFIG.tileYMax - MAP_CONFIG.tileYMin + 1;

/** Convert geographic (lat, lon) to normalized [0..1] map UV (u=West->East, v=North->South) */
export function latLonToUV(lat, lon) {
  const n = Math.pow(2, MAP_CONFIG.demZoom);
  const tx = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const ty =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  return {
    u: (tx - MAP_CONFIG.tileXMin) / TILES_X,
    v: (ty - MAP_CONFIG.tileYMin) / TILES_Y,
  };
}

/** Convert normalized [0..1] map UV to geographic (lat, lon) */
export function uvToLatLon(u, v) {
  const n = Math.pow(2, MAP_CONFIG.demZoom);
  const tx = MAP_CONFIG.tileXMin + u * TILES_X;
  const ty = MAP_CONFIG.tileYMin + v * TILES_Y;

  const lon = (tx / n) * 360 - 180;
  const mercN = Math.PI * (1 - (2 * ty) / n);
  const lat = (Math.atan(Math.sinh(mercN)) * 180) / Math.PI;
  return { lat, lon };
}

/** Convert (lat, lon) to 3D world coordinates (x, z) on the terrain plane */
export function latLonToWorld(lat, lon) {
  const { u, v } = latLonToUV(lat, lon);
  return {
    x: (u - 0.5) * MAP_CONFIG.worldWidth,
    z: (v - 0.5) * MAP_CONFIG.worldHeight,
  };
}

/** Convert 3D world coordinates (x, z) back to (lat, lon) */
export function worldToLatLon(wx, wz) {
  const u = wx / MAP_CONFIG.worldWidth + 0.5;
  const v = wz / MAP_CONFIG.worldHeight + 0.5;
  return uvToLatLon(u, v);
}

/** Great-circle distance in km */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Convert day of year (1-365) to readable date like "Nov 14" */
export function dayOfYearToDateStr(day) {
  const d = ((Math.round(day) - 1) % 365 + 365) % 365;
  const date = new Date(2042, 0, 1 + d);
  return date.toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}
