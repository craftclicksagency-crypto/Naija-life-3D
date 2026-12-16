# Abuja Estate road network: Stage A audit and proposal (16 Dec 2026)

Phase 1, Stage A of the Sulex development track. Read-only. **No game file was changed in this stage.**
This file and `estate-inventory-baseline-2026-12-16.json` are the only additions.
Every Stage B–H item below is a proposal and waits for the owner's approval.

## 1. What the estate is today

Abuja Estate is a single street, not a road network. It is built in its own street frame:
`s` is metres along the street, `u` is metres across it (+u is right of travel, toward the shops).
Source: `apps/client/src/world/streetlife/layout.ts`.

| Item | Value | Source |
|---|---|---|
| Street drawn | s −40 … 330 | `STREET_RANGE` |
| Playable rectangle | s −36 … 296, u −23.2 … 26.6 | `PLAYABLE` |
| Shape | straight to s 30, then a gentle right bend (11 m of offset by s 220), straight again | `CURVE_POINTS` |
| Carriageway | about 6.3–7.7 m, two-way, one dashed centre line (u −1.5) | `SECTION.road`, `leftRoadEdge` |
| Left side | edge kerb, gutter, covered drain, stone kerb, 6 m pavement, compound fence (u −11.2) | `LEFT_KERB` |
| Right side | black-and-white kerb, 4 m pavement, kerb, 8.4 m parking apron, arcade (u 15.5) | `SECTION` |
| Ground | flat: road at 0 m, pavements 0.18–0.2 m, apron 0.12 m | `HEIGHTS` |
| Far end | a 1 m concrete wall across the whole street at s 296.6 | `StreetContent.tsx` |
| Near end | the fictional Estate Link Road (s < −36), 110 m to the world-swap gate at s −146, then 85 m to Dokolo Close in Wuse II | `abujaLink.ts` |

Physics, ground, driving and routes all assume this one strip:
- **Collision:** boxes and cylinders aligned to the street frame (`streetlife/physics.ts`).
- **Walkable area:** the `PLAYABLE` rectangle, plus the link corridor as `boundsExtensions` polygons (`link/linkPhysics.ts`).
- **Ground:** a cross-section function `groundAt(s, u)`.
- **Driving:** `estateCarriageway` and `estateDrivable` (`link/estateDriving.ts`). The apron is drivable only between s −35 and 115.
- **Routes, taxis, auto drive, minimap:** one edge, "Abuja Estate main street" (`ESTATE_STREET_ID = −2`), joined to the link (`link/abujaNetwork.ts`).
- **Estate bus B1:** turns in widened loops at s −65 (on the link) and s 176 (`gameplay/busService.ts`).

## 2. Inventory before any change

The full machine-readable baseline is `docs/abuja/estate-inventory-baseline-2026-12-16.json`.
It was generated from the game's own data modules (`buildStreet('high')`, the vehicle placements, the places and the bus service).
After each stage, regenerate it and compare.

| Group | Count | Where (street frame) |
|---|---:|---|
| Enterable buildings | 3 | Mama Chidi's shop (s −25.6, left); Iya Bisi's Kitchen (s 24, right); starter home No. 12 Estate Close (s 11, left) |
| Procedural compound houses | 8 | left, s −10 … 142 (fronts u −15.5 … −17, backs about u −29) |
| Procedural commercial blocks | 10 (11 collider sets) | right, s −26 … 132, depth 14 m (backs u 29.5) |
| Owner's uploaded buildings | 12 | right: clinic, market, supermarket, mini mart, hospital, offices (s 154 … 291); left: villa, farmhouse, apartments, red house, haven, hearth (s 156 … 256) |
| Street props | 4 | wheelie bin, bin, bench, golf cart (s 168 … 232, right pavement and apron) |
| Map places | 15 | home, shop, restaurant and the 12 uploads (`estatePlaces.ts`) |
| Vehicles | 29 | 21 parked on the apron (p0–p20, s −21 … 60, u 11.4); 8 on the road (r0–r7, s 14.5 … 150) |
| Trees | 59 | street row, compound palms, shade trees, far tree belt (s 304 … 330) |
| Streetlights | 17 solar | both sides, s −32 … 230 |
| Road markings | centre dashes, 2 zebra crossings (s −16.5, 24), 30 parking bays (s −24 … 58) | `RoadCorridor.tsx` |
| Drainage | covered drain with grates on the left, modelled to s 95 | `RoadCorridor.tsx` |
| Bus stops | 4: Estate Close, Market Square, North Shops, North Gate | `busService.ts` |
| Colliders | 21 street trees, 17 lights, 10 shade trees, 14 back-of-arcade closures, 7 garden hedges, 11 compound fence pieces, and each building's walls and furniture | baseline JSON |

