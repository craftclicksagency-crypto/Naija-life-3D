# Wuse II — Stage B: estate integration and road connections (17 Dec 2026)

> **Replaced in part on 19 Dec 2026:** the estate now stands in Wuse II itself, so the separate world, the map inset and the
> drawn skyline described here are gone. See `one-city-and-roadside.md`.

Owner's decisions on Stage A (`wuse2-master-plan-stage-a.md`):

- **Option C**: Abuja Estate stays the fictional starting neighbourhood within Wuse II, in its own world.
- **Option D, partly**: copies of existing models may go on suitable real footprints. The originals are never moved
  or deleted.
- Follow the proposed section order, and keep all Gwarinpa data.

This stage connects the estate's road to the real network, shows the estate as a map inset, and gives the estate a
real Wuse II skyline. **Stage C (new sections) has not started.**

Aerial map: `wuse2-stage-b/aerial-stage-b.png` (and `.svg`), built from OSM data © OpenStreetMap contributors (ODbL).

## 1. The Estate Link meets Ahmadu Bello Way (a real junction)

**Before.** The fictional Estate Link runs from the OSM end of Dokolo Close (D0) to the estate's gate (T, 85 m).
Ahmadu Bello Way's two one-way carriageways (OSM ways 582886064 and 582886063, in tile `wuse2-s1`) cross that line.
The link was walled on both sides, so both carriageways dead-ended at the walls:

- four artificial dead ends;
- the network cut both ways there;
- the road surfaces stopped at the corridor.

Before screenshots: `test-results/wuse2-stage-b/before/w02`, `w03`, `w05`, `w06`.

**After.** The two roads cross at grade:

- **Crossings.** 582886064 crosses 48.8 m from D0 (at 56.3°) and 582886063 at 68.7 m (at 56.0°). The OSM geometry of
  both ways is kept unchanged. One module, `world/link/linkJunction.ts`, holds the crossing geometry; everything
  else reads it.
- **Walls.** The link's walls, pillars and retaining walls open exactly where each carriageway's surface crosses:
  7.09 m half-width plus 0.4 m, on both sides. Pillars stand at the opening ends. The same openings exist in the
  estate world's copy of the link.
- **Surfaces.** The s1 road surfaces (`roads.json`, rebuilt with `tools/geo/build-roads.mjs`) keep Ahmadu Bello
  Way's asphalt, markings, kerbs and sidewalks through the openings. They stop only at the link's own 7 m
  carriageway, which is the shared junction box. Carriageway area 48,254 → 48,545 m². The list of roads is
  unchanged.
- **Ground.** The terrain under Ahmadu Bello Way is blended up to the link's level (−8.44 m) over 55 m along the
  road and 10 m to its sides. Measured in the junction: asphalt −8.44, sidewalk −8.29, kerb −8.26, verge −8.54.
  Everything is flush; no steps.
- **Network.** Each carriageway shares a node with the link, giving two four-way crossroads. Routes, taxis and auto
  drive can turn in and out, and Ahmadu Bello Way can be driven straight through.
- **Lane-end fix.** A drive route's end now snaps only within 40 m of the nearest candidate (`END_CLOSE` in
  `routing.ts`). Without this, joining Ahmadu Bello Way made the Harmattan Towers route end 65 m away, on Kashim
  Ibrahim Way.
- **Gate board.** The roadside welcome board moved from 10 m to 7 m back from T, clear of the junction mouth
  (4.2 m) and the gate legs (5.4 m).
- **Bend fill (pre-existing bug).** The paved fills at the link's two bends faced downwards and were never drawn.
  Fixed.

Junction screenshots: `test-results/wuse2-stage-b/after/w02`–`w12` and `test-results/wuse2-stage-b/drive/d02`,
`d03`, `d08`, `d09`, `d10`, `d13`.

**Protected real features:**

- **Kept unchanged:** Parakou Crescent, Casablanca Street, Nairobi Street, Dakala Street, Misratah Street, Kikuyu
  Close and the Masters Energy Building (OSM way 669933769). Their OSM geometry and tile data are untouched. They
  stay in Wuse II and are never drawn together with the estate.
