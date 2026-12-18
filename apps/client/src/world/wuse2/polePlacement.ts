/**
 * Where a mapped street feature's pole stands (traffic signals, bus stops; world/wuse2/StreetFeatures.tsx). Pure, so
 * tests/geo/pole-placement.test.ts can check it.
 *
 * OSM puts a signal on the road it controls, not where its pole stands, so the pole is set off the carriageway beside
 * that point (APPROXIMATE). `blocked` says where a pole may not stand: the carriageway, and for a tile anything outside
 * it (its layers cannot see the neighbour's road there).
 */
type XZ = [number, number];
export interface PoleFeature { world: XZ; road: { dir: XZ; widthM: number | null } | null }

export const KERB = 0.7; // metres beyond the carriageway edge

export function poleAt(f: PoleFeature, blocked: (x: number, z: number) => boolean): XZ {
  const [x, z] = f.world;
  if (!blocked(x, z)) return f.world;
  const d = f.road?.dir ?? [0, 1], n: XZ = [-d[1], d[0]];
  const half = (f.road?.widthM ?? 7) / 2;
  // first the kerb straight out on one side, as before (every pole that already stood at a kerb keeps its place)
  for (let s = half + KERB; s < half + 8; s += 0.5) { const p: XZ = [x + n[0] * s, z + n[1] * s]; if (!blocked(p[0], p[1])) return p; }
  // at a junction the node can sit where the cross road runs out on both sides (asphalt all the way): then the
  // nearest free corner, back or forward along the road (up to 12 m) on either side, so the pole never stands in a
  // road (Wuse II Stage C.3: a pole in the middle of Kashim Ibrahim Street's cross road stopped auto drive)
  let best: XZ | null = null, bestD = Infinity;
  for (let a = -12; a <= 12; a += 1) for (const side of [1, -1]) for (let s = half + KERB; s < half + 8; s += 0.5) {
    const dd = Math.hypot(a, s);
    if (dd >= bestD) break;
    const p: XZ = [x + d[0] * a + side * n[0] * s, z + d[1] * a + side * n[1] * s];
    if (!blocked(p[0], p[1])) { best = p; bestD = dd; break; }
  }
  // nowhere free within reach: the old spot beside the point
  return best ?? [x + n[0] * (half + KERB), z + n[1] * (half + KERB)];
}
