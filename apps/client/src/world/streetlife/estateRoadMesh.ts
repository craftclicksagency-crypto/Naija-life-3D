import { streetPoint } from './layout.ts';
import {
  E_STUB_CORRIDOR, GROUNDS, HEIGHT, J2_CUT, N_STUB_CORRIDOR, OWNERSHIP_S, OWNERSHIP_U, OWNER_SEAMS,
  asphaltSdf, estateRoadsOwn, footwaySdf, islandSdf, neighbourGround, surfaceAt, type Surface,
} from './estateRoads.ts';
import * as THREE from 'three';

/**
 * Surface mesh of the estate roads (pure: arrays only, no three.js objects; EstateRoadSurfaces renders it).
 *
 * A rectilinear grid over the estate (2 m along s, 1 m across, plus every ownership edge as an exact
 * grid line) is classified into asphalt, island, footway and land by the signed distance fields of
 * estateRoads.ts. Cells of one surface are merged into long quads per row; mixed cells are split into
 * four triangles and cut along the surfaces' zero lines ("marching triangles" with several labels).
 * Every boundary point is interpolated from the same two grid values whichever cell asks for it, so
 * neighbouring surfaces share their edges exactly: no gaps, no overlaps, no z-fighting. Kerb faces are
 * raised along every boundary between surfaces of different height.
 */

export type MeshKey = 'asphalt' | 'footway' | 'island' | 'land' | 'apron' | 'kerb';
export interface MeshArrays { positions: number[]; uvs: number[] }

const PRIORITY: Surface[] = ['asphalt', 'island', 'footway', 'land'];
const rank = (k: Surface) => PRIORITY.indexOf(k);

interface Node { s: number; u: number; a: number; i: number; f: number; k: Surface }
function node(s: number, u: number): Node {
  const a = asphaltSdf(s, u), i = islandSdf(s, u), f = footwaySdf(s, u);
  const k: Surface = a < 0 ? 'asphalt' : i < 0 ? 'island' : f < 0 ? 'footway' : 'land';
  return { s, u, a, i, f, k };
}
/** The field that separates two surfaces: the higher-priority one's own distance. */
const fieldOf = (n: Node, k: Surface) => (k === 'asphalt' ? n.a : k === 'island' ? n.i : n.f);

/** Regular lines every `step`, plus forced lines (kept exactly; regular lines closer than 0.3 m to one are dropped). */
function gridLines(from: number, to: number, step: number, forced: number[]): number[] {
  const f = [from, to, ...forced.filter((x) => x >= from && x <= to)];
  const v = [...f];
  for (let x = from + step; x < to; x += step) if (f.every((y) => Math.abs(y - x) > 0.3)) v.push(x);
  v.sort((p, q) => p - q);
  return v.filter((x, i) => i === 0 || x - v[i - 1] > 1e-6);
}

