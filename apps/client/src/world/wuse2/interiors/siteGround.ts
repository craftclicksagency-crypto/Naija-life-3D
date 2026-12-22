import { wuse2Ground } from '../wuse2Data';
import { tileStore } from '../tiles/tileStore';
import type { ModelSite } from '../modelSites';

/** The ground under a site: the levelled pad (the market), else the lowest corner of its footprint, so no side floats.
 *  Null while the site's section is not loaded. */
export function siteGround(s: ModelSite): number | null {
  if (s.tile === 'wuse-2') return Math.min(...s.footprint.map(([x, z]) => wuse2Ground(x, z)));
  const t = tileStore.list().find((q) => q.entry.id === s.tile);
  if (!t) return null;
  return s.pad ? s.pad.y : Math.min(...s.footprint.map(([x, z]) => t.groundY(x, z)));
}
