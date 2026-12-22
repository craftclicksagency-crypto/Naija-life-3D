import { readFileSync } from 'node:fs';
import { areaOf, buildAbujaNetwork, toAbuja } from '../../client/src/world/link/abujaNetwork.ts';
import { districtById } from '../../../packages/shared/src/worldRegistry.ts';
import { taxiQuote } from '../../../packages/shared/src/transport.ts';

export const bounds = districtById('wuse-2').bounds;
const streets = new URL('../../client/public/geo/streets/wuse-2.json',import.meta.url);
export const roads = JSON.parse(readFileSync(streets,'utf8')).roads;
// Mirror networkStore's OSM deduplication, but only serve approved Wuse tiles.
const tile = name => JSON.parse(readFileSync(new URL('../../client/public/geo/tiles/'+name,import.meta.url),'utf8'));
const known = new Set(roads.map(r=>r.osmId));
// A new render tile is not automatic approval for server pickups, doors and
// collision. B1 certified the base, Estate Link and the eastern expansion.
export const expansions = tile('index.json').tiles.filter(t=>t.districtId==='wuse-2' && t.id==='wuse2-e1').map(t=>{
  const grey=tile(t.id+'/'+t.files.grey), data=tile(t.id+'/'+t.files.roads);
  for (const r of grey.roads) {
    if (known.has(r.osmId)) continue;
    known.add(r.osmId);
    roads.push({osmId:r.osmId,name:r.name,highway:r.highway,lanes:r.lanes,oneway:r.oneway,
      width:data.roads.find(m=>m.osmId===r.osmId)?.widthM ?? 7,xz:r.points});
  }
  return {id:t.id,bounds:t.bounds,buildings:grey.buildings,layers:data.layers};
});
const regions=[bounds,...expansions.map(t=>t.bounds)];
export const network = buildAbujaNetwork(roads,regions);
export function taxiArea(x,z) {
  for (const region of regions) {
    const area=areaOf(x,z,region);
    if (area) return area;
  }
  return null;
}

// Map destinations are in the shared Abuja frame; saved poses are district-local.
export function quoteTaxi(account, destination) {
  const {area,x,z} = destination ?? {};
  if (!['abuja-estate','wuse-2'].includes(area) || !Number.isFinite(x) || !Number.isFinite(z)
      || Math.max(Math.abs(x),Math.abs(z)) > 10000
      || Object.keys(destination).some(k => !['area','x','z'].includes(k))
      || taxiArea(x,z) !== area) return null;
  const district = account.positionDistrict;
  const [ax,az] = toAbuja(district,account.position.x,account.position.z);
  if (taxiArea(ax,az) !== district || Math.hypot(ax-x,az-z) < 25) return null;
  const route = network.route(ax,az,x,z,'drive',undefined,{a:district,b:area});
  if (!route || !Number.isFinite(route.length) || route.length <= 0) return null;
  return {...taxiQuote(route.length),routeM:route.length};
}
