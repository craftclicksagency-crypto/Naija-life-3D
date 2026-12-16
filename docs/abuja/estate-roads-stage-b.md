# Abuja Estate road network: Stage B, internal estate roads (16 Dec 2026)

Owner approval (16 Dec): "Approved, do Crusher's integration yourself and start Stage B". This approves the Stage A layout
(§4 of `estate-roads-stage-a.md`) and the Q2 removals. Q4 (map placement), Q5 (1:1 OSM or compressed Abuja) and Q6
(road names) are still open, so every new road keeps a **working name** and the estate keeps its current fictional
placement.

Everything here is fictional: the estate, its roads and its walls are not real places, and none of them is drawn as a
real Abuja road. No real road, landmark, coordinate or business was added.

## 1. What was built

All new geometry is in the street frame (s along the main street, u across it, +u = the shops' side), the frame the
physics already uses. One pure module, `world/streetlife/estateRoads.ts`, defines every road, surface, wall, light, tree
and marking. Rendering, ground height, driving, walking bounds, the road network, the minimap and the tests all read it,
so they always agree.

| Id | Element | Built |
|---|---|---|
| R1 | Estate Roundabout | Centre s 311, u −1.19. Ring centreline radius 10.5 m, 7 m circulating carriageway, 2 m footway, planted island of radius 7 m with three palms. One-way, anticlockwise on the map (right-hand traffic). Four arms. Replaces the end wall at s 296.6 |
| R0 | Main street | Unchanged. Its kerbs, pavements and strips now stop at s 296, where the roundabout approach takes over at the same heights |
| W | Back Lane (working name) | Two-way, 6 m carriageway, 1.5 m footways, u −38. From the roundabout's west node down behind every left compound to J1 on the Estate Link |
| E | Service Road (working name) | Two-way, 7 m, 2 m footways, u 56. From the roundabout's east node down to J3 and on to a turning circle (radius 8 m, centre s 70, u 53) |
| J2 | Clinic Road (working name) | 7 m, 2 m footways, in the 14 m gap before the Estate Clinic (centre s 148), from the main street to J3 |
| J3 | Four-way junction | Clinic Road × Service Road × East Gate Road |
| J1 | T-junction on the Estate Link | Back Lane joins the link at **s −96** (see §6, deviation 1) |
| N, E stubs | North Gate Road, East Gate Road (working names) | Each runs out through the perimeter to a turning circle (radius 8 m) and ends at a closed steel gate in a walled corridor: the planned connections to future estates (Stage D). No road runs into empty ground |
| Walls | Perimeter and compound walls | White plaster, 2.4 m, pillars every about 3.2 m, coping. Perimeter round the whole estate. The compound walls behind the homes (u −31) and behind the shops (u 31) keep the original back areas closed, as they were. Three short cross walls close the alleys behind the last home (s 256), behind the commercial block beside Clinic Road (s 138) and behind the Estate Clinic (s 158). 22 wall pieces in all |
| Lights | 26 solar streetlights | The existing `buildSolarLight` model, turned to face each road (new optional `yaw`) |
| Trees | 37 | Verge trees along the Back Lane and the Service Road, palms on the island. The existing uploaded tree models |
| Markings | 107 | Centre dashes on the two-way roads (clear of junctions and turning circles), give-way lines at the four ring entries |

Surfaces: asphalt (height 0), footway (0.18, the right pavement's height), island (0.3), open estate land (0.12, the
apron's height). Junction corners are filleted (radius about 4 m). Kerb faces are raised wherever two surfaces of
different height meet, including the seams with the main street and the link.

## 2. Approved removals (Q2) and what replaced them

| Removed or moved | Where | Why |
|---|---|---|
| End wall across the street | s 296.6 | The roundabout stands there |
| Backdrop tree belt (6 trees: s 302.9, 313.9, 324.9, each one urban tree at u −7.5 and one pine 5 m on at u 6.5) | s 302 … 330 | Inside the roundabout and its arms |
| Shade tree | s 150, u 8.5 → **s 156**, u 8.5 (6 m) | It stood in Clinic Road's mouth. At s 154 it would still be 0.3 m from the new footway, so it moved 6 m rather than 4 |
| Estate Link's left wall | s −103 … −89 (14 m) on the estate side | J1 opening. One link verge tree in the gap is left out |
| "Back of arcade" closer | s 140 … 154, u 16.9 … 30 (collider only, nothing visible) | Clinic Road runs through it |

Nothing else was removed, moved, renamed or redesigned. No building, vehicle placement, spawn point, mission location or
interaction anchor moved. The inventory comparison is in §5.

## 3. Crusher integration done (owner's instruction)

| System | File | Change |
|---|---|---|
| Street frame | `streetlife/layout.ts` | Past the curve's last point (s ≈ 340) the frame runs on straight along the end tangent. `worldToStreet` clamps its sample search and refines its projection twice, and past the curve's end inverts the straight line exactly, so it round-trips to 2 cm over the whole estate grounds (test). New `crossSectionGround` (the old `groundAt` body, moved here so a worker can use it) |
| Ground | `streetlife/physics.ts` | `groundAt` = estate roads' ground where they own it, else the old cross-section. The original street's ground is unchanged (test) |
| Colliders | `streetlife/physics.ts` `registerEstateRoads` | The new walls (boxes), lights and trees (cylinders). The original colliders keep their old s clamp |
| Walkable area | `streetlife/physics.ts`, `estateRoads.ts` `walkableAreas` | `PLAYABLE` is unchanged. The new areas are bounds extensions that touch it only at the roundabout (s 296), Clinic Road's mouth and J1, plus the open verges past the last home (s 256 … 296, u −31 … −22.7) and past Capital Offices (s 290.5 … 296, u 26.1 … 31). Behind the original buildings nothing new is reachable: every edge of a new area meets a wall, a building's collider or the street (test) |
| Link | `link/linkPhysics.ts`, `link/LinkRoad.tsx` | The estate-side left wall, kerb, pavement, verge and edge line open at J1. The link's ground override skips J1, where the estate roads own the ground |
| Driving | `link/estateDriving.ts` | The new asphalt is drivable (cars and AI traffic). Footways, the island, land and gardens are not |
| Road network | `link/abujaNetwork.ts` | The link gains a vertex at J1. The main street line now ends at the ring's south node. Six new ways: ring −3 (one-way), Clinic Road −5, Back Lane −4, Service Road −6, East Gate Road −7, North Gate Road −8, joined at shared vertices. `areaOf` covers the walled grounds. A route that starts or ends on the walled grounds may snap only to the estate's own roads (walls separate them from the main street, and routing does not know walls) |
| Routing | `wuse2/geo/routing.ts` | `routeBetween` takes an optional last argument, `snap: { a?, b? }`: filters for the edges the start and the end may snap to. Without it nothing changes, so every existing caller (Wuse II, taxis, traffic) behaves as before |
| Traffic | `gameplay/traffic.ts` (unchanged) | AI traffic still spawns only on the main street and the link. Its routes may now turn round at the roundabout instead of the old dead end |
| Minimap and map | `ui/Minimap.tsx`, `ui/map/FullMap.tsx` | The minimap draws the new roads, the ring and the walls, and clips the main street at s 296. The HUD names the road you are on. The map draws the perimeter (was the old playable strip) and the new roads |
| Rendering | `streetlife/EstateRoadSurfaces.tsx`, `estateRoadMesh.ts`, `estateRoads.worker.ts`, `estateRoadFurniture.ts`, `RoadCorridor.tsx`, `StreetContent.tsx`, `props.ts`, `StreetLifeScene.tsx` | See §1. The surface mesh is built in a Web Worker |

## 4. Tests

| Command | Result |
|---|---|
| `npx tsc --noEmit` (apps/client) | exit 0 |
| `node --test tests/geo/estate-roads.test.ts` | 9 tests: 9 pass, 0 fail, 0 skipped |
| `npm run test:geo` | 274 tests: 271 pass, 3 fail, 0 skipped. The 3 failures are not Stage B: the auto-drive lane deviation on straights and the places-registry raw-download check failed before this work. "Four wheels at the corners" (`uploaded-cars.test.ts`) covers the car collection being added in parallel; no vehicle file was changed here |
| Playwright Stage B captures (own dev server; desktop 1280×720 and phone 412×915) | 2 pass. No page errors. Phone 59.5 fps at the roundabout. Desktop scene: 164 draw calls, about 640k triangles |

What the tests cover (`tests/geo/estate-roads.test.ts`):

- **Frame:** it maps back exactly over the whole grounds.
- **Original street:** `PLAYABLE` and its ground and ownership are unchanged.
- **Buildings:** no new road surface lies under one, and the main street meets the ring flush.
- **Driving:** the asphalt is drivable, and the footways, island and land are not.
- **Network:** the junctions join, and the ring runs anticlockwise.
- **Reachability:** every road end can be reached from the Wuse II spawn. Destinations behind the walls are reached by the estate roads. A car on the Back Lane leaves by the Back Lane, not across a wall.
- **Walls:** every edge of a new walkable area meets a wall, a building collider or the street, and each stub ends in a closed gate.
- **Lights and trees** stand off the carriageways and out of the walls.
- **Surface mesh:** it covers the ground exactly, at the right heights.

Gameplay (Playwright, AI driver in an approved W201): the car drove main street → roundabout → Back Lane with every sample
on drivable ground at height 0.000. The first run stopped at the ring: the capture script was parking the player in the
car's lane, and the sensor rightly stopped for them. A Back Lane → link leg that went through Clinic Road exposed the
routing shortcut fixed in §3.

Screenshots: `test-results/stage-b/`.

- Ground level: g01–g11, g13 (J1 opening), g12 (the room check).
- Aerial: a01–a06.
- Driving: d-01, d-02.
- Phone: m01, m02.

## 5. Inventory comparison

Generated the same way as the Stage A baseline (`estate-inventory-baseline-2026-12-16.json`: `buildStreet('high')` and
the placement tables), after Stage B, and compared field by field:

| Field | Before → after | Verdict |
|---|---|---|
| Frame (`STREET_RANGE`, `PLAYABLE`, `SECTION`, `SPAWN`) | identical | unchanged |
| Enterable buildings (Mama Chidi, Iya Bisi's Kitchen, starter home) | 3 → 3, identical | unchanged |
| Uploaded buildings | 12 → 12, identical (ids, positions, doors, place ids) | unchanged |
| Starter home plot, gate, address | identical | unchanged |
| Street props | identical | unchanged |
| Places (interaction anchors) | 15 → 15, identical | unchanged |
| Vehicle placements | 29 → 29, identical (key, type, s, u, yaw) | unchanged |
| Bus stops and terminals | identical | unchanged |
| Rooms | identical | unchanged |
| Collider cylinders (street trees, solar lights, shade trees) | identical | unchanged (the moved shade tree keeps its count) |
| Collider boxes | identical except "Back of arcade" 14 → 13 | the approved closer at Clinic Road's mouth |
| Street trees | 59 → 90 | − 6 (the approved backdrop belt) + 37 (new verge and island trees) |
| Geometry batches | + `roadPaint` | the new road markings |

The estate roads' own walls (22), lights (26) and trees' colliders are registered separately (`registerEstateRoads`), so
they do not appear in the street's collider counts above. Outside `buildStreet`, one Estate Link verge tree at J1 is left
out (§2).

## 6. Deviations from the approved plan, and open questions

1. **J1 is at s −96, not s ≈ −46.** Stage A required J1 to stay clear of the B1 bus's turning loop on the link
   (s −38 … −79; `busService.ts`: approach −38, turn at −65, radius 7.4). A 6 m lane with corner fillets needs about
   14 m of link edge. At s −46 the mouth would span about s −53 … −39: inside the bus loop and across the street's join
   at s −40. At s −96 it is clear of both. The wall opening is 14 m (s −103 … −89), not "about 12 m". **Please confirm.**
2. **The Service Road ends at s 70, not s ≈ 30.** The street frame is strongly compressed at large u where the main street
   bends (s 30 … 55): at u 53 a metre of s is only 0.5 m on the ground at s 45. A turning circle at s 30 would have been
   squashed to about half its length. At s 70 the frame is within about 10 % of true.
3. **Not built in Stage B (Stage C, as planned):** car parks, driveways, speed bumps, zebras, signs, signals, the
   gatehouse (needs a model), utility poles, drains on the new roads.
4. Q4, Q5 and Q6 are still open (map placement, scale, names).
