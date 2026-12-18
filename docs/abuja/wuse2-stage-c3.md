# Wuse II Stage C.3: final road connectivity (17 Dec 2026)

Stage C.3 completes the Wuse II road network. It closes the 9 separate pieces left by C.2, fixes the one-way access
problems on the five roads in the brief, and makes the minimap show mapped-only roads as the full map does.

Limits of this stage:

- road corridors only: no buildings, bridges, flyovers or architectural changes;
- no changes to server authority, database structures, vehicle physics or Crusher's engine architecture;
- no commit or push.

The data is OpenStreetMap (© OpenStreetMap contributors, ODbL). Nothing is invented: every road kept is an OSM way, with
its OSM geometry.

## 1. What was built

**Thirteen more connector squares, 18 in all.** Each is a road-only 600 m tile built by the C.2 rule (`connector: true`;
`tools/geo/tiles.mjs`).

| Square | Why | Roads kept | Arterial | Connection | Built-section road | Inside Wuse II | Mapped only | OSM buildings (deferred) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| [5,1] | Aguiyi Ironsi Street east (the priority) | 8 | 8 | 0 | 0 | 0 | 83 | 276 |
| [3,4] | Memorial Drive's entry, Ladi Kwali Street, Lamu Audu Drive | 31 | 12 | 6 | 9 | 4 | 18 | 65 |
| [4,4] | Sani Abacha Way North and South, Constitution Avenue | 51 | 44 | 0 | 3 | 4 | 19 | 69 |
| [5,3] | Shehu Shagari Way, IBB Way | 10 | 7 | 0 | 3 | 0 | 39 | 79 |
| [5,4] | Constitution Avenue, Ahmadu Bello Way, Unity Road | 55 | 54 | 0 | 1 | 0 | 48 | 38 |
| [1,-1] | Nnamdi Azikiwe Expressway north, Aguiyi Ironsi Street | 18 | 12 | 2 | 4 | 0 | 30 | 248 |
| [0,-1] | Nnamdi Azikiwe Expressway north | 11 | 5 | 0 | 4 | 2 | 26 | 109 |
| [3,0] | **beyond the list**: 605 m of Aguiyi Ironsi Street, and Red Sea Close's only way out | 17 | 12 | 0 | 1 | 4 | 36 | 136 |
| [4,0] | **beyond the list**: 415–455 m of Aguiyi Ironsi Street | 11 | 11 | 0 | 0 | 0 | 45 | 139 |
| [0,3] | **enclosed square**: Sani Abacha Way and Herbert Macaulay Way (one-way carriageways) | 17 | 17 | 0 | 0 | 0 | 43 | 108 |
| [5,2] | **enclosed square**: IBB Way | 6 | 4 | 0 | 2 | 0 | 57 | 124 |
| [3,-1] | **enclosed square**: Shehu Shagari Way | 2 | 2 | 0 | 0 | 0 | 21 | 174 |
| [2,4] | **enclosed square**: Ladi Kwali Street's two carriageways | 12 | 6 | 0 | 6 | 0 | 27 | 206 |

The five C.2 squares were rebuilt by the same rule. Inventory: `docs/abuja/wuse2-stage-c3/road-inventory.md`.

**Why six squares beyond the seven listed.**

- *[3,0] and [4,0].* With only the seven squares, Aguiyi Ironsi Street was in pieces: about 1 km of both carriageways
  runs through [3,0] and [4,0]. Red Sea Close's only exit is onto a carriageway that ends in [3,0].
- *[0,3], [5,2], [3,-1], [2,4].* These four unbuilt squares are enclosed by built ones. Each cuts a pair of one-way
  carriageways, so a car could drive in on one side and never back. Filling them was the only way to reach 100 % where
  the real roads allow it (brief item 9) and to make Ladi Kwali Street usable (item 5).

All 13 raw downloads (OSM API `map.json`, Copernicus DEM GLO-30, Sentinel-2 L2A) match the sha256 in their manifests.
They were retrieved on 17 Dec 2026.

**Pipeline changes** (`tools/geo`):