## 3. Problems found

| # | Problem | Evidence |
|---|---|---|
| P1 | **Dead end.** The only road ends at a wall at s 296.6. A car must make a U-turn on a 6–7 m carriageway, and a long car cannot. | `StreetContent.tsx`, `PLAYABLE.sMax` |
| P2 | **No network.** There are no side streets, junctions, roundabouts or loops. Every building is on one street. | `abujaNetwork.ts` (one edge) |
| P3 | **The road visibly continues past the wall.** The street mesh runs to s 330 and two rows of backdrop trees stand on it at s 304 … 330. This is the "road that disappears into nothing" the brief forbids. | `STREET_RANGE.end = 330`, tree belt in `StreetContent.tsx` |
| P4 | **Invisible edges on the extension.** Past s 150 the left verge is open ground, but the player is stopped at u −23.2 by the playable rectangle, not by a visible wall. | `PLAYABLE.uMin`, garden hedges only between homes |
| P5 | **Parking stops at s 62.** The extension's shops, hospital and offices (s 154 … 291) have no parking or driveways. The apron is drivable only to s 115. | `PARKING`, `estateDrivable` |
| P6 | **Infrastructure stops early.** Drain detail ends at s 95, stone kerbs at s 120, lights at s 230. There are no speed bumps, lane arrows, manholes, signs, traffic lights or utility poles in the estate. | `RoadCorridor.tsx`, `StreetContent.tsx` |
| P7 | **The estate's map position sits on real streets.** Its artistic placement in the shared Abuja frame (x −2090 … −1840, z −916 … −526; about 9.077–9.080 N, 7.465–7.467 E) lies over real OSM streets of tile `wuse2-s1`: Dakala Street, Misratah Street, Nairobi Street and 3 unnamed service roads. No real building is under it. The worlds never load together, so nothing overlaps in game today. But any estate growth in that frame covers more real Wuse II ground on the map. | measured with `estateToAbuja` against `public/geo/tiles/wuse2-s1/tile.json` |

| P8 | **The estate is a thin strip in an empty plain.** From the air, everything past the left verge and the right building line is flat tan ground with nothing on it. The homes' backs face that void. | `a1`, `a2`, `a3` |
| P9 | **Bus turning bulbs are plain asphalt blobs.** The widened B1 loops (s 176 and s −65) have no kerb markings, islands or signs. They read as spilled asphalt. | `a2`, `a3` |
| P10 | **The end wall barely reads.** At ground level it is a thin line, and the road, lights and trees carry on past it to the horizon. | `g3`, `a4` |
| P11 | Not roads, flagged for review: the "Estate Mini Mart" upload's sign shows a "24" logo with green, orange and red stripes that resembles a real convenience-store chain's trade dress (a trademark question, as with the logo painted out on 16 Dec). | `g2` |
| P12 | Not roads, flagged: at the spawn a pale translucent capsule stands on the pavement beside the player. Cause not investigated. | `g1` |

No overlapping road surfaces, floating objects or misaligned junctions were found, because there are no junctions yet.

## 4. Proposed estate road network (Stages B and C)

**Principle: nothing existing moves.** Every new road runs through an existing gap or outside the current strip.
Because the street frame follows the bend, a road at constant `u` is a true parallel curve. So everything stays in the frame the physics already uses.

### Gaps where roads can go without moving a building

| Gap | Size | Use |
|---|---|---|
| Right, s 140 … 154, between the last arcade block and the Estate Clinic | 14 m | **J2 Clinic Road**, a T-junction going east |
| Left, s 256 … 296, past Hearth House | 40 m | the West Back Lane meets the roundabout |
| Beyond s 296 (the current end wall) | open | **R1 roundabout** |
| Behind the left houses, u < −31 | open | **West Back Lane** |
| Behind the right side, u > 47 (offices reach u 45.7) | open | **East Service Road** |
| Other gaps between buildings | 2–4.5 m | footpaths only |

### Layout (street frame; s runs up the page)

