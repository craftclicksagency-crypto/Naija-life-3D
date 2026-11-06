/**
 * Site functions shared by the geographic viewer and the near-detail worker, so both use exactly
 * the same ground height and road test. Pure, no three.js.
 */
export type XZ = [number, number];
export interface TerrainGrid { step: number; origin: XZ; size: number; heights: number[] }

/** Terrain height (world y) at a world x/z, bilinear on the 30 m grid. */
export function makeGroundY(T: TerrainGrid) {
  return (x: number, z: number) => {
    const fx = (x - T.origin[0]) / T.step, fz = (z - T.origin[1]) / T.step;
    const i = Math.max(0, Math.min(T.size - 2, Math.floor(fx))), j = Math.max(0, Math.min(T.size - 2, Math.floor(fz)));
    const tx = Math.min(1, Math.max(0, fx - i)), tz = Math.min(1, Math.max(0, fz - j));
    const h = (a: number, b: number) => T.heights[b * T.size + a];
    return (h(i, j) * (1 - tx) + h(i + 1, j) * tx) * (1 - tz) + (h(i, j + 1) * (1 - tx) + h(i + 1, j + 1) * tx) * tz;
  };
}

/**
 * Distance (m, 1 m steps up to 40 m) along an outward wall normal to the nearest OSM road
 * centreline (within 3.5 m of it), or Infinity. Segments are bucketed on an 8 m grid so each
 * step only tests nearby segments; results are identical to testing every segment.
 */
export function makeRoadDistance(roads: { points: XZ[] }[]) {
  const R = 3.5, G = 8;
  const segs = roads.flatMap((r) => r.points.slice(1).map((p, k) => [r.points[k], p] as [XZ, XZ]));
  const grid = new Map<number, number[]>();
  const key = (i: number, j: number) => (i + 50_000) * 100_000 + (j + 50_000); // numeric cell key (no string building per step)
  segs.forEach(([[ax, az], [bx, bz]], s) => {
    const x0 = Math.floor((Math.min(ax, bx) - R) / G), x1 = Math.floor((Math.max(ax, bx) + R) / G);
    const z0 = Math.floor((Math.min(az, bz) - R) / G), z1 = Math.floor((Math.max(az, bz) + R) / G);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const k = key(i, j);
      const list = grid.get(k);
      if (list) list.push(s); else grid.set(k, [s]);
    }
  });
  return (mid: XZ, n: XZ) => {
    for (let t = 1; t <= 40; t += 1) {
      const x = mid[0] + n[0] * t, z = mid[1] + n[1] * t;
      const list = grid.get(key(Math.floor(x / G), Math.floor(z / G)));
      if (!list) continue;
      for (const s of list) {
        const [[ax, az], [bx, bz]] = segs[s];
        const dx = bx - ax, dz = bz - az;
        const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(x - ax - u * dx, z - az - u * dz) < R) return t;
      }
    }
    return Infinity;
  };
}

/**
 * Is (x, z) on an estimated GEO-3A road surface (carriageway, kerbs, gutter, drain or sidewalk)?
 * Triangles bucketed on a 5 m grid.
 */
export function makeRoadSurfaceTest(layers: Record<string, { pos: number[]; idx: number[] }>) {
  const G = 5;
  const index = new Map<string, number[][]>();
  for (const name of ['asphalt', 'edgeKerb', 'gutter', 'drain', 'stoneKerb', 'sidewalk']) {
    const L = layers[name];
    if (!L) continue;
    const p = L.pos;
    for (let t = 0; t < L.idx.length; t += 3) {
      const a = L.idx[t] * 2, b = L.idx[t + 1] * 2, c = L.idx[t + 2] * 2;
      const tri = [p[a], p[a + 1], p[b], p[b + 1], p[c], p[c + 1]];
      const x0 = Math.floor(Math.min(tri[0], tri[2], tri[4]) / G), x1 = Math.floor(Math.max(tri[0], tri[2], tri[4]) / G);
      const z0 = Math.floor(Math.min(tri[1], tri[3], tri[5]) / G), z1 = Math.floor(Math.max(tri[1], tri[3], tri[5]) / G);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const k = `${i},${j}`;
        const list = index.get(k);
        if (list) list.push(tri); else index.set(k, [tri]);
      }
    }
  }
  return (x: number, z: number) => {
    for (const [ax, az, bx, bz, cx, cz] of index.get(`${Math.floor(x / G)},${Math.floor(z / G)}`) ?? []) {
      const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz), d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz), d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
    }
    return false;
  };
}
