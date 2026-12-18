# Wuse II Stage C.2: external road connections and highway infrastructure (17 Dec 2026)

Brief: "Stage C.2, complete external road connections and highway infrastructure". Build the five connector squares, join
the separate pieces of the network where OSM joins them, connect Wuse II to its expressways and arterials, audit bridges
and flyovers, and make the map show mapped-only roads apart from drivable ones. Stage C.2 only: no commits or pushes, no
deferred buildings, no changes to server authority, vehicle physics or database structures.

## 1. What was built

**Five connector squares.** Each is a 600 m road-only tile, built with the same tile pipeline as C.1 (`GEO_TILE=<id>`;
`tools/geo/tiles.mjs`, flags `roadsOnly: true, connector: true`):

| Square | Tile id | What it connects | Roads kept | Mapped only | OSM buildings (deferred, not drawn) |
|---|---|---|---:|---:|---:|
| [1,3] | `wuse2-sq1_3` | Sani Abacha Way, Ibrahim Babangida Way interchange, Memorial Drive side | 31 | 34 | 213 |
| [-1,0] | `wuse2-sq-1_0` | Nnamdi Azikiwe Expressway, Ahmadu Bello Way interchange | 67 | 16 | 85 |
| [4,1] | `wuse2-sq4_1` | Aguiyi Ironsi Street (east), Takwa Crescent | 28 | 70 | 132 |
| [2,-1] | `wuse2-sq2_-1` | Aguiyi Ironsi Street, Shehu Shagari Way, Kashim Ibrahim Way | 14 | 37 | 246 |
| [-1,3] | `wuse2-sq-1_3` | Herbert Macaulay Way, Bissau Street | 9 | 49 | 90 |

Sources were downloaded on 17 Dec 2026 between 11:36 and 11:41 UTC:
- OSM API `map.json`;
- Copernicus DEM GLO-30;
- Sentinel-2 L2A scene S2B_32PLR_20251127.

All five OSM downloads match the sha256 and element counts in their manifests.

**Only the necessary roads.** `build-benchmark.mjs` keeps a road in a connector square for one of four reasons, recorded
in `tile.json` (`connector.kept`):

1. **arterial**: motorway, trunk, primary, secondary or tertiary, or one of their slip roads;
2. **connection**: the way is on the OSM connection of a separate piece of the network, as listed in
   `data/geo/connector-ways.json`;
3. **section road**: a full built section already holds the way, and it runs on into the square;
4. **inside Wuse II**: at least 50 % of the way's length lies inside the Wuse II boundary (OSM relation 12200353,
   assembled by `tools/geo/wuse2-boundary.mjs`).

Every other OSM road stays **mapped only**, listed in `connector.mappedOnly`. Bus stops and crossings on mapped-only roads
are not placed either.

**Why rule 3 exists.** It fixes a real defect found during this stage. The street map stores whole OSM ways, and the route
network clips them only to the section boxes. Without rule 3, about 1.0 km of network in four squares was routable with no
road surface built: Makeni, Massenya, Sefadu and Constantine Streets and others. A test now guards it: every network edge
inside a connector square must run on a road that the square surfaces.

**`data/geo/connector-ways.json`** is written by `tools/geo/connector-ways.ts`. For each separate piece, that tool finds the
shortest raw OSM connection to the main network, inside the built area. Three ways were needed:

| OSM way | Name | Square | Effect |
|---|---|---|---|
| 172161664 | Bissau Street | [-1,3] | joins Makeni Street and Massenya Street (C.1 piece 3, 1,475 m) |
| 783790963 | (unnamed residential) | [1,3] | joins C.1 piece 24 (1006052342) |
| 783790962 | (unnamed residential) | [1,3] | the same connection |

**Not added.** No buildings: the 766 OSM buildings of the five squares are counted only, and Stage C.1's 3,301 deferred
buildings remain deferred. No new missions, landmarks or vehicles. The tile.json of every older tile is unchanged. Only
their `roads.json` was rebuilt, and only the 7 neighbours of a connector changed geometry; the rest differ by timestamp.