```
                    N stub → planned connection to future estates (designed temporary boundary)
                              │
  West Back Lane ─────── ( R1 roundabout, s≈315 ) ─────── East Service Road
  (u≈−38)                     │  main boulevard                (u≈56)
     │      left homes        │       shops / hospital / offices  │  car parks
     │      (s 156–256)       │       (s 154–291)                 │  (hospital, offices,
     │                        │                                   │   Market Square)
     │                        ├── J2 Clinic Road (s 140–154) ─── J3 four-way ── E stub → planned connection
     │      compound houses   │       arcade (s −34–140)          │
     │                        │                                   └─ turning head and car park (s≈30)
     └── J1 T-junction ── Estate Link (gatehouse s≈−110) ── gate s −146 ── Dokolo Close, Wuse II
          (s≈−46)
```

| Id | Element | Proposal |
|---|---|---|
| R0 | **Main boulevard** (existing street) | Kept as is. Add speed bumps (s ≈ −10, 60, 140, 230), lane arrows at J2 and R1, give-way lines, manholes, kerb ramps at both existing zebras, a third zebra at s 150 and a fourth at s 245. Extend the drain, kerbs and lights to s 296 |
| R1 | **Roundabout** at the far end | Centre about s 315, u −1.2. Inscribed diameter about 28 m (a car can turn around), landscaped central island, 4 arms: south (main boulevard), west (West Back Lane), east (East Service Road), north (planned stub). The street already continues straight to s 330 here, so the frame is exact |
| J1 | **T-junction on the Estate Link** | s ≈ −46, left side. It closes the loop: West Back Lane → link → estate. It must stay clear of the bus turning loop (s −58 … −79) |
| J2 | **Clinic Road** | T-junction in the 14 m gap at s 140–154: a 7 m carriageway with a 2 m footway on one side. East to J3 |
| J3 | **Four-way intersection** | Clinic Road × East Service Road. The east arm is a planned connection stub |
| W | **West Back Lane** | Two-way, 6 m, u ≈ −38. Runs from R1 to J1 behind every left compound (house backs are at about u −29.5; the starter-home back wall is at u −23). Rear service access, emergency access, utility poles, open drain |
| E | **East Service Road** | Two-way, 7 m, u ≈ 56. Runs from R1 to a turning head at s ≈ 30. Hospital ambulance bay; deliveries behind the arcade |
| P | **Car parks** | Hospital and offices: s 222–290, between the backs (u 38–46) and the service road, 90° bays 2.5 × 5 m and a 6 m aisle. Market Square: s 155–205, u 31–50, two rows. Behind the arcade: s 30–130 |
| D | **Driveways** | Dropped-kerb driveways from the boulevard to the six left homes and to the starter home's gate |
| N, E stubs | **Planned connections** | Each ends 40–60 m out in a turning head with a designed temporary boundary: gate, barrier, "Road closed" sign and planting. No road disappears into empty ground |
| G | **Estate gatehouse** | On the Estate Link verge at s ≈ −110, open (no barrier collision), with an estate entrance sign. **Needs a model from Sulex** |

### Road hierarchy and dimensions

| Class | Carriageway | Footway | Speed sign | Used for |
|---|---|---|---|---|
| Boulevard | existing, about 7 m | existing | 30 km/h | R0 |
| Secondary | 7 m, two lanes | 2 m each side where there is room | 30 km/h | Clinic Road, East Service Road, stubs |
| Service lane | 6 m | 1.5 m, one side | 20 km/h | West Back Lane, car-park aisles |
| Roundabout | 7 m circulating | 2 m | give-way signs | R1 |

Traffic is right-hand. Junction corner radii are 6 m where the gap allows. In the 14 m Clinic Road gap they shrink to about 1.5 m on the clinic side, so that turn is tight.

### Street furniture: how each piece would be made

Following the standing rule that Sulex supplies all models, flat road features stay procedural, as the existing kerbs, dashes and solar lights are. Anything building-like is a model request.

| Feature | Approach |
|---|---|
| Asphalt, kerbs, drains, zebras, arrows, bays, speed bumps, manholes, medians | Procedural, instanced, extending `RoadCorridor.tsx`'s kit (shared materials) |
| Solar streetlights | Existing `buildSolarLight` |
| Traffic signals | Reuse Wuse II's `StreetFeatures` signal. A roundabout estate rarely needs signals, so at most one, at J3 |
| Road name, direction and speed signs | Procedural post plus `CanvasTextPanel` text |
| Utility poles and wires | Procedural (simple), West Back Lane only |
| Gatehouse, bus shelter, transformer kiosk, roundabout centrepiece | **Model requests for Sulex** (§9) |

