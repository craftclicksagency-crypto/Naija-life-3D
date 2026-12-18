# Wuse II Stage C.1: the complete road network of the 17 sections (17 Dec 2026)

Brief: "Stage C.1, complete Wuse II road network connectivity". Build the connected road network of all 17 planned
sections from real OpenStreetMap data, before any large building expansion. Stage C.1 only: no commits or pushes.

## 1. What was built

**14 new road-only sections.** These are the 14 core squares of the Stage A plan (`wuse2-master-plan-stage-a.md` §4).
Each is a 600 m tile named `wuse2-sq<x>_<z>`, where x and z are its offset from the Wuse II window. With the window,
`wuse2-e1` and `wuse2-s1`, all **17 planned sections are now built**. They were made with the existing tile pipeline
(`GEO_TILE=<id>`):

| Step | Source | Date |
|---|---|---|
| `fetch-osm` | OSM API `map.json` for each square: nodes, ways, relations; topology from shared node ids | 17 Dec 2026, 06:1x UTC |
| `fetch-dem` | Copernicus DEM GLO-30, same vertical reference as Wuse II (494.94 m) | 17 Dec 2026 |
| `fetch-imagery` | Sentinel-2 L2A, scene S2B_32PLR_20251127 | 17 Dec 2026 |

Every raw file matches the sha256 in its tile's manifest (42 of 42 checked).

**Road-only means:**

- **Kept:** OSM roads, terrain, imagery, and OSM street features (17 traffic signals, 4 traffic-calming points, 1 bus stop).
- **Deferred:** the squares' **3,301 OSM buildings** (`deferredBuildings` in each `tile.json`; a building on a seam
  between two new tiles is counted in both). Also deferred: the district plan (furniture, trees, compounds) and
  vegetation. **No building was added, moved or removed.** The `wuse2-s1` and `wuse2-e1` building data is unchanged
  (136 and 247).

**Lighter road geometry.** The road-only tiles use the same surface profile as the rest of Wuse II, so the look matches at
the seams, but with 8 m triangulation cells instead of 4 m.

| | Road-only tile (average) | Full tile (`wuse2-s1`) |
|---|---:|---:|
| Road file | 1.3 MB | 3.5 MB |
| Triangles | 26k | 72k |
| All 14 new tiles | 18.7 MB on disk, 367k road triangles | |

**Seams.** A side facing another built section now ends exactly on the shared edge (`tools/geo/build-roads.mjs`;
`sides` in the tile index). The side facing the window still reaches 5 m into it, as before. `wuse2-e1` and `wuse2-s1`
had their road surfaces rebuilt to meet their new neighbours (each gained about 1,000 m² of surface; their data and
buildings are unchanged).

| Check | Result |
|---|---|
| Terrain heights at the 504 seam vertex pairs | identical (0 m difference) |
| Network roads crossing a tile seam (test) | paved on both sides |
| Walkable bounds | overlap 0.5 m at a shared edge, so the squares join |

**One network for routing and the map** (`tools/geo/build-street-map.ts` → `public/geo/streets/wuse-2.json`). This file
now holds the OSM ways of all 17 sections: 828 ways, 305 KB, against 88 before. It also lists the sections themselves.
Before, a tile's roads joined the route network and the map only while that tile was loaded. Now:

- the route network (`networkStore.ts`) covers every built section whether or not it is loaded;
- `areaAt` treats a point in any section as Wuse II;
- the full map and the minimap draw the same roads, with the sections dashed (`FullMap.tsx`, `GeoTiles.tsx`);
- tiles still stream in at 150 m and out at 320 m. On a 3.9 km drive, at most 4 were loaded at once.

**Estate routing fix** (`abujaNetwork.ts`). Abuja Estate's fictional placement lies over real streets: Parakou Crescent,
Nairobi, Dakala and Misratah Streets. Section [−1,1] joins those streets to the main network. A route starting in the
estate could then snap onto them and skip the Estate Link (found by the new test). The rule is now:

- an end known to be in the estate snaps only to the estate's roads, its main street and the link;
- a Wuse II end never snaps to those.

**Traffic spawning** (`traffic.ts`). Spawn candidates are now picked from streets within 300 m of the player, not from the
whole district network, which is now six times larger.

## 2. Connectivity: before and after

`node tools/geo/road-connectivity.ts <label>` builds the network exactly as the game does and checks it against the raw
OSM download of the whole district (`data/geo/raw/osm-wuse2-full.json`, Overpass, 16 Dec 2026). The "before" run treats
the window, `wuse2-e1` and `wuse2-s1` as all loaded at once, the best case for the old game. Outputs are in
`docs/abuja/wuse2-stage-c1/`: `connectivity-before.json`, `connectivity-after.json`, `aerial-before.png`,
`aerial-after.png` and their SVGs.

