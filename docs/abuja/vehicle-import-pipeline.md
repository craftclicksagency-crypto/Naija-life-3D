# Vehicle models: audit, withdrawal and import pipeline

## Status (2026-10-25)

All vehicle models are **withheld from gameplay** until replacement models are chosen and approved. The switch is `VEHICLE_MODELS_ACTIVE = false` in `apps/client/src/world/vehicles/vehicleAvailability.ts`.

While it is off:

| Where | Effect |
|---|---|
| Abuja Estate | `VehicleFleet` is not mounted; the parked-car colliders are not added to the street layout, so the minimap shows no cars either; the "Enter car" / "Exit car" interactions for `p11` are not registered |
| Wuse II | The two drivable cars (`Wuse2Cars`) are not mounted; the district's parked cars (GeoDistrict `vehicles` layer) are masked out, and their colliders are not registered |
| Occupancy | `vehicleOccupancy` refuses to enter any vehicle (a second guard) |
| Dev tools | The vehicle preview screen (`?vehiclePreview`) still shows every model, for this audit |

Nothing was deleted. The model files and manifest, the registry, placements, occupancy, the driving physics (`carPhysics.ts`, `vehicleDriving.ts`), the vehicle camera, the Wuse II drivable area and road-graph lane spawns, and the vehicle save poses are all unchanged. Setting the switch back to `true` restores the previous behaviour exactly.

The game-suite tests in `03-vehicle` enter and exit the old Abuja Estate car (`p11`). While vehicle models are withheld (read through the dev hook `vehiclesAvailable`), they are **skipped with that reason**. In their place, a test walks by touch to where `p11` used to park and checks that there is no car to enter, no vehicle prompt, and that the player is on foot. `90-perf-diagnostics` (cost of the near car models) is skipped for the same reason. When replacement vehicles arrive, re-target these tests to an approved model; see [testing-and-known-issues.md](testing-and-known-issues.md).

## Audit of the current models

All nine came from `assets/source/vehicles` and were processed by `tools/asset-pipeline/optimize-vehicles.mjs` (manifest: `apps/client/src/world/vehicles/vehicleManifest.json`).

| Model | Licence recorded | Near triangles | Far triangles | Near size | Textures | Interior | Notes |
|---|---|---:|---:|---:|---:|---|---|
| Toyota Corolla (E100 sedan) | **None recorded** | 3,658 | 2,577 | 0.05 MB | 0 | none | Low-poly, untextured, opaque windows |
| Toyota Hiace (H200) | **None recorded** | 9,383 | 2,891 | 0.23 MB | 7 | partial | Game-style mesh; skinning removed |
| BMW E36 M3 | CC-BY-4.0 | 35,464 | 14,846 | 0.89 MB | 9 | partial | Far model is heavy for a far LOD |
| 1987 Toyota Supra Turbo | CC-BY-4.0 | 49,897 | 3,676 | 1.39 MB | 8 | partial | Converted game mesh |
| 1997 Toyota Century | CC-BY-4.0 | 126,562 | 6,940 | 1.46 MB | 8 | full | SketchUp export |
| 2023 Toyota GR Corolla | CC-BY-4.0 | 68,738 | 3,948 | 1.18 MB | 3 | partial | Dense tyres |
| 1970 Pontiac Firebird Trans Am | CC-BY-4.0 | 158,279 | 4,000 | 2.09 MB | 4 | full | Heaviest near model |
| 1982 Mercedes-Benz W201 | CC-BY-4.0 | 97,630 | 4,061 | 4.00 MB | 57 | full | The Wuse II drivable car (far model only) |
| Buick Riviera (1963–65) | **CC-BY-NC-SA-4.0** | 69,543 | 3,996 | 1.34 MB | 5 | partial | Non-commercial licence |

**Problems that justify replacing them:**
- **Licences.** Two models have no licence recorded at all. One is non-commercial (NC-SA). Every CC-BY model needs an attribution in the credits.
- **Fit for Abuja.** Several are foreign classics or sports cars (Firebird, Riviera, Supra, E36 M3, GR Corolla) rather than vehicles common on Abuja roads.
- **Cost.** Near models run 36k–158k triangles. That is too heavy for an integrated GPU with more than one or two cars nearby.
- **Gameplay.** No model has hinged doors or separate wheels in the game copy, and no interior is suitable for a driving camera.

## Import pipeline for replacement vehicles

Do not import anything until the user approves the specific models.