## 5. Stages D–F: the conflicts that need a decision first

**D. Connections to Wuse II and neighbouring estates.**
- Wuse II is already connected by the Estate Link. It stays exactly as it is.
- New fictional estates (affordable, middle-class, luxury, apartments, commercial) would attach to the N and E stubs, in the estate's frame.
- Because of P7, every metre the estate cluster grows lands over more real Wuse II and Utako streets on the map. The options are in §10, Q4.

**E. "Compressed fictional Abuja" with real road names.**
- The pasted rules ask for real road names on signs and maps. CLAUDE.md rules 5–6 and the recorded real-names direction allow a real name only at its real OpenStreetMap position.
- The playable Abuja that exists today is 1:1 OpenStreetMap: Wuse II plus tiles `wuse2-e1` and `wuse2-s1`, all in one frame. A compressed layout cannot share that frame with 1:1 tiles.
- Real arterials already arrive with real names through the tile pipeline:
  - Ahmadu Bello Way is in `wuse2-s1`.
  - Aminu Kano Crescent is in `wuse2-e1`.
  - Nnamdi Azikiwe Expressway crosses into the window from the west square (district audit).
- **Recommendation:** grow real Abuja one OSM tile at a time, as now. That gives real names, real positions and ODbL credit. Use invented compressed roads only for fictional estates, with fictional names.

**Landmarks.** OSM positions are already in `public/geo/places/landmarks.json` for:

| Landmark | OSM element | Distance from the estate |
|---|---|---:|
| Wuse Market | w299203155 | 1.2 km |
| Abuja National Mosque | w188837229 | 3.3 km |
| Millennium Park | r12181857 | 3.8 km |
| Jabi Lake Mall | w424362497 | 4.5 km |
| National Christian Centre | n6957991585 | 4.6 km |
| Moshood Abiola National Stadium | r13989805 | 4.8 km |
| Abuja City Gate | w563951535 | 5.2 km |
| Garki Market | w1288724626 | 6.9 km |
| Aso Rock Roundabout (the roundabout, not the rock) | w172203961 | 6.1 km |

- **Not in the extract:** Aso Rock itself, Eagle Square, National Assembly, Federal Secretariat, International Conference Centre, Jabi Lake (the water), Nnamdi Azikiwe International Airport, Arts and Crafts Village. Each needs an OSM lookup first.
- At 600 m a tile, the nearest (Wuse Market) is 2 tiles away and the CBD landmarks 5–6. With two tiles loaded, a view near a seam already measured 460–634 k triangles (expansion-tiles.md §4). A far-LOD pass has to come before more tiles.

**F. Interstate corridors.**
- Kaduna, Suleja (Niger), Keffi (Nasarawa) and Lokoja (Kogi) are 40–170 km away at true scale.
- **Recommendation:** do not model highways now. Record corridor anchors as data (direction, real destination name, the OSM road the exit follows). Each exit would later be a world-swap gate like the Estate Link, with real-direction signs and fictional rest areas or fuel stations. This belongs to production phase 04 (transport), after the estate.

## 6. Phase fit

- Stages B–C are production phase 03 (Abuja Estate).
- Stages D–F are phases 04–05.
- The current two-week Android vertical slice (15–28 Dec: Hustler chapter 1, first ride into Wuse II) needs none of B–F. B–C would compete with it for time.

## 7. Crusher integration

The brief says not to change Crusher's systems directly. On 15 Dec the owner said to do Crusher's tasks too, and to record them (see Q3). Each new road needs all of these changes, or it is decoration behind an invisible wall:

| System (owner) | File | Change for B–C |
|---|---|---|
| Walkable bounds (Crusher) | `streetlife/layout.ts` `PLAYABLE`, `streetlife/physics.ts` | Grow to about s −36 … 335, u −45 … 64, sealed by new colliders, **or** add the new roads as `boundsExtensions` polygons, as the link does |
| Ground (Crusher) | `streetlife/physics.ts` `groundAt` | New cross-sections for u < −23 and u > 27, and the roundabout. Still flat (y 0 / 0.18) |
| Driving area (Crusher) | `link/estateDriving.ts` | Carriageways of R1, J2, W, E and the stubs; car parks and driveways in `estateDrivable` |
| Road network, routes, taxis, auto drive (Crusher) | `link/abujaNetwork.ts` | New edges with stable negative ids (proposed −3 … −9). `ESTATE_STREET_ID = −2` keeps its id and name |
| Traffic and bus (Crusher) | `gameplay/traffic.ts`, `gameplay/busService.ts` | AI lanes on the loop. B1's s 176 turning loop could move to R1, and that needs Crusher's agreement |
| Removed boundary (both) | `StreetContent.tsx` end wall at s 296.6 | Replaced by R1 (needs approval, Q2) |
| Link corridor (both) | `link/linkPhysics.ts`, `abujaLink.ts` | J1 opens about 12 m of the estate-side left wall at s ≈ −46. `tests/geo/estate-link.test.ts` must still pass unchanged |