- `build-benchmark.mjs`:
  - In a road-only square, a way belongs to the square if any segment crosses it, not only if a vertex lies inside.
  - The square merges the road ways of its built neighbours' raw downloads (the window's included). The OSM API returns
    only ways with a node inside the box, so a long way crossing a corner was missing. This had left 3 routable roads
    without a surface (195 m of Ahmadu Bello Way in [4,4], and two service lanes).
  - The section-road rule counts every other built tile, connectors included. A road one connector keeps that runs on
    into the next must be surfaced there too. Rebuilding until no tile changed took one pass.
- `connector-ways.ts`:
  - It also closes one-way gaps inside the built area. For a group of nodes a car cannot reach (or cannot leave) under
    one-way rules, and which reaches no outer edge, it finds the shortest legal OSM entry (or exit), obeying one-way tags.
  - This found a C.3 defect. The first undirected search had given a private service compound in [3,4] an exit and no
    entry. Its real entry (OSM 794487059, 794487060) and exit (794420654) are now kept.
  - `data/geo/connector-ways.json` holds 12 ways.
- `build-street-map.ts`:
  - The street map no longer stores `pts` (lon/lat); the client derives them from `xz` (`streetRoadPts`, cached).
  - `wuse-2.json` is 245 KB for 1,060 roads, inside its 360 KB budget. With `pts` it would be 395 KB; the budget was not
    raised.
- `road-inventory.ts` takes the stage from the output folder.

## 2. Connectivity: before (end of C.2) and after

From `tools/geo/road-connectivity.ts`; files `docs/abuja/wuse2-stage-c3/connectivity-before.json` and
`connectivity-after.json`. The aerials are `aerial-before.png` and `aerial-after.png`.

| | Before (C.2) | After (C.3) |
|---|---:|---:|
| Built sections | 22 (5 connectors) | 35 (18 connectors) |
| Route network | 144.99 km | 184.80 km |
| Nodes / edges | 1,707 / 2,066 | 1,922 / 2,376 |
| Named roads | 86 | 97 |
| Separate pieces | 10 (main 99.5 %) | 2 (main 99.97 %) |
| Pieces other than the main network | 9 (774 m) | 1 (52 m, §3) |
| OSM junctions on the network | 1,169 | 1,394 |
| Missing / invented junctions | 0 / 0 | 0 / 0 |
| Nodes drivable to and from the window's centre (one-way rules) | 1,479 | 1,778 |
| Nodes that cannot be reached / cannot get back | 94 / 140 | 67 / 82 |
| One-way gap groups, entered only / left only from outside | 24 / 20 | 24 / 20 |
| Of those, not touching the outer edge of the built area | 0 | 0 |
| Dead ends: OSM / section edge / mapped-only continuation / non-drivable / estate | 427 / 93 / 0 / 1 / 3 | 441 / 68 / 0 / 1 / 3 |

The main network holds 184.75 km of 184.80 km.

The one-way gaps are cut where the built area ends. At the end of C.2 that edge ran through Memorial Drive, Sani Abacha
Way North, Lamu Audu Drive, Ladi Kwali Street and Red Sea Close. C.3 moved the edge past them (§4), so each now has both
directions. The gaps that remain are on carriageways crossing the new outer edge. During C.3 a gap inside the area did
appear once, a private service compound in [3,4] (§1, `connector-ways.ts`), and it was closed. A test now keeps the
count at 0.

## 3. The separate pieces

**All 9 C.2 pieces (774 m) are joined**, with 448 m of Aguiyi Ironsi Street in [4,1] among them.

**One new piece, 52 m: a genuine boundary restriction.**

- It is OSM way 219652265 (residential, unnamed) along the south edge of [2,3].
- In OSM it joins 219652266/219652267 at (−941, 795), which lies 0.14 m inside the unbuilt square [1,4], beyond the road
  surface of [1,3].
- Building [2,4] removed the outer-edge margin on [2,3]'s south side, so the stub became drivable.
- Joining it would need [1,4], another square beyond the district. It is documented rather than invented.

## 4. Directional access: the five roads in the brief

Onto and off: a car on the main network can drive onto the road and off it again, obeying one-way rules
(`tests/geo/wuse2-network.test.ts`, with routes from and to Abuja Estate).