## 2. Connectivity: before (C.1) and after

| | C.1 (accepted) | C.2 |
|---|---:|---:|
| Built squares | 17 | 17 + 5 connectors |
| Route network | 122.48 km | **144.99 km** |
| Nodes / edges | 1,563 / 1,849 | 1,707 / 2,066 |
| Named roads | 83 | 86 |
| Components | 27 | **10** |
| Main network | 108.88 km (88.9 %) | **144.22 km (99.5 %)** |
| Named roads on the main network | 71 | 85 |
| OSM junctions on the network / missing / invented | 1,026 / 0 / 0 | 1,169 / 0 / 0 |
| Artificial dead ends | 0 | 0 |
| Dead ends: section edge / OSM end / footpath continuation / estate gate | 136 / 383 / 1 / 3 | 93 / 427 / 1 / 3 |
| Main-network nodes reachable to and from the centre (one-way rules) | 1,254 of 1,373 (91.3 %) | 1,479 of 1,687 (87.7 %) |

**Connectivity percentage.**
- **By length, 99.5 %** of the route network lies in one connected network.
- **Directed, 87.7 %** of its nodes can be driven both to and from the centre while obeying one-way rules. That share
  fell because the connectors add long one-way expressway carriageways. Each one runs out to the edge of the built area,
  and its other direction lies outside.
- By length, 81 % of edges have both ends reachable both ways (117.4 km).

**Files.** In `docs/abuja/wuse2-stage-c2/`:
- `connectivity-before.json`, `aerial-before.png`: copies of the accepted C.1 results;
- `connectivity-after.json`, `aerial-after.png`: connectors in amber, and the 17 grade-separated crossings as ◆.

## 3. The 9 remaining separate pieces

17 of the 26 separate pieces were joined. The remaining 9 total 774 m. Each joins the main network in OSM only through a
square that this stage was not asked to build:

| Piece | Length | Square | Roads | OSM connection | Square needed |
|---:|---:|---|---|---|---|
| 1 | 239 m | [4,1] | Aguiyi Ironsi Street (one-way, way 586480806) | 570 m via way 211790133 (secondary, one-way) | [5,1] |
| 2 | 209 m | [4,1] | Aguiyi Ironsi Street (one-way, way 586480805) | 583 m via way 211790133 | [5,1] |
| 3 | 115 m | e1 | service 737404929 | to Aminu Kano Crescent through the 5 m edge margin at e1's north side | [1,-1] (or a margin rule) |
| 4 | 100 m | [3,3] | service 1228773360/62 | 23 m through the 5 m edge margin at [3,3]'s south side | [3,4] (or a margin rule) |
| 5 | 35 m | [3,3] | service 79854139 | 149 m via service ways | [3,4] |
| 6 | 23 m | [4,3] | service 1546033296 | 374 m via Kur Mohammed Avenue and Ahmadu Bello Way | [4,4], [5,4] |
| 7 | 23 m | e1 | residential 169167601 | 460 m via Uruguay Street | [1,-1], [2,-1] |
| 8 | 22 m | e1 | Buchanan Close | 135 m via Buchanan Crescent | [0,-1], [1,-1] |
| 9 | 8 m | [4,3] | service 784145896 | 347 m via Abogo Largema Avenue | [5,3] |

None of these 9 is artificial: OSM joins each only beyond the built squares. Building [5,1] would also join the last
448 m of Aguiyi Ironsi Street.

## 4. The five requested connections

All five roads are on the main network. "Onto" and "off" follow one-way rules (`road-inventory.md`):