Coordinates for the handoff (street frame; Abuja frame via `estateToAbuja`):
- **R1 centre:** (s 315, u −1.2).
- **J1:** (s −46, u −13).
- **J2 mouth:** s 140–154 at u 15.5.
- **J3:** (s 147, u 56).
- **Stub ends:** N (s ≈ 370, u −1.2); E (s 147, u ≈ 110).

**Vehicle spawns affected:** none of the 29 placements. Road car r7 (s 150, u 0.4) drives past the J2 mouth.

## 8. Screenshots (current state)

Captured on 16 Dec 2026, 1280 × 720 desktop Chrome, with a throwaway script against a temporary local dev server. No game code was changed. The aerials freeze the frame loop and render a separate camera with the fog off. Folder: `test-results/stage-a-audit/` (git-ignored; copy anything worth keeping).

| File | View | Shows |
|---|---|---|
| `g1-spawn-ahead.png` | Ground, spawn (s 3.5) | Original street: left pavement, compound fence, zebra, parked car. P12 capsule |
| `g2-extension-ahead.png` | Ground, s 240, looking ahead | Extension: shops on the left of the frame, homes on the right. P11 sign |
| `g3-dead-end-wall.png` | Ground, s 285, looking ahead | The road continues past the end wall to the horizon (P3, P10) |
| `g4-behind-link.png` | Ground, s −40, looking into the estate | The link joins the street; B1 bus; Mama Chidi's shop |
| `a1-whole-estate-top.png` | Aerial, straight down, whole estate | One strip, no side streets, empty surroundings (P2, P8) |
| `a2-oblique-start-and-link.png` | Aerial oblique, start of the street and link | The link's bus bulb at s −65; the strip's edges (P8, P9) |
| `a3-oblique-extension-end.png` | Aerial oblique, extension | The bulb at s 176, the end wall line, the road beyond it (P1, P3, P9) |
| `a4-end-top.png` | Aerial, straight down, s 230–300 | The gap past Hearth House (left) where the West Back Lane meets R1; offices and hospital (right) |

## 9. Model requests (Sulex)

| Asset | Why | Budget |
|---|---|---|
| Estate gatehouse / security post with a canopy | Estate entrance (G) | ≤ 8 k triangles, GLB, one 1 k texture |
| Bus shelter | B1 stops (the current platforms have no shelter) | ≤ 3 k triangles |
| Electricity transformer on a plinth | West Back Lane, realism | ≤ 2 k triangles |
| Roundabout centrepiece (sculpture or fountain, original) | R1 island | ≤ 6 k triangles |
| Optional: water tank on a stand, generator house | Compound backs along the West Back Lane | ≤ 2 k triangles each |

## 10. Decisions needed before Stage B

- **Q1.** Approve the layout in §4 (R1, J1, J2, J3, W, E, car parks, stubs).
- **Q2.** Approve removing or changing these existing items:
  - The end wall at s 296.6 (becomes R1).
  - About 10 backdrop trees at s 304–330, which stand where R1 would be.
  - The shade tree at s 150, u 8.5, in the Clinic Road mouth (move about 4 m).
  - About 12 m of the Estate Link's estate-side left wall at s ≈ −46 (J1).
- **Q3.** Crusher boundary: Claude implements the integration in §7 and records it in the Crusher handoff (the 15 Dec rule), or delivers data and a handoff only and waits for Crusher.
- **Q4.** Map placement (P7): keep the estate's artistic placement and let the fictional cluster overlay real streets on the map, or draw the estate cluster as a fictional inset that is not overlaid on real Abuja.
- **Q5.** Stage E: confirm "real Abuja = 1:1 OSM tiles, real names only there", instead of a compressed Abuja with real names.
- **Q6.** Fictional names for the new estate roads, for example Clinic Road, Back Lane, Service Road, Gate Road. Real Abuja road names would not be used inside the estate.
