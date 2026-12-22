/**
 * Wuse II vertical-slice place sites (ARTISTIC positions by rule) + flagship Wuse II venues:
 *  - generic place types from the places registry, each at the front of a real building;
 *  - 3 iconic Wuse II venues (Wuse II VIP Lounge, NaijaBeats Studio, Abuja Luxury Auto Showroom);
 *  - 2 fictional venues on real OSM buildings in the south tile wuse2-s1 (Harmattan Towers, Irongate Bullion Vault).
 */
import { districtById } from '@naija-life/shared';
import { buildMassing, classify, emptyMesh, orient, outward, type XZ } from './geo/buildingKit';
import { D, groundY, nearBuilding, onLayer, roadDistance } from './wuse2Data';
export { FLAGSHIP_VENUES, flagshipVenueById, type FlagshipVenue } from './flagshipVenues';

export interface PlaceSite { placeId: string; x: number; z: number; osmId: number | null }

let sites: PlaceSite[] | null = null;
/** Worked out once: the data never changes while the game runs. */
export const wuse2PlaceSites = (): PlaceSite[] => (sites ??= findPlaceSites());
function findPlaceSites(): PlaceSite[] {
  const spawn = districtById('wuse-2')!.spawns[0];
  const opt = { groundY, roadDistance };
  const clear = (p: XZ) => !nearBuilding(p[0], p[1], 0.6, true) && !onLayer('asphalt', p[0], p[1]);
  const fronts = D.buildings.filter((b) => b.height != null).map((b) => {
    const m = buildMassing(b, opt, emptyMesh(), emptyMesh());
    const f = orient(b.footprint), a = f[m.frontEdge], c = f[(m.frontEdge + 1) % f.length], n = outward(a, c);
    const site: XZ = [(a[0] + c[0]) / 2 + n[0] * 1.4, (a[1] + c[1]) / 2 + n[1] * 1.4];
    const cls = classify(b);
    return { b, site, cls, d: Math.hypot(site[0] - spawn.x, site[1] - spawn.z) };
  }).filter((x) => clear(x.site)).sort((p, q) => p.d - q.d || p.b.osmId - q.b.osmId);
  const out: PlaceSite[] = [];
  const far = (p: XZ) => out.every((s) => Math.hypot(s.x - p[0], s.z - p[1]) > 15);
  const take = (placeId: string, ok: (x: (typeof fronts)[number]) => boolean) => {
    const c = fronts.find((x) => ok(x) && far(x.site) && !out.some((s) => s.osmId === x.b.osmId));
    if (c) out.push({ placeId, x: c.site[0], z: c.site[1], osmId: c.b.osmId });
  };
  take('w2-kiosk', (x) => x.cls.storefront);
  take('w2-suya', (x) => x.cls.storefront);
  take('w2-pharmacy', (x) => x.cls.storefront);
  take('w2-atm', (x) => x.cls.archetype === 'P' || x.cls.archetype === 'O');
  // taxi rank: on the sidewalk 8 m ahead of the spawn
  for (const d of [8, 10, 6, 12, 4]) {
    const x = spawn.x + Math.sin(spawn.yaw) * d, z = spawn.z + Math.cos(spawn.yaw) * d;
    if (onLayer('sidewalk', x, z)) { out.push({ placeId: 'w2-taxi', x, z, osmId: null }); break; }
  }
  return out;
}
