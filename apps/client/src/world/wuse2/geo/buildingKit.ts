/**
 * GEO-3B.2 building style system (dev viewer only). Pure functions, no three.js, so the rules can
 * be tested in Node (tests/geo/buildings.test.ts).
 *
 * Truth levels (docs/geo/wuse2-style-kit.md):
 *  - VERIFIED: the footprint. Walls stand exactly on its outline; it is never moved or simplified.
 *  - ESTIMATED: the archetype, storey count and roof-eave height, derived from the building's own
 *    height (Open Buildings 2023, approximate, or OSM levels × 3.2 m) and OSM building=* tag.
 *  - TYPICAL / ARTISTIC: roof form and colour, wall finish, windows, storefront design.
 * Storefronts are drawn only on buildings tagged building=commercial or building=retail.
 * Buildings without a height keep the UNKNOWN status and get a striped placeholder volume.
 */
import { FAMILIES, FAMILY_INDEX, familyAllowed, type FamilyId } from './familyPresets.ts';
import { pickDistrict, variationFor, type Variation } from './variation.ts';

export type XZ = [number, number];
export type Archetype = 'H' | 'C' | 'P' | 'O' | 'R' | 'U';

export interface KitBuilding {
  osmId: number;
  footprint: XZ[];
  height: number | null;
  heightSource: string;
  heightStatus: string;
  kind: string | null;
  /** Design family (familyPresets.ts), ARTISTIC; only set for the buildings under review. */
  design?: FamilyId;
  /** Seeded district variation (variation.ts), ARTISTIC; only for the buildings under review. */
  vary?: boolean;
  /** The building's planned look (planDistrict), so the viewer and the worker agree exactly. */
  look?: Variation;
}

export interface Classification {
  archetype: Archetype;
  /** Why this archetype was chosen, in words, for the Evidence view. */
  basis: string;
  /** Storefronts only for buildings explicitly tagged commercial or retail in OSM. */
  storefront: boolean;
  heightPlaceholder: boolean;
}

export const ARCHETYPE_NAMES: Record<Archetype, string> = {
  H: 'House / compound',
  C: 'Low commercial',
  P: 'Plaza',
  O: 'Mid-rise office',
  R: 'Modern retail',
  U: 'Unknown height',
};

/** Placeholder volume for buildings with no height source: drawn striped, never as a real height. */
export const PLACEHOLDER_HEIGHT = 6;

export function signedArea(f: XZ[]) {
  let a = 0;
  for (let i = 0; i < f.length; i++) {
    const [x1, z1] = f[i], [x2, z2] = f[(i + 1) % f.length];
    a += x1 * z2 - x2 * z1;
  }
  return a / 2;
}

/** Rules apply in the order U, O, R, P, C, H (style kit). Untagged buildings never get shops. */
export function classify(b: KitBuilding): Classification {
  const tagged = b.kind === 'commercial' || b.kind === 'retail';
  const h = b.height;
  const src = b.heightSource.startsWith('osm') ? 'OSM building:levels × 3.2 m' : 'Open Buildings 2023, approximate';
  const tag = b.kind ? `OSM building=${b.kind}` : 'no OSM building type';
  if (h == null) return { archetype: 'U', basis: `No height source; ${PLACEHOLDER_HEIGHT} m PLACEHOLDER volume; ${tag}`, storefront: tagged, heightPlaceholder: true };
  if (h > 15) return { archetype: 'O', basis: `Height ${h} m (${src}) > 15 m; ${tag}`, storefront: tagged, heightPlaceholder: false };
  if (b.kind === 'retail') return { archetype: 'R', basis: `${tag}; height ${h} m (${src})`, storefront: true, heightPlaceholder: false };
  if (h >= 9) return { archetype: 'P', basis: `Height ${h} m (${src}) in 9–15 m band; ${tag}`, storefront: tagged, heightPlaceholder: false };
  if (b.kind === 'commercial') return { archetype: 'C', basis: `${tag}; height ${h} m (${src}) < 9 m`, storefront: true, heightPlaceholder: false };
  return { archetype: 'H', basis: `Height ${h} m (${src}) < 9 m; ${tag}, so no storefront is assumed`, storefront: false, heightPlaceholder: false };
}

// ---- deterministic variation, seeded by OSM id
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pick<T>(r: () => number, items: [T, number][]): T {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let x = r() * total;
  for (const [v, w] of items) if ((x -= w) < 0) return v;
  return items[items.length - 1][0];
}

/** Style-kit palette (ARTISTIC adjustments of colours sampled from the references). */
export const PALETTE = {
  wall: { cream: '#E4D6BC', white: '#EEE8DC', peach: '#D3A983', grey: '#8C8A86', accent: '#B83A22', cladding: '#59616A' },
  roof: { red: '#A4453A', blue: '#4E78A2', aluminium: '#C9C4BE' },
  trim: { maroon: '#5A1A20', white: '#EEE8DC', bronze: '#5B4A3A', black: '#141418' },
  stone: '#5A4038',
  granite: '#8E8A84',
  deck: '#9A968E',
  placeholder: '#C2413B',
};

/** Texture-array layers, in the order of textures/LICENCES.json. */
export const LAYER = {
  plaster: 0, stucco: 1, greyPlaster: 2, corrugated: 3, shutter: 4, metalPlate: 5,
  stoneBlock: 6, granite: 7, facadeTiles: 8, pavers: 9, brushedConcrete: 10, stoneTile: 11,
} as const;

export type RoofForm = 'hip' | 'truncated-hip' | 'gable' | 'flat-parapet' | 'flat-fallback' | 'placeholder';
export interface Style {
  wall: string;
  wallName: string;
  trim: string;
  roof: string | null;
  roofName: string;
  roofForm: RoofForm;
  wallLayer: number;
  plinthLayer: number;
  plinthColour: string;
  /** 0 house windows, 1 plaza windows, 2 ribbon/curtain glazing. */
  windowStyle: number;
  /** 0 residential, 1 storefront, 2 glazed retail. */
  groundType: number;
  /** Design family index (FAMILY_INDEX), 0 = none. */
  family: number;
  /** Door colour index (variation.ts DOORS; 0 = the approved dark bronze). */
  door: number;
  /** Roof sheet: 0 long-span box profile, 1 stone-coated tile, 2 standing seam. */
  roofMaterial: number;
}
/** Window style and design family packed into one facade attribute (p1.w). */
export const packStyle = (st: Style) => st.windowStyle + 4 * st.family;
/** Ground-floor type and door colour packed into one facade attribute (p1.z). */
export const packGround = (st: Style) => st.groundType + 4 * st.door;
/** Pitched roof forms (sloping planes, eaves, soffits). */
export const isPitched = (f: RoofForm) => f === 'hip' || f === 'truncated-hip' || f === 'gable';

