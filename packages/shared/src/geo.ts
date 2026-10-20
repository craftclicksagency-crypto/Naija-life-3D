/**
 * Geographic coordinates ↔ game world coordinates.
 *
 * Source data is WGS 84 latitude/longitude (EPSG:4326). Each city has one local transverse
 * Mercator grid centred on it, so distances are true to millimetres across the district. The
 * same constants are used by the client, the server and the data pipeline (tools/geo).
 *
 * Three.js world axes (as in docs/backend-handoff.md): x = metres east of the grid origin,
 * y = metres up (elevation minus the grid's reference elevation), z = metres SOUTH (north = −z).
 *
 * The projection is the Krüger series to 6th order (Karney 2011), accurate to well under a
 * millimetre within thousands of kilometres of the central meridian. Verified against proj4
 * in tests/geo/geo.test.ts.
 */

export interface LatLon {
  lat: number;
  lon: number;
}

export interface TransverseMercatorGrid {
  /** Stable name used in data manifests. */
  name: string;
  /** Origin latitude/longitude (degrees, WGS 84). */
  lat0: number;
  lon0: number;
  /** Scale factor on the central meridian. */
  k0: number;
  /** The equivalent PROJ definition, for GIS tools. */
  proj4: string;
  /** Elevation (metres, EGM2008 as in Copernicus DEM) that maps to world y = 0. Set from the DEM. */
  referenceElevation: number;
}

/**
 * NL-WUSE2-TM: Naija Life local grid for Wuse II, Abuja (provisionally approved 2026-10-17).
 * Origin at the rounded centroid of OpenStreetMap relation 12200353.
 */
export const NL_WUSE2_TM: TransverseMercatorGrid = {
  name: 'NL-WUSE2-TM',
  lat0: 9.072,
  lon0: 7.484,
  k0: 1,
  proj4: '+proj=tmerc +lat_0=9.0720 +lon_0=7.4840 +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs',
  referenceElevation: 0,
};

// WGS 84 ellipsoid and Krüger series coefficients.
const A_AXIS = 6378137;
const FLAT = 1 / 298.257223563;
const N = FLAT / (2 - FLAT);
const N2 = N * N, N3 = N2 * N, N4 = N3 * N, N5 = N4 * N, N6 = N5 * N;
const RECT = (A_AXIS / (1 + N)) * (1 + N2 / 4 + N4 / 64 + N6 / 256);
const ALPHA = [
  N / 2 - (2 * N2) / 3 + (5 * N3) / 16 + (41 * N4) / 180 - (127 * N5) / 288 + (7891 * N6) / 37800,
  (13 * N2) / 48 - (3 * N3) / 5 + (557 * N4) / 1440 + (281 * N5) / 630 - (1983433 * N6) / 1935360,
  (61 * N3) / 240 - (103 * N4) / 140 + (15061 * N5) / 26880 + (167603 * N6) / 181440,
  (49561 * N4) / 161280 - (179 * N5) / 168 + (6601661 * N6) / 7257600,
  (34729 * N5) / 80640 - (3418889 * N6) / 1995840,
  (212378941 * N6) / 319334400,
];
const BETA = [
  N / 2 - (2 * N2) / 3 + (37 * N3) / 96 - N4 / 360 - (81 * N5) / 512 + (96199 * N6) / 604800,
  N2 / 48 + N3 / 15 - (437 * N4) / 1440 + (46 * N5) / 105 - (1118711 * N6) / 3870720,
  (17 * N3) / 480 - (37 * N4) / 840 - (209 * N5) / 4480 + (5569 * N6) / 90720,
  (4397 * N4) / 161280 - (11 * N5) / 504 - (830251 * N6) / 7257600,
  (4583 * N5) / 161280 - (108847 * N6) / 3991680,
  (20648693 * N6) / 638668800,
];
const DELTA = [
  2 * N - (2 * N2) / 3 - 2 * N3 + (116 * N4) / 45 + (26 * N5) / 45 - (2854 * N6) / 675,
  (7 * N2) / 3 - (8 * N3) / 5 - (227 * N4) / 45 + (2704 * N5) / 315 + (2323 * N6) / 945,
  (56 * N3) / 15 - (136 * N4) / 35 - (1262 * N5) / 105 + (73814 * N6) / 2835,
  (4279 * N4) / 630 - (332 * N5) / 35 - (399572 * N6) / 14175,
  (4174 * N5) / 315 - (144838 * N6) / 6237,
  (601676 * N6) / 22275,
];
const DEG = Math.PI / 180;
const E2 = (2 * Math.sqrt(N)) / (1 + N); // first eccentricity

/** Conformal latitude χ for geodetic latitude φ (radians). */
function conformal(phi: number): number {
  const s = Math.sin(phi);
  return Math.atan(Math.sinh(Math.atanh(s) - E2 * Math.atanh(E2 * s)));
}

/** Meridian distance term for the grid origin (metres, unscaled). */
function originNorthing(grid: TransverseMercatorGrid): number {
  const chi = conformal(grid.lat0 * DEG);
  let m = chi;
  for (let j = 1; j <= 6; j++) m += ALPHA[j - 1] * Math.sin(2 * j * chi);
  return RECT * m;
}

/** Latitude/longitude (degrees) → grid easting/northing (metres). */
export function geoToGrid(p: LatLon, grid: TransverseMercatorGrid = NL_WUSE2_TM): { e: number; n: number } {
  const phi = p.lat * DEG;
  const dl = (p.lon - grid.lon0) * DEG;
  const t = Math.tan(conformal(phi));
  const xi1 = Math.atan2(t, Math.cos(dl));
  const eta1 = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let xi = xi1, eta = eta1;
  for (let j = 1; j <= 6; j++) {
    xi += ALPHA[j - 1] * Math.sin(2 * j * xi1) * Math.cosh(2 * j * eta1);
    eta += ALPHA[j - 1] * Math.cos(2 * j * xi1) * Math.sinh(2 * j * eta1);
  }
  return { e: grid.k0 * RECT * eta, n: grid.k0 * (RECT * xi - originNorthing(grid)) };
}

/** Grid easting/northing (metres) → latitude/longitude (degrees). */
export function gridToGeo(e: number, n: number, grid: TransverseMercatorGrid = NL_WUSE2_TM): LatLon {
  const xi = (n / grid.k0 + originNorthing(grid)) / RECT;
  const eta = e / grid.k0 / RECT;
  let xi1 = xi, eta1 = eta;
  for (let j = 1; j <= 6; j++) {
    xi1 -= BETA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    eta1 -= BETA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  const chi = Math.asin(Math.sin(xi1) / Math.cosh(eta1));
  let phi = chi;
  for (let j = 1; j <= 6; j++) phi += DELTA[j - 1] * Math.sin(2 * j * chi);
  const lon = grid.lon0 + Math.atan2(Math.sinh(eta1), Math.cos(xi1)) / DEG;
  return { lat: phi / DEG, lon };
}

/** Latitude/longitude (+ elevation in metres) → three.js world coordinates. */
export function geoToWorld(p: LatLon, elevation = 0, grid: TransverseMercatorGrid = NL_WUSE2_TM): { x: number; y: number; z: number } {
  const { e, n } = geoToGrid(p, grid);
  return { x: e, y: elevation - grid.referenceElevation, z: -n };
}

/** three.js world x/z → latitude/longitude. */
export function worldToGeo(x: number, z: number, grid: TransverseMercatorGrid = NL_WUSE2_TM): LatLon {
  return gridToGeo(x, -z, grid);
}

/** Verification status of every generated world object (see docs/geo). */
export type GeoVerification = 'verified' | 'approximate' | 'fictional';
