/**
 * The lines where road surfaces are cut between map sections (tools/geo/build-roads.mjs): every 600 m on the grid of the
 * Wuse II window, or 5 m to either side of it. A kerb's outline runs along the cut, straight across the carriageway; no
 * upright face is drawn there, or a low kerb would lie across the road at every join.
 */
/** The window's north-west corner and the size of a section, as in wuse2-benchmark.json (checked in section-cut.test.ts). */
export const CUT_ORIGIN: readonly [number, number] = [-1948.99, -1605.14];
export const CUT_SIZE = 600;
const NEAR = 0.011; // outlines are stored to the centimetre

function onLine(v: number, origin: number): boolean {
  const off = v - origin - Math.round((v - origin) / CUT_SIZE) * CUT_SIZE;
  return Math.abs(off) < NEAR || Math.abs(Math.abs(off) - 5) < NEAR;
}
/** Does the outline piece from a to b lie along a cut (not merely touch or cross it)? */
export function onSectionCut(ax: number, az: number, bx: number, bz: number): boolean {
  return (Math.abs(ax - bx) < NEAR && onLine(ax, CUT_ORIGIN[0]) && onLine(bx, CUT_ORIGIN[0]))
    || (Math.abs(az - bz) < NEAR && onLine(az, CUT_ORIGIN[1]) && onLine(bz, CUT_ORIGIN[1]));
}
