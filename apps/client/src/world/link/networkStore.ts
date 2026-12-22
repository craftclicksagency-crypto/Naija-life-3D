import { useSyncExternalStore } from 'react';
import { districtById } from '@naija-life/shared';
import { mapData } from '../mapDataLoader';
import { activeLocationId } from '../activeLocation';
import { localPlayerMotion } from '../../engine/playerMotion';
import { atOnce, inSlices, type Job } from '../../engine/timeSlice';
import { abujaNetworkJob, areaOf, fromAbuja, toAbuja, type AbujaNetwork, type AreaId } from './abujaNetwork';
import { estateToAbuja } from './abujaLink';
import { tileStore } from '../wuse2/tiles/tileStore';
import { tileIndex } from '../wuse2/tiles/tileData';
import { fctGround } from '../wuse2/tiles/fctTiles';
import type { Box } from '../wuse2/geo/clipRoads';
import type { NetworkRoad } from './abujaNetwork';

/**
 * The connected Abuja road network, loaded once from the street-map data (works in Abuja Estate
 * and Wuse II alike), and the player's position in the shared Abuja frame.
 */
let net: AbujaNetwork | null = null;
let pending: Promise<AbujaNetwork> | null = null;
const listeners = new Set<() => void>();
let baseRoads: NetworkRoad[] | null = null;
/** Every built section's square (the expansion tiles' index), loaded or not. */
let sections: Box[] = [];
let lastExtra = '';
let builds = 0;
/**
 * Wuse II Stage C.1: the street-map file holds the OSM roads of every built section (the Wuse II window and all the
 * expansion tiles, tools/geo/build-street-map.ts), so the network covers all of them whether or not a tile is loaded:
 * routes, the map, taxis and auto drive plan across the whole built district, and a tile streams in as the player
 * nears it. A loaded tile's roads not in that file (an older street map) are still added while it is loaded.
 */
function build(): Job<AbujaNetwork> {
  const tiles = tileStore.list();
  const have = new Set(baseRoads!.map((r) => r.osmId));
  const extra: NetworkRoad[] = [];
  for (const t of tiles) for (const r of t.grey.roads) {
    if (have.has(r.osmId)) continue;
    have.add(r.osmId);
    extra.push({ osmId: r.osmId, name: r.name, highway: r.highway, lanes: r.lanes, oneway: r.oneway, width: t.roadData.roads.find((m) => m.osmId === r.osmId)?.widthM ?? 7, xz: r.points });
  }
  // routes start in the loaded area (the player, their car, the taxis and traffic around them)
  const hint = () => { const id = activeLocationId(); return isConnectedArea(id) ? id : null; };
  lastExtra = extra.map((r) => r.osmId).sort().join(',');
  const boxes: Box[] = [{ min: WUSE.min, max: WUSE.max }, ...sections];
  for (const t of tiles) if (!boxes.some((b) => b.min[0] === t.entry.bounds.min[0] && b.min[1] === t.entry.bounds.min[1])) boxes.push(t.entry.bounds);
  return abujaNetworkJob([...baseRoads!, ...extra], boxes, hint);
}
// rebuilt only when a loaded tile brings roads the street map lacks (or takes them away)
tileStore.subscribe(() => {
  if (!baseRoads) return;
  const have = new Set(baseRoads.map((r) => r.osmId));
  const ids = [...new Set(tileStore.list().flatMap((t) => t.grey.roads.map((r) => r.osmId)).filter((id) => !have.has(id)))].sort().join(',');
  if (ids === lastExtra) return;
  builds++; // a build still running started without these roads
  net = atOnce(build()); listeners.forEach((l) => l());
});

export const abujaNet = {
  get: () => net,
  load(): Promise<AbujaNetwork> {
    if (net) return Promise.resolve(net);
    pending ??= Promise.all([mapData.streets('wuse-2.json'), tileIndex()]).then(([s, index]) => { sections = index.map((e) => e.bounds); baseRoads = [...s.roads, ...(s.footpaths ?? []).filter((f) => f.joined)]; const mine = ++builds; return inSlices(build()).then((made) => { if (mine === builds) { net = made; listeners.forEach((l) => l()); } return net!; }); }).catch((e) => { pending = null; throw e; });
    return pending;
  },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useAbujaNetwork = () => useSyncExternalStore(abujaNet.subscribe, abujaNet.get, abujaNet.get);

/** Areas joined by road (Abuja Estate's entrance): moving between them is a road journey, free of travel fees. */
export const CONNECTED_AREAS: AreaId[] = ['wuse-2', 'abuja-estate'];
export const isConnectedArea = (id: string): id is AreaId => (CONNECTED_AREAS as string[]).includes(id);

/** The player's position in the Abuja frame (null outside the connected areas). */
export function playerAbuja(): [number, number] | null {
  const id = activeLocationId();
  if (!isConnectedArea(id)) return null;
  return toAbuja(id, localPlayerMotion.position.x, localPlayerMotion.position.z);
}
const WUSE = districtById('wuse-2')!.bounds!;
/**
 * Which connected area an Abuja-frame point belongs to. Wuse II Stage C.1: a point in a built section (an expansion tile)
 * is Wuse II, unless it is on Abuja Estate's grounds, which stand in the sections east of Sani Abacha Way. Stage A1: so is
 * any point of the FCT's road-only ground (fctTiles.ts), which streams in round the player as the built sections do.
 */
export const areaAt = (X: number, Z: number) => areaOf(X, Z, { min: WUSE.min, max: WUSE.max }) ?? (sections.some((b) => X >= b.min[0] && X <= b.max[0] && Z >= b.min[1] && Z <= b.max[1]) || fctGround(X, Z) ? 'wuse-2' : null);
export { fromAbuja, toAbuja, estateToAbuja };
if (import.meta.env?.DEV) (window as unknown as { __abujaNet: unknown }).__abujaNet = { get: () => net, load: () => abujaNet.load(), playerAbuja };
export type { AreaId };