| Road | Network length | Squares | Onto / off | Joined by (OSM) |
|---|---:|---|---|---|
| Nnamdi Azikiwe Expressway | 3,783 m (motorway + trunk carriageways) | [-1,0], window | yes / yes | slip roads at the Ahmadu Bello Way interchange ([-1,0]) and in the window |
| Sani Abacha Way | 5,276 m | [-1,2], [0,2], [1,3], [2,3], [3,3], [4,3] | yes / yes | slip roads at [-1,2], [1,3] (IBB Way) and [4,3] |
| Ahmadu Bello Way | 8,672 m | 9 squares incl. [-1,0] | yes / yes | at-grade OSM junctions along its length |
| Memorial Drive | 160 m | [3,3] | **no** / yes | one-way towards Wuse II; its upstream lies beyond the built squares |
| Aguiyi Ironsi Street | 2,053 m (1,605 m on the main network) | [2,0], [2,-1], [4,1] | yes / yes | Kashim Ibrahim Way and Shehu Shagari Way ([2,-1]); the [4,1] pieces need [5,1] (§3) |

Also on the network:
- Herbert Macaulay Way: 1,217 m, in [-1,3];
- Shehu Shagari Way: 1,099 m, in [2,-1];
- Ibrahim Babangida Way, on its bridge over Sani Abacha Way in [1,3].

Sani Abacha Way North is a 15 m one-way stub in [4,3]. Like Memorial Drive, it can be driven off but not onto.

One-way roads that cannot be left without driving out of the built area:
- Lamu Audu Drive;
- Ladi Kwali Street;
- Red Sea Close;
- Buchanan Close (an isolated piece, §3).

## 5. Bridges, flyovers and underpasses (audit)

`tools/geo/grade-separation.ts` writes `data/geo/grade-separation.json`. It covers the 22 built squares and uses OSM only:
the district download and the per-square downloads. It looks at every pair of ways (roads, paths, waterways) that cross
with no shared node. Such a pair is graded "grade-separated" only when OSM tags say so: `bridge`, `tunnel`, `covered`, or
different `layer` values. An untagged crossing is listed and never treated as a flyover.

**Results:**
- 45 road ways in the built area carry a separation tag:
  - 26 bridges;
  - 6 tunnels (5 short `tunnel=yes` service passages of 3 to 9 m, and 1 `building_passage`);
  - 3 `covered=yes`;
  - the rest have only `layer`.
- 0 have `maxheight`.
- 39 crossings without a shared node:
  - 17 road over road, all tagged, all with both roads in the game network;
  - 0 untagged road-road crossings;
  - 18 road over water (2 untagged);
  - 4 footbridges over Nnamdi Azikiwe Expressway (mapped only, not in the game).

**Vertical separation.** OSM gives only the relative order (layer, bridge or tunnel). Deck heights and clearances are not
in OSM, and the 30 m DEM cannot resolve a deck. **Every clearance is unknown until surveyed.** None is invented.

| # | Structure | Square | Over | Under | Crossings |
|---|---|---|---|---|---:|
| 1 | Ahmadu Bello Way over Nnamdi Azikiwe Expressway | [-1,0] | AB Way bridges 169545010 (115 m), 169545041 (120 m), layer 1 | expressway carriageways 169454097, 169454127 (motorway), 172233418, 169454090 (trunk) | 8 |
| 2 | Ibrahim Babangida Way over Sani Abacha Way | [1,3] | IBB Way bridges 31894336 (90 m), 169454105 (87 m), layer 1 | Sani Abacha Way 169454140, 174723043 (motorway) | 4 |
| 3 | unnamed secondary over Sani Abacha Way | [-1,2] (built in C.1) | bridges 169038144 (80 m), 169166054 (81 m), layer 1 | Sani Abacha Way 169038141, 188828232 | 4 |
| 4 | service over an underground service ramp | [2,1] | service 737481386, layer 0 | service 1279637631, layer −1 | 1 |

Bridges over water:
- Ahmadu Bello Way: over a river in [1,1], and over the Wupa River in [4,3];
- Sani Abacha Way 584696362 (162 m): over a stream in [2,3]/[3,3];
- secondary ways 564128103/4: over Lobito Creek in [4,2];
- unclassified bridges 894917067/68/77/83: in [2,0]/[2,1].