/** ARTISTIC choices from the style-kit proportions, deterministic per OSM id. */
export function chooseStyle(b: KitBuilding, c: Classification, rectilinearOrConvex: boolean): Style {
  const r = rng(b.osmId * 2654435761);
  const shop = c.storefront;
  const wallName = c.archetype === 'R' ? 'cladding'
    : pick<keyof typeof PALETTE.wall>(r, shop ? [['cream', 40], ['peach', 25], ['white', 20], ['grey', 10], ['accent', 5]] : [['cream', 45], ['peach', 25], ['white', 20], ['grey', 10]]);
  let roofName: keyof typeof PALETTE.roof | 'flat' = 'red';
  if (c.archetype === 'H' || c.archetype === 'C') roofName = pick(r, [['red', 60], ['blue', 20], ['aluminium', 15], ['flat', 5]] as [keyof typeof PALETTE.roof | 'flat', number][]);
  if (c.archetype === 'O' || c.archetype === 'R' || c.archetype === 'U') roofName = 'flat';
  const roofForm: RoofForm = c.archetype === 'U' ? 'placeholder' : roofName === 'flat' ? 'flat-parapet' : rectilinearOrConvex ? 'hip' : 'flat-fallback';
  const trim = c.archetype === 'R' ? PALETTE.trim.black : pick(r, [[PALETTE.trim.maroon, 45], [PALETTE.trim.white, 30], [PALETTE.trim.bronze, 25]]);
  return {
    wall: PALETTE.wall[wallName],
    wallName,
    trim,
    roof: roofName === 'flat' ? null : PALETTE.roof[roofName],
    roofName,
    roofForm,
    wallLayer: c.archetype === 'R' ? LAYER.facadeTiles : wallName === 'grey' ? LAYER.greyPlaster : LAYER.plaster,
    plinthLayer: c.archetype === 'H' ? LAYER.stoneBlock : LAYER.granite,
    plinthColour: c.archetype === 'H' ? PALETTE.stone : PALETTE.granite,
    windowStyle: c.archetype === 'H' ? 0 : c.archetype === 'R' || c.archetype === 'O' ? 2 : 1,
    groundType: c.archetype === 'R' ? 2 : shop ? 1 : 0,
    family: 0,
    door: 0,
    roofMaterial: 0,
  };
}

/** Can a gable roof stand on this footprint? A plain rectangle, clearly longer than wide. */
export function gableEnds(f0: XZ[]): { ends: [number, number]; long: [number, number] } | null {
  const f = orient(f0);
  if (f.length !== 4 || !isConvex(f) || rectilinearFrame(f, 4) == null) return null;
  const L = f.map((a, i) => len(sub(f[(i + 1) % 4], a)));
  const i0 = L[0] + L[2] >= L[1] + L[3] ? 0 : 1;
  const longL = (L[i0] + L[i0 + 2]) / 2, shortL = (L[i0 + 1] + L[(i0 + 3) % 4]) / 2;
  if (longL < 1.15 * shortL || shortL < 4) return null;
  return { long: [i0, i0 + 2], ends: [i0 + 1, (i0 + 3) % 4] };
}

/** The seeded district variation over the archetype style (ARTISTIC), within the same envelope. */
function applyVariation(st: Style, b: KitBuilding, c: Classification, gable: boolean, canPitch: boolean) {
  // Storeys for the family choice: OSM levels, or two storeys only from 7.5 m (Open Buildings).
  const est = b.height == null ? 1 : b.heightSource.startsWith('osm') ? Math.max(1, Math.round(b.height / 3.2)) : b.height >= 7.5 ? 2 : 1;
  const v = b.look ?? variationFor(b.osmId, c.archetype, c.storefront, est);
  if (c.archetype !== 'R') { st.wall = v.wall.hex; st.wallName = v.wall.name; st.wallLayer = LAYER[v.finish]; }
  st.trim = v.frame.hex;
  st.door = v.door;
  st.roofMaterial = v.roofMaterial;
  if (c.archetype === 'H') st.plinthLayer = LAYER[v.plinth];
  if (c.archetype === 'H' || c.archetype === 'C' || c.archetype === 'P') {
    const form = v.roofStyle === 'gable' && !gable ? 'hip' : v.roofStyle;
    if (form === 'flat-parapet') { st.roofForm = 'flat-parapet'; st.roof = null; st.roofName = 'flat'; }
    else if (canPitch) { st.roofForm = form; st.roof = v.roof.hex; st.roofName = v.roof.name; }
  } else if (st.roof) { st.roof = v.roof.hex; st.roofName = v.roof.name; }
  return v;
}

/** A design family's finishes (ARTISTIC) over the archetype style; the roof form is kept. */
function applyFamily(st: Style, id: FamilyId) {
  const f = FAMILIES[id];
  if (f.wall) { st.wall = f.wall; st.wallName = id; }
  if (f.wallLayer) st.wallLayer = LAYER[f.wallLayer];
  if (f.trim) st.trim = f.trim;
  if (f.roof && st.roof) st.roof = f.roof;
  if (f.windowStyle != null) st.windowStyle = f.windowStyle;
  st.family = FAMILY_INDEX[id];
}

// ---- 2D helpers (x, z)
export const sub = (a: XZ, b: XZ): XZ => [a[0] - b[0], a[1] - b[1]];
export const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
export const len = (a: XZ) => Math.hypot(a[0], a[1]);
export const norm = (a: XZ): XZ => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };

/** Footprint with counter-clockwise orientation (positive signed area) and outward normals. */
export function orient(f: XZ[]): XZ[] {
  return signedArea(f) >= 0 ? f.slice() : f.slice().reverse();
}
/** Outward unit normal of edge a→b for a positive-area ring. */
export const outward = (a: XZ, b: XZ): XZ => { const d = norm(sub(b, a)); return [d[1], -d[0]]; };

export function isConvex(f: XZ[]) {
  const g = orient(f);
  for (let i = 0; i < g.length; i++) {
    const a = g[i], b = g[(i + 1) % g.length], c = g[(i + 2) % g.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (cr < -1e-6 * len(sub(b, a)) * len(sub(c, b)) - 1e-9) return false;
  }
  return true;
}

function pointInPolygon(p: XZ, f: XZ[]) {
  let inside = false;
  for (let i = 0, j = f.length - 1; i < f.length; j = i++) {
    const [xi, zi] = f[i], [xj, zj] = f[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** A half-plane boundary line: point p, inward unit normal m. boundary = lies on a footprint edge. */
export interface Line { p: XZ; m: XZ; dir: XZ; boundary: boolean }
/** Clip a convex polygon to { x : dot(x, n) <= k }. */
function clipHalf(poly: XZ[], n: XZ, k: number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = dot(a, n) - k, db = dot(b, n) - k;
    if (da <= 1e-9) out.push(a);
    if ((da < -1e-9 && db > 1e-9) || (da > 1e-9 && db < -1e-9)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}
/** Signed distance from x to line L, positive on the inward side. */
export const distTo = (L: Line, x: XZ) => dot(sub(x, L.p), L.m);

/** Convex region of a set of lines (intersection of their inward half-planes). */
function regionOf(lines: Line[]): XZ[] {
  let poly: XZ[] = [[-1e5, -1e5], [1e5, -1e5], [1e5, 1e5], [-1e5, 1e5]];
  // dist >= 0  <=>  dot(x, -m) <= -dot(p, m)
  for (const L of lines) poly = clipHalf(poly, [-L.m[0], -L.m[1]], -dot(L.p, L.m));
  return poly;
}

export interface RoofFace { poly: XZ[]; line: Line | null; flat: boolean }
/**
 * Hipped roof of a convex piece as the lower envelope of the planes rising inward from each of its
 * lines (exact straight skeleton for convex shapes). Truncated at `capDist` (a flat deck) when set.
 */
export function hipFaces(lines: Line[], capDist: number | null): { faces: RoofFace[]; maxDist: number } {
  const Q = regionOf(lines);
  const faces: RoofFace[] = [];
  let maxDist = 0;
  lines.forEach((Li, i) => {
    let F = Q;
    for (let j = 0; j < lines.length && F.length; j++) {
      if (j === i) continue;
      const Lj = lines[j];
      // dist_i - dist_j <= 0  <=>  dot(x, m_i - m_j) <= dot(p_i, m_i) - dot(p_j, m_j)
      const n: XZ = [Li.m[0] - Lj.m[0], Li.m[1] - Lj.m[1]];
      const k = dot(Li.p, Li.m) - dot(Lj.p, Lj.m);
      if (len(n) < 1e-9) { if (k > 1e-9) F = []; continue; }
      F = clipHalf(F, n, k);
    }
    if (capDist != null && F.length) F = clipHalf(F, Li.m, capDist + dot(Li.p, Li.m));
    if (F.length >= 3) {
      for (const x of F) maxDist = Math.max(maxDist, distTo(Li, x));
      faces.push({ poly: F, line: Li, flat: false });
    }
  });
  if (capDist != null) {
    let T = Q;
    for (const L of lines) T = clipHalf(T, [-L.m[0], -L.m[1]], -capDist - dot(L.p, L.m));
    if (T.length >= 3) faces.push({ poly: T, line: null, flat: true });
  }
  return { faces, maxDist };
}

/** Is every edge within `tolDeg` of the axis frame given by the longest edge? */
export function rectilinearFrame(f: XZ[], tolDeg = 12): number | null {
  let best = 0, theta = 0;
  for (let i = 0; i < f.length; i++) {
    const d = sub(f[(i + 1) % f.length], f[i]);
    if (len(d) > best) { best = len(d); theta = Math.atan2(d[1], d[0]); }
  }
  for (let i = 0; i < f.length; i++) {
    const d = sub(f[(i + 1) % f.length], f[i]);
    if (len(d) < 0.3) continue;
    let a = ((Math.atan2(d[1], d[0]) - theta) * 180) / Math.PI;
    a = ((a % 90) + 90) % 90;
    if (a > tolDeg && a < 90 - tolDeg) return null;
  }
  return theta;
}

/**
 * Convex roof pieces of a footprint. Convex footprint: one piece made of its own edges.
 * Rectilinear concave footprint: overlapping maximal rectangles (their roofs meet in valleys, as
 * on cross-hipped Abuja roofs); rectangle sides that lie on a footprint edge use that edge's exact
 * line, so roof planes start exactly on the wall tops. Otherwise null (flat-roof fallback).
 */
export function roofPieces(f0: XZ[]): Line[][] | null {
  const f = orient(f0);
  const edgeLines: Line[] = f.map((a, i) => {
    const b = f[(i + 1) % f.length];
    const o = outward(a, b);
    return { p: a, m: [-o[0], -o[1]] as XZ, dir: norm(sub(b, a)), boundary: true };
  }).filter((_L, i) => len(sub(f[(i + 1) % f.length], f[i])) > 0.05);
  if (isConvex(f)) return [edgeLines];
  const theta = rectilinearFrame(f);
  if (theta == null) return null;
  const c = Math.cos(theta), s = Math.sin(theta);
  const rot = (p: XZ): XZ => [p[0] * c + p[1] * s, -p[0] * s + p[1] * c];
  const unrot = (p: XZ): XZ => [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
  const g = f.map(rot);
  const cluster = (vals: number[]) => {
    const v = [...vals].sort((a, b) => a - b);
    const out: number[][] = [];
    for (const x of v) { const last = out[out.length - 1]; if (last && x - last[last.length - 1] < 0.6) last.push(x); else out.push([x]); }
    return out.map((cl) => cl.reduce((a, b) => a + b, 0) / cl.length);
  };
  const xs = cluster(g.map((p) => p[0])), zs = cluster(g.map((p) => p[1]));
  const nx = xs.length - 1, nz = zs.length - 1;
  const inside: boolean[][] = [];
  for (let i = 0; i < nx; i++) {
    inside.push([]);
    for (let j = 0; j < nz; j++) inside[i].push(pointInPolygon([(xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2], g));
  }
  const full = (i0: number, i1: number, j0: number, j1: number) => {
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) if (!inside[i][j]) return false;
    return true;
  };
  // Every maximal all-inside rectangle of the cell grid (grids are at most ~8 × 8 here).
  const rects: [number, number, number, number][] = [];
  for (let i0 = 0; i0 < nx; i0++)
    for (let i1 = i0 + 1; i1 <= nx; i1++)
      for (let j0 = 0; j0 < nz; j0++)
        for (let j1 = j0 + 1; j1 <= nz; j1++) {
          if (!full(i0, i1, j0, j1)) continue;
          const grow = (i0 > 0 && full(i0 - 1, i1, j0, j1)) || (i1 < nx && full(i0, i1 + 1, j0, j1)) || (j0 > 0 && full(i0, i1, j0 - 1, j1)) || (j1 < nz && full(i0, i1, j0, j1 + 1));
          if (!grow) rects.push([i0, i1, j0, j1]);
        }
  // Greedy cover of all inside cells, largest rectangles first.
  const area = (r: [number, number, number, number]) => (xs[r[1]] - xs[r[0]]) * (zs[r[3]] - zs[r[2]]);
  rects.sort((a, b) => area(b) - area(a));
  const covered = inside.map((row) => row.map((v) => !v));
  const chosen: [number, number, number, number][] = [];
  for (const r of rects) {
    let adds = false;
    for (let i = r[0]; i < r[1]; i++) for (let j = r[2]; j < r[3]; j++) if (!covered[i][j]) adds = true;
    if (!adds) continue;
    chosen.push(r);
    for (let i = r[0]; i < r[1]; i++) for (let j = r[2]; j < r[3]; j++) covered[i][j] = true;
  }
  // Match each rectangle side to the footprint edge lying on it (parallel, same inward side,
  // within 0.8 m), so the roof plane starts on the real wall line.
  const match = (pt: XZ, m: XZ, along: XZ, a0: number, a1: number): Line => {
    let best: Line | null = null, bestD = 0.8;
    for (const L of edgeLines) {
      if (dot(L.m, m) < 0.97) continue;
      const d = Math.abs(distTo(L, pt));
      if (d >= bestD) continue;
      // overlap along the side
      const t0 = dot(sub(L.p, pt), along), t1 = t0 + dot(L.dir, along) * edgeLen(L);
      if (Math.max(t0, t1) < a0 + 0.3 || Math.min(t0, t1) > a1 - 0.3) continue;
      best = L; bestD = d;
    }
    return best ?? { p: pt, m, dir: [-m[1], m[0]], boundary: false };
  };
  const edgeLen = (L: Line) => { const i = edgeLines.indexOf(L); const a = edgeLines[i].p, b = edgeLines[(i + 1) % edgeLines.length].p; return len(sub(b, a)); };
  return chosen.map(([i0, i1, j0, j1]) => {
    const X0 = xs[i0], X1 = xs[i1], Z0 = zs[j0], Z1 = zs[j1];
    const ux = unrot([1, 0]), uz = unrot([0, 1]);
    const sides: [XZ, XZ, XZ, number, number][] = [
      [unrot([X0, Z0]), ux, uz, 0, Z1 - Z0], // x = X0 side, inward +x
      [unrot([X1, Z0]), [-ux[0], -ux[1]], uz, 0, Z1 - Z0],
      [unrot([X0, Z0]), uz, ux, 0, X1 - X0], // z = Z0 side, inward +z
      [unrot([X0, Z1]), [-uz[0], -uz[1]], ux, 0, X1 - X0],
    ];
    return sides.map(([pt, m, along, a0, a1]) => match(pt, m, along, a0, a1));
  });
}

/** Offset a positive-area ring by d (positive = outward), mitred, for walls and overhangs. */
export function offsetRing(f: XZ[], d: number): XZ[] {
  const n = f.length;
  return f.map((p, i) => {
    const a = f[(i - 1 + n) % n], b = f[(i + 1) % n];
    const n1 = outward(a, p), n2 = outward(p, b);
    const bis = norm([n1[0] + n2[0], n1[1] + n2[1]]);
    const cosHalf = dot(bis, n1);
    const k = Math.abs(cosHalf) < 0.2 ? d : d / cosHalf;
    return [p[0] + bis[0] * k, p[1] + bis[1] * k] as XZ;
  });
}

// ---- mesh output (plain arrays; the viewer wraps them in BufferGeometry)
export interface MeshArrays {
  position: number[];
  normal: number[];
  uv: number[];
  /** Texture coordinates continuous around the building (perimeter distance, height), metres. */
  uv2: number[];
  tangent: number[]; // xyz + handedness
  p1: number[]; // vec4 per vertex
  p2: number[]; // vec4 per vertex
  tint: number[];
  trim: number[];
  index: number[];
}
export const emptyMesh = (): MeshArrays => ({ position: [], normal: [], uv: [], uv2: [], tangent: [], p1: [], p2: [], tint: [], trim: [], index: [] });

export type V3 = [number, number, number];
export const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm3 = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export function hexRgb(h: string): V3 {
  const v = parseInt(h.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

export interface VertAttrs { uv: [number, number]; uv2?: [number, number]; p1: number[]; p2: number[]; tint: V3; trim: V3 }
/**
 * Append a planar convex polygon (fan-triangulated) with one normal, tangent and attribute set.
 * Triangles are wound so they face along `n` (three.js front faces are counter-clockwise).
 */
export function addPolygon(m: MeshArrays, pts: V3[], n: V3, t: V3, bitangentWanted: V3, attrs: (p: V3) => VertAttrs) {
  if (pts.length < 3) return;
  const base = m.position.length / 3;
  const w = dot3(cross3(n, t), bitangentWanted) >= 0 ? 1 : -1;
  for (const p of pts) {
    const a = attrs(p);
    m.position.push(...p);
    m.normal.push(...n);
    m.uv.push(...a.uv);
    m.uv2.push(...(a.uv2 ?? a.uv));
    m.tangent.push(t[0], t[1], t[2], w);
    m.p1.push(...a.p1);
    m.p2.push(...a.p2);
    m.tint.push(...a.tint);
    m.trim.push(...a.trim);
  }
  // Each fan triangle is wound by its own orientation against n, and slivers left by polygon
  // clipping (near-zero area) are skipped.
  const p0 = pts[0];
  for (let k = 1; k < pts.length - 1; k++) {
    const p1 = pts[k], p2 = pts[k + 1];
    const cr = cross3([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]]);
    const s = dot3(cr, n);
    if (Math.abs(s) < 1e-6) continue;
    if (s > 0) m.index.push(base, base + k, base + k + 1);
    else m.index.push(base, base + k + 1, base + k);
  }
}

/** Ear-clipping triangulation of a simple positive-area ring (footprints have ≤ 15 vertices). */
export function triangulate(f: XZ[]): [number, number, number][] {
  const idx = f.map((_, i) => i);
  const tris: [number, number, number][] = [];
  const crossAt = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < 500) {
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k - 1 + idx.length) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length];
      const a = f[i0], b = f[i1], c = f[i2];
      if (crossAt(a, b, c) <= 1e-9) continue;
      let ear = true;
      for (const j of idx) {
        if (j === i0 || j === i1 || j === i2) continue;
        const p = f[j];
        if (crossAt(a, b, p) >= 0 && crossAt(b, c, p) >= 0 && crossAt(c, a, p) >= 0) { ear = false; break; }
      }
      if (!ear) continue;
      tris.push([i0, i1, i2]);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

export interface Massing {
  osmId: number;
  classification: Classification;
  style: Style;
  /** Wall-top height above floor0 (m). For pitched roofs, the eave. */
  eave: number;
  /** Highest point above floor0 (m). */
  top: number;
  storeys: number;
  storeyHeight: number;
  storeysBasis: string;
  pitchDeg: number | null;
  /** Recorded height (m) or null; the massing never exceeds it for Open Buildings heights. */
  recordedHeight: number | null;
  /** Ground (world y) the storeys are measured from: terrain at the footprint centroid. */
  floor0: number;
  /** Footprint edges facing a road (indices into the oriented ring). */
  roadFacing: number[];
  frontEdge: number;
  notes: string[];
  /** Gable roof: its end walls and long walls (edge indices), else null. */
  gable: { ends: [number, number]; long: [number, number] } | null;
}

export interface BuildOptions {
  groundY: (x: number, z: number) => number;
  /** Is there a road within reach in front of this wall (midpoint, outward normal)? */
  roadDistance: (mid: XZ, outwardNormal: XZ) => number;
  /** Is (x, z) on an estimated road surface or sidewalk (GEO-3A)? Ground-level detail stays off it. */
  onRoadSurface?: (x: number, z: number) => boolean;
}

export const PLINTH = 0.45;
export const ROOF = { pitchDeg: 18, minPitchDeg: 12, maxPitchDeg: 26, maxRise: 3, overhang: 0.7, fascia: 0.22 };
const PARAPET = { height: 1.0, thickness: 0.25 };

/**
 * Massing of one building: walls (footprint outline, unchanged), floor divisions, roof.
 * Open Buildings heights are the top of the building, so the ridge stays at or below them.
 * OSM levels × 3.2 m describe the storeys, so the roof (or parapet) sits on top: an ARTISTIC
 * addition, recorded in the notes.
 */
export function buildMassing(b: KitBuilding, opt: BuildOptions, walls: MeshArrays, roofs: MeshArrays): Massing {
  const f = orient(b.footprint);
  const c = classify(b);
  const pieces = roofPieces(f);
  const style = chooseStyle(b, c, pieces != null);
  const notes: string[] = [];
  const gEnds = gableEnds(f);
  let design = b.design;
  if (b.vary && !c.heightPlaceholder) {
    const v = applyVariation(style, b, c, gEnds != null, pieces != null);
    design = design ?? v.family ?? undefined;
    notes.push(`District variation (ARTISTIC): walls ${v.wall.name} ${v.finish}; roof ${style.roof ? v.roof.name + ', ' + ['long-span', 'stone-coated tile', 'standing seam'][v.roofMaterial] : 'flat'}; frames ${v.frame.name}`);
  }
  if (design) {
    if (familyAllowed(FAMILIES[design], c.archetype, c.storefront)) { applyFamily(style, design); notes.push(`Design family: ${FAMILIES[design].name} (ARTISTIC interpretation)`); }
    else notes.push(`Design family ${design} not compatible with this building; approved style kept`);
  }
  const cx = f.reduce((a, p) => a + p[0], 0) / f.length, cz = f.reduce((a, p) => a + p[1], 0) / f.length;
  const floor0 = opt.groundY(cx, cz);
  const base = Math.min(...f.map(([x, z]) => opt.groundY(x, z))) - 0.3;
  const fromLevels = b.heightSource.startsWith('osm');
  const H = b.height ?? PLACEHOLDER_HEIGHT;
  const pitched = style.roofForm === 'hip' || style.roofForm === 'gable';

  // Roof pitch and storeys.
  let eave = H, top = H, pitchDeg: number | null = null, storeys = 1, storeysBasis = '';
  let faces: RoofFace[] = [];
  const storeyNominal = c.archetype === 'H' ? 3.0 : 3.3;
  if (pitched) {
    const probe = pieces!.map((L) => hipFaces(L, null).maxDist);
    const halfWidth = Math.max(...probe);
    let rise = Math.min(ROOF.maxRise, Math.tan((ROOF.pitchDeg * Math.PI) / 180) * halfWidth);
    if (fromLevels) {
      storeys = Math.max(1, Math.round(H / 3.2));
      eave = H + PLINTH;
      storeysBasis = `${storeys} from OSM building:levels`;
      notes.push('Roof added above the OSM storey height (ARTISTIC)');
    } else {
      storeys = Math.max(1, Math.round((H - rise - PLINTH) / storeyNominal));
      eave = PLINTH + storeys * storeyNominal;
      if (H - eave < 0.6) { storeys = Math.max(1, storeys - 1); eave = PLINTH + storeys * storeyNominal; }
      if (eave > H - 0.6) eave = Math.max(Math.min(2.6, H * 0.8), H - 0.6); // very low buildings (kiosks, sheds) keep a low roof inside their height
      rise = H - eave;
      storeysBasis = `${storeys} ESTIMATED from height ${H} m`;
    }
    // Pitch from the rise; clamp to the kit range. A capped rise gives a truncated hip (flat deck).
    let pitch = Math.atan(rise / halfWidth);
    const lo = (ROOF.minPitchDeg * Math.PI) / 180, hi = (ROOF.maxPitchDeg * Math.PI) / 180;
    let cap: number | null = null;
    if (pitch < lo) { pitch = lo; cap = rise / Math.tan(pitch); }
    if (pitch > hi) pitch = hi;
    if (rise >= ROOF.maxRise - 1e-6 && Math.tan(pitch) * halfWidth > rise + 1e-6) cap = rise / Math.tan(pitch);
    pitchDeg = (pitch * 180) / Math.PI;
    // A gable needs the full rise (no flat deck): a capped gable falls back to the truncated hip.
    if (cap != null) style.roofForm = 'truncated-hip';
    faces = style.roofForm === 'gable' ? gableFaces(f, gEnds!) : pieces!.flatMap((L) => hipFaces(L, cap).faces);
    top = eave + Math.tan(pitch) * Math.min(halfWidth, cap ?? Infinity);
    if (!fromLevels && top > H + 1e-6) notes.push('Ridge exceeds recorded height (check)');
  } else {
    // Flat roof with parapet (also the fallback for non-rectilinear concave footprints and the
    // UNKNOWN placeholder).
    if (fromLevels) {
      storeys = Math.max(1, Math.round(H / 3.2));
      eave = H + PLINTH;
      top = eave + PARAPET.height;
      storeysBasis = `${storeys} from OSM building:levels`;
      notes.push('Parapet added above the OSM storey height (ARTISTIC)');
    } else {
      top = H;
      eave = H - PARAPET.height;
      storeys = Math.max(1, Math.round((eave - PLINTH) / storeyNominal));
      storeysBasis = c.heightPlaceholder ? `${storeys} (PLACEHOLDER)` : `${storeys} ESTIMATED from height ${H} m`;
    }
    if (style.roofForm === 'flat-fallback') notes.push('Flat roof: footprint is concave and not rectilinear (fallback)');
  }
  const storeyHeight = (eave - PLINTH) / storeys;

  // Road-facing walls (storefronts and doors) from the road centrelines.
  const roadFacing: number[] = [];
  let frontEdge = 0, frontDist = Infinity;
  f.forEach((a, i) => {
    const bb = f[(i + 1) % f.length];
    if (len(sub(bb, a)) < 2) return;
    const d = opt.roadDistance([(a[0] + bb[0]) / 2, (a[1] + bb[1]) / 2], outward(a, bb));
    if (d < 30) roadFacing.push(i);
    if (d < frontDist || (d === frontDist && len(sub(bb, a)) > 0)) { frontDist = d; frontEdge = i; }
  });

  // ---- walls
  const tint = hexRgb(style.wall), trim = hexRgb(style.trim);
  const wallTop = pitched || style.roofForm === 'truncated-hip' ? eave : top;
  const gable = style.roofForm === 'gable' ? gEnds : null;
  let perimeter = 0;
  f.forEach((a, i) => {
    const bb = f[(i + 1) % f.length];
    const L = len(sub(bb, a));
    if (L < 0.05) return;
    const o = outward(a, bb);
    const n: V3 = [o[0], 0, o[1]];
    const t: V3 = norm3([bb[0] - a[0], 0, bb[1] - a[1]]);
    // Flags: 1 front door wall, 2 storefront wall, 4 UNKNOWN placeholder, 8 wall under an eave.
    const gableEnd = gable != null && gable.ends.includes(i);
    const flags = (i === frontEdge ? 1 : 0) + (roadFacing.includes(i) && c.storefront ? 2 : 0) + (c.heightPlaceholder ? 4 : 0) + (pitched && !gableEnd ? 8 : 0);
    const u0 = perimeter;
    perimeter += L;
    // Gable end: the wall rises to the ridge in a triangle (same top as the hip it replaces).
    const pts: V3[] = gableEnd
      ? [[a[0], floor0 + wallTop, a[1]], [(a[0] + bb[0]) / 2, floor0 + top, (a[1] + bb[1]) / 2], [bb[0], floor0 + wallTop, bb[1]], [bb[0], base, bb[1]], [a[0], base, a[1]]]
      : [[a[0], floor0 + wallTop, a[1]], [bb[0], floor0 + wallTop, bb[1]], [bb[0], base, bb[1]], [a[0], base, a[1]]];
    addPolygon(walls, pts, n, t, [0, 1, 0], (p) => ({
      uv: [Math.hypot(p[0] - a[0], p[2] - a[1]), p[1] - floor0],
      uv2: [u0 + Math.hypot(p[0] - a[0], p[2] - a[1]), p[1] - floor0],
      p1: [storeyHeight, storeys, packGround(style), packStyle(style)],
      // z packs the wall texture layer, plinth layer and a per-building seed in [0, 1).
      p2: [L, PLINTH, style.wallLayer * 16 + style.plinthLayer + (b.osmId % 997) / 1000, flags],
      tint, trim,
    }));
  });

  // ---- roofs
  const roofTint = hexRgb(style.roof ?? PALETTE.deck);
  const deckTint = hexRgb(c.heightPlaceholder ? PALETTE.placeholder : PALETTE.deck);
  const R = (kind: number, extra = 0) => [kind, extra, style.roofForm === 'placeholder' ? 1 : 0, style.roofMaterial];
  if (pitched || style.roofForm === 'truncated-hip') {
    const tanP = Math.tan(((pitchDeg ?? 18) * Math.PI) / 180);
    const cosP = Math.cos(((pitchDeg ?? 18) * Math.PI) / 180);
    for (const F of faces) {
      if (F.flat || !F.line) {
        const y = floor0 + top;
        addPolygon(roofs, F.poly.map(([x, z]) => [x, y, z] as V3), [0, 1, 0], [1, 0, 0], [0, 0, -1], (p) => ({ uv: [p[0], -p[2]], p1: R(1), p2: [0, 0, 0, 0], tint: deckTint, trim }));
        continue;
      }
      const Lf = F.line;
      const nrm = norm3([-tanP * Lf.m[0], 1, -tanP * Lf.m[1]]);
      const tng: V3 = [Lf.dir[0], 0, Lf.dir[1]];
      // Gables on near-rectangles: the ridge is held at the top (mm-level differences).
      const pts = F.poly.map(([x, z]) => [x, Math.min(floor0 + eave + tanP * distTo(Lf, [x, z]), style.roofForm === 'gable' ? floor0 + top : Infinity), z] as V3);
      addPolygon(roofs, pts, nrm, tng, [Lf.m[0], tanP, Lf.m[1]], (p) => ({ uv: [dot(sub([p[0], p[2]], Lf.p), Lf.dir), distTo(Lf, [p[0], p[2]]) / cosP], p1: R(0), p2: [0, 0, 0, 0], tint: roofTint, trim }));
    }
    // Gable: eaves on the long walls (run past the gable ends by the verge), verges on the ends.
    if (gable) addGableEaves(roofs, f, gable, floor0, eave, top, tanP, cosP, roofTint, trim, R);
    // Eaves overhang on every footprint edge: the roof plane continued outward, then a fascia.
    const out = offsetRing(f, ROOF.overhang);
    f.forEach((a, i) => {
      const bb = f[(i + 1) % f.length];
      if (len(sub(bb, a)) < 0.05 || gable) return;
      const o = outward(a, bb);
      const m: XZ = [-o[0], -o[1]];
      const dir = norm(sub(bb, a));
      const yE = floor0 + eave, yL = yE - tanP * ROOF.overhang;
      const nrm = norm3([-tanP * m[0], 1, -tanP * m[1]]);
      const A2 = out[i], B2 = out[(i + 1) % f.length];
      addPolygon(roofs, [[a[0], yE, a[1]], [bb[0], yE, bb[1]], [B2[0], yL, B2[1]], [A2[0], yL, A2[1]]], nrm, [dir[0], 0, dir[1]], [m[0], tanP, m[1]], (p) => ({ uv: [dot(sub([p[0], p[2]], a), dir), (dot(sub([p[0], p[2]], a), m)) / cosP], p1: R(0), p2: [0, 0, 0, 0], tint: roofTint, trim }));
      addPolygon(roofs, [[A2[0], yL, A2[1]], [B2[0], yL, B2[1]], [B2[0], yL - ROOF.fascia, B2[1]], [A2[0], yL - ROOF.fascia, A2[1]]], [o[0], 0, o[1]], [dir[0], 0, dir[1]], [0, 1, 0], (p) => ({ uv: [dot(sub([p[0], p[2]], A2), dir), p[1] - yL], p1: R(2), p2: [0, 0, 0, 0], tint: roofTint, trim }));
    });
  } else {
    // Flat deck inside a parapet: deck at the eave, inner parapet faces, coping on top.
    const inner = offsetRing(f, -PARAPET.thickness);
    const yD = floor0 + eave, yT = floor0 + top;
    for (const [i0, i1, i2] of triangulate(inner)) {
      addPolygon(roofs, [inner[i0], inner[i1], inner[i2]].map(([x, z]) => [x, yD, z] as V3), [0, 1, 0], [1, 0, 0], [0, 0, -1], (p) => ({ uv: [p[0], -p[2]], p1: R(c.heightPlaceholder ? 4 : 1), p2: [0, 0, 0, 0], tint: deckTint, trim }));
    }
    f.forEach((a, i) => {
      const j = (i + 1) % f.length;
      const bb = f[j];
      if (len(sub(bb, a)) < 0.05) return;
      const o = outward(a, bb);
      const dir = norm(sub(bb, a));
      const A2 = inner[i], B2 = inner[j];
      addPolygon(roofs, [[A2[0], yT, A2[1]], [B2[0], yT, B2[1]], [B2[0], yD, B2[1]], [A2[0], yD, A2[1]]], [-o[0], 0, -o[1]], [-dir[0], 0, -dir[1]], [0, 1, 0], (p) => ({ uv: [dot(sub([p[0], p[2]], A2), dir), p[1] - yD], p1: R(c.heightPlaceholder ? 4 : 3), p2: [0, 0, 0, 0], tint: deckTint, trim }));
      addPolygon(roofs, [[a[0], yT, a[1]], [bb[0], yT, bb[1]], [B2[0], yT, B2[1]], [A2[0], yT, A2[1]]], [0, 1, 0], [dir[0], 0, dir[1]], [0, 0, -1], (p) => ({ uv: [p[0], -p[2]], p1: R(c.heightPlaceholder ? 4 : 3), p2: [0, 0, 0, 0], tint: deckTint, trim }));
    });
  }

  return { osmId: b.osmId, classification: c, style, eave, top, storeys, storeyHeight, storeysBasis, pitchDeg, recordedHeight: b.height, floor0, roadFacing, frontEdge, notes, gable };
}

/** Verge overhang beyond a gable end (m). */
export const VERGE = 0.35;
/** The two roof planes of a gable: each half of the rectangle rises from its long wall. */
function gableFaces(f: XZ[], g: { long: [number, number] }): RoofFace[] {
  const line = (i: number): Line => { const a = f[i], b = f[(i + 1) % 4]; const o = outward(a, b); return { p: a, m: [-o[0], -o[1]], dir: norm(sub(b, a)), boundary: true }; };
  const [L0, L1] = g.long.map(line);
  return [[L0, L1], [L1, L0]].map(([Li, Lj]) => {
    const n: XZ = [Li.m[0] - Lj.m[0], Li.m[1] - Lj.m[1]];
    return { poly: clipHalf(f, n, dot(Li.p, Li.m) - dot(Lj.p, Lj.m)), line: Li, flat: false };
  });
}
/** Ridge of a gable, from the middle of one end wall to the other, extended by the verges. */
export function gableRidge(f0: XZ[], g: { ends: [number, number] }): [XZ, XZ] {
  const f = orient(f0);
  const mid = (i: number): XZ => { const a = f[i], b = f[(i + 1) % 4], o = outward(a, b); return [(a[0] + b[0]) / 2 + o[0] * VERGE, (a[1] + b[1]) / 2 + o[1] * VERGE]; };
  return [mid(g.ends[0]), mid(g.ends[1])];
}
function addGableEaves(roofs: MeshArrays, f: XZ[], g: { ends: [number, number]; long: [number, number] }, floor0: number, eave: number, top: number, tanP: number, cosP: number, roofTint: V3, trim: V3, R: (k: number, e?: number) => number[]) {
  const yE = floor0 + eave, yL = yE - tanP * ROOF.overhang, yT = floor0 + top;
  for (const i of g.long) {
    const a = f[i], bb = f[(i + 1) % 4];
    const o = outward(a, bb), m: XZ = [-o[0], -o[1]], dir = norm(sub(bb, a));
    const A: XZ = [a[0] - dir[0] * VERGE, a[1] - dir[1] * VERGE], B: XZ = [bb[0] + dir[0] * VERGE, bb[1] + dir[1] * VERGE];
    const A2: XZ = [A[0] + o[0] * ROOF.overhang, A[1] + o[1] * ROOF.overhang], B2: XZ = [B[0] + o[0] * ROOF.overhang, B[1] + o[1] * ROOF.overhang];
    const nrm = norm3([-tanP * m[0], 1, -tanP * m[1]]);
    addPolygon(roofs, [[A[0], yE, A[1]], [B[0], yE, B[1]], [B2[0], yL, B2[1]], [A2[0], yL, A2[1]]], nrm, [dir[0], 0, dir[1]], [m[0], tanP, m[1]], (p) => ({ uv: [dot(sub([p[0], p[2]], a), dir), dot(sub([p[0], p[2]], a), m) / cosP], p1: R(0), p2: [0, 0, 0, 0], tint: roofTint, trim }));
    addPolygon(roofs, [[A2[0], yL, A2[1]], [B2[0], yL, B2[1]], [B2[0], yL - ROOF.fascia, B2[1]], [A2[0], yL - ROOF.fascia, A2[1]]], [o[0], 0, o[1]], [dir[0], 0, dir[1]], [0, 1, 0], (p) => ({ uv: [dot(sub([p[0], p[2]], A2), dir), p[1] - yL], p1: R(2), p2: [0, 0, 0, 0], tint: roofTint, trim }));
  }
  // Verges: each roof plane continued past the gable wall, with a sloping barge board.
  for (const e of g.ends) {
    const a = f[e], bb = f[(e + 1) % 4];
    const o = outward(a, bb), dir = norm(sub(bb, a));
    const mid: XZ = [(a[0] + bb[0]) / 2, (a[1] + bb[1]) / 2];
    for (const [c, s] of [[a, 1], [bb, -1]] as [XZ, number][]) {
      // c: eave corner of this half; the plane rises towards mid (direction s * dir).
      const m: XZ = [dir[0] * s, dir[1] * s];
      const nrm = norm3([-tanP * m[0], 1, -tanP * m[1]]);
      const c2: XZ = [c[0] + o[0] * VERGE, c[1] + o[1] * VERGE], mid2: XZ = [mid[0] + o[0] * VERGE, mid[1] + o[1] * VERGE];
      addPolygon(roofs, [[c[0], yE, c[1]], [mid[0], yT, mid[1]], [mid2[0], yT, mid2[1]], [c2[0], yE, c2[1]]], nrm, [o[0], 0, o[1]], [m[0], tanP, m[1]], (p) => ({ uv: [dot(sub([p[0], p[2]], c), o), dot(sub([p[0], p[2]], c), m) / cosP], p1: R(0), p2: [0, 0, 0, 0], tint: roofTint, trim }));
      // Barge board along the verge edge, from the eave fascia up to the ridge.
      const c3: XZ = [c2[0] - m[0] * ROOF.overhang, c2[1] - m[1] * ROOF.overhang];
      for (const [p0, y0, p1, y1] of [[c3, yL, c2, yE], [c2, yE, mid2, yT]] as [XZ, number, XZ, number][]) {
        addPolygon(roofs, [[p0[0], y0, p0[1]], [p1[0], y1, p1[1]], [p1[0], y1 - ROOF.fascia, p1[1]], [p0[0], y0 - ROOF.fascia, p0[1]]], [o[0], 0, o[1]], [m[0], 0, m[1]], [0, 1, 0], (p) => ({ uv: [dot(sub([p[0], p[2]], p0), m), p[1] - y0], p1: R(2), p2: [0, 0, 0, 0], tint: roofTint, trim }));
      }
    }
  }
}

/**
 * District plan (deterministic, seeded by OSM id): each eligible building's look, re-picked with a
 * new salt where a neighbour within 40 m already has the same wall colour or the same roof colour
 * and style, with luxury villas capped at 6 % of houses and kept 90 m apart, and the offices given
 * different facade presets. UNKNOWN-height buildings get no look (they stay placeholders).
 */
export function planDistrict(buildings: KitBuilding[]): Map<number, Variation> {
  const info = buildings.map((b) => {
    const c = classify(b);
    const f = b.footprint;
    const est = b.height == null ? 1 : b.heightSource.startsWith('osm') ? Math.max(1, Math.round(b.height / 3.2)) : b.height >= 7.5 ? 2 : 1;
    return { b, c, est, cx: f.reduce((a, q) => a + q[0], 0) / f.length, cz: f.reduce((a, q) => a + q[1], 0) / f.length };
  }).filter((x) => !x.c.heightPlaceholder).sort((p, q) => p.b.osmId - q.b.osmId);
  const houses = info.filter((x) => x.c.archetype === 'H').length;
  return pickDistrict(info.map((x) => ({ osmId: x.b.osmId, x: x.cx, z: x.cz, archetype: x.c.archetype, storefront: x.c.storefront, storeys: x.est })), Math.max(1, Math.round(houses * 0.06)));
}
