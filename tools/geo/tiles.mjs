/**
 * Expansion tiles: 600 m squares on the NL-WUSE2-TM grid next to the Wuse II benchmark window, built by
 * the same pipeline (GEO_TILE=<id> node tools/geo/...; see docs/abuja/district-expansion-guide.md).
 * `offset` is in whole windows: [1, 0] is the square directly east, [0, -1] directly north.
 * Chosen from the district audit (tools/geo/audit-districts.mjs → data/geo/district-audit.json).
 */
import { geoToGrid, gridToGeo } from '../../packages/shared/src/geo.ts';

export const TILES = {
  // east of the window: Aminu Kano Crescent and Banjul Street run on into it (district audit: 248
  // footprints, 6 drivable roads crossing the shared edge; Wuse II, its north-east corner in Maitama)
  'wuse2-e1': { id: 'wuse2-e1', name: 'Wuse II east of the benchmark (Aminu Kano Crescent, Banjul Street)', offset: [1, 0], districtId: 'wuse-2' },
  // south of the window: Ahmadu Bello Way, Dokolo Close and Monrovia Street run on into it (district audit:
  // 122 footprints, 8 roads crossing the shared edge, all Wuse II). Replaces the invented "cbd" square that
  // stood here (no OSM data; the real Central Business District is elsewhere and is map-only).
  'wuse2-s1': { id: 'wuse2-s1', name: 'Wuse II south of the benchmark (Ahmadu Bello Way, Monrovia Street)', offset: [0, 1], districtId: 'wuse-2' },
};

/** Lat/lon of a tile's centre: the benchmark's grid centre moved by whole windows (shared edges match exactly). */
export function tileCentre(bench, tile) {
  const c = geoToGrid(bench.centre);
  const size = bench.halfSize * 2;
  return gridToGeo(c.e + tile.offset[0] * size, c.n - tile.offset[1] * size);
}