| Road | C.2 | C.3 | What changed |
|---|---|---|---|
| Memorial Drive (OSM 4914889, tertiary, oneway=yes) | off only | **onto and off** | its entry lies in [3,4]; 484 m in game |
| Sani Abacha Way North (trunk, oneway) | off only | **onto and off** | [4,4]; 708 m |
| Lamu Audu Drive (residential, two-way) | onto only | **onto and off** | [3,4]; 344 m |
| Ladi Kwali Street (177112944 and 177112947, oneway pair) | onto only | **onto and off** | [3,4] and [2,4]; 1,364 m, both carriageways whole |
| Red Sea Close (residential) | onto only | **onto and off** | its exit is Aguiyi Ironsi Street in [3,0] |

**Genuine one-way restrictions are kept.** No `oneway` tag was changed or ignored.

**What remains is at the outer edge only.**

- The nodes that still cannot be reached (67) or cannot get back (82) lie on one-way carriageways that cross the outer
  edge of the built area. Their other direction runs outside it, in squares that are not built:
  - [-2,0], [-2,2], [-2,3]: Nnamdi Azikiwe Expressway, Ahmadu Bello Way, Sani Abacha Way, Herbert Macaulay Way;
  - [1,-2], [2,-2]: Nnamdi Azikiwe Expressway, Shehu Shagari Way;
  - [0,4], [1,4], [2,5]: Herbert Macaulay Way, Sultan Abubakar Way, Ibrahim Babangida Way;
  - [3,5], [4,5], [5,5], [6,4], [5,0]: Samuel Ademulegun Avenue, Sani Abacha Way North and South, Constitution Avenue,
    Ahmadu Bello Way, Unity Road, Shehu Shagari Way, Ibrahim Babangida Boulevard.
- Samuel Ademulegun Avenue (436 m) can be driven onto but not off: its one-way run leaves for [3,5].
- A new test checks that every remaining gap reaches the outer edge, so no carriageway inside the area traps a car.

## 5. Bridges, flyovers and underpasses (audit only)

`node tools/geo/grade-separation.ts` → `data/geo/grade-separation.json`:

- **39 tagged road-over-road crossings** (17 in C.2), all between roads in the game;
- **0 untagged road crossings**;
- 33 crossings of roads over water;
- 101 tagged road structures (68 bridges, 11 tunnels).

The route network has no junction at any of them (tested). **All are flat in the game**, as before: this stage built no
bridges or flyovers, as instructed. The requirements in C.2 §6 stand (CRUSHER_HANDOFF §10–11).

## 6. Rendered roads, terrain and navigation data agree

- **Surface for every routable road.** Every network segment in every tile, and in the window away from its edges, runs
  on a road that the section surfaces (`roads.json`). This is tested over all 35 sections; it caught and fixed the 3
  surfaceless roads of §1.
- **Terrain.** 35 grids and 1,247 shared terrain vertex pairs (305 on connector seams) are identical, with a maximum
  difference of 0.00 m (offline check).
- **Seams.** Network roads crossing tile seams and the window's seams are paved on both sides (tested).
- **Navigation data** is the same street map the map and route network read. The client builds the network from `xz`
  only.
- **No signal pole stands in a road.** Found in play (§8): at a crossing, the pole of a mapped OSM signal could be set
  in the middle of the cross road. OSM puts a signal on the road it controls, and the game moved the pole straight out to
  one side only; at a crossing that side is the cross road, asphalt all the way, so it fell back to a spot in it. One
  (OSM node 1806159088, Kashim Ibrahim Street, in [-1,2]) stopped auto drive. The placement rule is older than this
  stage; C.3 routes traffic through these junctions. The fix (`world/wuse2/polePlacement.ts`, used by
  `StreetFeatures.tsx`):
  - the same straight-out search first, so every pole that already stood at a kerb keeps its place;
  - otherwise the nearest free corner within 12 m along the road, on either side;
  - never outside the pole's own tile, whose layers cannot see the neighbour's road (`GeoTiles.tsx`).
  Measured in game over every tile (`c3-poles.spec.ts`): **9 of 28 poles stood on the carriageway before, 0 after**
  (4 touch its edge, within 0.4 m). Poles in the original window area are not in this count, since the probe reads tile
  layers only. New test: `tests/geo/pole-placement.test.ts` (5 tests; the old rule fails its crossing case).

## 7. The minimap: drivable vs mapped only

