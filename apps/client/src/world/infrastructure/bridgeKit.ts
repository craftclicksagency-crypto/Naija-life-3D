/**
 * Wuse II Stages C.4-A to C.4-A.2: the bridge kit. Builds a whole interchange (decks, approaches, ramps, piers, walls,
 * walkways, markings, lighting, signs) from an elevation contract (contract.ts), at three levels of detail, merged into
 * one mesh per material. Pure geometry, no Three.js; the materials are in bridgeMaterials.ts, and
 * kitLoader.ts prepares both without blocking the main thread.
 *
 * Positions follow the contract (OpenStreetMap alignments, unchanged). Heights and member sizes are the contract's game
 * design values, not survey data. Not in play: see docs/abuja/wuse2-stage-c4a2.md for what the engine needs first.
 */
import { at, outerY, sectionsOf, simplify, type InterchangeContract, type Sec } from './contract.ts';
import { deckDetails, deckMarkings, lamps, lightPool, rail, rampMarkings, signs, tactile } from './furniture.ts';
import { box, emptyMeshes, quad, type KitMeshes, type V3 } from './meshData.ts';
import { sweepRoadway } from './roadway.ts';
import { support } from './supports.ts';

export type Lod = 0 | 1 | 2;
export { DAY_PARTS, KIT_PARTS, triangles, type KitMeshes, type KitPart, type MeshData } from './meshData.ts';
export type { InterchangeContract } from './contract.ts';

/** how far a level's edges may stray from the design, and its longest piece (metres); from which distance it is used */
export const LOD_SPEC = {
  0: { tolM: 0.02, maxM: 16, fromM: 0 },
  1: { tolM: 0.08, maxM: 30, fromM: 140 },
  2: { tolM: 0.35, maxM: 70, fromM: 380 },
} as const;

/** the sections drawn at a level of detail: [decks, ramps] */
export function drawnSections(c: InterchangeContract, lod: Lod): [Sec[][], Sec[][]] {
  const s = LOD_SPEC[lod], cut = (rows: number[][]) => simplify(sectionsOf(c, rows), s.tolM, s.maxM, lod === 2);
  return [c.decks.map((k) => cut(k.sections)), c.ramps.map((r) => cut(r.sections))];
}

export function buildInterchange(c: InterchangeContract, lod: Lod): KitMeshes {
  if (c.schema !== 2) throw new Error(`bridge kit: contract schema ${c.schema}, expected 2`);
  const M = emptyMeshes(), D = c.design, [decks, ramps] = drawnSections(c, lod);
  const low = (q: Sec) => q.kind === 0 && q.y - q.g < D.guardBelowM;
  const guard = { y0: 0.45, y1: 0.76, half: 0.05, postFrom: 0 };
  c.decks.forEach((k, i) => {
    const sec = decks[i], edge = D.barrierM + D.walkwayM + D.parapetM / 2;
    sweepRoadway(M, sec, { lod, design: D, depthM: D.deckDepthM, walkway: true });
    deckMarkings(M, sec, k, lod); deckDetails(M, sec, k, lod);
    rail(M, sec, lod, (p, n) => Boolean(p.walk && n.walk && !low(p) && !low(n)), (q) => q.b + edge, (q) => outerY(q, q.b + edge, q.b + edge + D.parapetM / 2) + D.barrierHeightM, { y0: D.railM - 0.07, y1: D.railM, half: 0.04, postFrom: 0 });
    rail(M, sec, lod, (p, n) => (low(p) || low(n)) && !(p.lo && n.lo), (q) => q.a - D.barrierM / 2, (q) => q.ya, guard);
    if (lod === 0) tactile(M, sec, k, D);
    rail(M, sec, lod, (p, n) => Boolean((low(p) || low(n)) && p.walk && n.walk && !(p.ro && n.ro)), (q) => q.b + D.barrierM / 2, (q) => q.yb, guard);
    lamps(M, sec, k, lod, D);
    for (const p of k.supports) support(M, p, lod, D);
  });
  c.ramps.forEach((r, i) => {
    const sec = ramps[i];
    sweepRoadway(M, sec, { lod, design: D, depthM: D.rampDepthM, walkway: false });
    rampMarkings(M, sec, lod);
    // where a ramp ends on another, a post closes each corner between the two barriers
    if (r.endsOnRamp && lod < 2) { const e = sec.at(-1)!; for (const [o, y] of [[e.a - D.barrierM / 2 - 0.03, e.ya], [e.b + D.barrierM / 2 + 0.03, e.yb]]) { const p = at(e, o, y); box(M.concrete, p[0], p[2], [e.ux, e.uz], 0.5, 0.56, y - D.fasciaM, y + D.barrierHeightM + 0.02, { bottom: true, shade: [0.85, 1] }); } }
    rail(M, sec, lod, (p, n) => (low(p) || low(n)) && !(p.lo && n.lo), (q) => q.a - D.barrierM / 2, (q) => q.ya, guard);
    rail(M, sec, lod, (p, n) => (low(p) || low(n)) && !(p.ro && n.ro), (q) => q.b + D.barrierM / 2, (q) => q.yb, guard);
    for (const p of r.supports) support(M, p, lod, D);
  });
  signs(M, c.signs, lod);
  for (const k of c.decks) for (const l of k.underLights ?? []) {
    // flush in the soffit: nothing hangs into the clearance. The light on the road is kept at every level, the lamp only up close
    const e = (o: number, d: number): V3 => [l.x + l.ux * o + l.uz * d, l.y - 0.004, l.z + l.uz * o - l.ux * d];
    if (lod === 0) quad(M.lamp, e(-0.6, -0.16), e(0.6, -0.16), e(0.6, 0.16), e(-0.6, 0.16), [0, -1, 0]);
    lightPool(M, l);
  }
  return M;
}
