/**
 * Road centrelines clipped to where the game can actually be driven and walked (pure;
 * tests/geo/clip-roads.test.ts). The OpenStreetMap ways of a district run on for kilometres past its
 * data window, but the road surface, sidewalks and physics exist only inside it: a route planned along
 * the rest would send a car (auto drive, the taxi) or a walker off the mapped area. Each road keeps its
 * vertices exactly (junctions are matched by position) and is cut where it leaves the region, so a
 * road that leaves and comes back becomes two roads with the same OSM id.
 */
type XZ = [number, number];
export interface Box { min: XZ; max: XZ }
export interface ClippableRoad { points: XZ[] }

const inBox = (b: Box, x: number, z: number) => x >= b.min[0] && x <= b.max[0] && z >= b.min[1] && z <= b.max[1];

/**
 * `boxes`: the mapped areas (e.g. the road surface's extent); `extra`: other places that count as inside
 * (e.g. a fictional link road's corridor beyond the data edge). Segments are sampled every `step`
 * metres to find where a road leaves or re-enters; the cut is at the last sample inside.
 */
export function clipRoads<R extends ClippableRoad>(roads: R[], boxes: Box[], extra: (x: number, z: number) => boolean = () => false, step = 1): R[] {
  const inside = (x: number, z: number) => boxes.some((b) => inBox(b, x, z)) || extra(x, z);
  const out: R[] = [];
  for (const r of roads) {
    // the road densified: its own vertices and samples between them, each marked inside or not
    const dense: { p: XZ; in: boolean; vertex: boolean }[] = [];
    for (let i = 0; i < r.points.length; i++) {
      const p = r.points[i];
      if (i > 0) {
        const a = r.points[i - 1], n = Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / step);
        for (let k = 1; k < n; k++) { const q: XZ = [a[0] + ((p[0] - a[0]) * k) / n, a[1] + ((p[1] - a[1]) * k) / n]; dense.push({ p: q, in: inside(q[0], q[1]), vertex: false }); }
      }
      dense.push({ p, in: inside(p[0], p[1]), vertex: true });
    }
    let run: XZ[] = [];
    const flush = () => { if (run.length > 1) out.push({ ...r, points: run }); run = []; };
    for (let j = 0; j < dense.length; j++) {
      const e = dense[j];
      if (!e.in) { flush(); continue; }
      // keep every vertex inside, and the samples where the road crosses the edge
      const atEdge = (j > 0 && !dense[j - 1].in) || (j < dense.length - 1 && !dense[j + 1].in);
      if (e.vertex || atEdge) run.push(e.p);
    }
    flush();
  }
  return out;
}
