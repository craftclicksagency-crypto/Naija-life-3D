/**
 * The swept parts of a raised roadway: running surface, drainage channels, barriers, protected walkway, slab edge and
 * soffit (on supports) or retaining walls (on fill). A cross-section is a list of faces and solids; each is swept between
 * neighbouring sections, and a solid that starts, stops or changes is closed with an end face, so no open edge shows.
 */
import { at, bow, FLAT, outerY, surfaceY, type Sec } from './contract.ts';
import { quad, quadV, type KitMeshes, type KitPart, type V3, type Vert } from './meshData.ts';

export interface RoadwayOptions {
  lod: 0 | 1 | 2;
  design: Record<string, number>;
  depthM: number; // structural depth of the slab
  walkway: boolean; // this roadway has a walkway on its right (the decks)
}
type P2 = [number, number]; // offset, height
interface Face { part: KitPart; p: P2; q: P2; out: P2; shade: [number, number]; uv: 'road' | 'side' }
interface Solid { id: string; part: KitPart; poly: P2[]; skip: number[]; shade: number }

const BURY = 0.5; // walls run this far into the ground, which is uneven between sections

/** everything in one cross-section; `low`: so near the ground that the edge has a guardrail, not a concrete barrier */
function crossSection(q: Sec, o: RoadwayOptions, seg: { viaduct: boolean; walk: boolean; lo: boolean; ro: boolean; low: boolean; bowed: boolean }) {
  const D = o.design, H = D.barrierHeightM, B = D.barrierM, K = o.lod === 2 ? D.walkwayKerbM : q.wk ?? D.walkwayKerbM, near = o.lod === 0;
  const faces: Face[] = [], solids: Solid[] = [], chan = near ? 0.3 : 0;
  const far = o.lod === 2 ? D.fasciaM : 0; // at a distance the edge's outer face and the slab's are one
  const { a, b, ya, yb } = q, road = (x: number) => surfaceY(q, x);
  const L = chan && !seg.lo ? a + chan : a, Rr = chan && !seg.ro ? b - chan : b;
  const cuts = [L, ...(seg.bowed ? [1, 2, 3, 4, 5, 6, 7].map((e) => a + ((b - a) * e) / 8) : []), Rr];
  for (let i = 1; i < cuts.length; i++) faces.push({ part: 'asphalt', p: [cuts[i - 1], road(cuts[i - 1])], q: [cuts[i], road(cuts[i])], out: [0, 1], shade: [1, 1], uv: 'road' });
  if (L > a) faces.push({ part: 'concrete', p: [a, ya], q: [L, road(L)], out: [0, 1], shade: [0.55, 0.7], uv: 'road' });
  if (Rr < b) faces.push({ part: 'concrete', p: [Rr, road(Rr)], q: [b, yb], out: [0, 1], shade: [0.7, 0.55], uv: 'road' });

  /** a traffic barrier from its road face at offset e outwards (dir), standing on height y; its back goes down to yBack */
  const barrier = (id: string, e: number, dir: 1 | -1, y: number, yBack: number) => {
    const x = (d: number) => e + dir * d;
    if (seg.low) solids.push({ id: `${id}-kerb`, part: 'concrete', poly: [[x(0), y], [x(0), y + 0.14], [x(B), y + 0.14], [x(B), Math.min(yBack, y)]], skip: [3], shade: 0.95 });
    else if (near) solids.push({ id, part: 'concrete', poly: [[x(0), y], [x(0.05), y + 0.22], [x(0.16), y + H], [x(B), y + H], [x(B), yBack]], skip: [4], shade: 1 });
    else solids.push({ id, part: 'concrete', poly: [[x(0), y], [x(0.14), y + H], [x(B), y + H], [x(B), yBack]], skip: [3], shade: 1 });
  };
  // ---- left edge
  const outL = a - B;
  if (!seg.lo) barrier('left', a, -1, ya, ya - far); else faces.push({ part: 'asphalt', p: [outL, ya], q: [a, ya], out: [0, 1], shade: [1, 1], uv: 'road' });
  // ---- right edge
  let outR = b + B, yR = yb;
  if (o.walkway) {
    outR = b + B + D.walkwayM + D.parapetM;
    const w0 = b + B, w1 = w0 + D.walkwayM, Y = (x: number) => outerY(q, x, outR), y0 = Y(w0), y1 = Y(w1);
    yR = Y(outR);
    if (!seg.walk) faces.push({ part: 'asphalt', p: [b, yb], q: [outR, yR], out: [0, 1], shade: [1, 1], uv: 'road' }); // a ramp's mouth
    else {
      if (!seg.ro) barrier('right', b, 1, yb, y0 + K); else faces.push({ part: 'concrete', p: [b, yb], q: [w0, y0 + K], out: [0, 1], shade: [0.85, 0.95], uv: 'road' }); // the open side of a crossing, level with the road
      if (o.lod < 2) solids.push({ id: 'walk', part: 'paving', poly: [[w0, y0 - 0.05], [w0, y0 + K], [w1, y1 + K], [w1, y1 - 0.05]], skip: [0, 2, 3], shade: 1 });
      else faces.push({ part: 'concrete', p: [w0, y0 + K], q: [w1, y1 + K], out: [0, 1], shade: [0.95, 0.95], uv: 'road' });
      if (seg.low) solids.push({ id: 'edge-kerb', part: 'concrete', poly: [[w1, y1 + K], [w1, y1 + K + 0.05], [outR, yR + K + 0.05], [outR, yR - far]], skip: [3], shade: 0.95 });
      else solids.push({ id: 'parapet', part: 'concrete', poly: [[w1, y1 + K], [w1, y1 + H], [outR, yR + H], [outR, yR - far]], skip: [3], shade: 1 });
    }
  } else if (!seg.ro) barrier('right', b, 1, yb, yb - far); else faces.push({ part: 'asphalt', p: [b, yb], q: [outR, yb], out: [0, 1], shade: [1, 1], uv: 'road' });

  // ---- what carries it
  const F = D.fasciaM, inset = Math.min(1.2, (outR - outL) * 0.16);
  for (const [x, y, dir, g, open] of [[outL, ya, -1, q.ga, seg.lo], [outR, yR, 1, q.gb, o.walkway ? !seg.walk : seg.ro]] as [number, number, 1 | -1, number, boolean][]) {
    if (open) continue; // another roadway is joined on here
    if (!far) faces.push({ part: 'concrete', p: [x, y - F], q: [x, y], out: [dir, 0], shade: [0.86, 1], uv: 'side' });
    if (seg.viaduct) { if (o.lod < 2) faces.push({ part: 'concrete', p: [x, y - F], q: [x - dir * inset, y - o.depthM], out: [dir * 0.3, -1], shade: [0.95, 0.88], uv: 'road' }); }
    else faces.push({ part: 'wall', p: [x, Math.min(y - F, g - BURY)], q: [x, y - F], out: [dir, 0], shade: [0.7, 1], uv: 'side' });
  }
  if (seg.viaduct) { const d = o.lod < 2 ? inset : 0, e = o.lod < 2 ? o.depthM : F; faces.push({ part: 'concrete', p: [outL + d, ya - e], q: [outR - d, yR - e], out: [0, -1], shade: [0.88, 0.88], uv: 'road' }); }
  return { faces, solids };
}