- **Not drawn in Wuse II:** the estate and its buildings, and the estate's map position over those streets.

## 2. Abuja Estate: "Wuse II · Abuja Estate", shown as a map inset

- **Labels.** The HUD and pause menu say **Wuse II · Abuja Estate**. The phone says "Abuja Estate, Wuse II". The
  minimap's fallback is "Estate grounds". The district registry id and name (`abuja-estate`, "Abuja Estate") are
  unchanged.
- **Main map.**
  - The estate is no longer drawn over the real streets it sits above in the shared frame.
  - The map shows the link's Wuse II piece, ending at an amber **AE** gate badge labelled "Abuja Estate (fictional)
    · see inset".
  - Estate places, the estate parts of routes and the player inside the estate appear in the inset.
  - On the main map, the player in the estate is a pulse at the gate, and locate centres there.
- **Inset.** A dashed amber panel titled "Abuja Estate · fictional, in Wuse II" with the note "Inset, not at its map
  position · joins Wuse II at the gate".
  - It shows the estate's grounds, roads, link, gate, places, the player's arrow, the waypoint and route lines.
  - Tapping a place selects it.
  - On desktop it sits bottom-right. On a phone it moves top-left while an estate place's sheet is open (screens
    ≥ 680 px tall), and hides behind search results.
- **Surroundings.** The estate world now has a Wuse II skyline (`EstateSurroundings.tsx`,
  `public/geo/estate-surroundings.json`, built by `tools/geo/build-estate-surroundings.mjs`):
  - 375 real OSM building footprints within 560 m, outside the estate grounds (+30 m) and the link corridor, drawn
    as one merged, unlit-shadow mesh.
  - Heights: OSM-processed for 110 buildings, OSM levels for 2, and 6 m where unknown (263).
  - Colours vary deterministically by OSM id.
  - Through the gate, the real junction surfaces show (about 700 triangles per layer).
  - Render only: no colliders, no network.
- **Transitions.** These are unchanged and still seamless:
  - Driving or walking through the gate carries position, heading, height, speed and auto drive across (test drive
    below).
  - The estate world's view stub now reaches within 2 m of Dokolo Close, so the junction is visible from inside the
    gate.

Map screenshots: `test-results/wuse2-stage-b/after/m01`–`m03` (desktop), `phone-m01`, `phone-m02`.

## 3. Buildings: preservation and copies (Option D)

- **Estate inventory.** Regenerated with the Phase 1 generator (`buildStreet('high')` and the placement tables) into
  `estate-inventory-wuse2-stage-b-2026-12-17.json`. Compared field by field with
  `estate-inventory-stage-b-2026-12-16.json`, it is **identical**:
  - 3 enterable buildings, 12 uploaded buildings, 15 places, 29 vehicle placements;
  - the bus stops, rooms, collider boxes and cylinders, 90 trees, the geometry batches;
  - the estate roads (5 roads, 22 walls, 26 lights, 37 trees, 107 markings).
- **Wuse II tiles.** The building data is unchanged: s1 has 136 buildings and e1 has 247, and neither `tile.json` is
  modified. Of the s1 tile, only `roads.json` was rebuilt (§1).
- **Option D.** The six copies already in the game (`wuse2CopyPlan.ts`) are generically labelled: supermarket,
  grocery market, clinic pharmacy, villa, apartments, hearth. Stage B adds no further copies. No original was moved,
  deleted or replaced. Future generated buildings use the deterministic per-OSM-id variation above.
- **Names.** Only verified OSM names at their OSM positions, with no logos or implied affiliation. Generic labels
  are used where identity or permission is uncertain.

## 4. Routing over the estate's footprint

The estate's place in the shared frame lies over real s1 streets. Before, a Wuse II point there — for example on
Parakou Crescent — started its route on the estate's Back Lane, behind walls in another world.

Now `route()` knows the area each end is in:

- The start defaults to the loaded area. Journeys also pass the destination's district.
- A Wuse II end never snaps to estate roads.
- An estate end keeps the walled-grounds rule.