| | Before (3 sections) | After (17 sections) |
|---|---:|---:|
| Route network | 27.1 km, 417 nodes, 469 edges | **122.5 km**, 1,563 nodes, 1,849 edges |
| Named roads | 32 | **83** (71 in the main network) |
| Main connected network | 23.1 km (85.3 %) | **108.9 km (88.9 %)** |
| Separate pieces | 19 | 26 (all explained in §3) |
| Dead ends: real OSM ends (cul-de-sacs, driveways) | 90 | 383 |
| Dead ends: edge of the built sections | 76 | 136 |
| Dead ends: artificial (OSM continues, game does not) | 0 | **0** |
| Other dead ends | 3 fictional estate gate roads | 1 service road that continues as a footpath in OSM; the same 3 estate roads |
| OSM junctions on the network that are graph nodes | (check added in C.1) | **1,026 of 1,026** |
| Junctions the game has but OSM does not | (check added in C.1) | **0** |
| Driveable to and from the window centre (one-way rules obeyed) | (check added in C.1) | 1,254 of the 1,373 main-network nodes |

- **Length by class (after):** residential 41.2 km, service 36.0, secondary 19.6, tertiary 7.4, primary 7.3,
  motorway 4.3, unclassified 3.5, slip roads 2.7, trunk 0.5.
- **The Parakou cluster** (Parakou Crescent, Nairobi, Dakala and Misratah Streets) was the largest separate piece before
  (1.9 km). It now joins the main network through section [−1,1].
- **Abuja Estate** connects through the Estate Link, its junction with Ahmadu Bello Way (Stage B) and on to every section.
  A test checks routes in both directions for all 17 sections.

## 3. The 26 separate pieces, and why

Every piece joins the main network in OSM, but only through squares that are not among the 17 sections. That is the
documented reason for each. No piece is cut off inside the built sections. The squares that would close them:

| Square (district share, Stage A audit) | Pieces it would join | Length |
|---|---|---:|
| **[1,3]** (26 % Wuse II) | Sani Abacha Way, Sani Abacha Way North, Memorial Drive, Ladi Kwali Street (6.6 km); Sefadu Street (1.9 km); Constantine Street; 2 service roads | **8.9 km** |
| **[2,−1]** (not in Wuse II) | Aguiyi Ironsi Street, Red Sea Close, service roads | 1.7 km |
| **[−1,3]** (not in Wuse II) | Makeni Street, Massenya Street | 1.1 km |
| **[−1,0]** (47 % Wuse II) | 4 pieces of Nnamdi Azikiwe Expressway in the window's north-west corner; 1 service road | about 1.0 km |
| **[4,1]** (31 % Wuse II) | 4 service-road pieces | 0.6 km |
| [0,−1], [1,−1], [3,4], [4,4], [5,3], [5,4] | short service or residential stubs at the outer edge | 25–115 m each |

Two of the Nnamdi Azikiwe Expressway pieces, and two short stubs, have no exact coordinate match in the 16 Dec download.
The window's data is from an earlier OSM snapshot. Their roads are matched by the vertex check instead.

## 4. Expressways and one-way roads

- **Expressway junctions.** Every node where an expressway (motorway or trunk) meets another road is an OSM node shared by
  those ways; no direct connection is invented. Six such junctions exist in OSM and are kept as mapped:
  - Ladi Kwali Street, Memorial Drive and a residential road meet Sani Abacha Way in section [3,3];
  - a service road meets Sani Abacha Way in section [4,3];
  - a residential road meets Nnamdi Azikiwe Expressway in the window.
- **Sani Abacha Way interchange** (section [−1,2], OSM slip roads 169454092, 169454139 and 583271603–583271613).
  - What works: the slip roads join the expressway as in OSM. A test drives onto it by a slip road and off it by another,
    never against a one-way carriageway.
  - The limit: each carriageway runs between two edges of the built sections. A car that joins it is taken to the edge of
    the built area, and the exit slip roads serve traffic arriving from outside.
- **One-way carriageways at the edge.** 119 main-network nodes can be reached from the centre but not left, or the other
  way round. Each lies on a one-way carriageway whose return direction runs outside the built sections:
  - the west end of Aminu Kano Crescent;
  - the north carriageway of Kashim Ibrahim Way;
  - the edges of Ibrahim Babangida Way, Adetokunbo Ademola Crescent and Ahmadu Bello Way;
  - Abogo Largema Avenue;
  - the Sani Abacha Way interchange.

  Routes never use them as a way through. A destination on one is reachable only in its own direction.
- **No grade separation.** Bridges and flyovers are drawn flat. Where an expressway crosses another road without a
  junction, the route network keeps them apart, but the drawn surfaces overlap and a car driven by hand can cross from one
  to the other there.

## 5. Acceptance tests

`tests/geo/wuse2-network.test.ts`: 8 tests, all pass.

| Brief | Test |
|---|---|
| All 17 sections; no thousands of new buildings | 17 built; the 14 new ones are road-only, with their buildings counted and not drawn; s1 and e1 still 136 and 247 buildings |
| Junctions, ramps and one-way roads as mapped; nothing invented | 0 missing and 0 invented junctions; expressway entry and exit by slip roads; one-way roads driven forwards only |
| Remove artificial dead ends; keep real ones | 0 artificial dead ends; every dead end classified |
| Disconnected components, with a geographic reason | One main network spanning every section; every other piece joins only beyond the built sections; the Parakou cluster is joined |
| Routes from Abuja Estate to every neighbourhood | Estate to each of the 17 sections and back, by the Estate Link |
| Residential streets to the commercial roads | From a residential street in every section to Aminu Kano Crescent, Adetokunbo Ademola Crescent and Ahmadu Bello Way |
| No gaps in the road surface | Every network road crossing a tile seam is paved on both sides |

