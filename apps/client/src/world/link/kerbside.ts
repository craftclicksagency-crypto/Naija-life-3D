/**
 * Kerbside spots along the connected Abuja road network (pure; tests/geo/fleet.test.ts): where a car can
 * be parked or stop by the road near a point, in the shared Abuja frame. A spot lies on the driving side
 * of a road (Nigeria drives on the right), close to the kerb, heading along the traffic, sorted by
 * distance from the point. The caller checks each spot against the loaded area's road boundary and
 * colliders (a parked car, a tree, a wall) and takes the first that is clear.
 */
type XZ = [number, number];
export interface KerbEdge { points: XZ[]; widthM: number; oneway: boolean }
export interface KerbSpot { x: number; z: number; yaw: number; d: number }

export function kerbSpots(edges: KerbEdge[], X: number, Z: number, opts: { maxDist?: number; step?: number; kerbGap?: number } = {}): KerbSpot[] {
  const maxDist = opts.maxDist ?? 60, step = opts.step ?? 2, gap = opts.kerbGap ?? 1.15;
  const out: KerbSpot[] = [];
  for (const e of edges) {
    const half = Math.max(2.4, e.widthM / 2);
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1], b = e.points[i];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.5) continue;
      // skip segments wholly out of range
      const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
      if (Math.hypot(cx - X, cz - Z) > maxDist + L / 2) continue;
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      // right of travel (x east, z south): (dx, dz) turned clockwise seen from above is (-dz, dx)
      const rx = -dz, rz = dx;
      for (let t = step / 2; t < L; t += step) {
        const px = a[0] + dx * t, pz = a[1] + dz * t;
        // the driving side of each direction: forward (right of a→b), and backward on two-way roads
        const sides: [number, number][] = [[1, Math.atan2(dx, dz)]];
        if (!e.oneway) sides.push([-1, Math.atan2(-dx, -dz)]);
        for (const [s, yaw] of sides) {
          const off = half - gap;
          const x = px + rx * off * s, z = pz + rz * off * s;
          const d = Math.hypot(x - X, z - Z);
          if (d <= maxDist) out.push({ x, z, yaw, d });
        }
      }
    }
  }
  return out.sort((p, q) => p.d - q.d);
}
