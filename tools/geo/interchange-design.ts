/**
 * Wuse II Stages C.4-A.1 and C.4-A.2: the elevation design of an interchange, for any site (the pilot's site is in interchange-pilot.ts).
 * Given the OSM bridge ways and the roads below them it works out, from the OSM alignments (unchanged) and the tiles'
 * ground model:
 *   - each carriageway's deck profile: the design clearance over every point of every road below that lies under the
 *     deck's full width, and no steeper than maxGrade anywhere between its two tie-ins;
 *   - the ramps as one connected network, so ways that share an OSM node share its height. A ramp carries the deck's own
 *     surface height until it has separated from the deck (no step at a merge), then falls at no more than maxGrade;
 *   - how each ramp joins: 'taper' (it leaves at a shallow angle: the deck widens until the two part at a nose) or
 *     'square' (it meets the deck's edge at a steep angle: an opening in the parapet);
 *     Ramps may merge on either side of a deck; the walkway is always on the right, so only right-side merges cross it;
 *   - dropped kerbs where the walkway meets a crossing;
 *   - supports, expansion joints, drainage inlets, lamps, and lights under the deck over the roads below.
 * Every height and member size follows from DESIGN. Those are GAME DESIGN values, not survey data.
 */
import { groundAt } from './terrain-sample.ts';

export type XZ = [number, number];
export interface Way { id: number; tags: Record<string, string>; pts: XZ[] }
export interface Site {
  id: string; name: string;
  bridges: number[]; below: number[];
  reachM: number;
  /** ramps that stand on their own piers where they are raised (with the raised ramps they run straight into) */
  ownStructure: number[];
  /** a deck designed gentler than maxGrade (by bridge way): a ramp merging on the inside of a bend covers the deck's climb in less length */
  deckGrade?: Record<number, number>;
}

export const DESIGN = {
  clearanceM: 5.5, // approved: least vertical clearance over the roads below
  maxGrade: 0.06, // approved: steepest gradient on decks and raised ramps
  deckDepthM: 1.0, rampDepthM: 0.8, fasciaM: 0.35, // structural depth; depth at the thin outer edge of the slab
  verticalCurveM: 20, // smoothing length, applied twice, that rounds the deck's grade changes
  crossfallM: 15, // from a tie-in, the length over which the surface turns from lying on the ground to level across
  spanM: 30, rampSpanM: 18, // longest spans
  laneM: 3.5, shoulderM: 0.75, barrierM: 0.4, walkwayM: 1.8, parapetM: 0.3, // cross-section
  barrierHeightM: 0.9, railM: 0.35, walkwayKerbM: 0.15,
  guardBelowM: 0.6, // lower than this the edge has a steel guardrail instead of a concrete barrier
  columnM: 1.4, rampColumnM: 1.3, crossheadM: 1.2, plinthM: 1.0,
  pierClearM: 0.8, // clear distance from a column's face to the edge of any road surface below
  footingM: 4, footingDepthM: 1.5, abutmentM: 1.2,
  belowMarginM: 3, // the clearance plateau runs this far past the road below
  rampPierFromM: 2.2, // a ramp with its own structure stands on piers where at least this high
  lampSpacingM: 30, inletSpacingM: 20,
  crossingM: 3.2, // width of the pedestrian crossing just before a nose
  kerbRampM: 2.4, // length over which the walkway comes down to the road at a crossing (0.15 m: 1 in 16)
  poolM: 24, // side of the ground lit by one light under the deck
};
export type Design = typeof DESIGN;

