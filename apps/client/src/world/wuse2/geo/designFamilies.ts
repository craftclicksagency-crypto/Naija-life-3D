/**
 * Design-family architecture as real geometry (dev viewer only). Pure functions, no three.js
 * (tests/geo/design-families.test.ts).
 *
 * The families (familyPresets.ts) carry over the design principles of the user's reference GLB:
 * rusticated stone courses with chamfered joints, quoins, string courses, friezes and stepped
 * cornices with modillions, stone surrounds and keystones, pilasters, balconies and canopies, all
 * with real depth instead of paint. They are ARTISTIC interpretations: the footprint, wall planes,
 * recorded height and roof envelope are unchanged. Projections follow the GEO-3B.2 clearance rule:
 * nothing below 0.5 m stands on a road surface or sidewalk; between 0.5 and 2.4 m only shallow
 * trim (≤ 6 cm) may project over one; canopies, balconies and cornices start above 2.4 m and are
 * shortened or left out where they would reach a road surface or come near the carriageway.
 */
import {
  LAYER, PLINTH, ROOF, addPolygon, hexRgb, len, norm3, orient, outward, packGround, packStyle, sub,
  type BuildOptions, type KitBuilding, type Massing, type MeshArrays, type V3, type VertAttrs,
} from './buildingKit.ts';
import { boxK, boxS, mulV, quadS, type SimpleMesh } from './meshOps.ts';
import { FAMILIES, FAMILY_INDEX, type FamilyPreset } from './familyPresets.ts';
import type { Opening } from './buildingDetail.ts';

/** Shader flags (vP2.w): 16 openings are geometry, 32 granite finish, 256 ARTISTIC design element. */
const FL = { geo: 16, granite: 32, art: 256 };

export interface FamilyContext {
  openings: Opening[];
  /** Per footprint edge: a road surface or sidewalk touches the wall. */
  roadEdge: boolean[];
  near: boolean;
  always: boolean;
  /** Bottom of the walls (below floor0) and wall top, both relative to floor0. */
  vb: number;
  wallTop: number;
  pitched: boolean;
}
export interface FamilyOutput { trim: MeshArrays; trimThin: MeshArrays; walls: MeshArrays; metal: SimpleMesh; glass: SimpleMesh }
export interface FamilyReport { family: string; pieces: Record<string, number>; skipped: string[] }

const familyOf = (index: number): FamilyPreset | undefined => Object.values(FAMILIES).find((f) => FAMILY_INDEX[f.id] === index);

