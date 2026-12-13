type XZ = [number, number];

/** A car's footprint corners in world x, z: its collision box (length along the heading, width across) at a pose. */
export function footprint(x: number, z: number, yaw: number, l: number, w: number): XZ[] {
  const f: XZ = [Math.sin(yaw), Math.cos(yaw)], r: XZ = [f[1], -f[0]];
  return [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([a, b]) => [x + r[0] * a * w + f[0] * b * l, z + r[1] * a * w + f[1] * b * l] as XZ);
}

/** Check a parked car's four corners and the midpoint of each edge. */
export function footprintOnSurface(x: number, z: number, yaw: number, length: number, width: number,
  onSurface: (x: number, z: number) => boolean) {
  const corners = footprint(x, z, yaw, length, width);
  return onSurface(x, z) && corners.every(([px, pz], i) => {
    const [nextX, nextZ] = corners[(i + 1) % corners.length];
    return onSurface(px, pz) && onSurface((px + nextX) / 2, (pz + nextZ) / 2);
  });
}
