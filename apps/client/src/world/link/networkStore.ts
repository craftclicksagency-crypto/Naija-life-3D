import { useSyncExternalStore } from 'react';
import { districtById } from '@naija-life/shared';
import { mapData } from '../mapDataLoader';
import { activeLocationId } from '../activeLocation';
import { localPlayerMotion } from '../../engine/playerMotion';
import { buildAbujaNetwork, areaOf, fromAbuja, toAbuja, type AbujaNetwork, type AreaId } from './abujaNetwork';
import { estateToAbuja } from './abujaLink';
import { tileStore } from '../wuse2/tiles/tileStore';
import type { NetworkRoad } from './abujaNetwork';

/**
 * The connected Abuja road network, loaded once from the street-map data (works in Abuja Estate
 * and Wuse II alike), and the player's position in the shared Abuja frame.
 */
let net: AbujaNetwork | null = null;
let pending: Promise<AbujaNetwork> | null = null;
const listeners = new Set<() => void>();
let baseRoads: NetworkRoad[] | null = null;
/**
 * Wuse II's streets plus the roads of the expansion tiles loaded now (their OSM ways not already in
 * Wuse II's file), clipped to all their surfaces: routes run on into a tile while it is loaded.
 */
function build(): AbujaNetwork {
  const tiles = tileStore.list();
  const have = new Set(baseRoads!.map((r) => r.osmId));
  const extra: NetworkRoad[] = [];
  for (const t of tiles) for (const r of t.grey.roads) {
    if (have.has(r.osmId)) continue;
    have.add(r.osmId);
    extra.push({ osmId: r.osmId, name: r.name, highway: r.highway, lanes: r.lanes, oneway: r.oneway, width: t.roadData.roads.find((m) => m.osmId === r.osmId)?.widthM ?? 7, xz: r.points });
  }
  return buildAbujaNetwork([...baseRoads!, ...extra], [{ min: WUSE.min, max: WUSE.max }, ...tiles.map((t) => t.entry.bounds)]);
}
tileStore.subscribe(() => { if (!baseRoads) return; net = build(); listeners.forEach((l) => l()); });

export const abujaNet = {
  get: () => net,
  load(): Promise<AbujaNetwork> {
    if (net) return Promise.resolve(net);
    pending ??= mapData.streets('wuse-2.json').then((s) => { baseRoads = s.roads; net = build(); listeners.forEach((l) => l()); return net; }).catch((e) => { pending = null; throw e; });
    return pending;
  },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useAbujaNetwork = () => useSyncExternalStore(abujaNet.subscribe, abujaNet.get, abujaNet.get);

/** Areas joined by road (the Estate Link): moving between them is a road journey, free of travel fees. */
export const CONNECTED_AREAS: AreaId[] = ['wuse-2', 'abuja-estate'];
export const isConnectedArea = (id: string): id is AreaId => (CONNECTED_AREAS as string[]).includes(id);

/** The player's position in the Abuja frame (null outside the connected areas). */
export function playerAbuja(): [number, number] | null {
  const id = activeLocationId();
  if (!isConnectedArea(id)) return null;
  return toAbuja(id, localPlayerMotion.position.x, localPlayerMotion.position.z);
}
const WUSE = districtById('wuse-2')!.bounds!;
/** Which connected area an Abuja-frame point belongs to. */
export const areaAt = (X: number, Z: number) => areaOf(X, Z, { min: WUSE.min, max: WUSE.max });
export { fromAbuja, toAbuja, estateToAbuja };
if (import.meta.env?.DEV) (window as unknown as { __abujaNet: unknown }).__abujaNet = { get: () => net, load: () => abujaNet.load(), playerAbuja };
export type { AreaId };
