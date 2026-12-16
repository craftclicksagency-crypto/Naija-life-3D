import * as THREE from 'three';

/**
 * Wuse 2 Street Life — layout measured from docs/reference/wuse2_street_life.webp.
 *
 * Street frame: `s` = metres along the street from the reference camera (ahead = +s,
 * world -Z); `u` = lateral metres (right of the street = +u, world +X in the straight part).
 * The street is straight for s < 30 (the whole playable area) and then bends gently
 * right, as the centre line and kerbs do in the reference.
 *
 * Cross-section (u), measured from vanishing-point offsets in the reference:
 *   fence/pillars  -11.2 | left sidewalk (large slabs) -11.2 .. stone kerb
 *   stone kerb 0.2 | slab channel with drain 0.45 | gutter 0.28 | cream edge kerb 0.16
 *     (all following leftRoadEdge(s), ≈ -4.7 near the camera, -5.0 beyond 30 m)
 *   asphalt leftRoadEdge .. 2.6 (centre dashes at -1.0)
 *   black/white kerb 2.6 .. 2.85 | right sidewalk 2.85 .. 6.6
 *   black/white kerb 6.6 .. 6.8 | parking apron 6.8 .. 15.2 | commercial frontage 15.5+
 */

export const SECTION = {
  fenceU: -11.2,
  plantersOuterU: -10.55,
  sidewalkLeftOuter: -11.2,
  road: [-4.0, 2.3] as const,
  centreLineU: -1.5,
  kerbRight: [2.3, 2.55] as const,
  sidewalkRight: [2.55, 6.6] as const,
  kerbApron: [6.6, 6.8] as const,
  apron: [6.8, 15.2] as const,
  commercialFrontU: 15.5,
};

/**
 * Left road edge (inner edge of the cream edge kerb) along s. Measured from the
 * reference: the left kerb line sweeps toward the camera in the foreground
 * (-4.75 m at 4 m ahead, -5.45 m at 12 m, -5.0 m beyond 30 m) while the centre
 * dashes stay straight — the "gentle curve" of the near kerb.
 */
const LEFT_EDGE_POINTS: [number, number][] = [
  [-70, -4.68], [0, -4.68], [4, -4.75], [7, -5.12], [12, -5.42], [20, -5.35], [32, -5.05], [60, -5.0], [340, -5.0],
];