**How the game treats them today.** The engine has one ground height at any (x, z): the `physicsWorld.groundSampler`, and
road surfaces that follow the terrain. **All 17 road-over-road crossings are therefore flat crossings in the game. None is
a functional flyover, and none is presented as one.**

What is correct:
- The route network has no junction at any of them. A test asserts this, so routes, auto drive and traffic never turn
  there.

What is wrong:
- The two road surfaces overlap at grade.
- A player steering by hand can turn from one road onto the other at the crossing.
- Crossing traffic streams share the same ground.
- Bridges over water follow the terrain into the valley.
- Layer −1 service ways (underground car-park ramps, 7 ways without a tunnel tag) are drawn on the surface.

## 6. Crusher integration requirements (grade separation)

These requirements are prepared, not implemented. The brief forbids changes to vehicle physics in this stage.

1. **Level-aware ground.**
   - `groundSampler` and `cameraFloor` need a level-aware form, `(x, z, yPrev) → y`, that returns the surface nearest
     the body's previous height.
   - A car or pedestrian on a deck stays on it; one underneath stays at grade.
   - Ladders of levels come from OSM `layer` (+1 deck, 0 grade, −1 underpass).
2. **Deck geometry.**
   - One deck per bridge way: a polyline from the OSM way, its width from `roads.json`, and a profile from the abutment
     ground heights at both ends up to a constant crest.
   - Design values (to approve; **not survey data**): clearance at least 5.5 m above the road below, deck thickness 1.0 m,
     approach grade at most 6 %.
   - The rise needs about 6.5 m, so about 108 m of ramp each side. That is longer than some OSM bridge ways (80 to 137 m),
     so the ramps must extend onto the adjoining OSM ways. Check them for `embankment=yes` before choosing.
3. **Collision.**
   - Parapet walls along both deck edges (height about 1.0 m).
   - Piers only where they clear the lanes below.
   - Vehicles below must not collide with the deck.
   - The deck's underside must not register as ground for bodies below.
4. **Movement.**
   - Auto drive, traffic and taxis already follow the graph, which has no junction at the crossings.
   - The edge data should carry `layer` and `bridge` so that crossing streams never yield to or collide with each other
     across levels.
   - The player's manual steering must be unable to leave a deck except at its ends.
5. **Bridges over water.** Keep the deck level between the abutments instead of following the DEM into the stream
   valley. 13 bridge ways are listed in the audit.
6. **Underground ramps.** The 7 layer −1 service ways and the 5 short `tunnel=yes` passages should be closed to traffic
   spawning and routing, or built as ramps.
7. **Save and load.** Keep the saved `y` so a player saved on a deck loads on it. The server's `validateSave` checks only
   finite coordinates, so it needs no change.
8. **Acceptance tests.**
   - The deck height at the crossing point is at least the road below plus the clearance.
   - A car driven along Ahmadu Bello Way over the expressway stays on the deck: `y` follows the profile, with no fall.
   - A car on the expressway passes under it with no collision.
   - There is still no graph junction at the crossing (existing test).
   - Run all of these for structures 1 to 3 first; they are the ones already in the playable area.

## 7. The map: drivable vs mapped only

**Two road styles.** The full map now draws two kinds of road.
- **Drivable roads**: asphalt with a kerb, only inside the built squares. Each street-map road is split at the square
  boundaries (`roadRuns`, cached per road).
- **Mapped-only roads**: thin, pale and dashed. These are:
  - the parts of those roads beyond the built squares;
  - 1,392 OSM roads around Wuse II that the game has not built. They come from the new file
    `apps/client/public/geo/streets/wuse-2-mapped.json` (241 KB), which is fetched only by the map.

**Legend.** At street zoom, a legend at the bottom left shows "Drivable road", "Mapped only · not built yet" and
"Built area". It is hidden while a place sheet or search results are open.

**Unchanged.** The street map file (342 KB, 915 roads) is still the single source of the route network and the drivable
roads. The minimap is unchanged.

## 8. Playing it (desktop 1280 × 720, Intel UHD 620, Chrome, dev server on port 5191)

