import { useEffect, useState } from 'react';
import { inPolygon, worldToGeo, type DistrictFeature } from '@naija-life/shared';
import { mapData } from './mapDataLoader';

/**
 * Which FCT district a point in the Abuja frame (NL-WUSE2-TM world metres) lies in, from the
 * OpenStreetMap district boundaries (public/geo/ng-fct.json, VERIFIED outlines, admin level 7). The HUD
 * names the district the player is actually in (e.g. the Maitama corner of an expansion tile), not
 * only the area that was loaded. Null outside every district, or before the outlines have loaded.
 */
let districts: DistrictFeature[] | null = null;
let pending: Promise<void> | null = null;
const load = () => (pending ??= mapData.fct().then((d) => { districts = d.districts; }).catch(() => { pending = null; }));

export function districtNameAt(x: number, z: number): string | null {
  if (!districts) { void load(); return null; }
  const g = worldToGeo(x, z);
  return districts.find((d) => inPolygon(d, g.lon, g.lat))?.name ?? null;
}

/** The district name at a point, re-read when the outlines arrive. */
export function useDistrictNameAt(x: number, z: number): string | null {
  const [, ready] = useState(!!districts);
  useEffect(() => { if (!districts) void load().then(() => ready(true)); }, []);
  return districtNameAt(x, z);
}