export const key = (p: XZ) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
const hyp = Math.hypot;
const lenOf = (p: XZ[]) => p.slice(1).reduce((s, q, i) => s + hyp(q[0] - p[i][0], q[1] - p[i][1]), 0);
export const distTo = (p: XZ, l: XZ[]) => {
  let b = Infinity;
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], c = l[i], dx = c[0] - a[0], dz = c[1] - a[1], L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2));
    b = Math.min(b, hyp(a[0] + dx * t - p[0], a[1] + dz * t - p[1]));
  }
  return b;
};
/** A polyline by distance along it. */
export class Line {
  cum = [0]; pts: XZ[];
  constructor(pts: XZ[]) { this.pts = pts; for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
  get length() { return this.cum.at(-1)!; }
  seg(s: number): [number, number] { let i = 1; while (i < this.cum.length - 1 && this.cum[i] < s) i++; return [i, (s - this.cum[i - 1]) / (this.cum[i] - this.cum[i - 1] || 1)]; }
  at(s: number): XZ { const [i, f] = this.seg(s), a = this.pts[i - 1], b = this.pts[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; }
  dir(s: number, w = 3): XZ { const a = this.at(Math.max(0, s - w)), b = this.at(Math.min(this.length, s + w)), d = hyp(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; }
}
/** x east, z south: heading east, right is south */
const rightOf = (d: XZ): XZ => [-d[1], d[0]];
const along = (p: XZ, u: XZ, o: number): XZ => [p[0] + u[0] * o, p[1] + u[1] * o];

/**
 * One cross-section of a raised roadway. The running surface lies between offsets a (left) and b (right), along the unit
 * vector (ux, uz) from (x, z); ya, yb are its heights at those edges, d1 to d7 how far it departs from the straight line
 * between them at each eighth of the width (a wide ramp mouth follows the deck's dip there), and ga, gb the ground at the structure's outer edges.
 * lo / ro: that side's barrier is open (a ramp joins, or a crossing). walk: a walkway outside the right barrier.
 * key: a station that no level of detail may drop (2: no level but the far one).
 */
export interface Section {
  s: number; x: number; z: number; ux: number; uz: number; a: number; b: number;
  y: number; ya: number; yb: number; d1: number; d2: number; d3: number; d4: number; d5: number; d6: number; d7: number; /** height at the outer edge of a deck's walkway, less its kerb */ yo: number; g: number; ga: number; gb: number;
  kind: 'viaduct' | 'fill'; walk: 0 | 1; lo: 0 | 1; ro: 0 | 1; /** 2: kept at the near and medium levels only */ key?: 1 | 2;
  /** the walkway's height above the road: the kerb, coming down to 0 at a crossing */ wk: number;
}
const BOW = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'] as const, STRAIGHT = { d1: 0, d2: 0, d3: 0, d4: 0, d5: 0, d6: 0, d7: 0 };
export interface Support {
  kind: 'abutment' | 'pier'; s: number; x: number; z: number; lineDir: XZ; lineHalfM: number;
  columns: XZ[]; columnM: number; groundM: number; deckM: number; heightM: number; depthM: number; faceClearM: number | null;
}

/** A flush light under a deck, and the heights of the ground it lights (an n × n grid, poolM wide, rows along u). */
export interface UnderLight { x: number; y: number; z: number; ux: number; uz: number; road: number; n: number; sizeM: number; ground: number[] }

/** `ground`: height at (x, z), or null where nothing is built; the game's own ground unless a test brings another. */
export function designInterchange(site: Site, ways: Way[], widthOf: (id: number) => number, D: Design = DESIGN, ground: (x: number, z: number) => number | null = groundAt) {
  const byId = new Map(ways.map((w) => [w.id, w]));
  const links = ways.filter((w) => /_link$/.test(w.tags.highway ?? ''));
  const below = site.below.map((id) => ({ id, pts: byId.get(id)!.pts, half: widthOf(id) / 2 }));
  const halfRoad = D.laneM + D.shoulderM; // two lanes
  const outerL = halfRoad + D.barrierM, outerR = halfRoad + D.barrierM + D.walkwayM + D.parapetM;
  const G0 = (p: XZ) => ground(p[0], p[1]);
  const gnd = (p: XZ) => G0(p) ?? 0;
  const rampHalf = (id: number) => widthOf(id) / 2;

  // ------------------------------------------------------------------ decks
  /** the bridge way extended through the same-named one-way ways joined end to start */
  function chain(bridge: number) {
    const b = byId.get(bridge)!, name = b.tags.name, same = ways.filter((w) => w.tags.name === name && w.tags.oneway === 'yes');
    const parts = [b];
    for (let d = 0; d < site.reachM + 200;) { const nx = same.find((w) => !parts.includes(w) && key(w.pts[0]) === key(parts.at(-1)!.pts.at(-1)!)); if (!nx) break; parts.push(nx); d += lenOf(nx.pts); }
    for (let d = 0; d < site.reachM + 200;) { const pv = same.find((w) => !parts.includes(w) && key(w.pts.at(-1)!) === key(parts[0].pts[0])); if (!pv) break; parts.unshift(pv); d += lenOf(pv.pts); }
    const pts: XZ[] = [];
    for (const w of parts) w.pts.forEach((p, i) => { if (i || !pts.length) pts.push(p); });
    return { name, ways: parts.map((w) => w.id), line: new Line(pts) };
  }
  function smooth(y: number[], n: number) {
    const h = Math.floor(n / 2);
    return y.map((_, k) => { let a = 0, m = 0; for (let q = Math.max(0, k - h); q <= Math.min(y.length - 1, k + h); q++) { a += y[q]; m++; } return a / m; });
  }
  /** the lowest profile above y that is nowhere steeper than grade (1 m stations) */
  function envelope(y: number[], grade: number) {
    const o = y.slice();
    for (let k = 1; k < o.length; k++) o[k] = Math.max(o[k], o[k - 1] - grade);
    for (let k = o.length - 2; k >= 0; k--) o[k] = Math.max(o[k], o[k + 1] - grade);
    return o;
  }
  const decks = site.bridges.map((bridge) => {
    const c = chain(bridge), L = c.line, bw = byId.get(bridge)!, grade = Math.min(D.maxGrade, site.deckGrade?.[bridge] ?? D.maxGrade);
    const ends = [bw.pts[0], bw.pts.at(-1)!].map((p) => L.cum[L.pts.findIndex((q) => key(q) === key(p))]);
    const mid = (ends[0] + ends[1]) / 2;
    // only where there is ground: the built sections
    let s0 = Math.ceil(mid), s1 = s0;
    while (s0 - 1 >= Math.max(0, mid - site.reachM) && G0(L.at(s0 - 1)) != null) s0--;
    while (s1 + 1 <= Math.min(L.length, mid + site.reachM) && G0(L.at(s1 + 1)) != null) s1++;
    const S = Array.from({ length: s1 - s0 + 1 }, (_, k) => s0 + k);
    const P = S.map((s) => L.at(s)), T = S.map((s) => L.dir(s)), R = T.map(rightOf), G = P.map(gnd);
    // what the roads below need: at each station, the highest ground of any road surface under the deck's full width
    const req = S.map((s, k) => {
      let m = -Infinity;
      if (s < ends[0] - 20 || s > ends[1] + 20) return m;
      for (let o = -outerL; o <= outerR + 1e-6; o += 0.25) { const q = along(P[k], R[k], o); if (below.some((b) => distTo(q, b.pts) <= b.half)) m = Math.max(m, gnd(q) + D.clearanceM + D.deckDepthM); }
      return m;
    });
    const lift = req.map(() => 0); let Y: number[] = [];
    for (let it = 0; it < 40; it++) {
      const need = S.map((s) => { let m = -1e3; req.forEach((q, j) => { if (q > -1e9) m = Math.max(m, q + lift[j] - grade * Math.max(0, Math.abs(S[j] - s) - D.belowMarginM)); }); return m; });
      Y = envelope(smooth(smooth(need, D.verticalCurveM), D.verticalCurveM).map((y, k) => Math.max(y, G[k])), grade);
      let ok = true;
      req.forEach((q, j) => { if (q - Y[j] > 1e-6) { lift[j] += q - Y[j] + 0.005; ok = false; } });
      if (ok) break;
    }
    // the structure: from the bridge outwards to where the profile first meets the ground; beyond, the road is at grade
    let k0 = S.findIndex((s) => s >= mid), k1 = k0;
    while (k0 > 0 && Y[k0] - G[k0] > 0.001) k0--;
    while (k1 < S.length - 1 && Y[k1] - G[k1] > 0.001) k1++;
    for (let k = 0; k < S.length; k++) if (k <= k0 || k >= k1) Y[k] = G[k];
    const yAt = (s: number) => { const f = Math.max(0, Math.min(S.length - 1, s - s0)), i = Math.min(S.length - 2, Math.floor(f)); return Y[i] + (Y[i + 1] - Y[i]) * (f - i); };
    /** the road surface's height at a point off the centre line: level across, easing onto the ground at the tie-ins */
    const yOn = (s: number, p: XZ) => { const f = Math.max(0, 1 - Math.min(s - S[k0], S[k1] - s) / D.crossfallM); return yAt(s) + Math.min(1, f) * (gnd(p) - gnd(L.at(Math.max(s0, Math.min(s1, s))))); };
    const project = (p: XZ) => {
      let bk = 0, bd = Infinity;
      P.forEach((q, k) => { const d = hyp(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; bk = k; } });
      const dx = p[0] - P[bk][0], dz = p[1] - P[bk][1];
      return { s: S[bk] + dx * T[bk][0] + dz * T[bk][1], off: dx * R[bk][0] + dz * R[bk][1] };
    };
    return {
      bridge, name: c.name, ways: c.ways, lanes: Number(bw.tags.lanes ?? 0) || null, L, S, G, Y, req, s0, s1, tieA: S[k0], tieB: S[k1], vA: Math.ceil(ends[0]), vB: Math.floor(ends[1]), yAt, yOn, project,
      widen: { right: new Map<number, number>(), left: new Map<number, number>() }, openings: [] as { s0: number; s1: number; ramp: number; side: 1 | -1 }[],
      noses: [] as { s: number; ramp: number; inner: number; outer: number; dir: 1 | -1; joinS: number; side: 1 | -1 }[],
    };
  });
  type Deck = (typeof decks)[number];

  // ------------------------------------------------------------------ the ramp network (1 m nodes; OSM nodes shared)
  interface Node { p: XZ; g: number; y: number; fixed: boolean; adj: [number, number][]; run: boolean }
  const nodes: Node[] = [], nodeAt = new Map<string, number>();
  const addNode = (p: XZ, shared: boolean) => {
    const k = key(p);
    if (shared && nodeAt.has(k)) return nodeAt.get(k)!;
    const g = gnd(p); nodes.push({ p, g, y: g, fixed: false, adj: [], run: false });
    if (shared) nodeAt.set(k, nodes.length - 1);
    return nodes.length - 1;
  };
  const arms = new Map<number, { way: Way; ids: number[] }>();
  const joins: { deck: Deck; way: Way; s: number; end: 0 | 1 }[] = [];
  for (const d of decks) for (const w of links) for (const end of [0, 1] as const) {
    const p = w.pts[end ? w.pts.length - 1 : 0], i = d.L.pts.findIndex((q) => key(q) === key(p));
    if (i >= 0 && d.L.cum[i] > d.tieA - 60 && d.L.cum[i] < d.tieB + 60) joins.push({ deck: d, way: w, s: d.L.cum[i], end });
  }
  const queue = joins.map((j) => j.way);
  while (queue.length) {
    const w = queue.pop()!;
    if (arms.has(w.id) || w.pts.some((p) => G0(p) == null)) continue;
    const line = new Line(w.pts), n = Math.max(2, Math.round(line.length)), ids: number[] = [];
    for (let i = 0; i <= n; i++) {
      const id = addNode(line.at((line.length * i) / n), i === 0 || i === n); ids.push(id);
      if (i) { const a = ids[i - 1], L = hyp(nodes[id].p[0] - nodes[a].p[0], nodes[id].p[1] - nodes[a].p[1]); // the chord, which is what is built: at a bend the way itself is longer
        nodes[a].adj.push([id, L]); nodes[id].adj.push([a, L]); }
    }
    arms.set(w.id, { way: w, ids });
    const tips = [key(w.pts[0]), key(w.pts.at(-1)!)];
    for (const x of links) if (!arms.has(x.id) && [x.pts[0], x.pts.at(-1)!].some((p) => tips.includes(key(p)))) queue.push(x);
  }
  // how each ramp leaves its deck, and up to where it carries the deck's own height
  interface Merge { deck: Deck; way: Way; s: number; type: 'taper' | 'square'; side: 1 | -1; dir: 1 | -1; ids: number[]; sep: number }
  const merges: Merge[] = [];
  for (const j of joins) {
    const arm = arms.get(j.way.id); if (!arm) continue;
    const ids = j.end ? [...arm.ids].reverse() : arm.ids, pr = ids.map((i) => j.deck.project(nodes[i].p));
    const far = pr.find((q) => Math.abs(q.off) > 4) ?? pr.at(-1)!;
    const side = far.off < 0 ? -1 : 1, ds = far.s - j.s;
    const type = Math.atan2(Math.abs(far.off), Math.abs(ds)) > 0.7 ? 'square' : 'taper';
    const outer = side > 0 ? outerR : outerL;
    let sep = pr.findIndex((q) => (type === 'square' ? Math.abs(q.off) >= outer : Math.abs(q.off) - rampHalf(j.way.id) - D.barrierM >= outer));
    if (sep < 0) sep = ids.length - 1;
    for (let i = 0; i <= sep; i++) { const n = nodes[ids[i]]; n.fixed = true; n.y = j.deck.yOn(pr[i].s, n.p); }
    merges.push({ deck: j.deck, way: j.way, s: j.s, type, side, dir: ds < 0 ? -1 : 1, ids, sep });
  }
  // heights: never below the ground, never steeper than maxGrade away from any merge. Grade changes are rounded by
  // averaging neighbours; that pulls a raised junction of ramps down, so such a junction is lifted until every arm is
  // within maxGrade again.
  const lifted = new Map<number, number>(), base = nodes.map((n) => n.y);
  function solveHeights() { for (let pass = 0; pass < 40; pass++) {
    nodes.forEach((n, i) => { n.run = false; n.y = base[i]; });
    const relax = () => {
      for (let changed = true, it = 0; changed && it < 3000; it++) {
        changed = false;
        for (const n of nodes) for (const [j, L] of n.adj) if (!nodes[j].fixed && nodes[j].y < n.y - D.maxGrade * L - 1e-6) { nodes[j].y = n.y - D.maxGrade * L; changed = true; }
      }
    };
    relax(); for (const [i, v] of lifted) nodes[i].y += v; relax();
    // the raised run: connected to a merge where the deck is raised; everything else stays on the ground
    const go = merges.flatMap((m) => m.ids.slice(0, m.sep + 1)).filter((i) => nodes[i].y - nodes[i].g > 0.05);
    while (go.length) { const i = go.pop()!; if (nodes[i].run) continue; nodes[i].run = true; for (const [j] of nodes[i].adj) if (!nodes[j].run && nodes[j].y - nodes[j].g > 0.001) go.push(j); }
    for (const n of nodes) if (!n.run && !n.fixed) n.y = n.g;
    for (let it = 0; it < 80; it++) { // (weighted by distance, so an even slope stays even where nodes are closer together)
      const ny = nodes.map((n) => (n.run && !n.fixed ? Math.max(n.g, (n.y + n.adj.reduce((t, [j, L]) => t + nodes[j].y / L, 0) / n.adj.reduce((t, [, L]) => t + 1 / L, 0)) / 2) : n.y));
      nodes.forEach((n, i) => { n.y = ny[i]; });
    }
    let ok = true;
    nodes.forEach((n, i) => { if (n.run && n.adj.length > 2) { const steep = Math.max(...n.adj.map(([j, L]) => { let w = 0, from = i, at = j; w = (nodes[j].y - n.y) / L; for (let k = 0; k < 12; k++) { const nx = nodes[at].adj.find(([q]) => q !== from); if (!nx) break; w = Math.max(w, (nodes[nx[0]].y - nodes[at].y) / nx[1]); from = at; at = nx[0]; } return w; })); if (steep > D.maxGrade + 2e-4) { lifted.set(i, (lifted.get(i) ?? 0) + 0.05); ok = false; } } });
    if (ok) break;
  } }
  solveHeights();
  const raised = (id: number) => nodes[id].y - nodes[id].g > 0.02;

  // ------------------------------------------------------------------ ramp roadways, from each raised merge outwards
  interface Roadway { osmIds: number[]; merge: Merge; ids: number[]; line: Line; endsOn: { roadway: number; at: number } | null; opening?: { roadway: number; s0: number; s1: number; side: number; e: XZ; u: XZ } }
  const used = new Set<number>(), roadways: Roadway[] = [], owner = new Map<number, { r: number; i: number }>();
  const merged = [...merges.filter((m) => m.type === 'taper'), ...merges.filter((m) => m.type === 'square')].filter((m) => raised(m.ids[m.sep]));
  for (const m of merged) {
    if (used.has(m.way.id)) continue;
    const ids = m.ids.slice(), osmIds = [m.way.id]; used.add(m.way.id);
    let endsOn: Roadway['endsOn'] = null;
    for (;;) { // onward along the straightest link
      const tip = ids.at(-1)!, o = owner.get(tip);
      if (o) { endsOn = { roadway: o.r, at: o.i }; break; }
      const prev = nodes[ids.at(-5) ?? ids[0]].p, t = nodes[tip].p, h: XZ = [t[0] - prev[0], t[1] - prev[1]];
      const nx = [...arms.values()].filter((a) => !used.has(a.way.id) && (a.ids[0] === tip || a.ids.at(-1) === tip)).map((a) => {
        const q = a.ids[0] === tip ? a.ids : [...a.ids].reverse(), e = nodes[q[Math.min(5, q.length - 1)]].p, v: XZ = [e[0] - t[0], e[1] - t[1]];
        return { a, q, cos: (v[0] * h[0] + v[1] * h[1]) / (hyp(...v) * hyp(...h)) };
      }).sort((a, b) => b.cos - a.cos)[0];
      if (!nx || nx.cos < 0.6) break;
      used.add(nx.a.way.id); osmIds.push(nx.a.way.id); ids.push(...nx.q.slice(1));
    }
    const r = roadways.length;
    ids.forEach((id, i) => { if (!owner.has(id)) owner.set(id, { r, i }); });
    roadways.push({ osmIds, merge: m, ids, line: new Line(ids.map((i) => nodes[i].p)), endsOn });
  }
  const heightOn = (r: Roadway, d: number) => { const [i, f] = r.line.seg(d), a = nodes[r.ids[i - 1]].y; return a + (nodes[r.ids[i]].y - a) * f; };

  /**
   * Where a ramp that ends on another meets that ramp's edge: the distance along it (d) and along the other (hs). It has to
   * arrive at the other's height THERE, which on a sloping ramp is not the height of the OSM node they share.
   */
  function contact(r: Roadway) {
    const H = roadways[r.endsOn!.roadway].line, half = rampHalf(r.merge.way.id); let d = r.line.length, hs = 0, bd = Infinity;
    while (d > r.line.cum[r.merge.sep] && distTo(r.line.at(d), H.pts) < half + D.barrierM) d -= 0.1;
    const q = r.line.at(d);
    for (let s = 0; s <= H.length; s += 0.25) { const z = H.at(s), dd = hyp(z[0] - q[0], z[1] - q[1]); if (dd < bd) { bd = dd; hs = s; } }
    return { d, hs };
  }
  for (const r of roadways) {
    if (!r.endsOn || !raised(r.ids.at(-1)!)) continue;
    const onto = roadways[r.endsOn.roadway], d0 = r.line.cum[r.merge.sep], c = contact(r), steep = (y: number[]) => Math.max(...y.slice(1).map((v, i) => Math.abs(v - y[i]) / (r.line.cum[i + 1] - r.line.cum[i])));
    for (let pass = 0; ; pass++) {
      // the difference at the edge, spread evenly over the ramp's free length
      const miss = heightOn(onto, c.hs) - heightOn(r, c.d), y = r.ids.map((id, i) => nodes[id].y + miss * Math.max(0, Math.min(1, (r.line.cum[i] - d0) / (c.d - d0))));
      const to = y.findIndex((_, k) => r.line.cum[k] >= c.d);
      if (steep(y.slice(0, to + 1)) <= D.maxGrade + 1e-4) { r.ids.slice(0, -1).forEach((id, i) => { if (r.line.cum[i] > d0) nodes[id].y = y[i]; }); break; }
      if (pass > 40) throw new Error(`ramp ${r.osmIds.join('+')} cannot reach the ramp it ends on within the maximum grade`);
      lifted.set(r.ids.at(-1)!, (lifted.get(r.ids.at(-1)!) ?? 0) + 0.05); solveHeights(); // too steep: the junction is designed higher
    }
  }

  // ------------------------------------------------------------------ openings and widening of the decks
  const mouthHalf = (id: number) => rampHalf(id) + 2.5; // a square mouth is flared 2.5 m each side
  for (const m of merged) {
    const d = m.deck, half = rampHalf(m.way.id);
    if (m.type === 'square') { const q = d.project(nodes[m.ids[m.sep]].p); d.openings.push({ s0: q.s - mouthHalf(m.way.id), s1: q.s + mouthHalf(m.way.id), ramp: m.way.id, side: m.side }); continue; }
    // offsets towards the merge's own side, so left and right work alike
    const outer = m.side > 0 ? outerR : outerL, widen = m.side > 0 ? d.widen.right : d.widen.left;
    const pr = m.ids.slice(0, m.sep + 1).map((i) => { const q = d.project(nodes[i].p); return { s: q.s, off: q.off * m.side }; }), n = pr.at(-1)!, b = pr[Math.max(0, pr.length - 6)];
    const w = half * hyp(n.off - b.off, n.s - b.s) / (Math.abs(n.s - b.s) || 1); // half its width, measured square to the deck
    const offAt = (s: number) => { if ((s - m.s) * m.dir <= 0) return pr[0].off; for (let i = 1; i < pr.length; i++) if ((pr[i - 1].s - s) * (pr[i].s - s) <= 0) { const f = (s - pr[i - 1].s) / (pr[i].s - pr[i - 1].s || 1); return pr[i - 1].off + (pr[i].off - pr[i - 1].off) * f; } return pr.at(-1)!.off; };
    const sN = m.dir > 0 ? Math.floor(n.s) : Math.ceil(n.s);
    for (let s = Math.round(m.s); (sN - s) * m.dir >= 0; s += m.dir) { const o = offAt(s) + w; if (o > halfRoad) widen.set(s, Math.max(widen.get(s) ?? 0, o)); }
    const o = offAt(sN), inner = Math.max(outer + D.barrierM, o - w);
    widen.set(sN, inner + 2 * w); d.noses.push({ s: sN, ramp: m.way.id, inner, outer: inner + 2 * w, dir: m.dir, joinS: m.s, side: m.side });
  }

  // ------------------------------------------------------------------ sections
  const CROSS = D.crossingM; // the pedestrian crossing's width, just before a nose
  /** where the walkway is interrupted by a crossing: before each right-hand nose, and at each right-hand mouth */
  const crossings = (d: Deck) => [...d.noses.filter((n) => n.side > 0).map((n) => (n.dir > 0 ? [n.s - CROSS, n.s] : [n.s, n.s + CROSS])), ...d.openings.filter((o) => o.side > 0).map((o) => [o.s0, o.s1])];
  /** the heights across a section whose surface is h(offset) */
  const across = (a: number, b: number, h: (o: number) => number) => { const ya = h(a), yb = h(b), q = { ya, yb, ...STRAIGHT }; BOW.forEach((k, i) => { const f = (i + 1) / 8; q[k] = h(a + (b - a) * f) - ya - (yb - ya) * f; }); return q; };
  /** lean a section's surface towards another's shape: f = 1 at that section, 0 where it is level again */
  const blend = (q: Section, to: Section, f: number) => { q.ya += (to.ya - to.y) * f; q.yb += (to.yb - to.y) * f; for (const k of BOW) q[k] += to[k] * f; };
  const deckSections = decks.map((d) => {
    const zones = crossings(d);
    const walkKerb = (s: number) => D.walkwayKerbM * Math.max(0, Math.min(1, ...zones.map(([p, q]) => Math.max(p - s, s - q) / D.kerbRampM)));
    /** the running surface's half width on one side */
    const half = (side: 1 | -1, s: number) => {
      const w = side > 0 ? d.widen.right : d.widen.left, v = (k: number) => Math.max(halfRoad, w.get(k) ?? 0), k = Math.floor(s + 1e-9), f = s - k;
      return f < 1e-6 ? v(k) : v(k) + (v(k + 1) - v(k)) * f;
    };
    const make = (s: number, a: number, b: number, o: Partial<Section>): Section => {
      const p = d.L.at(s), u = rightOf(d.L.dir(s)), y = d.yAt(s), g = gnd(p);
      return { s, x: p[0], z: p[1], ux: u[0], uz: u[1], a: -a, b, y, ...across(-a, b, (o) => d.yOn(s, along(p, u, o))), yo: d.yOn(s, along(p, u, b + outerR - halfRoad)), g, ga: Math.min(g, gnd(along(p, u, -a - D.barrierM))), gb: Math.min(g, gnd(along(p, u, b + outerR - halfRoad))), kind: 'fill', walk: 1, lo: 0, ro: 0, wk: walkKerb(s), ...o };
    };
    const out: Section[] = [];
    const marks = new Set<number>([d.tieA, d.tieB, d.vA, d.vB, ...d.openings.flatMap((o) => [o.s0, o.s1]), ...d.noses.map((n) => n.s), ...zones.flat()]);
    // the foot and head of every dropped kerb: wanted up close, not at a distance
    const kerbs = new Set(zones.flatMap(([p, q]) => [p - D.kerbRampM, q + D.kerbRampM]).filter((s) => s > d.tieA && s < d.tieB && !marks.has(s)));
    const within = (s: number, side: 1 | -1) => d.openings.some((o) => o.side === side && s > o.s0 && s < o.s1);
    const inCrossing = (s: number) => zones.some(([p, q]) => s > p && s < q);
    const flags = (s: number): Partial<Section> => ({ ro: inCrossing(s) ? 1 : 0, lo: within(s, -1) ? 1 : 0, walk: within(s, 1) ? 0 : 1, kind: s > d.vA && s < d.vB ? 'viaduct' : 'fill' });
    for (const s of [...new Set([...d.S.filter((q) => q >= d.tieA && q <= d.tieB), ...marks, ...kerbs])].sort((a, b) => a - b)) {
      if (!marks.has(s)) { out.push(make(s, half(-1, s), half(1, s), { ...flags(s), ...(kerbs.has(s) ? { key: 2 as const } : {}) })); continue; }
      // where the section changes, one station ends the stretch before and a second one starts the next
      const edge = (side: 1 | -1, after: 1 | -1) => (d.noses.some((n) => n.s === s && n.side === side && n.dir === after) ? halfRoad : half(side, s));
      if (s > d.tieA) out.push(make(s, edge(-1, -1), edge(1, -1), { ...flags(s - 0.01), key: 1 }));
      if (s < d.tieB) out.push(make(s, edge(-1, 1), edge(1, 1), { ...flags(s + 0.01), key: 1 }));
    }
    return out;
  });
  const rampSections = roadways.map((r) => {
    const m = r.merge, d0 = m.deck, half = rampHalf(m.way.id), L = r.line, out: Section[] = [];
    const make = (d: number, o: Partial<Section> = {}): Section => {
      const p = L.at(d), u = rightOf(L.dir(d, 2)), y = heightOn(r, d), g = gnd(p);
      const q = { s: d, x: p[0], z: p[1], ux: u[0], uz: u[1], a: -half, b: half, y, ya: y, yb: y, ...STRAIGHT, yo: y, g, ga: 0, gb: 0, kind: 'fill' as const, walk: 0 as const, lo: 0 as const, ro: 0 as const, wk: 0, ...o };
      const gA = gnd(along([q.x, q.z], [q.ux, q.uz], q.a - D.barrierM)), gB = gnd(along([q.x, q.z], [q.ux, q.uz], q.b + D.barrierM));
      return { ...q, ga: Math.min(g, gA), gb: Math.min(g, gB) };
    };
    const dStart = L.cum[m.sep];
    let dEnd = L.length;
    for (let i = m.sep + 1; i < r.ids.length; i++) if (!raised(r.ids[i])) { dEnd = L.cum[i]; break; }
    const onto = r.endsOn && dEnd === L.length ? roadways[r.endsOn.roadway] : null;
    const meet = onto ? contact(r) : null;
    if (meet) dEnd = meet.d;
    // the first section lies on the deck's own line, so the two surfaces share their edge exactly
    if (m.type === 'taper') {
      const n = d0.noses.find((q) => q.ramp === m.way.id)!, p = d0.L.at(n.s), u = rightOf(d0.L.dir(n.s)), f = m.dir, c = (m.side * (n.inner + n.outer)) / 2, h = (n.outer - n.inner) / 2, q = along(p, u, c), yo = (o: number) => d0.yOn(n.s, along(p, u, o));
      out.push(make(dStart, { x: q[0], z: q[1], ux: u[0] * f, uz: u[1] * f, a: -h, b: h, y: yo(c), ...across(-h, h, (v) => yo(c + v * f)), key: 1 }));
    } else {
      // heading out from the deck's right side, the ramp's right points back along the deck; from its left side, forwards
      const s = d0.project(L.at(dStart)).s, p = d0.L.at(s), t = d0.L.dir(s), q = along(p, rightOf(t), m.side > 0 ? outerR : -outerL), w = mouthHalf(m.way.id), k = -m.side;
      out.push(make(dStart, { x: q[0], z: q[1], ux: t[0] * k, uz: t[1] * k, a: -w, b: w, y: d0.yOn(s, q), ...across(-w, w, (o) => d0.yOn(s + o * k, along(q, t, o * k))), key: 1 }));
    }
    const first = out[0];
    for (let d = Math.ceil(dStart) + 1; d < dEnd - 0.6; d += 1) {
      const t = d - dStart, q = make(d), f = Math.max(0, 1 - t / 8), e = m.type === 'square' ? 2.5 * Math.max(0, 1 - t / 5) ** 2 : 0;
      q.a -= e; q.b += e; blend(q, first, f); out.push(q);
    }
    if (onto && meet) {
      // the last section lies on the other ramp's edge
      const H = onto.line, q = L.at(dEnd), hs = meet.hs;
      const t = H.dir(hs), u = rightOf(t), pp = H.at(hs), side = (q[0] - pp[0]) * u[0] + (q[1] - pp[1]) * u[1] < 0 ? -1 : 1, rd = L.dir(dEnd, 2), me = rightOf(rd), al = me[0] * t[0] + me[1] * t[1] < 0 ? -1 : 1;
      const w = Math.min(6, half / Math.max(0.4, Math.abs(rd[0] * t[1] - rd[1] * t[0])) + 0.8), e = along(pp, u, (half + D.barrierM) * side);
      // where the other ramp's own cross-section meets this line exactly at the two corners: the road may bend inside the
      // opening, and cutting it simply w metres either way left a sliver of its surface outside the barrier
      const reach = (s: number) => { const c = H.at(s), n = rightOf(H.dir(s, 2)), k = ((e[0] - c[0]) * u[0] + (e[1] - c[1]) * u[1]) / (n[0] * u[0] + n[1] * u[1]); return (c[0] + n[0] * k - e[0]) * t[0] + (c[1] + n[1] * k - e[1]) * t[1]; };
      const cutAt = (want: number) => { let lo = hs - w - 4, hi = hs + w + 4; for (let i = 0; i < 40; i++) { const m2 = (lo + hi) / 2; if (reach(m2) < want) lo = m2; else hi = m2; } return (lo + hi) / 2; };
      const s0 = cutAt(-w), s1 = cutAt(w);
      const last = make(dEnd, { x: e[0], z: e[1], ux: t[0] * al, uz: t[1] * al, a: -w, b: w, y: heightOn(onto, cutAt(0)), ...across(-w, w, (o) => heightOn(onto, cutAt(o * al))), key: 1 });
      // over the last 8 m the surface turns to lie in the other ramp's
      for (const s of out.slice(1)) { const f = Math.max(0, 1 - (dEnd - s.s) / 8); blend(s, last, f); }
      // a square section that crosses the (skewed) last one would fold the surface over itself: every corner of the last
      // has to lie ahead of the section before it, and that section's corners short of the other ramp's edge
      const corner = (c: Section, right: boolean) => along([c.x, c.z], [c.ux, c.uz], right ? c.b + D.barrierM : c.a - D.barrierM);
      const folds = (c: Section) => [false, true].some((rt) => { const p = corner(c, rt), l = corner(last, rt); return ((p[0] - e[0]) * u[0] + (p[1] - e[1]) * u[1]) * side < 0.15 || (l[0] - c.x) * c.uz - (l[1] - c.z) * c.ux < 0.15; });
      while (out.length > 1 && folds(out.at(-1)!)) out.pop();
      out.push(last);
      r.opening = { roadway: r.endsOn!.roadway, s0, s1, side, e, u };
    } else out.push(make(dEnd, { key: 1 }));
    return out;
  });
  // the opening in a ramp's barrier where another ramp meets it
  for (const r of roadways) {
    const o = r.opening; if (!o) continue;
    const sec = rampSections[o.roadway], flag = o.side > 0 ? { ro: 1 as const } : { lo: 1 as const };
    const at = (s: number): Section => {
      const i = Math.max(1, sec.findIndex((q) => q.s >= s)), p = sec[i - 1], n = sec[i], f = (s - p.s) / (n.s - p.s || 1), out = { ...p, s, key: 1 as const };
      for (const k of ['x', 'z', 'ux', 'uz', 'a', 'b', 'y', 'ya', 'yb', ...BOW, 'g', 'ga', 'gb'] as const) out[k] = p[k] + (n[k] - p[k]) * f;
      return out;
    };
    // (from the road itself, not between stations: the corners have to match the arriving ramp's)
    const H = roadways[o.roadway].line, exact = (s: number): Section => { const c = H.at(s), n = rightOf(H.dir(s, 2)), y = heightOn(roadways[o.roadway], s); return { ...at(s), x: c[0], z: c[1], ux: n[0], uz: n[1], y, ya: y, yb: y, ...STRAIGHT, yo: y }; };
    const A = exact(o.s0), B = exact(o.s1);
    // the open edge lies on the ramp's end line, so the two surfaces meet (the road itself may bend here); they lap by 3 cm, which closes the hairline
    const open = (q: Section): Section => { const t = ((o.e[0] - q.x) * o.u[0] + (o.e[1] - q.z) * o.u[1]) / (q.ux * o.u[0] + q.uz * o.u[1]); return { ...q, ...flag, ...(o.side > 0 ? { b: t - D.barrierM + 0.03 } : { a: t + D.barrierM - 0.03 }) }; };
    rampSections[o.roadway] = [...sec.filter((q) => q.s < o.s0), A, open(A), ...sec.filter((q) => q.s > o.s0 && q.s < o.s1).map(open), open(B), B, ...sec.filter((q) => q.s > o.s1)];
  }
  // own structure: the named ramps, and the raised ramps they run into, stand on piers where high enough
  const onPiers = new Set<number>();
  roadways.forEach((r, i) => { if (r.osmIds.some((id) => site.ownStructure.includes(id))) { onPiers.add(i); if (r.endsOn) onPiers.add(r.endsOn.roadway); } });
  rampSections.forEach((sec, i) => {
    if (!onPiers.has(i)) return;
    let last = -1; sec.forEach((q, k) => { if (q.y - q.g >= D.rampPierFromM) last = k; });
    sec.forEach((q, k) => { if (k <= last) q.kind = 'viaduct'; });
    if (last >= 0 && last < sec.length - 1) { sec[last].key = 1; sec.splice(last + 1, 0, { ...sec[last], kind: 'fill' }); }
  });

  // ------------------------------------------------------------------ supports
  const groundLinks = links.map((w) => ({ id: w.id, pts: w.pts, half: rampHalf(w.id) }));
  const clearOf = (p: XZ, roads: { pts: XZ[]; half: number }[]) => Math.min(...roads.map((b) => distTo(p, b.pts) - b.half));
  const deckSupports = decks.map((d) => {
    const roads = [...below, ...groundLinks.filter((l) => !roadways.some((r) => r.osmIds.includes(l.id)))];
    const make = (s: number, kind: Support['kind']): Support => {
      const u = rightOf(d.L.dir(s)), c = along(d.L.at(s), u, (outerR - outerL) / 2);
      let dir = u, bd = Infinity; // parallel to the nearest road below (a skewed pier); an abutment is square to its fill
      if (kind === 'pier') for (const b of below) for (let i = 1; i < b.pts.length; i++) { const dd = distTo(c, [b.pts[i - 1], b.pts[i]]); if (dd < bd) { bd = dd; const L = hyp(b.pts[i][0] - b.pts[i - 1][0], b.pts[i][1] - b.pts[i - 1][1]); dir = [(b.pts[i][0] - b.pts[i - 1][0]) / L, (b.pts[i][1] - b.pts[i - 1][1]) / L]; } }
      if (dir[0] * u[0] + dir[1] * u[1] < 0) dir = [-dir[0], -dir[1]];
      const half = ((outerL + outerR) / 2 - (kind === 'pier' ? 1.2 : 0)) / Math.abs(dir[0] * u[0] + dir[1] * u[1]);
      const columns = kind === 'pier' ? [-1, 1].map((k) => along(c, dir, (half - 1.5) * k)) : [];
      const face = kind === 'pier' ? Math.min(...columns.map((q) => clearOf(q, roads))) - D.columnM / 2 : Math.min(...[-1, -0.5, 0, 0.5, 1].map((k) => clearOf(along(c, dir, half * k), roads))) - D.abutmentM / 2;
      const g = Math.min(gnd(c), ...columns.map(gnd)), y = d.yAt(s);
      return { kind, s, x: c[0], z: c[1], lineDir: dir, lineHalfM: half, columns, columnM: D.columnM, groundM: g, deckM: y, heightM: y - D.deckDepthM - g, depthM: D.deckDepthM, faceClearM: face };
    };
    const free: number[] = [];
    for (let s = d.vA + 6; s <= d.vB - 6; s += 0.5) if (make(s, 'pier').faceClearM! >= D.pierClearM) free.push(s);
    // the fewest piers: each time the farthest clear place within a span, centred in its median where that is narrow
    const out = [make(d.vA, 'abutment')]; let at = d.vA;
    while (d.vB - at > D.spanM) {
      const c = free.filter((s) => s > at + 4 && s <= at + D.spanM);
      if (!c.length) throw new Error(`${d.bridge}: no clear pier position within ${D.spanM} m after s=${at}`);
      let lo = c.at(-1)!, hi = lo; while (free.includes(lo - 0.5)) lo -= 0.5; while (free.includes(hi + 0.5)) hi += 0.5;
      const mid = Math.round(lo + hi) / 2; at = hi - lo < 12 && mid - at <= D.spanM ? mid : c.at(-1)!; out.push(make(at, 'pier'));
    }
    out.push(make(d.vB, 'abutment'));
    return out;
  });
  const rampSupports = rampSections.map((sec, i) => {
    const v = sec.filter((q) => q.kind === 'viaduct'); if (!v.length) return [];
    const r = roadways[i], half = rampHalf(r.merge.way.id), a = v[0].s, b = v.at(-1)!.s;
    const make = (s: number, kind: Support['kind']): Support => {
      const q = v.reduce((x, y) => (Math.abs(y.s - s) < Math.abs(x.s - s) ? y : x)), c: XZ = [q.x, q.z];
      return { kind, s: q.s, x: c[0], z: c[1], lineDir: [q.ux, q.uz], lineHalfM: kind === 'abutment' ? (q.b - q.a) / 2 + D.barrierM : half - 0.4, columns: kind === 'pier' ? [c] : [], columnM: D.rampColumnM, groundM: gnd(c), deckM: q.y, heightM: q.y - D.rampDepthM - gnd(c), depthM: D.rampDepthM, faceClearM: kind === 'pier' ? clearOf(c, below) - D.rampColumnM / 2 : null };
    };
    const n = Math.max(2, Math.ceil((b - a) / D.rampSpanM)), out: Support[] = [];
    if (r.merge.type === 'taper') out.push(make(a, 'abutment')); // (a square mouth rests on the deck's own wall)
    for (let k = 1; k < n; k++) out.push(make(a + ((b - a) * k) / n, 'pier'));
    if (!r.endsOn) out.push(make(b, 'abutment')); // (a ramp that ends on another rests on it)
    return out;
  });

  // ------------------------------------------------------------------ joints, drainage, lighting
  const furniture = decks.map((d, i) => {
    const busy = (s: number) => d.openings.some((o) => s > o.s0 - 2 && s < o.s1 + 2) || d.noses.some((n) => Math.abs(s - n.s) < 5);
    const lamps: number[] = [], inlets: number[] = [], piers = deckSupports[i].filter((p) => p.kind === 'pier');
    for (let s = d.tieA + 18; s < d.tieB - 12; s += D.lampSpacingM) { let q = s; while (busy(q)) q++; lamps.push(q); }
    for (let s = d.tieA + 14; s < d.tieB - 6; s += D.inletSpacingM) inlets.push(s);
    return { lamps, inlets, joints: [d.vA, ...(piers.length ? [piers[Math.floor(piers.length / 2)].s] : []), d.vB] };
  });
  /** two lights under each deck over every road below it, above the middle of that road */
  const underLights = decks.map((d) => below.flatMap((b) => [-0.45, 0.75].map((f): UnderLight | null => {
    const o = f * halfRoad; let s = -1, bd = Infinity;
    for (let q = d.vA + 1; q <= d.vB - 1; q += 0.5) { const dd = distTo(along(d.L.at(q), rightOf(d.L.dir(q)), o), b.pts); if (dd < bd) { bd = dd; s = q; } }
    if (bd > 0.6) return null; // this road does not pass under this deck
    const t = d.L.dir(s), u = rightOf(t), p = along(d.L.at(s), u, o), n = 9, grid: number[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) grid.push(gnd(along(along(p, u, (i / (n - 1) - 0.5) * D.poolM), t, (j / (n - 1) - 0.5) * D.poolM)));
    return { x: p[0], y: d.yOn(s, p) - D.deckDepthM, z: p[1], ux: u[0], uz: u[1], road: b.id, n, sizeM: D.poolM, ground: grid };
  })).filter((x): x is UnderLight => x != null));
  return { decks, deckSections, deckSupports, roadways, rampSections, rampSupports, merges, furniture, underLights, crossings: decks.map(crossings), nodes, gnd, outerL, outerR, halfRoad, below, rampHalf, heightOn };
}
