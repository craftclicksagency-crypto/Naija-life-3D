/** Rotation in SVG's screen coordinates, around the centre of a square map. */
export function mapRotation(radians: number, size: number) {
  const centre = size / 2;
  const degrees = radians * 180 / Math.PI;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const point = (x: number, y: number, inverse = false) => {
    const dx = x - centre;
    const dy = y - centre;
    const turn = inverse ? -sin : sin;
    return [centre + dx * cos - dy * turn, centre + dx * turn + dy * cos] as const;
  };
  return {
    degrees,
    transform: radians === 0 ? undefined : `rotate(${degrees} ${centre} ${centre})`,
    point,
  };
}