/** Monotone cubic interpolation through LEFT_EDGE_POINTS (smooth, no overshoot). */
export function leftRoadEdge(s: number): number {
  const pts = LEFT_EDGE_POINTS;
  if (s <= pts[0][0]) return pts[0][1];
  if (s >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  let i = 0;
  while (s > pts[i + 1][0]) i++;
  const [s0, v0] = pts[i];
  const [s1, v1] = pts[i + 1];
  const t = (s - s0) / (s1 - s0);
  const smooth = t * t * (3 - 2 * t);
  return v0 + (v1 - v0) * smooth;
}

/** Left kerb ensemble, measured outward from the road edge (widths in metres). */
export const LEFT_KERB = {
  edgeBand: 0.16, // cream edge kerb
  gutter: 0.28, // dark sloping gutter
  channel: 0.45, // pale slab channel holding the drain trench
  stoneKerb: 0.2, // dark stone kerb at the sidewalk edge
  trenchWidth: 0.3,
};
/** u of each left kerb boundary at s (road edge → sidewalk edge). */
export function leftKerbBounds(s: number) {
  const edge = leftRoadEdge(s);
  const band = edge - LEFT_KERB.edgeBand;
  const gutter = band - LEFT_KERB.gutter;
  const channel = gutter - LEFT_KERB.channel;
  const kerb = channel - LEFT_KERB.stoneKerb;
  return { edge, band, gutter, channel, kerb, trenchL: channel, trenchR: channel + LEFT_KERB.trenchWidth };
}

export const HEIGHTS = {
  road: 0,
  edgeBand: 0.08,
  gutter: 0.02,
  channel: 0.06,
  stoneKerb: 0.23,
  sidewalkLeft: 0.2,
  kerbRight: 0.18,
  sidewalkRight: 0.18,
  apron: 0.12,
  planterBed: 0.5,
};

/** Street extents along s. Playable area is a sub-range (see PLAYABLE). */
export const STREET_RANGE = { start: -40, end: 330 };
/**
 * Explorable area in the street frame: from just short of the street end behind the
 * camera to the end of the built frontage, fence line to just inside the shop arcades.
 */
// uMin reaches the back wall of the starter-home plot (u ≈ -23); the compound fence, Mama
// Chidi's shop and the plot walls seal the left side everywhere else.
// uMax reaches inside Iya Bisi's Kitchen (back wall at u ≈ 26.5); commercial blocks and the
// "back of arcade" colliders between them seal the rest of the right side.
// sMax: the street runs on past the original frontage to the owner's uploaded buildings
// (world/buildings/estateAdditions.ts, s 154 … 291) and ends at a low wall just beyond.
export const PLAYABLE = { sMin: -36, sMax: 296, uMin: -23.2, uMax: 26.6 };

/** Reference camera, measured from the photo (eye 1.3 m above the left sidewalk). */
export const REFERENCE_CAMERA = {
  s: 0,
  u: -5.75,
  eyeHeight: 1.5,
  /** Yaw toward the road (radians, positive = right). Road vanishing point sits 171 px left of centre. */
  yaw: THREE.MathUtils.degToRad(8),
  /** Slight downward pitch: horizon 30 px above centre. */
  pitch: THREE.MathUtils.degToRad(-1.4),
  verticalFov: 40,
  aspect: 1774 / 887,
};

export const SPAWN = { s: 3.5, u: -7.6 };

/** World-space spawn on the left sidewalk, just ahead of the reference viewpoint. */
export function spawnPoint() {
  const p = streetPoint(SPAWN.s, SPAWN.u, HEIGHTS.sidewalkLeft);
  return { x: p.x, y: p.y, z: p.z };
}

// Centre-line lateral offset (u shift) at distance s: straight, then a gentle right bend.
const CURVE_POINTS: [number, number][] = [
  [-60, 0], [0, 0], [30, 0], [45, 0.8], [60, 3.0], [80, 6.0], [110, 8.8], [150, 10.4], [220, 11.0], [340, 11.0],
];

const curve = new THREE.CatmullRomCurve3(
  CURVE_POINTS.map(([s, du]) => new THREE.Vector3(du, 0, -s)),
  false,
  'centripetal'
);
const curveLength = curve.getLength();
/** s of the curve's last point. Past it the frame runs on straight along the end tangent (estate roads, north stub). */
const S_END = CURVE_POINTS[0][0] + curveLength;
const _endP = curve.getPointAt(1);
const _endT = curve.getTangentAt(1);

/**
 * Arc-length fraction for a given s. s is measured along the street from the reference
 * camera; the first control point sits at s = CURVE_POINTS[0][0], so arc = s - s0.
 * getPointAt/getTangentAt take exactly this fraction.
 */
function tForS(s: number): number {
  const arc = THREE.MathUtils.clamp(s - CURVE_POINTS[0][0], 0, curveLength);
  return arc / curveLength;
}

const _p = new THREE.Vector3();
const _t = new THREE.Vector3();

/** World position of street-frame point (s, u) at height y, plus the heading (yaw) there. */
export function streetPoint(s: number, u: number, y = 0, out = new THREE.Vector3()): THREE.Vector3 {
  // behind the street's first point the line continues straight (the Estate Link stretch)
  if (s < CURVE_POINTS[0][0]) return out.set(u, y, -s);
  if (s > S_END) {
    // past the curve's end the line continues straight along its end tangent
    const d = s - S_END;
    return out.set(_endP.x + _endT.x * d - _endT.z * u, y, _endP.z + _endT.z * d + _endT.x * u);
  }
  const t = tForS(s);
  curve.getPointAt(t, _p);
  curve.getTangentAt(t, _t); // points toward -Z (ahead)
  // Right-hand normal of the ahead direction in XZ: ahead (tx, tz) → right (-tz, tx)
  const rx = -_t.z;
  const rz = _t.x;
  return out.set(_p.x + rx * u, y, _p.z + rz * u);
}

/** Heading of the street at s as a Y rotation for objects authored facing -Z. */
export function streetYaw(s: number): number {
  if (s < CURVE_POINTS[0][0]) return 0;
  const t = tForS(s);
  curve.getTangentAt(t, _t);
  return Math.atan2(-_t.x, -_t.z);
}

// Sampled centre line for the inverse mapping (world → street frame).
const SAMPLE_STEP = 0.5;
const SAMPLE_START = STREET_RANGE.start - 10;
const SAMPLE_COUNT = Math.ceil((STREET_RANGE.end + 10 - SAMPLE_START) / SAMPLE_STEP) + 1;
let samples: Float32Array | null = null; // [x, z, tx, tz] per sample

function ensureSamples() {
  if (samples) return samples;
  samples = new Float32Array(SAMPLE_COUNT * 4);
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const u = tForS(SAMPLE_START + i * SAMPLE_STEP);
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t);
    samples.set([p.x, p.z, t.x, t.z], i * 4);
  }
  return samples;
}