/** Family geometry for one building. */
export function buildFamilyDetail(b: KitBuilding, m: Massing, opt: BuildOptions, out: FamilyOutput, ctx: FamilyContext): FamilyReport | null {
  const fam = familyOf(m.style.family);
  if (!fam || fam.id === 'boutique') return null; // the boutique is assembled from the GLB (glbFacade.ts)
  const f = orient(b.footprint);
  const st = m.style;
  const sH = m.storeyHeight, floor0 = m.floor0;
  const onRoad = opt.onRoadSurface ?? (() => false);
  const stone = hexRgb(fam.stone), trim = hexRgb(st.trim), wallTint = hexRgb(st.wall);
  const stoneLayer = LAYER[fam.stoneLayer];
  const seed = (b.osmId % 997) / 1000;
  const report: FamilyReport = { family: fam.id, pieces: {}, skipped: [] };
  const count = (k: string, n = 1) => { report.pieces[k] = (report.pieces[k] ?? 0) + n; };
  const n = f.length;
  // Turn at the end of edge i (vertex i+1): convex for a counter-clockwise ring when it turns left.
  const convexEnd = f.map((a, i) => {
    const b1 = f[(i + 1) % n], c = f[(i + 2) % n];
    return (b1[0] - a[0]) * (c[1] - b1[1]) - (b1[1] - a[1]) * (c[0] - b1[0]) > 0;
  });
  const squareEnd = f.map((a, i) => {
    const b1 = f[(i + 1) % n], c = f[(i + 2) % n];
    const d1 = norm3([b1[0] - a[0], 0, b1[1] - a[1]]), d2 = norm3([c[0] - b1[0], 0, c[1] - b1[1]]);
    return Math.abs(d1[0] * d2[0] + d1[2] * d2[2]) < 0.26; // within ~15° of a right angle
  });
  const top = m.top, eave = m.eave;
  const tanP = m.pitchDeg != null ? Math.tan((m.pitchDeg * Math.PI) / 180) : 0;
  // Underside of the eaves soffit (pitched roofs), relative to floor0.
  const soffit = ctx.pitched ? eave - tanP * ROOF.overhang - ROOF.fascia : top;

  let perimeter = 0;
  const edges = f.map((a, i) => {
    const bb = f[(i + 1) % n];
    const L = len(sub(bb, a));
    const o = outward(a, bb);
    const nn: V3 = [o[0], 0, o[1]];
    const t: V3 = norm3([bb[0] - a[0], 0, bb[1] - a[1]]);
    const u0w = perimeter;
    perimeter += L;
    const P = (u: number, v: number, d: number): V3 => [a[0] + t[0] * u - nn[0] * d, floor0 + v, a[1] + t[2] * u - nn[2] * d];
    const attrs = (tint: V3, layer: number, extra = 0) => (p: V3): VertAttrs => {
      const du = (p[0] - a[0]) * t[0] + (p[2] - a[1]) * t[2];
      // Plinth set below the ground (-10) so the shader never repaints these pieces as plinth.
      return { uv: [du, p[1] - floor0], uv2: [u0w + du, p[1] - floor0], p1: [sH, m.storeys, packGround(st), packStyle(st)], p2: [1000, -10, layer * 16 + st.plinthLayer + seed, FL.geo + FL.art + extra], tint, trim };
    };
    return { i, a, bb, L, nn, t, P, attrs, holes: ctx.openings.filter((h) => h.edge === i) };
  });
  type Edge = (typeof edges)[number];
  const stoneA = (e: Edge, extra = 0) => e.attrs(stone, stoneLayer, extra);
  const ex = (e: Edge, s: number) => mulV(e.t, s), ey = (s: number): V3 => [0, s, 0], ez = (e: Edge, s: number) => mulV(e.nn, -s);
  /** Projecting box on wall e: u0..u1 along, v0..v1 up, `proud` m out from the face (back face hidden). */
  const proudBox = (dest: MeshArrays | null, e: Edge, u0: number, u1: number, v0: number, v1: number, proud: number, at: (p: V3) => VertAttrs) => {
    if (!dest || u1 - u0 < 0.02 || v1 - v0 < 0.005) return;
    boxK(dest, e.P(u0, v0, -proud), ex(e, u1 - u0), ey(v1 - v0), ez(e, proud), at, true);
  };
  /** Ground points of a projecting piece: do any stand on a road surface or sidewalk? */
  const onRoadAny = (e: Edge, u0: number, u1: number, proud: number, margin = 0) => {
    for (let u = u0; u <= u1 + 1e-6; u += Math.max(0.25, (u1 - u0) / 8)) for (const d of [0.05, proud / 2, proud, proud + margin]) { const q = e.P(u, 0, -d); if (onRoad(q[0], q[2])) return true; }
    return false;
  };
  /** u intervals of [u0, u1] free of openings overlapping [v0, v1] (each widened by `margin`). */
  const freeSpans = (e: Edge, u0: number, u1: number, v0: number, v1: number, margin: number): [number, number][] => {
    let spans: [number, number][] = [[u0, u1]];
    for (const h of e.holes) {
      if (h.v1 + margin <= v0 || h.v0 - margin >= v1) continue;
      const c0 = h.u0 - margin, c1 = h.u1 + margin;
      spans = spans.flatMap(([s0, s1]) => {
        const parts: [number, number][] = c1 <= s0 || c0 >= s1 ? [[s0, s1]] : [[s0, c0], [c1, s1]];
        return parts.filter(([x0, x1]) => x1 - x0 > 0.08);
      });
    }
    return spans;
  };
  /** Edge end extension so projecting bands close their corners: + at convex, − at concave ends. */
  const endExt = (e: Edge, proud: number) => (convexEnd[e.i] ? proud : -proud);
  // Level of detail: small pieces (rustication courses, quoins, modillions, surrounds) are near
  // detail, built per cell by the worker; silhouette pieces (bands, cornices, pilasters, fins,
  // balconies, canopies) are drawn at every distance in the merged trim mesh.
  // Thin silhouette pieces (bands, pilasters, fins) go to their own mesh: a few pixels wide beyond
  // ~90 m, they are drawn only within that distance (the far facade paints the floor bands).
  const FINE = ctx.near ? out.walls : null, COARSE = ctx.always ? out.trim : null, THIN = ctx.always ? out.trimThin : null;
  const surroundW = fam.surrounds === 'flat' ? 0.08 : fam.surrounds ? 0.1 : 0;
  const holeMargin = surroundW + 0.02;

  /**
   * Horizontal band (string course, frieze, cornice step) along every wall, cut around openings,
   * closing its corners. Chamfer > 0 bevels the top and bottom arrises (rusticated course).
   */
  const band = (key: string, v0: number, v1: number, proud: number, at: (e: Edge) => (p: V3) => VertAttrs, chamfer = 0, topFace = true, groundRule = false, margin = 0.03, fine = false) => {
    const dest = fine ? FINE : THIN;
    if (!dest) return;
    for (const e of edges) {
      if (e.L < 0.3) continue;
      if (groundRule && v0 < 0.5 && ctx.roadEdge[e.i]) continue;
      const spans = freeSpans(e, 0, e.L + endExt(e, proud), v0, v1, margin);
      for (const [s0, s1] of spans) {
        if (groundRule && v0 < 0.5 && onRoadAny(e, s0, s1, proud)) continue;
        const A = at(e);
        if (chamfer <= 0) { proudBox(dest, e, s0, s1, v0, v1, proud, A); count(key); continue; }
        // Chamfered course: front, two 45° bevels, top (last course only) and end caps.
        const c = Math.min(chamfer, proud * 0.8, (v1 - v0) / 3);
        const prof: [number, number][] = [[0, v0], [proud - c, v0], [proud, v0 + c], [proud, v1 - c], [proud - c, v1], [0, v1]];
        for (let k = 1; k < prof.length - 2; k++) {
          const [d0, y0] = prof[k], [d1, y1] = prof[k + 1];
          const dn = d1 - d0, dy = y1 - y0;
          // Outward normal of the profile segment (in the n/up plane).
          const nrm = norm3([e.nn[0] * dy, -dn, e.nn[2] * dy]);
          addPolygon(dest, [e.P(s0, y0, -d0), e.P(s1, y0, -d0), e.P(s1, y1, -d1), e.P(s0, y1, -d1)], nrm, e.t, [0, 1, 0], A);
        }
        if (topFace) addPolygon(dest, [e.P(s0, v1, 0), e.P(s1, v1, 0), e.P(s1, v1, -(proud - c)), e.P(s0, v1, -(proud - c))], [0, 1, 0], e.t, mulV(e.nn, -1), A);
        for (const [u, s] of [[s0, -1], [s1, 1]] as [number, number][]) {
          const pts = (s < 0 ? prof : [...prof].reverse()).map(([d, y]) => e.P(u, y, -d));
          addPolygon(dest, pts, mulV(e.t, s), e.nn, [0, 1, 0], A);
        }
        count(key);
      }
    }
  };
  /** U-shaped parapet in front of wall e (balustrades, copings): front rail plus two side returns. */
  const parapetU = (e: Edge, u0: number, u1: number, D: number, y0: number, h: number, thick: number, at: (p: V3) => VertAttrs) => {
    if (!COARSE) return;
    boxK(COARSE, e.P(u0, y0, -D), ex(e, u1 - u0), ey(h), ez(e, thick), at);
    for (const u of [u0, u1 - thick]) boxK(COARSE, e.P(u, y0, -(D - thick)), ex(e, thick), ey(h), ez(e, D - thick), at, true);
  };

  // ---- 1. Rusticated / clad base (GLB ground_floor_wall_02: stone courses with bevelled joints).
  const groundTop = PLINTH + (m.storeys > 1 ? sH : Math.min(sH, ctx.wallTop - PLINTH - 0.4)) - 0.06;
  if (fam.base) {
    const v1 = fam.base.extent === 'plinth' ? PLINTH - 0.005 : groundTop;
    const v0 = ctx.vb;
    const nC = Math.max(1, Math.round((v1 - Math.max(0, v0)) / fam.base.course));
    const ch = (v1 - Math.max(0, v0)) / nC;
    for (let k = 0; k < nC; k++) {
      const y0 = k === 0 ? v0 : Math.max(0, v0) + k * ch, y1 = Math.max(0, v0) + (k + 1) * ch;
      const granite = fam.stoneLayer === 'granite' ? FL.granite : 0;
      band('baseCourse', y0, y1, fam.base.proud, (e) => stoneA(e, granite), fam.base.chamfer, k === nC - 1, true, holeMargin, true);
    }
  }

  // ---- 2. Quoins at right-angled convex corners (GLB middle_floor_pillar: alternating blocks).
  if (fam.quoins) {
    const qh = 0.3, gap = 0.025, p = 0.035;
    const v0 = Math.max(0.5, fam.base?.extent === 'ground' ? groundTop + 0.26 : PLINTH + 0.05);
    const v1 = (ctx.pitched ? soffit - 0.35 : top - 0.5);
    for (const e of edges) {
      if (!convexEnd[e.i] || !squareEnd[e.i]) continue;
      const e2 = edges[(e.i + 1) % n];
      if (e.L < 1.4 || e2.L < 1.4) continue;
      for (let k = 0, y = v0; y + qh <= v1; k++, y += qh + gap) {
        const la = k % 2 ? 0.34 : 0.58, lb = k % 2 ? 0.58 : 0.34;
        const freeA = freeSpans(e, e.L - la, e.L, y, y + qh, 0.03), freeB = freeSpans(e2, 0, lb, y, y + qh, 0.03);
        if (freeA.length !== 1 || freeA[0][0] > e.L - la + 1e-6 || freeA[0][1] < e.L - 1e-6 || freeB.length !== 1 || freeB[0][0] > 1e-6 || freeB[0][1] < lb - 1e-6) continue;
        proudBox(FINE, e, e.L - la, e.L + p, y, y + qh, p, stoneA(e));
        proudBox(FINE, e2, 0, lb, y, y + qh, p, stoneA(e2));
        count('quoinBlock', 2);
      }
    }
  }

  // ---- 3. String courses at every upper floor (GLB trimm used as a band).
  if (fam.stringCourse) {
    for (let si = 1; si < m.storeys; si++) {
      const v = PLINTH + si * sH;
      band('stringCourse', v - 0.06, v + 0.2, 0.06, (e) => stoneA(e), 0, true, false, 0.02);
    }
    if (m.storeys === 1 && fam.base?.extent === 'ground') band('stringCourse', groundTop, groundTop + 0.2, 0.06, (e) => stoneA(e), 0, true, false, 0.02);
  }

  // ---- 4. Top of the wall: frieze under the eaves, or a stepped cornice with modillions.
  if (fam.top === 'frieze' || (fam.top === 'cornice' && ctx.pitched)) {
    // Frieze and bead under the eaves (or the coping), as deep as the wall above the top windows
    // and their surrounds allows (0.12–0.32 m); cut around openings when there is no room.
    const y1 = ctx.pitched ? soffit : top - 0.08;
    const above = fam.surrounds === 'keystone' ? 0.32 : fam.surrounds ? 0.14 : 0.02;
    const topWin = Math.max(PLINTH, ...ctx.openings.map((h) => h.v1 + above));
    const fh = Math.min(0.32, y1 - topWin - 0.09);
    if (fh >= 0.12) {
      band('frieze', y1 - fh, y1, 0.04, (e) => stoneA(e), 0, false, false, 0.02);
      band('frieze', y1 - fh - 0.06, y1 - fh, 0.065, (e) => stoneA(e), 0, true, false, 0.02);
    } else band('frieze', y1 - 0.2, y1, 0.04, (e) => stoneA(e), 0, false, false, above);
  } else if (fam.top === 'cornice') {
    band('cornice', top - 0.30, top - 0.06, 0.10, (e) => stoneA(e), 0, false);
    band('cornice', top - 0.45, top - 0.30, 0.05, (e) => stoneA(e), 0, false);
    for (const e of edges) {
      if (e.L < 1.2) continue;
      const nM = Math.floor((e.L - 0.6) / 0.6);
      const off = (e.L - nM * 0.6) / 2;
      for (let k = 0; k <= nM; k++) { const u = off + k * 0.6; proudBox(FINE, e, u - 0.05, u + 0.05, top - 0.44, top - 0.30, 0.09, stoneA(e)); }
      count('modillion', nM + 1);
    }
  }

  // ---- 5. Window and door surrounds (GLB openings are framed and deep, never just painted).
  if (fam.surrounds) {
    const w = surroundW, p = fam.surrounds === 'flat' ? 0.025 : 0.035;
    for (const e of edges) {
      for (const h of e.holes) {
        if (h.kind !== 'window' && h.kind !== 'door') continue;
        const jb = h.kind === 'door' && ctx.roadEdge[e.i] ? Math.max(h.v0, 0.5) : h.v0;
        const headH = fam.surrounds === 'flat' ? 0.08 : 0.12;
        proudBox(FINE, e, h.u0 - w, h.u0, jb, h.v1 + headH, p, stoneA(e));
        proudBox(FINE, e, h.u1, h.u1 + w, jb, h.v1 + headH, p, stoneA(e));
        proudBox(FINE, e, h.u0 - w - (fam.surrounds === 'flat' ? 0 : 0.04), h.u1 + w + (fam.surrounds === 'flat' ? 0 : 0.04), h.v1, h.v1 + headH, p + (fam.surrounds === 'flat' ? 0 : 0.01), stoneA(e));
        count('surround');
        if (fam.surrounds === 'keystone') {
          const cu = (h.u0 + h.u1) / 2;
          proudBox(FINE, e, cu - 0.08, cu + 0.08, h.v1 - 0.04, h.v1 + 0.22, 0.065, stoneA(e));
          if (h.storey === 0 && h.kind === 'window') proudBox(FINE, e, h.u0 - w - 0.12, h.u1 + w + 0.12, h.v1 + 0.22, h.v1 + 0.3, 0.08, stoneA(e));
          count('keystone');
        }
      }
    }
  }

  // ---- 6. Pilasters between bays (GLB pillar modules) above the ground storey.
  if (fam.pilasters) {
    const v1 = ctx.pitched ? soffit - 0.4 : top - 0.5;
    for (const e of edges) {
      const bays = [...new Set(e.holes.filter((h) => h.storey > 0).map((h) => h.bay))].length;
      if (bays < 2) continue;
      const bw = e.L / bays;
      for (let k = 1; k < bays; k++) {
        const u = k * bw;
        for (const [s0, s1] of freeSpans(e, u - 0.22, u + 0.22, PLINTH + sH + 0.2, v1, 0.02)) if (s1 - s0 > 0.4) { proudBox(THIN, e, s0, s1, PLINTH + sH + 0.2, v1, 0.1, stoneA(e)); count('pilaster'); }
      }
    }
  }

  // ---- 7. Vertical fins over the ribbon-window piers (offices), above the ground storey.
  if (fam.fins && m.storeys > 1) {
    const v1 = (fam.top === 'cornice' ? top - 0.46 : ctx.wallTop - 0.1);
    const finA = (e: Edge) => e.attrs(trim, LAYER.metalPlate);
    for (const e of edges) {
      const up = e.holes.filter((h) => h.storey === 1).sort((p, q) => p.u0 - q.u0);
      for (let k = 0; k + 1 < up.length; k++) {
        const g0 = up[k].u1, g1 = up[k + 1].u0;
        if (g1 - g0 > 0.3) continue; // only over narrow piers between neighbouring lights
        const u = (g0 + g1) / 2;
        proudBox(THIN, e, u - 0.04, u + 0.04, PLINTH + sH + 0.1, v1, 0.3, finA(e));
        count('fin');
      }
    }
  }

  // ---- 8. Balcony on the front wall, first floor, middle bay (glass or balustrade).
  const front = edges[m.frontEdge];
  const portico = fam.canopy === 'portico';
  let balconyAt: { u0: number; u1: number; D: number; vTop: number } | null = null;
  if (fam.balcony && m.storeys > 1 && front) {
    const fr = front.holes.find((h) => h.storey === 1 && h.kind === 'window' && h.v0 - (PLINTH + sH) < 0.1) ?? null;
    if (fr) {
      const cu = (fr.u0 + fr.u1) / 2, w = Math.min(Math.max(fr.u1 - fr.u0 + 1.0, 2.4), 3.2);
      const u0 = Math.max(0.2, cu - w / 2), u1 = Math.min(front.L - 0.2, cu + w / 2);
      const fl = PLINTH + sH;
      let D = portico ? 2.4 : 1.1;
      while (D >= 0.7 && onRoadAny(front, u0, u1, D, 0.3)) D -= 0.4;
      if (D >= 0.7) balconyAt = { u0, u1, D, vTop: fl + 0.04 };
      else report.skipped.push('balcony: too close to the road');
    }
  }
  if (balconyAt) {
    const { u0, u1, D, vTop } = balconyAt;
    proudBox(COARSE, front, u0, u1, vTop - (portico ? 0.32 : 0.2), vTop, D, stoneA(front));
    count('balconySlab');
    if (fam.balcony === 'balustrade') {
      // Solid balustrade with a stone coping (TYPICAL in Abuja villas).
      const wA = front.attrs(wallTint, st.wallLayer);
      parapetU(front, u0, u1, D, vTop, 0.92, 0.12, wA);
      parapetU(front, u0 - 0.02, u1 + 0.02, D + 0.02, vTop + 0.92, 0.08, 0.16, stoneA(front));
      count('balustrade');
    } else if (ctx.near) {
      // Glass balustrade (near only): framed panes, steel posts and handrail.
      const g: V3 = [0.75, 0.86, 0.9], steel: V3 = [0.03, 0.03, 0.032];
      const P = front.P;
      const pane = (pts: V3[], nrm: V3) => { quadS(out.glass, pts, nrm, g); quadS(out.glass, [...pts].reverse(), mulV(nrm, -1), g); };
      pane([P(u0 + 0.05, vTop + 0.05, -(D - 0.05)), P(u1 - 0.05, vTop + 0.05, -(D - 0.05)), P(u1 - 0.05, vTop + 0.95, -(D - 0.05)), P(u0 + 0.05, vTop + 0.95, -(D - 0.05))], front.nn);
      for (const u of [u0 + 0.05, u1 - 0.05]) pane([P(u, vTop + 0.05, -0.05), P(u, vTop + 0.05, -(D - 0.05)), P(u, vTop + 0.95, -(D - 0.05)), P(u, vTop + 0.95, -0.05)], mulV(front.t, u < (u0 + u1) / 2 ? -1 : 1));
      boxS(out.metal, P(u0, vTop + 0.95, -D), ex(front, u1 - u0), ey(0.05), ez(front, 0.06), steel);
      for (const u of [u0, u1 - 0.05]) boxS(out.metal, P(u, vTop + 0.95, -D), ex(front, 0.05), ey(0.05), ez(front, D), steel);
      for (const u of [u0, u1 - 0.05]) boxS(out.metal, P(u, vTop, -D), ex(front, 0.05), ey(0.95), ez(front, 0.05), steel);
      count('glassRail');
    }
  }

  // ---- 9. Canopies: door canopy, entrance portico, or a shopfront canopy.
  if (fam.canopy && front) {
    const door = front.holes.find((h) => h.storey === 0 && (h.kind === 'door' || h.kind === 'entrance'));
    if ((fam.canopy === 'door' || fam.canopy === 'portico') && door) {
      if (portico && balconyAt && balconyAt.u0 <= door.u0 && balconyAt.u1 >= door.u1) {
        // The balcony slab is the portico roof: two stone columns carry its outer corners.
        const { u0, u1, D, vTop } = balconyAt;
        const colOk = (u: number) => { const q = front.P(u, 0, -(D - 0.2)); return !onRoad(q[0], q[2]); };
        if (colOk(u0 + 0.2) && colOk(u1 - 0.2)) {
          if (COARSE) for (const u of [u0 + 0.05, u1 - 0.39]) {
            boxK(COARSE, front.P(u, ctx.vb, -(D - 0.05)), ex(front, 0.34), ey(vTop - 0.32 - ctx.vb), ez(front, 0.34), stoneA(front));
            boxK(COARSE, front.P(u - 0.05, vTop - 0.44, -(D)), ex(front, 0.44), ey(0.12), ez(front, 0.44), stoneA(front)); // capital
            boxK(COARSE, front.P(u - 0.04, ctx.vb, -(D - 0.01)), ex(front, 0.42), ey(PLINTH - ctx.vb + 0.12), ez(front, 0.42), stoneA(front)); // base
          }
          count('porticoColumn', 2);
        } else report.skipped.push('portico columns: would stand on a road surface (cantilevered instead)');
      } else {
        const v0 = door.v1 + 0.25, v1 = v0 + 0.15;
        if (ctx.pitched && v1 > soffit - 0.1) report.skipped.push('door canopy: the roof overhang already shelters the door');
        else {
          const u0 = Math.max(0.1, door.u0 - 0.4), u1 = Math.min(front.L - 0.1, door.u1 + 0.4);
          let D = 1.2;
          while (D >= 0.6 && onRoadAny(front, u0, u1, D, 0.3)) D -= 0.3;
          if (D >= 0.6) { proudBox(COARSE, front, u0, u1, v0, v1, D, stoneA(front)); count('doorCanopy'); }
          else report.skipped.push('door canopy: too close to the road');
        }
      }
    }
    if (fam.canopy === 'shopfront') {
      for (const e of edges) {
        const shops = e.holes.filter((h) => h.storey === 0 && (h.kind === 'shop' || h.kind === 'entrance'));
        if (!shops.length) continue;
        const head = Math.max(...shops.map((h) => h.v1));
        const v0 = head + 0.62, v1 = v0 + 0.12;
        if (v1 > ctx.wallTop - 0.3) { report.skipped.push('shop canopy: wall too low'); continue; }
        const u0 = Math.max(0.3, Math.min(...shops.map((h) => h.u0)) - 0.3), u1 = Math.min(e.L - 0.3, Math.max(...shops.map((h) => h.u1)) + 0.3);
        // Kept off the estimated road surface and sidewalk altogether (with 0.3 m to spare), the
        // stricter reading of the clearance rule, since the surfaces are estimates.
        let D = 1.0;
        while (D >= 0.6 && onRoadAny(e, u0, u1, D, 0.3)) D -= 0.2;
        if (D >= 0.6) { proudBox(COARSE, e, u0, u1, v0, v1, D, e.attrs(trim, LAYER.metalPlate)); count('shopCanopy'); }
        else report.skipped.push(`shop canopy on wall ${e.i}: too close to the road`);
      }
    }
  }
  return report;
}