**Limit found.** The Parakou Crescent / Nairobi / Dakala / Misratah cluster joins the rest of Wuse II only west of
`wuse2-s1`, in square [−1,1], which is not built yet. Within the playable tiles it is a road island, so routes from it
are refused rather than invented. Stage C's [−1,1] section closes it.

## 5. Test drive (actual gameplay, desktop, 1982 Mercedes W201, real car physics)

| Run | How | Result |
|---|---|---|
| 1. Wuse II → estate | Manual (W), from Dokolo Close straight through both carriageways and the gate | Reached the estate at up to 86 km/h. Seat kept. Wheels −0.01 … +0.06 m from the ground. 0 collisions sampled (1 Hz). |
| 2. Estate → Wuse II | Manual (W), from the estate side through the gate | Crossed into Wuse II at up to 64 km/h. Seat kept. One contact with a traffic car on the estate side (label "Traffic"). Stopped 8 m past the gate, where the link bends 30° (no steering input). |
| 3. Link → Ahmadu Bello Way | Auto drive, 125 m, "Estate Link Road → Ahmadu Bello Way" | Turned onto Ahmadu Bello Way. 0 collisions. Ground ±0.03 m. Arrived. |
| 4a, 4b. Along Ahmadu Bello Way | Auto drive, 150 m on each carriageway through the junction | 0 collisions. Ground ±0.05 m. Arrived. |
| 5. Ahmadu Bello Way → estate | Auto drive, 111 m, "Ahmadu Bello Way → Estate Link Road" | Turned into the link and crossed the gate. Still on auto drive inside the estate (screenshot `d11`). |
| 6. Estate → Wuse II | Map UI: search Spar → Directions → My Car → Auto drive | 291 m in 94 s, straight across both carriageways. 0 collisions. Ground ±0.03 m. "You have arrived." |

| 7. Taxi, estate → Wuse II | Booked on the map from Iya Bisi's Kitchen to Spar, boarded at the door | The taxi arrived in 8 s. The ride was 706 m through the gate and straight across both carriageways, ending "You have arrived: Spar." |

Sample logs: `test-results/wuse2-stage-b/drive/*.json`. Screenshots: `drive/d01`–`d15`. Taxi: `drive/t05`, `t06`.

## 6. Rendering performance (baseline before, measured after)

Measured with the same Playwright script before any Stage B change and after all of them. Setup:

- Intel UHD Graphics 620 (ANGLE D3D11), Chrome, dev server.
- Desktop 1280×720 at DPR 1; phone 412×915.
- 4 s of `requestAnimationFrame` frame times per spot, after a 1.5 s settle, plus renderer counters.

**One run per spot on a shared machine.** Another development session was active at the same time, so frame rates
vary by several fps from run to run. The draw calls and triangles are the stable comparison.

| Spot | FPS before → after | p95 ms before → after | Draw calls | Triangles |
|---|---|---|---|---|
| Estate spawn | 21.2 → 19.8 | 76.1 → 93.8 | 144 → 145 | 746,874 → 752,039 |
| Estate, toward the roundabout | 39.4 → 42.4 | 37.6 → 30.0 | 202 → 210 | 1,078,036 → 1,085,043 |
| Wuse II spawn (still loading in both runs) | 1.3 → 1.9 | — | 52 → 64 | 395,962 → 421,155 |
| Ahmadu Bello Way by the link | 41.4 → 52.7 | 33.5 → 25.0 | 79 → 82 | 496,781 → 438,114 |
| Link from Dokolo Close, toward the junction | 46.6 → 51.6 | 31.2 → 23.0 | 121 → 122 | 594,132 → 693,205 |
| Phone, estate spawn | 39.3 → 40.2 | — | 92 → 93 | 709,426 → 714,591 |
| Phone, Wuse II spawn (loading before) | 12.2 → 40.4 | — | 88 → 95 | 384,403 → 461,432 |
| Phone, link | 51.8 → 59.9 | — | 83 → 89 | 491,283 → 534,630 |

