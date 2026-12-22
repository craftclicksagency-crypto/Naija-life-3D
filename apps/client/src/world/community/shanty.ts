import { plotToWorld } from './communityPlan.ts';

/**
 * The rooms on the west side of New Dawn Community, built from parts of the owner's "Ghetto slum.glb".
 *
 * DEVELOPMENT AND THE PRIVATE TEST APP ONLY: the model's source and licence are not verified. The owner allowed it in
 * their own Android test app on 19 Dec 2026; every other build leaves it out (tools/asset-pipeline/build-slum-kit.mjs,
 * vite.config.ts) and has open packed earth here instead, with no rooms and no colliders.
 *
 * The upload's own canals and stage fronts are left out. Its complete huts stand in rows along new lanes wide enough to
 * walk (communityPlan.ts FOOT_LANES). None can be entered. Pure: no three.js, no React.
 */
export const ROOMS_ALLOWED = !!import.meta.env?.DEV || import.meta.env?.MODE === 'android-perf';

export type PartId = 'zinc' | 'plank' | 'plankTall' | 'barrel' | 'crate' | 'tyres';
export interface ShantyPart { part: PartId; x: number; z: number; /** Quarter turns about y (three.js sense). */ turn: 0 | 1 | 2 | 3 }

/** Measured by build-slum-kit.mjs: the walls at ground level [x, z], and the height. Barrels and the like are round. */
export const PART_SIZE: Record<PartId, { wall: [number, number]; height: number; round?: true }> = {
  zinc: { wall: [6, 6.3], height: 4.5 },
  plank: { wall: [6, 12.02], height: 5.02 },
  plankTall: { wall: [12.02, 6], height: 6.36 },
  barrel: { wall: [0.89, 0.86], height: 1.43, round: true },
  crate: { wall: [0.95, 0.86], height: 0.64, round: true },
  tyres: { wall: [0.89, 1.06], height: 1.02, round: true },
};

/** Three blocks between the foot lanes (plot z), each with a row on its north lane, one in the middle and one on its south lane. */
const BLOCKS = [32, 66, 100];
/** The two halves of a block, either side of the joining path: plot x of the first hut's west side. */
const HALVES = [6, 60.5];
/** Along a row: a short hut is 6 m of wall, a long one 12 m; 3.4 m between walls leaves about 2.6 m under the eaves. */
const GAP = 3.4;
const PATTERNS: ('zinc' | 'long')[][] = [['zinc', 'long', 'zinc', 'zinc'], ['long', 'zinc', 'zinc', 'zinc'], ['zinc', 'zinc', 'long', 'zinc']];

function build(): ShantyPart[] {
  const out: ShantyPart[] = [];
  const props: PartId[] = ['barrel', 'crate', 'tyres'];
  let n = 0;
  BLOCKS.forEach((z0, b) => HALVES.forEach((x0, h) => [0, 1, 2].forEach((row) => {
    const z = z0 + [5, 15, 25][row];
    let x = x0;
    PATTERNS[(b + h + row) % 3].forEach((kind, i) => {
      const len = kind === 'long' ? 12.02 : 6, cx = x + len / 2;
      const [wx, wz] = plotToWorld(cx, z + (((n * 7) % 5) - 2) * 0.2);
      // a zinc room's front door is on its south side: it faces the lane its row stands on
      if (kind === 'zinc') out.push({ part: 'zinc', x: wx, z: wz, turn: row === 0 ? 2 : 0 });
      else out.push(n % 2 ? { part: 'plank', x: wx, z: wz, turn: n % 4 === 1 ? 1 : 3 } : { part: 'plankTall', x: wx, z: wz, turn: n % 4 === 0 ? 0 : 2 });
      // something standing against every other side wall, in the gap behind the row's front
      if (i < 3 && n % 2 === 0) {
        const [gx, gz] = plotToWorld(x + len + 0.75, z + (row === 0 ? 1.6 : -1.6));
        out.push({ part: props[(n / 2) % 3], x: gx, z: gz, turn: (n % 4) as 0 | 1 | 2 | 3 });
      }
      x += len + GAP;
      n++;
    });
  })));
  return out;
}
export const SHANTY: ShantyPart[] = build();

/** A hut's walls in the world (a quarter turn swaps its sides). */
export function wallRect(p: ShantyPart) {
  const [w, d] = PART_SIZE[p.part].wall, [a, b] = p.turn % 2 ? [d, w] : [w, d];
  return { x0: p.x - a / 2, z0: p.z - b / 2, x1: p.x + a / 2, z1: p.z + b / 2 };
}