export function buildEstateRoadMesh(): Map<MeshKey, MeshArrays> {
  const sLines = gridLines(GROUNDS.sMin, N_STUB_CORRIDOR.s1, 2, OWNERSHIP_S);
  const uLines = gridLines(GROUNDS.uMin, E_STUB_CORRIDOR.u1, 1, OWNERSHIP_U);
  const out = new Map<MeshKey, MeshArrays>();
  const bucket = (k: MeshKey) => { let b = out.get(k); if (!b) out.set(k, (b = { positions: [], uvs: [] })); return b; };
  // The street frame at each s line (centre and unit right vector); between lines it is interpolated
  // linearly (2 m apart on a curve of radius > 700 m: under a millimetre from the exact frame).
  const _p = new THREE.Vector3();
  const frame = sLines.map((s) => { const c = streetPoint(s, 0, 0, _p).clone(); const r = streetPoint(s, 1, 0, _p).sub(c); return [c.x, c.z, r.x, r.z]; });
  const world = (s: number, u: number, y: number): [number, number, number] => {
    let lo = 0, hi = sLines.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (sLines[mid] <= s) lo = mid; else hi = mid; }
    const t = Math.max(0, Math.min(1, (s - sLines[lo]) / (sLines[hi] - sLines[lo])));
    const a = frame[lo], b = frame[hi];
    const cx = a[0] + (b[0] - a[0]) * t, cz = a[1] + (b[1] - a[1]) * t, rx = a[2] + (b[2] - a[2]) * t, rz = a[3] + (b[3] - a[3]) * t;
    return [cx + rx * u, y, cz + rz * u];
  };

  // Coarse pre-pass: every field is 1-Lipschitz (distances combined by min, smooth min and max), so a
  // point whose nearest surface edge is v metres away has only land within v of it. Values are capped
  // well below the fields' far cut-off (estateRoads.ts FAR), where they are exact.
  const COARSE = 8, CAP = 5;
  const cs0 = GROUNDS.sMin, cu0 = GROUNDS.uMin;
  const cNs = Math.ceil((N_STUB_CORRIDOR.s1 - cs0) / COARSE) + 1, cNu = Math.ceil((E_STUB_CORRIDOR.u1 - cu0) / COARSE) + 1;
  const coarse = new Float32Array(cNs * cNu);
  for (let a = 0; a < cNs; a++) for (let c = 0; c < cNu; c++) {
    const s = cs0 + a * COARSE, u = cu0 + c * COARSE;
    coarse[a * cNu + c] = Math.min(CAP, asphaltSdf(s, u), islandSdf(s, u), footwaySdf(s, u));
  }
  const certainlyLand = (s0: number, s1: number, u0: number, u1: number) => {
    const sc = (s0 + s1) / 2, uc = (u0 + u1) / 2, r = Math.hypot(s1 - s0, u1 - u0) / 2;
    const a = Math.round((sc - cs0) / COARSE), c = Math.round((uc - cu0) / COARSE);
    if (a < 0 || c < 0 || a >= cNs || c >= cNu) return false;
    const d = Math.hypot(sc - (cs0 + a * COARSE), uc - (cu0 + c * COARSE));
    return coarse[a * cNu + c] - d > r + 0.05;
  };

  // nodes (lazily: only around owned cells)
  const nodes = new Map<number, Node>();
  const nodeAt = (i: number, j: number) => { const key = i * 4096 + j; let n = nodes.get(key); if (!n) nodes.set(key, (n = node(sLines[i], uLines[j]))); return n; };

  /** Top triangle (s, u points at one height) with an upward normal; UVs in metres (u across, s along). */
  const tri = (key: MeshKey, y: number, p: [number, number][]) => {
    const b = bucket(key);
    const w = p.map(([s, u]) => world(s, u, y));
    // upward normal: (b − a) × (c − a) must have y > 0
    const cy = (w[1][2] - w[0][2]) * (w[2][0] - w[0][0]) - (w[1][0] - w[0][0]) * (w[2][2] - w[0][2]);
    const order = cy >= 0 ? [0, 1, 2] : [0, 2, 1];
    for (const o of order) { b.positions.push(...w[o]); b.uvs.push(p[o][1], p[o][0]); }
  };
  const poly = (key: MeshKey, y: number, p: [number, number][]) => { for (let t = 1; t + 1 < p.length; t++) tri(key, y, [p[0], p[t], p[t + 1]]); };
  /** Kerb face between two surfaces along a boundary segment; faces the lower side (toward `low`). */
  const face = (p: [number, number], q: [number, number], y0: number, y1: number, low: [number, number]) => {
    if (Math.abs(y1 - y0) < 1e-4) return;
    const b = bucket('kerb');
    const a0 = world(p[0], p[1], y0), b0 = world(q[0], q[1], y0), b1 = world(q[0], q[1], y1), a1 = world(p[0], p[1], y1);
    const L = world(low[0], low[1], y0);
    // horizontal normal of the quad (a0 → b0 → b1): cross((b0 − a0), (b1 − a0))
    const ex = b0[0] - a0[0], ez = b0[2] - a0[2], fx = b1[0] - a0[0], fy = b1[1] - a0[1], fz = b1[2] - a0[2];
    const nx = 0 * fz - ez * fy, nz = ex * fy - 0 * fx; // (e × f) with e.y = 0
    const toward = (L[0] - a0[0]) * nx + (L[2] - a0[2]) * nz;
    const quad = toward >= 0 ? [a0, b0, b1, a0, b1, a1] : [a0, b1, b0, a0, a1, b1];
    const len = Math.hypot(ex, ez);
    const uv = toward >= 0 ? [[0, y0], [len, y0], [len, y1], [0, y0], [len, y1], [0, y1]] : [[0, y0], [len, y1], [len, y0], [0, y0], [0, y1], [len, y1]];
    quad.forEach((v, n) => { b.positions.push(...v); b.uvs.push(uv[n][0], uv[n][1]); });
  };

  const keyFor = (k: Surface, s: number, u: number): MeshKey => (k === 'land' && s >= J2_CUT.s0 && s <= J2_CUT.s1 && u >= J2_CUT.u0 && u <= J2_CUT.u1 ? 'apron' : k);
  const cross = (P: Node, Q: Node): [number, number] => {
    // canonical order so both triangles sharing the edge get the identical point
    const [A, B] = P.s < Q.s || (P.s === Q.s && P.u <= Q.u) ? [P, Q] : [Q, P];
    const k = rank(A.k) < rank(B.k) ? A.k : B.k;
    const va = fieldOf(A, k), vb = fieldOf(B, k);
    const t = Math.max(0, Math.min(1, va / (va - vb || 1e-9)));
    return [A.s + (B.s - A.s) * t, A.u + (B.u - A.u) * t];
  };

  /** One triangle of a mixed cell, cut between its surfaces. */
  const triangle = (v: Node[], sc: number, uc: number) => {
    const [n0, n1, n2] = v;
    const P = (n: Node): [number, number] => [n.s, n.u];
    if (n0.k === n1.k && n1.k === n2.k) { poly(keyFor(n0.k, sc, uc), HEIGHT[n0.k], [P(n0), P(n1), P(n2)]); return; }
    if (n0.k !== n1.k && n1.k !== n2.k && n0.k !== n2.k) {
      const m: [number, number] = [(n0.s + n1.s + n2.s) / 3, (n0.u + n1.u + n2.u) / 3];
      const c01 = cross(n0, n1), c12 = cross(n1, n2), c20 = cross(n2, n0);
      poly(keyFor(n0.k, sc, uc), HEIGHT[n0.k], [P(n0), c01, m, c20]);
      poly(keyFor(n1.k, sc, uc), HEIGHT[n1.k], [P(n1), c12, m, c01]);
      poly(keyFor(n2.k, sc, uc), HEIGHT[n2.k], [P(n2), c20, m, c12]);
      const lowOf = (a: Node, b: Node) => (HEIGHT[a.k] <= HEIGHT[b.k] ? P(a) : P(b));
      face(c01, m, HEIGHT[n0.k], HEIGHT[n1.k], lowOf(n0, n1));
      face(c12, m, HEIGHT[n1.k], HEIGHT[n2.k], lowOf(n1, n2));
      face(c20, m, HEIGHT[n2.k], HEIGHT[n0.k], lowOf(n2, n0));
      return;
    }
    // two surfaces: the lone vertex against the other two
    const lone = n0.k !== n1.k && n0.k !== n2.k ? 0 : n1.k !== n0.k && n1.k !== n2.k ? 1 : 2;
    const L = v[lone], A = v[(lone + 1) % 3], B = v[(lone + 2) % 3];
    const cA = cross(L, A), cB = cross(L, B);
    poly(keyFor(L.k, sc, uc), HEIGHT[L.k], [P(L), cA, cB]);
    poly(keyFor(A.k, sc, uc), HEIGHT[A.k], [cA, P(A), P(B), cB]);
    face(cA, cB, HEIGHT[L.k], HEIGHT[A.k], HEIGHT[L.k] <= HEIGHT[A.k] ? P(L) : P(A));
  };

  for (let i = 0; i + 1 < sLines.length; i++) {
    const s0 = sLines[i], s1 = sLines[i + 1], sc = (s0 + s1) / 2;
    let run: { key: MeshKey; k: Surface; u0: number; u1: number } | null = null;
    const flush = () => { if (run) poly(run.key, HEIGHT[run.k], [[s0, run.u0], [s1, run.u0], [s1, run.u1], [s0, run.u1]]); run = null; };
    for (let j = 0; j + 1 < uLines.length; j++) {
      const u0 = uLines[j], u1 = uLines[j + 1], uc = (u0 + u1) / 2;
      if (!estateRoadsOwn(sc, uc)) { flush(); continue; }
      if (certainlyLand(s0, s1, u0, u1)) {
        const key = keyFor('land', sc, uc);
        if (run && run.key === key && Math.abs(run.u1 - u0) < 1e-9) run.u1 = u1;
        else { flush(); run = { key, k: 'land', u0, u1 }; }
        continue;
      }
      const c = [nodeAt(i, j), nodeAt(i + 1, j), nodeAt(i + 1, j + 1), nodeAt(i, j + 1)];
      const m = node(sc, uc);
      const uniform = c.every((n) => n.k === m.k);
      if (uniform) {
        const key = keyFor(m.k, sc, uc);
        if (run && run.key === key && run.k === m.k && Math.abs(run.u1 - u0) < 1e-9) run.u1 = u1;
        else { flush(); run = { key, k: m.k, u0, u1 }; }
        continue;
      }
      flush();
      for (let t = 0; t < 4; t++) triangle([c[t], c[(t + 1) % 4], m], sc, uc);
    }
    flush();
  }

  // seams with the main street and the link: a face wherever the two grounds differ (walked in small steps)
  for (const [a, b] of OWNER_SEAMS) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ds = (b[0] - a[0]) / L, du = (b[1] - a[1]) / L, n: [number, number] = [-du, ds];
    // fine steps across the main street's kerbs; the long seams beside the walls are plain land
    const step = L > 100 ? 0.25 : 0.05, e = 0.02;
    let run: { t0: number; t1: number; hIn: number; hOut: number; side: number } | null = null;
    const emit = () => {
      if (!run) return;
      const p: [number, number] = [a[0] + ds * run.t0, a[1] + du * run.t0], q: [number, number] = [a[0] + ds * run.t1, a[1] + du * run.t1];
      const lowSide = run.hIn < run.hOut ? run.side : -run.side; // +1: the n side
      const m = (run.t0 + run.t1) / 2;
      face(p, q, run.hIn, run.hOut, [a[0] + ds * m + n[0] * lowSide * 0.5, a[1] + du * m + n[1] * lowSide * 0.5]);
      run = null;
    };
    for (let t0 = 0; t0 < L - 1e-9; t0 += step) {
      const t1 = Math.min(L, t0 + step), tm = (t0 + t1) / 2;
      const ms = a[0] + ds * tm, mu = a[1] + du * tm;
      const plus = estateRoadsOwn(ms + n[0] * e, mu + n[1] * e), minus = estateRoadsOwn(ms - n[0] * e, mu - n[1] * e);
      if (plus === minus) { emit(); continue; }
      const side = plus ? 1 : -1;
      const hIn = HEIGHT[surfaceAt(ms + n[0] * e * side, mu + n[1] * e * side)];
      const hOut = neighbourGround(ms - n[0] * e * side, mu - n[1] * e * side);
      if (Math.abs(hIn - hOut) < 1e-4) { emit(); continue; }
      if (run && run.side === side && run.hIn === hIn && run.hOut === hOut) run.t1 = t1;
      else { emit(); run = { t0, t1, hIn, hOut, side }; }
    }
    emit();
  }
  return out;
}