The minimap now draws roads the way the full map does. `GeoMap.tsx` also serves the phone's Locations app.

- A road is drawn as asphalt only inside the built sections. It is split at their edges; the boxes are published by
  `GeoTiles.tsx` as `DistrictMap.sections`.
- Its parts beyond them, and the mapped-only roads of `streets/wuse-2-mapped.json` (`DistrictMap.mapped`), are thin,
  pale and dashed.
- The shade marks everything outside the sections, not only outside their bounding box. Before, the unbuilt squares
  inside the box looked playable.
- Only mapped-only runs near the view are drawn: 13–21 paths at the edge of [2,4] instead of all 1,359. Without this,
  the phone A/B showed a small but consistent frame-time cost (§9).

## 8. Playing it (Chrome, Intel UHD 620, dev server on port 5191)

All of this is the real game in Chrome (Playwright, channel chrome), not a model of it: real car physics, tiles streaming
in as the car moves, and the game's own route planner, auto drive and ride-hailing service. Spec:
`c3.spec.ts` (with `c3lib.ts`). Screenshots and per-sample logs: `docs/recordings/wuse2-stage-c3/` (git-ignored, kept
locally).

**The results below are from one full run on the final code** (18 Dec, 01:51–02:58, all 14 tests passed), plus a
short visit to the two squares the main visit could not pick a point in. Earlier runs were disturbed and are not used:

- 17 Dec 16:50: another session's change to `cityFleet.json` restarted the dev server during a drive;
- 17 Dec 17:28: another session's saves hot-reloaded the page during the ride-hailing test (2 page errors);
- 17 Dec 17:41–23:35: the laptop slept in the middle of a drive.

From then on the server ran with hot reload and file watching off, so another session's saves could not reach a page.
Also, on 18 Dec at 01:14 another session's Playwright run emptied `test-results/`, where the first screenshots and
the performance files of §9 were kept. The screenshots were taken again; the measurements of §9 are as recorded at the
time.

**Streaming.** Each of the 13 new squares was visited at a junction or on its through road. Each loaded, with the
player on the ground (height equal to the terrain) and roads under them; 0 page errors. In game: 1,922 nodes, 2,376
edges, 184.803 km, matching the offline analysis.

