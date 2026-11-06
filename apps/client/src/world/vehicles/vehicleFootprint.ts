type XZ = [number, number];

/** A car's footprint corners in world x, z: its collision box (length along the heading, width across) at a pose. */
export function footprint(x: number, z: number, yaw: number, l: number, w: number): XZ[] {
  const f: XZ = [Math.sin(yaw), Math.cos(yaw)], r: XZ = [f[1], -f[0]];
  return [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([a, b]) => [x + r[0] * a * w + f[0] * b * l, z + r[1] * a * w + f[1] * b * l] as XZ);
}
