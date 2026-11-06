# Wuse II: integration notes (first playable geographic district)

## What moved where

The approved environment moved out of the dev-only viewer into a production module, without changes to its geometry or styling. The dev viewer (`?geoGreybox`, still dev-only) imports it from there.

| Before | Now |
|---|---|
| `apps/client/src/dev/geo/*` (data, pure modules, workers, textures, GLB) | `apps/client/src/world/wuse2/geo/*` |
| `dev/GeoBuildings.tsx`, `GeoRoads.tsx`, `GeoStreetFurniture.tsx`, `GeoVegetation.tsx`, `GeoDistrict.tsx` | `world/wuse2/*` |
| (new) | `world/wuse2/Wuse2World.tsx` (playable world, lazy chunk), `wuse2Data.ts`, `wuse2Physics.ts`, `wuse2Places.ts`, `geo/roadGraph.ts`, `geo/wuse2-district-plan.json` |

The components' window test hooks now exist only in dev builds. Tests and tools were updated to the new paths. The geometry hash of the 193 footprints is unchanged (`3153e0fd…c6cc`).

## The playable world (`Wuse2World.tsx`)

**Rendering:** sky light, sun, terrain, GEO-3A roads, GEO-3B styled buildings and the boutique, Ajesa furniture and vegetation, and the district environment (worker-built meshes). Shadows:
- a static map over ±80 m around the player;
- redrawn when the area moves or the scene changes, and at ≤ 6 Hz while the player or a car moves.

**Physics (`wuse2Physics.ts`):**
- **Ground:** terrain plus the GEO-3A layer height. Sidewalk 0.15 m and stone kerb 0.18 m, so kerbs are steps (the 0.25 m step tolerance is shared with Abuja Estate). Off the roads, the terrain mesh height.
- **Buildings:** VERIFIED footprints as rotated polygon prisms, up to the massing top. Unknown heights use the 6 m placeholder.
- **From the district plan (arrives from the worker):**
  - compound walls (0.26 m), closed vehicle and pedestrian gates, and pillars;
  - hedges;
  - streetlight and pole posts, signs and tree trunks;
  - planters, benches and bins;
  - parked cars, as rotated rectangles.
- **Ajesa:** its own posts, signs, trunks, topiaries and hedges are registered at load.
- **Bounds:** the benchmark extent minus 2 m.
- **Camera:** the camera floor sits 0.45 m above the terrain.

**Spawn:** the registry's first spawn, on the Ajesa Street sidewalk (tested). It is a chosen spot (ARTISTIC), not a surveyed one.

**Vehicles:**
- Two Mercedes W201 (existing CC-BY-4.0 model, far LOD file) are placed on road-graph lane spawns nearest the spawn. Right-hand traffic: half a lane right of the centreline.
- They are drivable: enter at the driver's door (E); W/S throttle and brake/reverse, A/D steer; on touch, the stick.
- Exit (E) is possible below 1.5 m/s.
- While a car is parked, its rectangle is a collider.
- **Driving area:** road layers, sidewalks (driveway crossings) and paved forecourts and aprons. Elsewhere the car stops.
- **Collisions:** two circles along the body against every collider.
- **Speed:** limited to 15 m/s (54 km/h).

**Road graph (`geo/roadGraph.ts`):**
- OSM vertices kept; junction nodes; edges with OSM name, class, one-way and lanes.
- Used for car spawns, the HUD road name and direction while driving, and shortest routes (future NPC traffic).
- It is not a traffic simulation.

**Places (vertical slice):**
- Provisions kiosk (buy drinks and snacks), suya spot, ATM (demo wallet balance and statement), pharmacy (level 1, marker only), taxi rank (ride to Abuja Estate, ₦500).
- All are generic place types (TYPICAL), not real businesses. Shops sit only at buildings with OSM commercial/retail tags. Positions are ARTISTIC, chosen by rule.

**HUD:** location "Wuse II", the road you are on (OSM name), and speed and road direction while driving. The Abuja Estate minimap, test route and job tracker are hidden here.

## Loading

- The chunk loads lazily on first travel. Base physics is ready at once, and the player is placed after `onReady`.
- The district environment plan is precomputed (`tools/geo/build-district-plan.ts`; a test checks it is not stale). The worker only builds meshes (~2–16 s depending on machine load), then the district colliders and drivable forecourts are added.
- Measured from choosing Wuse II on the entry screen to "Enter World" enabled: 10.8 s (dev server, CPU 100 %).

## Known limits

- The data covers the 600 × 600 m benchmark area only, not all of Wuse II.
- Compounds are not enterable (gates are closed colliders). Buildings have no interiors.
- There are no NPCs or traffic, and only two drivable cars, which have no damage.
- Pharmacy and the other level-1 services are interfaces only.