/**
 * Exact inverse of streetPoint for the whole street (straight and curved parts):
 * nearest centre-line sample near the initial guess s ≈ -z, refined by projecting
 * onto the local tangent. Accurate to millimetres for the street's gentle curvature.
 */
export function worldToStreet(x: number, z: number, out = { s: 0, u: 0 }): { s: number; u: number } {
  // straight stretch behind the street's first point: exact
  if (-z < CURVE_POINTS[0][0]) { out.s = -z; out.u = x; return out; }
  const S = ensureSamples();
  const guess = Math.round((-z - SAMPLE_START) / SAMPLE_STEP);
  const window = Math.round(25 / SAMPLE_STEP);
  let best = -1;
  let bestD = Infinity;
  // past the sampled range the last samples still project exactly (the frame is straight there)
  const lo = Math.min(SAMPLE_COUNT - 1, Math.max(0, guess - window));
  const hi = Math.min(SAMPLE_COUNT - 1, Math.max(0, guess + window));
  for (let i = lo; i <= hi; i++) {
    const dx = x - S[i * 4];
    const dz = z - S[i * 4 + 1];
    const d = dx * dx + dz * dz;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0) {
    out.s = -z;
    out.u = x;
    return out;
  }
  const px = S[best * 4];
  const pz = S[best * 4 + 1];
  const tx = S[best * 4 + 2];
  const tz = S[best * 4 + 3];
  const dx = x - px;
  const dz = z - pz;
  // Tangent points ahead; right-hand normal = (-tz, tx)
  out.s = SAMPLE_START + best * SAMPLE_STEP + (dx * tx + dz * tz);
  out.u = dx * -tz + dz * tx;
  // Far from the centre line (the estate roads reach 110 m out) the projection from the nearest sample is off by
  // up to ~0.1 m where the street bends: refine twice against the frame interpolated at the estimate.
  for (let k = 0; k < 2; k++) refine(S, x, z, out);
  // past the curve's end the frame is the straight line streetPoint uses: invert it exactly
  if (out.s > S_END) {
    const dx = x - _endP.x, dz = z - _endP.z;
    out.s = S_END + dx * _endT.x + dz * _endT.z;
    out.u = dx * -_endT.z + dz * _endT.x;
  }
  return out;
}

