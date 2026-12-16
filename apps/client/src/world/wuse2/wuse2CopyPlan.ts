import { D, roadDistance, wuse2Ground } from './wuse2Data';

/**
 * Copies of the owner's uploaded buildings in Wuse II (owner, 16 Dec 2026: "put the buildings in also in
 * wuse 2"). Each one stands on a real OpenStreetMap footprint (the position and outline are VERIFIED OSM
 * data, ODbL); the model drawn there is ARTISTIC, as the GEO-3B styled buildings are. The business is
 * fictional and generic (no name). Footprints were chosen (16 Dec 2026) so the model fits at one uniform
 * scale, fills most of the outline, comes out within about 15% of the building's recorded height, and stands
 * at least 12 m inside the data window (a door at the edge would lie outside the playable area):
 *
 *   model        OSM way       recorded height  model height  fill of the footprint
 *   supermarket  891293841     11.0 m           9.7 m         94%
 *   market       891293833     9.5 m            9.2 m         76%
 *   clinic       1279904791    9.0 m            9.3 m         82%
 *   villa        1274879732    13.5 m           13.7 m        93%
 *   apartments   1274879743    6.5 m            7.4 m         86%
 *   hearth       1274785877    7.5 m            7.5 m         81%
 *
 * The OSM building's collider prism stays as it is; only its generated look is replaced by the model.
 */

type XZ = [number, number];
/** Model extents (model units: along the front, up, depth), as in world/buildings/estateAdditions.ts. */
const EXT: Record<string, [number, number, number]> = {
  supermarket: [1.9036, 0.8439, 1.6739],
  market: [1.9044, 0.9756, 1.4627],
  clinic: [1.9013, 1.1774, 1.3149],
  villa: [1.9038, 1.1472, 1.5274],
  apartments: [1.9032, 0.999, 0.6071],
  hearth: [1.7785, 1.2683, 1.8596],
};
const DOOR: Record<string, number> = { supermarket: 0.5, market: 0.46, clinic: 0.54, villa: 0.26, apartments: 0.48, hearth: 0.22 };

export interface Wuse2Copy {
  model: string;
  osmId: number;
  /** Generic label (Wuse II places carry no business names) and the counter's service place, for shops. */
  label: string;
  placeId?: string;
  k: number;
  centre: XZ;
  y: number;
  yaw: number;
  /** Where the counter is offered: on open ground in front of the model's own door. */
  door: XZ;
}

const PICKS: { model: string; osmId: number; label: string; placeId?: string }[] = [
  { model: 'supermarket', osmId: 891293841, label: 'Supermarket', placeId: 'w2-supermarket' },
  { model: 'market', osmId: 891293833, label: 'Grocery market', placeId: 'w2-market' },
  { model: 'clinic', osmId: 1279904791, label: 'Clinic pharmacy', placeId: 'w2-clinic' },
  { model: 'villa', osmId: 1274879732, label: 'House' },
  { model: 'apartments', osmId: 1274879743, label: 'Apartments' },
  { model: 'hearth', osmId: 1274785877, label: 'House' },
];

/** Minimum-area rectangle of a footprint over its edge directions. */
function rect(fp: XZ[]) {
  let best: { area: number; L: number; W: number; u: XZ; c: XZ } | null = null;
  for (let i = 0; i < fp.length; i++) {
    const a = fp[i], b = fp[(i + 1) % fp.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    let mn0 = Infinity, mx0 = -Infinity, mn1 = Infinity, mx1 = -Infinity;
    for (const p of fp) {
      const s = p[0] * ux + p[1] * uz, t = -p[0] * uz + p[1] * ux;
      mn0 = Math.min(mn0, s); mx0 = Math.max(mx0, s); mn1 = Math.min(mn1, t); mx1 = Math.max(mx1, t);
    }
    const area = (mx0 - mn0) * (mx1 - mn1);
    if (!best || area < best.area) {
      const cs = (mn0 + mx0) / 2, ct = (mn1 + mx1) / 2;
      best = { area, L: mx0 - mn0, W: mx1 - mn1, u: [ux, uz], c: [cs * ux - ct * uz, cs * uz + ct * ux] };
    }
  }
  return best!;
}

function place(p: (typeof PICKS)[number]): Wuse2Copy | null {
  const b = D.buildings.find((x) => x.osmId === p.osmId);
  if (!b) return null;
  const [ex, , ez] = EXT[p.model];
  const r = rect(b.footprint as XZ[]);
  // the model's front runs along the rectangle's long side
  const along: XZ = r.L >= r.W ? r.u : [-r.u[1], r.u[0]];
  const long = Math.max(r.L, r.W), short = Math.min(r.L, r.W);
  const k = Math.min(long / ex, short / ez) * 0.97;
  // front: the long side nearer a road
  const n: XZ = [-along[1], along[0]];
  const probe = (sgn: number) => roadDistance([r.c[0] + n[0] * sgn * short / 2, r.c[1] + n[1] * sgn * short / 2], [n[0] * sgn, n[1] * sgn]);
  const f: XZ = probe(1) <= probe(-1) ? n : [-n[0], -n[1]];
  const yaw = Math.atan2(f[0], f[1]);
  // the model's +x (three.js, yaw about y) points along (cos yaw, -sin yaw)
  const x: XZ = [Math.cos(yaw), -Math.sin(yaw)];
  const off = (DOOR[p.model] - 0.5) * ex * k;
  const door: XZ = [r.c[0] + f[0] * (short / 2 + 1.6) + x[0] * off, r.c[1] + f[1] * (short / 2 + 1.6) + x[1] * off];
  // stand on the lowest corner of the footprint, so no side floats on sloping ground
  const y = Math.min(...(b.footprint as XZ[]).map(([px, pz]) => wuse2Ground(px, pz)));
  return { model: p.model, osmId: p.osmId, label: p.label, placeId: p.placeId, k, centre: r.c, y, yaw, door };
}

export const WUSE2_COPIES: Wuse2Copy[] = PICKS.map(place).filter((c): c is Wuse2Copy => c !== null);
/** OSM buildings whose generated look is replaced by a copy. */
export const WUSE2_COPY_IDS = new Set(WUSE2_COPIES.map((c) => c.osmId));