**Connector squares**

The player was taken to each square in 110 m hops, so tiles stream as they would on a drive. At every square there was
ground under the player, and the tiles streamed with no page errors.

| Square | At | fps | p95 frame | Triangles | Draw calls | Tiles loaded |
|---|---|---:|---:|---:|---:|---|
| [1,3] | motorway slip road | 58.9 | 22.9 ms | 719,810 | 70 | [1,2], [1,3] |
| [-1,0] | trunk slip road at the interchange | 59.8 | 23.1 ms | 363,045 | 54 | [-1,1], [-1,0] |
| [4,1] | Takwa Crescent | 57.0 | 21.5 ms | 734,555 | 196 | [3,1], [4,1], [4,2] |
| [2,-1] | Kashim Ibrahim Way × Shehu Shagari Way | 58.2 | 22.9 ms | 882,779 | 190 | [2,-1] |
| [-1,3] | Kashim Ibrahim Street × Herbert Macaulay Way | 50.3 | 33.7 ms | 857,649 | 227 | [-1,2], [-1,3] |

In-game network: 1,707 nodes, 2,066 edges, 144.995 km. This matches the offline analysis.

**Auto drives**

Each drive used a bought 1982 W201 with the player at the wheel, real car physics and tiles streaming. All five arrived.

| Trip | Route | Distance | Time | Max speed | Collisions | dy (body − ground) | Squares crossed |
|---|---|---:|---:|---:|---:|---|---|
| Window → Nnamdi Azikiwe Expressway | Ahmadu Bello Way > slip road in [-1,0] > Nnamdi Azikiwe Expressway | 816 m | 85 s | 46.6 km/h | 0 | −0.04 to 0.00 m | [-1,1], [-1,0], s1 |
| [1,2] → Ibrahim Babangida Way | Adetokunbo Ademola Crescent > IBB Way (onto the bridge's slip road) | 1,117 m | 110 s | 47.4 km/h | 0 | −0.06 to +0.02 m | [1,2], [2,2], [2,3], [1,3] |
| [2,0] → Aguiyi Ironsi Street | Adzope > Kumasi > Aminu Kano Crescent > Kashim Ibrahim Way > Aguiyi Ironsi Street | 1,435 m | 172 s | 47.2 km/h | 0 | −0.05 to +0.04 m | [2,0], e1, [1,1], [2,1], [2,-1] |
| [-1,2] → Herbert Macaulay Way junction | Libreville Crescent > Kashim Ibrahim Way > Kashim Ibrahim Street | 1,226 m | 117 s | 47.3 km/h | 0 | −0.04 to +0.02 m | [-1,1], [-1,2], [0,2], [-1,3] |
| [4,2] → [4,1] | Lobito > Adetokunbo Ademola > Takwa Crescent | 771 m | 91 s | 46.4 km/h | 0 | −0.02 to +0.02 m | [4,2], [4,1] |

In every drive there was no gap in seat occupancy, at most 4 tiles were loaded, and there were no page errors. The
Herbert Macaulay trip ended at the junction with Herbert Macaulay Way and did not drive along it.

**Manual drive (keyboard)**

The car was steered only by W, A, S and D key presses: a scripted driver following the planned lane path, with no auto
drive. Route: from the window along Ahmadu Bello Way, across the [-1,0] seam, by the slip road onto Nnamdi Azikiwe
Expressway.

| Result | Value |
|---|---|
| Reached the end | yes, 0 m from the target |
| Distance / time | 827 m, 90 s |
| Max speed | 42 km/h |
| Cross-track error | mean 0.75 m, max 10.5 m |
| dy | −0.05 to +0.01 m |
| Collisions | 1 sample in 693 |

The collision was at 10.8 s, while reversing at 5 km/h at (−1979, −1045). That is on Ahmadu Bello Way about 100 m from
the start, during the scripted driver's first correction. It was in the existing sections, not at a connector.

**Terrain continuity (offline).** All 698 shared terrain vertices between neighbouring grids are identical (maximum
difference 0.00 m), 174 of them on connector seams. A new test checks that every network road crossing a seam of the
window is paved on both sides.

**Map.** Desktop 1280 × 720 and phone 412 × 860: the legend is visible at street zoom, and drivable and mapped-only roads
are drawn apart. There were no page errors.

**Screenshots** are in `test-results/wuse2-stage-c2/`:
- `wuse2-sq*-street.png`, `wuse2-sq*-aerial.png`: each connector at street level and from above. The [-1,0] aerial shows
  the flat crossing of §5.
- `drive-<trip>-<square>.png`, `drive-<trip>-end.png`: the auto drives entering a connector, and their ends.
- `manual-wuse2-sq-1_0.png`, `manual-end.png`: the keyboard drive.
- `map-desktop-*.png`, `map-phone-*.png`: the [-1,0] interchange, IBB × Sani Abacha, the east (Aguiyi Ironsi) and the
  district.

**Reruns.**
- The first run of the Nnamdi Azikiwe trip and of the manual drive failed in the test's own set-up: no start edge was
  found, and then the destination it picked could not be reached under one-way rules. Both were fixed in the spec and
  rerun. The results above come from the rerun.
- No Vite restart occurred during the runs.

## 9. Tests

| Command | Result |
|---|---|
| `node --test tests/geo/wuse2-network.test.ts` | 11 tests: 11 pass, 0 fail, 0 skipped |
| `node --test tests/geo/national-map.test.ts` | 5 tests: 5 pass, 0 fail, 0 skipped |
| `npm run test:geo` | 289 tests: 287 pass, 2 fail, 0 skipped |
| `npx tsc --noEmit -p apps/client` | exit 0 |
| `npm run build` | exit 0 (the chunk-size warnings were already there before this stage) |
| Playwright (scratch specs, not part of the repository) | connector visits 1/1; auto drives 5/5 (after the rerun above); manual drive 1/1; map 2/2 |

The 2 `test:geo` failures were already recorded in Stage B and C.1, unchanged:
- auto-drive lane deviation of 0.85 m on straights;
- "nothing invented": node n5906529685 is missing from the raw download.

## 10. Known remaining defects and limits

- **17 grade-separated crossings are flat in the game** (§5). The route network does not join them, but the surfaces
  overlap, manual steering can turn there, and crossing streams share the ground. This needs the engine work in §6.
- **The bridges over water** follow the terrain, and **the layer −1 service ramps** are drawn on the surface.
- **9 separate pieces (774 m)** need squares not built in this stage: [5,1], [3,4], [4,4], [5,3], [5,4], [1,-1] and
  [0,-1]. These include 448 m of Aguiyi Ironsi Street in [4,1].
- **Memorial Drive and Sani Abacha Way North** cannot be driven onto. Lamu Audu Drive, Ladi Kwali Street and Red Sea Close
  cannot be left. The other direction of each lies beyond the built squares.
- **Directed reachability fell** from 91.3 % to 87.7 %, because of the new one-way carriageways that end at the edges of
  the built area.
- **The connector squares are bare terrain** with roads only. Their OSM buildings (766) are counted, not drawn. Some of
  the squares lie outside Wuse II: at [1,3] the HUD names the district "Wuse", from the FCT district boundaries. They are
  road corridors, not playable districts.
- **Frame time at [-1,3]**: 50.3 fps with a p95 of 33.7 ms on Intel UHD 620. The other connectors reached 57 to 60 fps.
- **The minimap** still draws a whole OSM way past the edge of the built area. Only the full map distinguishes mapped-only
  roads.
- **A visual in the IBB drive screenshot.** Tall, pale, slanted shapes next to the camera, which look like street-light
  poles seen from very close. They were not investigated further.
- **Manual drive**: one low-speed collision sample in the existing sections, from the scripted driver.
- **Unchanged from C.1**: the 2 `test:geo` failures; no raw download for `wuse2-e1`, so its invented-junction check is
  skipped there.