function refine(S: Float32Array, x: number, z: number, out: { s: number; u: number }) {
  const idx = (out.s - SAMPLE_START) / SAMPLE_STEP;
  const i = Math.min(SAMPLE_COUNT - 2, Math.max(0, Math.floor(idx)));
  const f = idx - i; // outside [0, 1] only past either end, where the frame is straight
  const a = i * 4, b = a + 4;
  const px = S[a] + (S[b] - S[a]) * f, pz = S[a + 1] + (S[b + 1] - S[a + 1]) * f;
  let tx = S[a + 2] + (S[b + 2] - S[a + 2]) * Math.min(1, Math.max(0, f)), tz = S[a + 3] + (S[b + 3] - S[a + 3]) * Math.min(1, Math.max(0, f));
  const L = Math.hypot(tx, tz) || 1;
  tx /= L; tz /= L;
  const dx = x - px, dz = z - pz;
  out.s += dx * tx + dz * tz;
  out.u = dx * -tz + dz * tx;
}

/** Walking surface height across the main street's measured cross-section (street frame). */
export function crossSectionGround(s: number, u: number): number {
  if (u <= SECTION.sidewalkLeftOuter) return HEIGHTS.sidewalkLeft;
  const k = leftKerbBounds(s);
  if (u <= k.kerb) return HEIGHTS.sidewalkLeft;
  if (u <= k.channel) return HEIGHTS.stoneKerb - 0.02;
  if (u <= k.gutter) return HEIGHTS.channel; // slab channel, covers and grates are walkable
  if (u <= k.edge) return HEIGHTS.gutter;
  if (u <= SECTION.road[1]) return HEIGHTS.road;
  if (u <= SECTION.kerbRight[1]) return HEIGHTS.kerbRight;
  if (u <= SECTION.sidewalkRight[1]) return HEIGHTS.sidewalkRight;
  if (u <= SECTION.kerbApron[1]) return HEIGHTS.sidewalkRight;
  return HEIGHTS.apron;
}

/** Deterministic pseudo-random generator so the street looks the same on every load. */
export function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a ribbon (strip) following the street between lateral bounds [u0, u1] at height y,
 * with UVs in metres (u across, v along) so tiling textures keep real-world scale.
 * Optional `sides` adds vertical faces down to `baseY` (kerbs, raised sidewalks).
 */
export type LateralBound = number | ((s: number) => number);
const boundAt = (b: LateralBound, s: number) => (typeof b === 'number' ? b : b(s));

export function buildStripGeometry(
  u0: LateralBound,
  u1: LateralBound,
  y: number,
  sStart: number,
  sEnd: number,
  step = 2,
  sides?: { baseY: number; left?: boolean; right?: boolean }
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const segs = Math.max(1, Math.ceil((sEnd - sStart) / step));
  const a = new THREE.Vector3();

  const addRibbon = (pa: (s: number) => [number, number, number], pb: (s: number) => [number, number, number], uvA: number, uvB: number) => {
    const base = positions.length / 3;
    for (let i = 0; i <= segs; i++) {
      const s = sStart + ((sEnd - sStart) * i) / segs;
      positions.push(...pa(s), ...pb(s));
      uvs.push(uvA, s, uvB, s);
    }
    for (let i = 0; i < segs; i++) {
      const k = base + i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  };

  const at = (u: LateralBound, h: number) => (s: number): [number, number, number] => {
    streetPoint(s, boundAt(u, s), h, a);
    return [a.x, a.y, a.z];
  };
  const uvU = (u: LateralBound) => boundAt(u, sStart);

  // Top surface: left edge (u0) → right edge (u1); winding gives +Y normals.
  addRibbon(at(u0, y), at(u1, y), uvU(u0), uvU(u1));
  if (sides?.left) addRibbon(at(u0, sides.baseY), at(u0, y), sides.baseY, y);
  if (sides?.right) addRibbon(at(u1, y), at(u1, sides.baseY), y, sides.baseY);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
