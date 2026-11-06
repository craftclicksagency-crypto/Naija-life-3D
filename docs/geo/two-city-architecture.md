> **Superseded (2026-10-23):** replaced by the multi-district architecture in [docs/abuja/architecture.md](../abuja/architecture.md). The registry is now `packages/shared/src/worldRegistry.ts` (`locations.ts` was removed), and Wuse II is playable (see [docs/abuja/wuse2-integration.md](../abuja/wuse2-integration.md)).

# Two locations: Abuja Estate and Wuse II — integration design

Status: **design and metadata only.** Nothing in the playable game reads the registry yet, and Abuja Estate stays the default and only playable world.

The new location registry is in `packages/shared/src/locations.ts` and is tested by `tests/geo/locations.test.ts`. It holds:
- `LOCATIONS`: id, in-game name, kind, status, coordinate frame, spawn, owning modules and data;
- `DEFAULT_LOCATION = 'abuja-estate'`;
- `playableLocations()`, which returns only Abuja Estate.

## How the game is built today (inspected, unchanged)

| System | Where | Location-specific? |
|---|---|---|
| App flow (welcome → character → world entry → gameplay) | `App.tsx`, `screens/*` | The entry screen text is ("Wuse 2 · Abuja") |
| World scene | `world/streetlife/StreetLifeScene.tsx` (+ `StreetContent`, `RoadCorridor`, `Backdrop`, `landscape`, `architecture`, `batcher`) | Yes: the whole street |
| Street frame, spawn, playable bounds | `world/streetlife/layout.ts` (`SPAWN`, `spawnPoint()`, `PLAYABLE`, `streetPoint`, `worldToStreet`) | Yes |
| Collision | `engine/physics/collision.ts` (`physicsWorld` singleton: box and cylinder colliders, `worldBounds`, ground height); `world/streetlife/physics.ts` registers the street's colliders | The engine is shared; colliders and bounds are per location |
| Player motion and camera | `engine/playerMotion.ts`, `engine/camera/ThirdPersonCamera.tsx`, `character/LocalPlayer.tsx` | Shared |
| Vehicles | `world/vehicles/*` (registry, manifest, placements, fleet), `gameplay/vehicleOccupancy.ts` | Models shared; placements per location |
| Interactions, jobs, shops, home | `gameplay/interactions.ts` (registry of interactables), `gameplay/demoEconomy.ts` (stations in the street frame via `toStreet`), `world/streetlife/RouteMarkers.tsx`, `testRoute.ts` | Logic shared; station positions per location |
| Wallet, inventory, wardrobe, progression | `gameplay/demoEconomy.ts` state | Shared (one player) |
| Save/load | None (state is in memory for the session) | — |

## Target structure

```
Naija Life 3D
├─ shared systems: player, camera, physics engine, vehicles (models, occupancy), wallet,
│  inventory, wardrobe, jobs engine, phone, progression, save/load
├─ location registry (packages/shared/src/locations.ts)
├─ Abuja Estate   → world/streetlife/*  (scene, layout, colliders, stations, vehicle placements)
└─ Wuse II        → world/wuse2/*       (to be created from dev/Geo*: scene, colliders, stations, placements)
```

Each location provides one adapter with:
- `Scene`;
- `spawn`;
- `registerColliders(physicsWorld)`;
- `interactables()`;
- `vehiclePlacements()`;
- `bounds`;
- `groundHeight(x, z)`.

The app mounts exactly one location's `Scene` at a time; there is no combined map. Travel is a loading transition: save the shared state, dispose the current location, mount the next, then spawn.

## Exact work still needed to make Wuse II playable

1. **Production packaging.**
   - Move the Wuse II world out of `dev/` into `world/wuse2/`: the roads, buildings and district renderers, the shared geo modules, and the data (`wuse2-benchmark.json` 2.3 MB, `wuse2-roads.json`, textures, the boutique GLB).
   - Lazy-load it with a dynamic `import()` so Abuja Estate's bundle does not grow.
   - Strip the dev-only parts: panels, test hooks, Evidence view, imagery overlay.
2. **Spawn.** Use `LOCATIONS['wuse-2'].spawn`: the Ajesa Street sidewalk, NL-WUSE2-TM, tested to lie on the sidewalk layer. The player height comes from `groundY` plus the sidewalk height (0.15 m).
3. **Collision.** Generate colliders from the plan data. Every needed input already exists in the pure modules:
   - building footprints: extruded convex pieces, or oriented boxes per edge;
   - compound walls and gates: thin boxes along the wall segments;
   - lights, poles, signs and tree trunks: cylinders;
   - parked vehicles: oriented boxes;
   - kerbs: step heights from the GEO-3A cross-section.

   `physicsWorld` currently supports axis-aligned boxes and vertical cylinders only. It needs **oriented boxes**, or an edge-segment collider, because Wuse II walls and buildings are not axis-aligned. It also needs a spatial grid, since colliders will number in the thousands against tens today, and terrain ground height from `makeGroundY` in place of the flat `groundHeight`. `worldBounds` must come from the location (benchmark bounds 600 × 600 m).
4. **Driving.** The vehicle fleet needs Wuse II placements, from the district plan's parked vehicles or new spawn bays. It also needs a road graph for AI and traffic: OSM centrelines with lanes and one-way flags are in `wuse2-benchmark.json`, and the junction nodes are known. Players can drive on the asphalt layer, with kerb collisions from the GEO-3A layers.
5. **Interactions and jobs.**
   - `demoEconomy` positions stations with `toStreet()` in the Abuja Estate street frame. Station positions must become per-location data.
   - Wuse II needs its own shop, restaurant, home and delivery sites. Use generic fictional businesses on buildings with OSM commercial/retail tags only (no real business identities); sites are ARTISTIC.
   - `RouteMarkers` and `testRoute` need routes in NL-WUSE2-TM.
6. **Save/load.** There is no persistence yet. Add a versioned save holding the shared state (wallet, inventory, wardrobe, job progress) plus `{ location, position, yaw }`, restored through the location adapter.
7. **Performance in play.**
   - The dev viewer renders everything with the orbit camera. In play, the district cells, near-detail buildings and vegetation are streamed around the player.
   - Each layer already has distance LOD and per-cell meshes.
   - The approved trim shader's cost at the plaza street (≈ 52 vs 60 fps) and the lite shader decision still need a quiet-machine measurement.
8. **UI.**
   - A location choice on the entry screen, defaulting to Abuja Estate.
   - Rename the existing label "Wuse 2 · Abuja" to "Abuja Estate" at the same time; it is left unchanged now to keep the playable game untouched.
   - A travel action, for example on the phone.

## Safety guarantees in this pass

- Abuja Estate's code, assets and flow are unchanged; it remains the default world.
- The only change outside the dev viewer is the new registry file and one `export` line in `packages/shared/src/index.ts`; the game does not import the registry.
- The Wuse II viewer stays behind `import.meta.env.DEV` in `main.tsx`, so it and its map data are excluded from production builds. This was checked against the production bundle; see `wuse2-district-environment.md`.