Reading:

- **Estate skyline.** The surroundings cost about 5–7 k triangles and 1–8 draw calls in the estate: one merged mesh
  plus the junction apron layers, loaded only while playing in the estate.
- **Link view.** Looking down the link, the triangle count rises by about 99 k. That view now includes Ahmadu Bello
  Way's surfaces through the openings, and the gate model added by the parallel gate work, which is drawn in both
  worlds.
- **Frame rates.** No change is outside run-to-run noise.
- **Wuse II spawn.** The 1–2 fps desktop figure is the district still streaming in, in both runs. It is not a
  steady-state result.
- **Headroom.** The estate spawn already runs at about 20 fps on this GPU at 1280×720, so there is little left.
  Before Stage C adds sections:
  - keep the tile streaming radius (in at 150 m, out at 320 m);
  - merge each section's buildings into batches;
  - load the full-detail copies near the player only (already the rule for the Option D copies).

After-run log and screenshots: `test-results/wuse2-stage-b/after-perf/` (`perf-after.log`). Before-run screenshots: `test-results/wuse2-stage-b/before/`.

## 7. What Crusher needs to review

See `docs/CRUSHER_HANDOFF_3768a7c.md` §8. It covers the wall and collider openings, the ground lift, the junction
nodes, `END_CLOSE`, the area-aware snap, the boarding offset, and the render-only surroundings. No district id, save
format, server path or physics constant changed.

## 8. Known remaining defects and limits

- **Junction rules.** There are no stop lines, signals or priority at the junction, and AI traffic does not use it
  (traffic spawns only on the estate street and the link).
- **Asphalt colour.** The junction box uses the link's lighter asphalt, so it looks different from Ahmadu Bello
  Way's darker surface.
- **Massing style.** The surroundings are plain boxes with flat colours, a visible style change from the detailed
  Wuse II buildings when you cross the gate. 263 of the 375 have unknown heights (6 m).
- **Routes into tiles from the estate.** Expansion tiles join the route network only while loaded in Wuse II. From
  inside the estate there is no route to a place in `wuse2-s1` or `wuse2-e1` (for example, Harmattan Towers says "No
  road route from here"). This predates Stage B.
- **Road island.** The Parakou Crescent cluster has no playable connection until [−1,1] is built (§4).
- **Waypoint re-routing.** `NavigationWatcher` re-routes to a waypoint without its district, so a waypoint inside
  the estate's footprint area keeps the old snap rule.
- **Inset on short phones.** On phones under 680 px tall, the inset hides while a place's sheet is open.
- **Bus blocks the taxi (pre-existing, not Stage B code).** The full journey spec (`tests/perf/abuja-journey.spec.ts`)
  passes A1–A12 but fails B1 (B2 and B3 follow from it), twice in a row:
  - A taxi drops the player at Iya Bisi's Kitchen, beside the Market Square stop of the B1 bus.
  - Next, the bus stands at that stop beside the player (HUD "Waiting for bus"; `drive/OUT-approach-stuck-2.png`).
    Two AI traffic cars stand still in the same lane at z 11–20 (estate frame). The bus at the head of the queue is
    the likely cause; it is not confirmed.
  - The next taxi, booked to Spar, joins the queue at z 28 (estate frame) and stays "approaching". Its auto driver
    reports "driving" at 0 km/h, never "blocked", so the taxi watchdog never re-routes.
  - The paid ride then ends refunded. The refund protection works.
  - Run alone from the same kerb, the same taxi ride succeeds: 706 m through the gate and the junction to Spar.
  - Owners: bus, traffic and taxi logic (Crusher).
- **Journey spec boot timeout.** In this environment the repo journey spec stops at its first step: the title screen
  took 11–19 s, and the spec's `actionTimeout` is 15 s. The results above came from a scratch copy with only that
  timeout raised to 30 s.
- **Pre-existing test failures.** Two `npm run test:geo` failures existed before this stage: auto-drive lane
  deviation of 0.85 m on straights, and "nothing invented" (node n5906529685 missing from the raw download).
