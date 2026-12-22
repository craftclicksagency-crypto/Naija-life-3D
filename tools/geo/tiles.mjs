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
  // Wuse II Stage C.1 (road network first): the 14 core squares of the Stage A plan (docs/abuja/wuse2-master-plan-stage-a.md
  // §4), ROAD-ONLY: OSM roads, terrain and imagery; their OSM buildings are deferred (counted, not drawn) until the
  // network is complete and rendering capacity is measured. Names come from the longest named OSM roads in each square
  // (tools/geo/road-connectivity.ts); id wuse2-sq<x>_<z> is the square's offset from the benchmark window.
  'wuse2-sq-1_1': { id: 'wuse2-sq-1_1', name: 'Wuse II section [-1,1] (Aminu Kano Crescent, Nairobi Street)', offset: [-1, 1], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq-1_2': { id: 'wuse2-sq-1_2', name: 'Wuse II section [-1,2] (Sani Abacha Way, Kashim Ibrahim Way)', offset: [-1, 2], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq0_2': { id: 'wuse2-sq0_2', name: 'Wuse II section [0,2] (Aminu Kano Crescent, Lingu Crescent)', offset: [0, 2], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq1_1': { id: 'wuse2-sq1_1', name: 'Wuse II section [1,1] (Aminu Kano Crescent, Ahmadu Bello Way)', offset: [1, 1], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq1_2': { id: 'wuse2-sq1_2', name: 'Wuse II section [1,2] (Adetokunbo Ademola Crescent, Agadez Crescent)', offset: [1, 2], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq2_0': { id: 'wuse2-sq2_0', name: 'Wuse II section [2,0] (Kumasi Crescent, Aguiyi Ironsi Street)', offset: [2, 0], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq2_1': { id: 'wuse2-sq2_1', name: 'Wuse II section [2,1] (Adetokunbo Ademola Crescent, Atabara Street)', offset: [2, 1], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq2_2': { id: 'wuse2-sq2_2', name: 'Wuse II section [2,2] (Ahmadu Bello Way, Ibrahim Babangida Way)', offset: [2, 2], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq2_3': { id: 'wuse2-sq2_3', name: 'Wuse II section [2,3] (Sani Abacha Way, Sefadu Street)', offset: [2, 3], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq3_1': { id: 'wuse2-sq3_1', name: 'Wuse II section [3,1] (Ibrahim Babangida Way, Adetokunbo Ademola Crescent)', offset: [3, 1], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq3_2': { id: 'wuse2-sq3_2', name: 'Wuse II section [3,2] (Ahmadu Bello Way, Blantyre Street)', offset: [3, 2], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq3_3': { id: 'wuse2-sq3_3', name: 'Wuse II section [3,3] (Sani Abacha Way, Ladi Kwali Street)', offset: [3, 3], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq4_2': { id: 'wuse2-sq4_2', name: 'Wuse II section [4,2] (Adetokunbo Ademola Crescent, Lobito Crescent)', offset: [4, 2], districtId: 'wuse-2', roadsOnly: true },
  'wuse2-sq4_3': { id: 'wuse2-sq4_3', name: 'Wuse II section [4,3] (Ahmadu Bello Way, Abogo Largema Avenue)', offset: [4, 3], districtId: 'wuse-2', roadsOnly: true },
  // Wuse II Stage C.2: five CONNECTOR squares outside the 17 sections (C.1 report §3), road-only, holding only the roads
  // needed to join Wuse II to its arterials and expressways (build-benchmark.mjs: arterial classes, ways mostly inside the
  // Wuse II boundary, and the ways on an OSM connection listed in data/geo/connector-ways.json). [2,-1] and [-1,3] lie
  // outside Wuse II: they are road corridors only, not playable districts.
  'wuse2-sq1_3': { id: 'wuse2-sq1_3', name: 'Road connector [1,3]', offset: [1, 3], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq-1_0': { id: 'wuse2-sq-1_0', name: 'Road connector [-1,0]', offset: [-1, 0], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq4_1': { id: 'wuse2-sq4_1', name: 'Road connector [4,1]', offset: [4, 1], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq2_-1': { id: 'wuse2-sq2_-1', name: 'Road connector [2,-1]', offset: [2, -1], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq-1_3': { id: 'wuse2-sq-1_3', name: 'Road connector [-1,3]', offset: [-1, 3], districtId: 'wuse-2', roadsOnly: true, connector: true },
  // Wuse II Stage C.3: seven more CONNECTOR squares (C.2 report §3), road-only, built by the same rule: they close the
  // last separate pieces of the network (Aguiyi Ironsi Street first: [5,1]). They lie mostly outside Wuse II: road
  // corridors only, not playable districts.
  'wuse2-sq5_1': { id: 'wuse2-sq5_1', name: 'Road connector [5,1]', offset: [5, 1], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq3_4': { id: 'wuse2-sq3_4', name: 'Road connector [3,4]', offset: [3, 4], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq4_4': { id: 'wuse2-sq4_4', name: 'Road connector [4,4]', offset: [4, 4], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq5_3': { id: 'wuse2-sq5_3', name: 'Road connector [5,3]', offset: [5, 3], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq5_4': { id: 'wuse2-sq5_4', name: 'Road connector [5,4]', offset: [5, 4], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq1_-1': { id: 'wuse2-sq1_-1', name: 'Road connector [1,-1]', offset: [1, -1], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq0_-1': { id: 'wuse2-sq0_-1', name: 'Road connector [0,-1]', offset: [0, -1], districtId: 'wuse-2', roadsOnly: true, connector: true },
  // Stage C.3, beyond the seven squares listed: [3,0] and [4,0] carry 2.1 km of Aguiyi Ironsi Street (both carriageways),
  // without which the street is in pieces and Red Sea Close has no way out (C.3 report). Road corridors only, same rule.
  'wuse2-sq3_0': { id: 'wuse2-sq3_0', name: 'Road connector [3,0]', offset: [3, 0], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq4_0': { id: 'wuse2-sq4_0', name: 'Road connector [4,0]', offset: [4, 0], districtId: 'wuse-2', roadsOnly: true, connector: true },
  // Stage C.3, the four unbuilt squares enclosed by built ones: each cuts a one-way carriageway pair, so a car could
  // drive in on one side and never back (C.3 report §4): [0,3] Sani Abacha Way and Herbert Macaulay Way, [5,2] IBB Way,
  // [3,-1] Shehu Shagari Way, [2,4] Ladi Kwali Street. Road corridors only, same rule.
  'wuse2-sq0_3': { id: 'wuse2-sq0_3', name: 'Road connector [0,3]', offset: [0, 3], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq5_2': { id: 'wuse2-sq5_2', name: 'Road connector [5,2]', offset: [5, 2], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq3_-1': { id: 'wuse2-sq3_-1', name: 'Road connector [3,-1]', offset: [3, -1], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq2_4': { id: 'wuse2-sq2_4', name: 'Road connector [2,4]', offset: [2, 4], districtId: 'wuse-2', roadsOnly: true, connector: true },
  // H02 (18 Dec 2026, docs/abuja/h01/master-plan.md): two CONNECTOR squares south of Wuse II. They carry Herbert Macaulay Way
  // past the New Dawn Community plot and its legal way back north (Samuel Ademulegun Avenue). Outside Wuse II: road
  // corridors only, same rule.
  'wuse2-sq2_5': { id: 'wuse2-sq2_5', name: 'Road connector [2,5]', offset: [2, 5], districtId: 'wuse-2', roadsOnly: true, connector: true },
  'wuse2-sq3_5': { id: 'wuse2-sq3_5', name: 'Road connector [3,5]', offset: [3, 5], districtId: 'wuse-2', roadsOnly: true, connector: true },
  // 19 Dec 2026: [4,5] joins the 1.5 km of Constitution Avenue in [2,5] and [3,5] to the rest of the network. Outside
  // Wuse II: a road corridor only, same rule.
  'wuse2-sq4_5': { id: 'wuse2-sq4_5', name: 'Road connector [4,5]', offset: [4, 5], districtId: 'wuse-2', roadsOnly: true, connector: true },
};

/** Lat/lon of a tile's centre: the benchmark's grid centre moved by whole windows (shared edges match exactly). */
export function tileCentre(bench, tile) {
  const c = geoToGrid(bench.centre);
  const size = bench.halfSize * 2;
  return gridToGeo(c.e + tile.offset[0] * size, c.n - tile.offset[1] * size);
}
