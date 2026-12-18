/**
 * Reference for the multi-level road engine (Stage C.4-A.2): which surfaces of a bridge lie at a point, how high, and
 * which of them something standing at a known height is on. Pure and tested (tests/geo/bridge-levels.test.ts). It shows
 * how to read the contract; nothing in the game calls it, and it is written for clarity, not speed.
 */
import { BOW, outerY, sectionsOf, surfaceY, type InterchangeContract, type Sec } from './contract.ts';

export interface Surface {
  y: number; kind: 'road' | 'walkway';
  /** the bridge way's OSM id, or the ramp's first */ road: number;
  s: number; off: number;
  /** the underside, for something below it; null where solid fill reaches the ground */ soffitY: number | null;
}
export interface LevelMap { at(x: number, z: number): Surface[] }
interface Piece { a: Sec; b: Sec; road: number; deck: boolean; depth: number }
const MIXED = ['s', 'x', 'z', 'ux', 'uz', 'a', 'b', 'y', 'ya', 'yb', 'yo', 'wk', ...BOW] as const;

export function levelMap(c: InterchangeContract, cell = 8): LevelMap {
  const D = c.design, grid = new Map<string, Piece[]>();
  const add = (sec: Sec[], road: number, deck: boolean, depth: number) => {
    for (let i = 1; i < sec.length; i++) {
      const a = sec[i - 1], b = sec[i]; if (b.s - a.s < 0.005) continue; // two rows at one station: the section changes there
      const p: Piece = { a, b, road, deck, depth }, R = Math.max(a.b, b.b, -a.a, -b.a) + (deck ? 3 : 0.5) + (b.s - a.s), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      for (let x = Math.floor((mx - R) / cell); x <= Math.floor((mx + R) / cell); x++) for (let z = Math.floor((mz - R) / cell); z <= Math.floor((mz + R) / cell); z++) {
        const k = `${x},${z}`; if (!grid.has(k)) grid.set(k, []); grid.get(k)!.push(p);
      }
    }
  };
  for (const d of c.decks) add(sectionsOf(c, d.sections), d.bridgeWay, true, D.deckDepthM);
  for (const r of c.ramps) add(sectionsOf(c, r.sections), r.osmIds[0], false, D.rampDepthM);

  return { at(x, z) {
    const best = new Map<string, Surface>();
    for (const { a, b, road, deck, depth } of grid.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`) ?? []) {
      // how far the point lies past each of the two cross-sections, along the road
      const da = (x - a.x) * a.uz - (z - a.z) * a.ux, db = (x - b.x) * b.uz - (z - b.z) * b.ux;
      if (da < -1e-4 || db > 1e-4 || da - db < 1e-9) continue;
      const f = da / (da - db), q: Sec = { ...a };
      for (const k of MIXED) if (a[k] != null && b[k] != null) q[k] = a[k]! + (b[k]! - a[k]!) * f;
      const off = ((x - q.x) * q.ux + (z - q.z) * q.uz) / (q.ux ** 2 + q.uz ** 2);
      const lo = a.lo && b.lo, ro = a.ro && b.ro, w0 = q.b + D.barrierM, w1 = w0 + D.walkwayM, outer = w1 + D.parapetM, E = 1e-3;
      let kind: Surface['kind'], y: number;
      if (off >= q.a - (lo ? D.barrierM : 0) - E && off <= q.b + (ro ? D.barrierM : 0) + E) { kind = 'road'; y = surfaceY(q, off); }
      else if (deck && a.walk && b.walk && off >= w0 - E && off <= w1 + E) { kind = 'walkway'; y = outerY(q, off, outer) + (q.wk ?? D.walkwayKerbM); }
      else if (deck && !a.walk && !b.walk && off > q.b && off <= outer + E) { kind = 'road'; y = outerY(q, off, outer); } // a ramp's mouth
      else continue;
      const k = `${road}|${kind}`, open = a.kind === 1 && b.kind === 1; // on a bend two pieces can claim a point: the nearer one has it
      if (!best.has(k) || Math.abs(best.get(k)!.off) > Math.abs(off)) best.set(k, { y, kind, road, s: q.s, off, soffitY: open ? surfaceY(q, off) - depth : null });
    }
    return [...best.values()].sort((p, r) => p.y - r.y);
  } };
}

/**
 * What something is on, given the height it had before: the highest surface it can reach without climbing more than
 * `stepUpM`. `groundY` is the terrain or the road on it. Below a deck that is the ground, on a deck the deck.
 */
export function standOn(surfaces: Surface[], groundY: number | null, wasY: number, stepUpM = 0.5): { y: number; on: Surface | null } | null {
  let r: { y: number; on: Surface | null } | null = groundY == null ? null : { y: groundY, on: null };
  for (const s of surfaces) if (s.y <= wasY + stepUpM && (!r || s.y > r.y)) r = { y: s.y, on: s };
  return r;
}
