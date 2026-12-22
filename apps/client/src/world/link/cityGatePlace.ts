import { liftedGround } from './estatePad.ts';
import type { XZ } from './abujaLink.ts';

/**
 * The owner's Abuja gate (Meshy AI Pro, owner's rights: docs/asset-register.md) at the entrance to Wuse II from New Dawn
 * Community (owner decision, 19 Dec 2026; it stood in the estate's link road before). The drive from New Dawn to the estate and the
 * rest of the district enters Wuse II on Ibrahim Babangida Way (OSM way 169454116, one-way inbound, 7 m). The gate stands over it about 140 m inside the district's
 * OpenStreetMap boundary: nearer the boundary its legs would stand in Sani Abacha Way, a slip road or the other carriageway.
 * It is the game's own landmark at a real spot, not the real Abuja City Gate, which stands on the airport road.
 *
 * Measured from models/landmarks/abuja-city-gate.glb (model units, centred on x and z, base at y = 0): the opening is 0.72 wide and
 * 0.714 high, the legs reach 0.95 out at the foot, the depth is 0.625 and the height 1.822. At SCALE 11 the opening is 7.9 m wide
 * over the 7 m carriageway, and the gate is 20.9 m wide. The model stands on a solid plinth 0.070 high that runs right across under
 * the opening, so it is sunk by SINK to leave the road level: 7.06 m of clearance.
 */
export const CITY_GATE = { scale: 11, openingHalf: 0.36, openingTop: 0.714, footHalf: 0.95, depthHalf: 0.3125, height: 1.822, sink: 0.072 } as const;
export const CITY_GATE_OSM_WAY = 169454116;
/** Two points of that way's centreline (OpenStreetMap) either side of the gate, the gate's distance from the first. */
const A: XZ = [-754.95, 302.59], B: XZ = [-720.36, 269.95], ALONG = 15;
const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
/** Along the road, into Wuse II; and across it, to the right. */
export const CITY_GATE_DIR: XZ = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
export const CITY_GATE_SPAN: XZ = [-CITY_GATE_DIR[1], CITY_GATE_DIR[0]];
export const CITY_GATE_AT: XZ = [A[0] + CITY_GATE_DIR[0] * ALONG, A[1] + CITY_GATE_DIR[1] * ALONG];
/** The road's height there: the section's own terrain (wuse2-sq2_3; tests/geo/link-gate.test.ts checks it). */
export const CITY_GATE_ROAD_Y = -18.74;
export const CITY_GATE_BASE_Y = liftedGround(CITY_GATE_AT[0], CITY_GATE_AT[1], CITY_GATE_ROAD_Y) - CITY_GATE.sink * CITY_GATE.scale;
export const CITY_GATE_TOP_Y = CITY_GATE_BASE_Y + CITY_GATE.height * CITY_GATE.scale;
/** The two legs as solid footprints (4 corners each): from the opening's edge to the foot, over 90% of the depth. */
export function cityGateLegs(): XZ[][] {
  const k = CITY_GATE.scale, v0 = CITY_GATE.openingHalf * k, v1 = CITY_GATE.footHalf * k * 0.97, d = CITY_GATE.depthHalf * k * 0.9;
  const P = (v: number, a: number): XZ => [CITY_GATE_AT[0] + CITY_GATE_SPAN[0] * v + CITY_GATE_DIR[0] * a, CITY_GATE_AT[1] + CITY_GATE_SPAN[1] * v + CITY_GATE_DIR[1] * a];
  return [-1, 1].map((sg) => [P(sg * v0, -d), P(sg * v1, -d), P(sg * v1, d), P(sg * v0, d)]);
}