Changed tests (stronger, not weaker):

- `national-map.test.ts`: the street map was pinned at 88 roads. The test now checks the window's 88 roads come first,
  then every tile's ways, each once. The street-map size budget went from 120 KB (one window) to 360 KB (17 sections;
  now 305 KB).
- `street-features.test.ts`: unchanged. The road-only tiles have their OSM feature files.

## 6. Playing it (desktop 1280 × 720, Intel UHD 620, Chrome, dev server)

`test-results/wuse2-stage-c1/`:

| Run | Result |
|---|---|
| Visit 7 new sections ([−1,1], [1,1], [2,0], [2,2], [3,3], [−1,2], [4,2]), arriving in 110 m hops | Each tile streamed in. Player on its ground (height equal to the ground sample). HUD names the road (e.g. "Wuse II · Sani Abacha Way"). No edge notice. 0 page errors |
| Auto drive, 1982 Mercedes W201, real car physics: Parakou Crescent (s1) to Blantyre Street ([3,2]) | Route 3,866 m: Parakou Crescent, Aminu Kano Crescent, Ahmadu Bello Way, Adetokunbo Ademola Crescent. "You have arrived" after 3,858 m in 351 s, up to 46.7 km/h. 0 collisions, seat kept throughout, wheels within 0.04 m of the ground. 10 tiles streamed, at most 4 loaded, 0 page errors |
| Auto drive from Abuja Estate to Spar through the gate and junction, chosen on the map (Stage B route, rerun after the snap change) | 291 m, "You have arrived", 0 collisions, up to 46.4 km/h. In one of the 280 samples, at the world swap, the occupancy store reported no seat |
| Full map, desktop and phone (412 × 860) | All sections' roads, the sections dashed, the estate inset as in Stage B. 805 map roads. 0 page errors |

**Frame rate** at the seven points, street view, 4 s each, one run:

| Section | fps | p95 frame | Triangles | Draw calls |
|---|---:|---:|---:|---:|
| [−1,1] | 58.6 | 20.5 ms | 236k | 22 |
| [1,1] | 60.2 | 17.7 ms | 131k | 17 |
| [2,0] | 60.2 | 17.6 ms | 189k | 59 |
| [2,2] | 60.2 | 17.4 ms | 131k | 12 |
| [3,3] | 60.1 | 17.6 ms | 62k | 11 |
| [−1,2] | 60.1 | 17.7 ms | 182k | 59 |
| [4,2] | 59.1 | 19.2 ms | 554k | 186 |

The road-only sections are cheap because they have no buildings. Rendering capacity for the deferred buildings must be
measured when they are added. With the window and the old tiles, three squares already reached 460–640k triangles near a
seam (`expansion-tiles.md`).

**CPU cost of the larger network** (Node, measured while a production build ran, so these are upper bounds):

| | Before | After |
|---|---:|---:|
| Edges | 197 | 1,849 |
| Network build (once per load) | 47 ms | 123 ms |
| One route | 2.2 ms | 16 ms |
| Routes found between 20 random node pairs | 14 | 20 |

## 7. Disturbed runs

The other session's edits to `cityFleet.json` restarted the dev server twice (07:27 and 07:40) and reloaded the page.
Both runs it interrupted were rerun; the results above are from complete runs.

## 8. Known remaining defects and limits

1. **Edges.** 26 separate pieces and 136 dead ends at the edge of the built area remain; §3 names the squares that would
   close them. [2,−1] and [−1,3] lie outside Wuse II, so adding them needs the owner's approval.
2. **The expressways lead to the edge.** Sani Abacha Way and Nnamdi Azikiwe Expressway leave the built area after a few
   hundred metres (§4). A driver who joins them reaches the edge notice.
3. **No grade separation** (§4).
4. **The road-only sections look empty.** Their buildings, furniture, trees and compounds are deferred. Terrain is bare
   ground with the 10 m Sentinel-2 imagery only. **These squares must not be presented as finished districts.**
5. **The map draws whole OSM ways**, so roads continue past the dashed outline of the built sections. The route network
   uses only the parts inside.
6. **Junction rules.** The new junctions have no stop lines, signals or right-of-way rules. AI traffic does not follow the
   17 OSM traffic signals.
7. **Pre-existing failures:**
   - 2 `test:geo` failures: auto-drive lane deviation; "nothing invented" (node n5906529685);
   - the bus/taxi queue at Market Square (Stage B §8);
   - the journey spec's 15 s step limit.
8. **Raw data for `wuse2-e1`** is not on this machine. The junction check uses the district-wide download for it.
9. **Untested here:** a manual (keyboard) drive across the new seams, and the native Android build (`cap sync` not run).
10. **Approximate figures:** road widths are estimates (unchanged method), and the network timings in §6 were measured
    under load.