**Auto drive across the new boundaries** (real physics; each trip planned by the game's route planner):

| Trip | Route | Planned | Driven | Time | Through new squares | End | Contacts |
|---|---|---:|---:|---:|---|---|---:|
| Aguiyi Ironsi Street, [2,0] → [5,1] | Aguiyi Ironsi Street | 1,898 m | 1,897 m | 184 s | [3,0], [3,−1], [4,0], [5,1] | arrived, 15 m* | 0 |
| Memorial Drive, [3,3] → [3,4] | Lamu Audu Drive › Sani Abacha Way › Memorial Drive | 620 m | 613 m | 72 s | [3,4] | arrived, 1 m | 0 |
| Sani Abacha Way North, [4,3] → [4,4] | Kolda Street › Adetokunbo Ademola Crescent › Ahmadu Bello Way › Kur Mohammed Avenue › Sani Abacha Way North | 2,073 m | 2,064 m | 231 s | [5,3], [4,4], [5,4] | arrived, 7 m | 2 |
| Ladi Kwali Street, [3,3] → [2,4] | Lamu Audu Drive › Memorial Drive › Sani Abacha Way › Ladi Kwali Street | 2,426 m | 2,424 m | 240 s | [3,4], [4,4], [2,4] | arrived, 11 m | 0 |
| Nnamdi Azikiwe Expressway north, [1,1] → [1,−1] | Embu Street › Aminu Kano Crescent › Ahmadu Bello Way › Nnamdi Azikiwe Expressway | 3,052 m | 3,059 m | 361 s | [0,−1], [1,−1] | arrived, 1 m | 2 |
| Sani Abacha Way, [−1,2] → [0,3] | Libreville Crescent › Kashim Ibrahim Way › Kashim Ibrahim Street › Sani Abacha Way | 1,460 m | 1,453 m | 154 s | [0,3] | arrived, 1 m | 0 |
| Constitution Avenue, [4,3] → [5,4] | Kolda Street › Adetokunbo Ademola Crescent › Ahmadu Bello Way | 2,042 m | 2,033 m | 245 s | [4,4], [5,3], [5,4] | arrived, 16 m* | 2 |

All seven trips arrived, with top speeds of 46–48 km/h. In every trip the player stayed in the car, and the car stayed
on the ground: its height above the terrain varied by at most 8 cm. Three things to read with the table:

- *End distance.* A drive may end on another road within 40 m of the target (the route planner's `END_CLOSE`). The
  Aguiyi Ironsi Street and Constitution Avenue targets lie on one-way carriageways, and the trips ended on the parallel
  carriageway or on Ahmadu Bello Way, 15–16 m away. Constitution Avenue itself can be driven onto and off in [5,4]
  (offline check of its edges; its gaps are at the outer edge, §4).
- *Start direction.* Two trips start at the same point in [4,3], facing a dead end. The test plans with the raw route
  call, which never turns round, so it started those cars facing the other way (logged as `FLIPPED`). In the game,
  auto drive turns the car round first (`planAutoDrive`).
- *Contacts* (defect, §12): in three trips the car touched an obstacle for about half a second while auto drive was
  overtaking a stopped car, at walking pace (0.4–2.4 m/s): at (927, 682), (−1508, −748) and (1217, 1124). These places
  are not near any signal pole. They depend on where random traffic stops: in the earlier runs the same trips had none.

**The signal pole found in play.** In the first run, the Sani Abacha Way trip stopped 556 m short: "The road ahead is
blocked". A traffic-signal pole stood in the middle of the cross road at a Kashim Ibrahim Street junction (§6). After
the fix the same trip arrives (above).

**Manual driving, real key presses** (W, A, S, D; no auto drive). A simple test driver steered by the keys along
Aguiyi Ironsi Street from [2,0] through [3,0] and [4,0] to [4,1]: 1,070 m in 122 s, top speed 41 km/h. It reached the
end with 0 contacts. Its distance from the lane averaged 0.89 m, with a worst of 10 m. The test driver steers crudely,
full lock or none.

**Route planning** (56 random pairs of points in different sections): 53 found, 22 of them through the new squares.
Mean 23.2 ms, p95 34.3 ms; these timings were taken while another session ran a CPU-heavy model build. The 3 not found
all start on one-way carriageways at the outer edge that cannot get back in (§4): [4,4] → [3,4], [0,−1] → [1,1] and
[−1,2] → [2,2].

**Ride-hailing** (the W201, through the game's own taxi service). From Red Sea Close to Aguiyi Ironsi Street in [4,0]:
quoted ₦650 for 983 m (Red Sea Close › Aguiyi Ironsi Street). The car arrived at the pickup in 8 s, and the player
boarded. Sampled at the pickup, the car was standing still, waiting for the player. This run did not check when it set off. It drove through [3,0], [3,−1] and [4,0] and arrived 14 m
from the destination after 157 s. The player stayed seated throughout the ride, and there were no page errors.

**Map and minimap, desktop and phone.**

- At three places at the new edges, the minimap draws the built roads solid and the 1,359 mapped-only roads dashed. Only
  the 30–58 mapped-only paths near the view are drawn.
- The full map's legend shows at all four views, on both layouts, with 0 page errors.
- Screenshots: `minimap-*`, `hud-*` and `map-*`.

## 9. Performance: before and after

`c3-perf.spec.ts` stands in the window, e1, [4,1], [3,3] and [4,3] (4 s each), then times 30 seeded route plans. The
files were `test-results/wuse2-stage-c3/perf/{before,after,after2}-{desktop,phone}.json`. **They are lost**: another
session's Playwright run emptied `test-results/` on 18 Dec at 01:14. The numbers below were copied from them when they
were measured; the "before" state cannot be measured again. "Phone" is Playwright mobile
emulation (412 × 860, touch, DPR 2) on the same laptop, not a real phone.

| Place | Desktop before | after | after (2nd run) | Phone before | after | after (2nd run) |
|---|---:|---:|---:|---:|---:|---:|
| window | 27.3 | 26.1 | 51.4 | 59.5 | 35.1 | 55.0 |
| e1 | 45.1 | 38.9 | 52.6 | 59.9 | 59.4 | 10.4 |
| [4,1] | 52.1 | 43.8 | 42.2 | 59.3 | 58.8 | 29.4 |
| [3,3] | 58.4 | 53.0 | 59.5 | 60.2 | 59.3 | 59.0 |
| [4,3] | 58.9 | 46.7 | 60.1 | 60.1 | 50.4 | 59.4 |
| Route plan, mean ms | 25.94 | 26.09 | 17.37 | 16.64 | 26.48 | 19.29 |

**The two "after" runs disagree by up to 49 fps at the same place, so neither shows a regression.** The laptop was under
outside load throughout: one tab of the user's own Chrome used about two-thirds of a core, and idle CPU read 38–63 %. The
adaptive resolution dropped to 0.75–0.875 in the slow samples. What did change, consistently:

- **[4,3] now streams its new neighbours [4,4] and [5,3]**: 245–278k triangles on desktop instead of 183k, and
  189–212k on the phone instead of 75k. It still held 59–60 fps in the second run on both. Streaming is unchanged: the
  same distance rule, with at most 3 tiles loaded at these places.
- **Route planning** over a 15 % larger graph stayed at 17–26 ms (mean of 30 plans).
- **Minimap A/B while walking** (layer shown or hidden, alternating, same place and session;
  `perf/minimap-ab-*.json`, lost with the files above):
  - with all 1,359 mapped-only paths in the SVG, the phone averaged 56.1 fps shown against 58.3 hidden, shown being
    slower in all 3 pairs;
  - with the culling of §7, at the edge of [2,4]: desktop 59.4 against 59.9; phone 44.7 against 38.3 (load dips),
    shown no slower in any pair.

## 10. Tests

Final runs on 18 Dec 2026, after the last change, with nothing else running from this stage. Another session had just
restored `node_modules` after an accidental `npm ci`: a `test:geo` run made while it was missing was discarded, and
everything below was run again afterwards.

| Command | Tests | Pass | Fail | Skipped |
|---|---:|---:|---:|---:|
| `npm run test:geo` | 315 | 313 | 2 | 0 |
| `node --test tests/geo/wuse2-network.test.ts` | 14 | 14 | 0 | 0 |
| `node --test tests/geo/pole-placement.test.ts` (new) | 5 | 5 | 0 | 0 |
| `node --test tests/geo/national-map.test.ts` | 5 | 5 | 0 | 0 |
| `npx tsc --noEmit -p apps/client` | — | exit 0 | | |
| `npm run build` | — | exit 0 | | |
| Playwright `c3.spec.ts`, real game in Chrome (§8) | 14 | 14 | 0 | 0 |
| Playwright `c3-visit2.spec.ts`: squares [5,2] and [3,−1] | 1 | 1 | 0 | 0 |
| Playwright `c3-poles.spec.ts`, every tile, after the fix | 1 | 1 | 0 | 0 |

- **The 2 failures in `test:geo`** are the two that failed before this stage: `auto-drive.test.ts` (lane deviation
  0.85 m) and `places-registry.test.ts` (raw files missing). §11 has both diagnoses. Neither test was changed.
- **The 315** include tests added by other sessions working at the same time (vehicle rigging).
- **`npm run build`** gives the usual warning that some chunks are over 500 kB.
- **The Playwright specs** are scratch specs for this stage. They are not part of the repository's test suite. Their
  drive, taxi and route results are logged and read, not asserted (§12).

**Changed in `tests/geo/wuse2-network.test.ts`** (now 14 tests):

- it expects 35 sections and 18 connectors;
- the main network must hold at least 99.9 %, with at most one other piece, under 100 m;
- each section needs a main-network road through it, not only a junction;
- the Memorial Drive exception is removed;
- new tests:
  - the five roads in the brief can be driven onto and off, and Ladi Kwali Street is whole;
  - every one-way gap reaches the outer edge;
  - every network road in every tile has a road surface.

No limit was loosened to hide a defect. The estate route test may now end on the same street's other carriageway in
the same section, within the router's 40 m: that is how the router ends a drive (§8), and both cases are checked by
name and section.

## 11. The two existing geographic test failures (investigated, not weakened)

1. **`tests/geo/auto-drive.test.ts`: "lane deviation on straights 0.85 m"** (the limit is < 0.85 m).
   - One trip of eight fails: (−1393, −1421) → (−1767, −1430), at 0.855 m. The peak is at (−1588.7, −1314.2) on a 6.8°
     bend, just under the test's "straight" threshold of 0.15 rad, at about 5.4 m/s.
   - **Root cause:** commit df4be7c (MVP-04, 8 Dec) raised `AUTO_DRIVE_DEFAULTS` in `autoDrive.ts`. Of its changes, the
     junction speed (3 → 5.5 m/s) is the cause: with `junction: 3` alone restored, all 8 trips pass (worst 0.60 m).
   - It passes at 12fd772 and fails from df4be7c on.
   - Ruled out: the window data (unchanged); the route network's `END_CLOSE` (same result with the committed
     `routing.ts`); and 3768a7c's collision-circle change (same result with the previous `carPhysics.ts`).
   - **Not fixed here.** The auto-drive controller is Crusher's, and vehicle tuning is outside this stage. Handed over in
     CRUSHER_HANDOFF §11.
2. **`tests/geo/places-registry.test.ts`: "n5906529685 in the raw download"**.
   - **Root cause: environmental.** The test compares the places registry with the 13 national OSM downloads
     `data/geo/raw/osm-places-*.json` (retrieved 26 Oct 2026; sha256 in `data/geo/manifest.json`).
   - `data/geo/raw/` is git-ignored, and those files are not on this machine (only `osm-gwarinpa-places.json` is).
   - Fix: restore the original files and check them against the manifest. Re-downloading would compare December OSM
     with an October registry. Handed over in CRUSHER_HANDOFF §11.

## 12. Known remaining defects and limits

**Defects**

1. **Auto drive brushes an obstacle while overtaking** (§8). It happened in 3 of 7 trips, for about half a second each,
   at 0.4–2.4 m/s, at (927, 682), (−1508, −748) and (1217, 1124). It depends on where random traffic stops: earlier runs
   of the same trips had none. The overtaking logic is in auto drive (`autoDrive.ts`, Crusher's controller), which is
   outside this stage. Handed over in CRUSHER_HANDOFF §11.
2. **Auto-drive lane deviation 0.855 m** (`auto-drive.test.ts`): this existed before C.3; cause and fix are in §11.
3. **Places-registry test**: the raw OSM place files are missing on this machine (§11).

**Genuine geographic limits (OSM, not invented around)**

4. **One 52 m separate piece** (OSM 219652265): joining it needs the unbuilt square [1,4] (§3).
5. **One-way carriageways at the outer edge.** 67 nodes cannot be reached and 82 cannot get back. Their other direction
   runs through unbuilt squares (§4). Samuel Ademulegun Avenue can be driven onto but not off. 3 of 56 random route
   pairs fail for this reason.
6. **Every grade separation is flat**: 39 road-over-road crossings, and bridges over water (§5). No bridges or flyovers
   were built in this stage, as instructed.

**Limits of what was built or shown**

7. **The connector squares hold roads only.** The 1,771 OSM buildings in the 13 new squares (and those of the five C.2
   squares) are deferred, as instructed. They are not a playable district.
8. **Area labels beyond Wuse II.** The HUD names the area a player is in from the place map, e.g. "Central Business
   District · Constitution Avenue" in [5,4] and "Maitama" in [5,2] and [3,−1]. These name where the road is; they do not
   mean those districts are built.
9. **Signal poles.** The probe covers poles in the tiles, not in the original window area. 4 poles stand within 0.4 m
   of the carriageway edge (§6).

**Limits of the evidence**

10. **Performance** was measured on a laptop under outside load, so the two "after" runs disagree widely. The phone
    was emulated, not a real device. The measurement files are lost (§9).
11. **The gameplay test logs rather than asserts.** The drive, taxi and route tests record what happened, and each
    result was read and is reported here. They do not fail on a bad drive: the first Sani Abacha Way trip "passed" while
    stopped by the pole.
12. **The test driver.** The keyboard-driving test steers crudely (full lock or none), so its 10 m worst distance from
    the lane is the test driver's, not the car's. Two auto-drive trips start facing the route because the test plans
    with the raw route call (§8).
13. **No real-phone run.** Mobile layout was checked with Playwright emulation only.