/** Sweep a roadway along its sections (already reduced to the level of detail's). */
export function sweepRoadway(M: KitMeshes, sec: Sec[], o: RoadwayOptions) {
  const lowAt = (q: Sec) => q.kind === 0 && q.y - q.g < o.design.guardBelowM;
  const segs = sec.slice(1).map((b, i) => { const a = sec[i]; return { a, b, skip: b.s - a.s < 0.005, f: { viaduct: a.kind === 1 && b.kind === 1, walk: a.walk === 1 && b.walk === 1, lo: a.lo === 1 && b.lo === 1, ro: a.ro === 1 && b.ro === 1, low: lowAt(a) || lowAt(b), bowed: o.lod < 2 && Math.max(bow(a), bow(b)) > FLAT } }; }).filter((g) => !g.skip);
  const normal = (q: Sec, n: P2): V3 => { const l = Math.hypot(n[0], n[1]) || 1; return [(q.ux * n[0]) / l, n[1] / l, (q.uz * n[0]) / l]; };
  const cap = (q: Sec, s: Solid, toward: 1 | -1) => { // the section's own plane, facing along (+1) or against travel
    // (a fan from the back's foot, which sees every corner even where the road face is hollow)
    const n: V3 = [q.uz * toward, 0, -q.ux * toward], p = [s.poly.at(-1)!, ...s.poly.slice(0, -1)], y0 = Math.min(...p.map((v) => v[1]));
    for (let i = 1; i + 1 < p.length; i += 2) { const c = p[Math.min(i + 2, p.length - 1)]; quad(M[s.part], at(q, p[0][0], p[0][1]), at(q, p[i][0], p[i][1]), at(q, p[i + 1][0], p[i + 1][1]), at(q, c[0], c[1]), n, [1, p[i][1] - y0 || 1], s.shade * 0.9); }
  };
  let prev: { q: Sec; solids: Solid[] } | null = null;
  for (const g of segs) {
    const A = crossSection(g.a, o, g.f), B = crossSection(g.b, o, g.f);
    const sweep = (part: KitPart, p0: P2, q0: P2, p1: P2, q1: P2, out: P2, shade: [number, number], uv: Face['uv']) => {
      // asphalt and paving are laid out on the map, as the game's own roads are, so the pattern runs on across a tie-in
      const world = part === 'asphalt' || part === 'paving';
      const v = (s: Sec, e: P2, sh: number): Vert => { return { p: at(s, e[0], e[1]), n: normal(s, out), uv: world ? [s.x + s.ux * e[0], s.z + s.uz * e[0]] : uv === 'road' ? [e[0], s.s] : [s.s, e[1]], s: sh }; };
      quadV(M[part], [v(g.a, p0, shade[0]), v(g.a, q0, shade[1]), v(g.b, q1, shade[1]), v(g.b, p1, shade[0])]);
    };
    A.faces.forEach((f, i) => { const h = B.faces[i]; sweep(f.part, f.p, f.q, h.p, h.q, f.out, f.shade, f.uv); });
    A.solids.forEach((s, i) => {
      const t = B.solids[i], n = s.poly.length, cx = s.poly.reduce((x, p) => x + p[0], 0) / n, cy = s.poly.reduce((x, p) => x + p[1], 0) / n;
      for (let k = 0; k < n; k++) {
        if (s.skip.includes(k)) continue;
        const e = s.poly[k], f = s.poly[(k + 1) % n], d: P2 = [f[0] - e[0], f[1] - e[1]];
        let out: P2 = [d[1], -d[0]]; if (out[0] * ((e[0] + f[0]) / 2 - cx) + out[1] * ((e[1] + f[1]) / 2 - cy) < 0) out = [-out[0], -out[1]];
        const flat = Math.abs(d[1]) < 0.3 * Math.abs(d[0]), sh = (p: P2) => (flat ? s.shade : s.shade * (p[1] > cy ? 1 : 0.78));
        sweep(s.part, e, f, t.poly[k], t.poly[(k + 1) % n], out, [sh(e), sh(f)], flat ? 'road' : 'side');
      }
    });
    // close what starts here, and what ended at the section before
    const gap = !prev || Math.abs(prev.q.s - g.a.s) > 0.01, movedR = gap || Math.abs(prev!.q.b - g.a.b) > 0.05, movedL = gap || Math.abs(prev!.q.a - g.a.a) > 0.05, moved = (id: string) => (id.startsWith('left') ? movedL : movedR), has = (list: Solid[], id: string) => list.some((s) => s.id === id);
    if (o.lod < 2) {
      for (const s of A.solids) if (!prev || !has(prev.solids, s.id) || moved(s.id)) cap(g.a, s, -1);
      if (prev) for (const s of prev.solids) if (!has(A.solids, s.id) || moved(s.id)) cap(prev.q, s, 1);
    }
    prev = { q: g.b, solids: B.solids };
  }
  if (prev && o.lod < 2) for (const s of prev.solids) cap(prev.q, s, 1);
}
