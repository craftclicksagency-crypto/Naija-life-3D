/**
 * NL-WUSE2-TM: the local metre coordinate system for the Wuse II world.
 *
 * A Transverse Mercator projection on the WGS84 ellipsoid (the datum OpenStreetMap uses),
 * centred on a chosen origin, scale factor 1, false easting and northing 0:
 *
 *     +proj=tmerc +lat_0=<lat> +lon_0=<lon> +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m
 *
 * x = east and y = north, in metres, from the origin. The game world uses x east, z south.
 * Implemented with the Kruger n-series (Karney 2011, sixth order). tools/geo/projection.test.mjs
 * checks it against reference values produced independently with pyproj/PROJ.
 */
const A = 6378137.0;
const F = 1 / 298.257223563;
const N = F / (2 - F);
const N2 = N * N, N3 = N2 * N, N4 = N3 * N, N5 = N4 * N, N6 = N5 * N;
const RECT_A = (A / (1 + N)) * (1 + N2 / 4 + N4 / 64 + N6 / 256);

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

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const SQN = Math.sqrt(N);
const E_CONF = (2 * SQN) / (1 + N);

/** Conformal-latitude step shared by forward and origin handling. */
function xiEta(phi, dLambda) {
  const s = Math.sin(phi);
  const t = Math.sinh(Math.atanh(s) - E_CONF * Math.atanh(E_CONF * s));
  const xiP = Math.atan2(t, Math.cos(dLambda));
  const etaP = Math.atanh(Math.sin(dLambda) / Math.sqrt(1 + t * t));
  let xi = xiP, eta = etaP;
  for (let j = 1; j <= 6; j++) {
    xi += ALPHA[j - 1] * Math.sin(2 * j * xiP) * Math.cosh(2 * j * etaP);
    eta += ALPHA[j - 1] * Math.cos(2 * j * xiP) * Math.sinh(2 * j * etaP);
  }
  return { xi, eta };
}

/** @param {{lat:number, lon:number}} origin degrees (WGS84) */
export function makeProjection(origin) {
  const lambda0 = rad(origin.lon);
  const xi0 = xiEta(rad(origin.lat), 0).xi;
  return {
    name: 'NL-WUSE2-TM',
    origin: { ...origin },
    proj4: `+proj=tmerc +lat_0=${origin.lat} +lon_0=${origin.lon} +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m`,
    /** degrees -> local metres {x: east, y: north} */
    forward(lat, lon) {
      const { xi, eta } = xiEta(rad(lat), rad(lon) - lambda0);
      return { x: RECT_A * eta, y: RECT_A * (xi - xi0) };
    },
    /** local metres -> degrees {lat, lon} */
    inverse(x, y) {
      const xi = y / RECT_A + xi0;
      const eta = x / RECT_A;
      let xiP = xi, etaP = eta;
      for (let j = 1; j <= 6; j++) {
        xiP -= BETA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
        etaP -= BETA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
      }
      const chi = Math.asin(Math.sin(xiP) / Math.cosh(etaP));
      let phi = chi;
      for (let j = 1; j <= 6; j++) phi += DELTA[j - 1] * Math.sin(2 * j * chi);
      const lambda = lambda0 + Math.atan2(Math.sinh(etaP), Math.cos(xiP));
      return { lat: deg(phi), lon: deg(lambda) };
    },
  };
}

/** Great-circle distance in metres (haversine); good to well under 1 m at street scale. */
export function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371008.8;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