1. **Choose and approve.** Record the source URL, author and licence for each model. Only use licences that allow commercial use: CC0, CC-BY, or a purchased licence whose terms are stored with the asset. No NC or ND licences. Prefer vehicles typical of Abuja roads, for example Toyota Corolla and Camry saloons, Hiace and Sienna minibuses, Lexus and Toyota SUVs, keke (tricycle) and okada (motorcycle) when supported. Add each to `docs/asset-register.md` before processing.
2. **Place the source** in `assets/source/vehicles/<id>.glb`, untouched.
3. **Add an entry** to `VEHICLES` in `tools/asset-pipeline/optimize-vehicles.mjs`: `id`, `name`, `src`, `front` (the source's forward axis), real `length` in metres (used to scale the model), and the `nearTris` / `farTris` targets. Licence, author and URL go into the manifest and the asset register.
4. **Run the pipeline:**
   ```
   node tools/asset-pipeline/inspect-vehicles.mjs     # report: scale, axes, parts, materials
   node tools/asset-pipeline/optimize-vehicles.mjs    # normalise and write near + far GLBs and the manifest
   ```
   Normalisation puts the model in metres, nose toward +Z, up +Y, centred on X/Z, with tyres on y = 0. The near copy keeps the interior; the far copy is exterior-only, one material.
5. **Budgets** (integrated-GPU target):
   - near ≤ 40k triangles, ≤ 8 textures, ≤ 1.5 MB;
   - far ≤ 4k triangles, one material;
   - for driving, separate wheel objects and doors are preferred.
6. **Type the model:** add the id to `VehicleTypeId` and `VEHICLE_TYPES` in `vehicleRegistry.ts`, with its `parts` description and seat/door access points (`VEHICLE_INTERACTION` in `gameplay/vehicleOccupancy.ts`).
7. **Check it in the dev preview:** `?vehiclePreview`. Check scale against the 1.8 m character, orientation, materials and the far LOD switch.
8. **Place the vehicles:**
   - Abuja Estate: `VEHICLE_PLACEMENTS` in `world/vehicles/vehiclePlacements.ts`.
   - Wuse II drivable cars: `carPlacements()` in `world/wuse2/Wuse2World.tsx`, which uses the road-graph lane spawns.
   - Wuse II parked cars: the district plan's `vehicles` (`geo/commercial.ts` `VEHICLES` sizes). Rebuild the plan with `tools/geo/build-district-plan.ts`; the geo tests check it is current.
9. **Turn the switch on** (`VEHICLE_MODELS_ACTIVE = true`).
10. **Run the checks:**
    - `npm run test:geo` (the `connected-abuja` test asserts the switch is off; update it in the same change);
    - the `03-vehicle` game test;
    - `tests/perf/wuse2-play.spec.ts`, restoring its car section from git history: enter, drive ≥ 8 m, brake, exit;
    - a frame-time comparison against `docs/abuja/performance.md`.
11. **Credits:** add an attribution for every CC-BY model.

## Integration adapter (2026-10-26)

New models are registered through `apps/client/src/world/vehicles/vehicleAdapter.ts` (`vehicleModels.register(spec)`). Only registered models count as installed, so the old models in `vehicleRegistry.ts` are never used again, even if `VEHICLE_MODELS_ACTIVE` were turned on.

A spec gives:
- files (near, far);
- licence id, author and source: CC0, CC-BY, or `commercial:<ref>`; NC and ND licences are refused;
- size and wheelbase;
- seats and door access points (model-local);
- camera height and distance;
- roles (`owned`, `taxi`).

`validateVehicleSpec` refuses incomplete specs (`tests/geo/vehicle-adapter.test.ts`).

Once a model is registered, the existing systems use it:

| System | Uses |
|---|---|
| Ownership (`gameplay/vehicleOwnership.ts`) | `modelReady(typeId)` = registered; My Car becomes available for an owned, parked, idle car of that model in the current area |
| Driving (`gameplay/vehicleDriving.ts`, `carPhysics.ts`) | size and wheelbase → the car spec; seats and access points → enter and exit |
| Auto drive (`gameplay/autoDrive.ts`) | the same car spec; routes from `world/link/abujaNetwork.ts` (both areas, across the Estate Link) |
| Taxi (`gameplay/localTransport.ts`) | a model with the `taxi` role lets a `taxiVehicle.provider` drive the ride; the trip and payment logic is unchanged |

## Status (2026-10-26, later): the approved collection is in

The six approved cars are registered through this adapter. See [vehicle-collection.md](vehicle-collection.md) for the readiness report.
- **Pipeline:** `tools/asset-pipeline/build-fleet.mjs` (with `fleet-config.mjs`, `vehicle-detect.mjs` and the shared `vehicle-lib.mjs`) builds near, mid and far models with separate wheel and steering-wheel nodes, plus `world/vehicles/fleetManifest.json`.
- **Registration:** `world/vehicles/fleet.ts` registers each car only if its spec passes `validateVehicleSpec`. The spec now also requires four measured wheels, a driving setup, a collision box, the capacity, exits and the seated eye.
- **Rendering:** cars of the collection are drawn by `world/vehicles/FleetVehicles.tsx` / `FleetCar.tsx` in both areas.
- **Driving and the taxi:** handled by `gameplay/vehicleDriving.ts` (one simulation per car), `vehicleCarry.ts` (across the Estate Link) and `taxiDriver.ts` (the visible taxi).
- **Tested in play** by `tests/perf/wuse2-play.spec.ts` (desktop, phone portrait, phone landscape): manual and auto drive, getting in and out, the dealership, save and continue, and the visible taxi. Headless runs also covered driving and taxi rides across the Estate Link.

To add another approved car: add it to `fleet-config.mjs` (file, SHA-256, nose direction, real length, budgets) and to `GAME` in `fleetSpecs.ts` (class, doors, seats, roles, handling) with a price in `vehicleEconomy.ts`. Then run `node tools/asset-pipeline/build-fleet.mjs <id>` and check it in `?fleetPreview` against the source (`&src=`).
