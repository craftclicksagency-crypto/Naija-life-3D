/**
 * The elevation contract a bridge is built from (schema 2, written by tools/geo/interchange-pilot.ts from
 * interchange-design.ts). The kit reads nothing else, so any site with a contract of this shape can be built.
 */
import type { XZ } from './meshData.ts';

/** One cross-section of a raised roadway: see `Section` in tools/geo/interchange-design.ts. */
export interface Sec {
  s: number; x: number; z: number; ux: number; uz: number; a: number; b: number; y: number; ya: number; yb: number; yo?: number; /** how far the surface departs from the line ya-yb at each eighth of its width */ d1?: number; d2?: number; d3?: number; d4?: number; d5?: number; d6?: number; d7?: number;
  g: number; ga: number; gb: number; kind: number; walk: number; lo: number; ro: number; key: number;
  /** the walkway's height above the road: the kerb, down to 0 at a crossing (older contracts: the full kerb) */ wk?: number;
}
/** A flush light under a deck; `ground`: heights of the n × n grid, sizeM wide, that it lights (rows along u). */
export interface ContractUnderLight { x: number; y: number; z: number; ux: number; uz: number; n: number; sizeM: number; ground: number[]; road?: number }
export interface ContractSupport { kind: 'abutment' | 'pier'; s: number; x: number; z: number; lineDir: number[]; lineHalfM: number; columns: number[][]; columnM: number; groundM: number; deckM: number; heightM: number; depthM: number }
export interface ContractSign { kind: 'guide' | 'height' | 'merge' | 'noentry'; text: string[]; arrow?: string; x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; mount: 'fascia' | 'post'; baseM?: number }
export interface InterchangeContract {
  schema: number;
  design: Record<string, number>;
  sectionColumns: string[];
  decks: {
    bridgeWay: number; roadHalfM: number; outerLeftM: number; outerRightM: number; widthM: number;
    tieInM: { start: number; end: number }; viaductM: { start: number; end: number };
    sections: number[][]; supports: ContractSupport[];
    noses: { s: number; joinS: number; ramp: number; innerM: number; outerM: number; dir: number; /** 1 right (default), -1 left */ side?: number }[];
    openings: { from: number; to: number; ramp: number; side?: number }[];
    furniture: { lamps: number[]; inlets: number[]; joints: number[] };
    crossingsM?: number[][]; underLights?: ContractUnderLight[];
  }[];
  ramps: { osmIds: number[]; widthM: number; ownStructure?: boolean; endsOnRamp: number[] | null; sections: number[][]; supports: ContractSupport[] }[];
  signs: ContractSign[];
}

export function sectionsOf(c: InterchangeContract, rows: number[][]): Sec[] {
  return rows.map((r) => Object.fromEntries(c.sectionColumns.map((k, i) => [k, r[i]])) as unknown as Sec);
}
/** the height of a deck's outer strip (barrier, walkway, parapet) at offset o, before its kerb */
export const outerY = (q: Sec, o: number, outerM: number) => q.yb + ((q.yo ?? q.yb) - q.yb) * Math.max(0, Math.min(1, (o - q.b) / (outerM - q.b)));
/** A point on a section, at offset o from its origin and height y. */
export const at = (q: Sec, o: number, y: number): [number, number, number] => [q.x + q.ux * o, y, q.z + q.uz * o];
export const BOW = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'] as const;
/** The running surface's height at offset o (level beyond its edges). */
export const surfaceY = (q: Sec, o: number) => {
  if (o <= q.a) return q.ya; if (o >= q.b) return q.yb;
  const f = (o - q.a) / (q.b - q.a), i = Math.min(7, Math.floor(f * 8)), d0 = i ? q[BOW[i - 1]] ?? 0 : 0, d1 = i < 7 ? q[BOW[i]] ?? 0 : 0;
  return q.ya + (q.yb - q.ya) * f + d0 + (d1 - d0) * (f * 8 - i);
};
/** the largest departure from a straight cross-section; below FLAT it is drawn straight */
export const bow = (q: Sec) => Math.max(...BOW.map((k) => Math.abs(q[k] ?? 0)));
export const FLAT = 0.008;

/**
 * The sections a level of detail needs: every marked one (at the far level, only those marked 1), and between them only as many as keep the edges within tolM of
 * the full design (and the wall feet within 8 tolM), at most maxM apart.
 */
export function simplify(sec: Sec[], tolM: number, maxM: number, far = false): Sec[] {
  const marked = (q: Sec) => q.key === 1 || (q.key === 2 && !far);
  const pts = (q: Sec) => [at(q, q.a, q.ya), at(q, q.b, q.yb), ...(far ? [] : [1, 2, 3, 4, 5, 6, 7].map((e) => e / 8).map((f) => { const o = q.a + (q.b - q.a) * f; return at(q, o, surfaceY(q, o)); }))];
  const fits = (i: number, j: number) => {
    const a = sec[i], b = sec[j], pa = pts(a), pb = pts(b);
    for (let k = i + 1; k < j; k++) {
      const f = (sec[k].s - a.s) / (b.s - a.s || 1), p = pts(sec[k]);
      for (let e = 0; e < p.length; e++) { let d = 0; for (let x = 0; x < 3; x++) d += (pa[e][x] + (pb[e][x] - pa[e][x]) * f - p[e][x]) ** 2; if (Math.sqrt(d) > tolM) return false; }
      for (const g of ['ga', 'gb'] as const) if (Math.abs(a[g] + (b[g] - a[g]) * f - sec[k][g]) > Math.min(0.3, tolM * 8)) return false;
    }
    return true;
  };
  const same = (p: Sec, q: Sec) => p.kind === q.kind && p.walk === q.walk && p.lo === q.lo && p.ro === q.ro;
  const out = [sec[0]];
  for (let i = 0; i < sec.length - 1;) {
    let j = i + 1;
    while (j < sec.length - 1 && !marked(sec[j]) && same(sec[j], sec[j + 1]) && sec[j + 1].s - sec[i].s <= maxM && fits(i, j + 1)) j++;
    out.push(sec[j]); i = j;
  }
  return out;
}
/** A section between two drawn ones, so what stands on the road sits on the surface as drawn. */
export function sectionAt(sec: Sec[], s: number): Sec {
  let i = 1; while (i < sec.length - 1 && sec[i].s < s) i++;
  const p = sec[i - 1], n = sec[i], f = Math.max(0, Math.min(1, (s - p.s) / (n.s - p.s || 1))), o = { ...n, s };
  for (const k of ['x', 'z', 'ux', 'uz', 'a', 'b', 'y', 'ya', 'yb', 'g', 'ga', 'gb'] as const) o[k] = p[k] + (n[k] - p[k]) * f;
  for (const k of BOW) if (p[k] != null && n[k] != null) o[k] = p[k]! + (n[k]! - p[k]!) * f;
  if (p.wk != null && n.wk != null) o.wk = p.wk + (n.wk - p.wk) * f;
  if (p.yo != null && n.yo != null) o.yo = p.yo + (n.yo - p.yo) * f;
  return o;
}
export const tangent = (q: Sec): XZ => [q.uz, -q.ux];
