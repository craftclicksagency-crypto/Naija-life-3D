# Vehicles: supplied models in the street

Every vehicle in the active street (`StreetLifeScene`) now uses one of the nine supplied
GLB models. The old procedural cars (`buildVehicle`/`placeVehicle` and the `car*`
materials) have been removed from the active scene.

The inactive legacy scenes still contain their own procedural cars, but neither is imported
by any running screen:
- `WuseStreetScene` / `StreetProps`
- `DevelopmentTestScene`

## Overview captures

All in `docs/reference/vehicles/`:
- `near_models_front.jpg`, `near_models_rear.jpg`: the nine near models in `?vehiclePreview`,
  with a 1.8 m post for scale.
- `street_overview_parking.jpg`, `street_overview_road.jpg`: the street with far models.
- `near_cars_by_aisle.jpg`: near models seen from the s = 24 aisle.

## Files

| Part | Location |
|---|---|
| Source models (unchanged, kept out of git and out of `public/`) | `assets/source/vehicles/` (ignored by git; copies of the supplied files on `E:\`) |
| Pipeline | `tools/asset-pipeline/optimize-vehicles.mjs` (inspection: `inspect-vehicles.mjs`, `vehicle-parts.mjs`) |
| Game copies | `apps/client/public/models/vehicles/<id>.glb` (near) and `<id>_far.glb` (far) |
| Manifest (generated) | `apps/client/src/world/vehicles/vehicleManifest.json` |
| Typed registry | `apps/client/src/world/vehicles/vehicleRegistry.ts` |
| Placements and colliders | `apps/client/src/world/vehicles/vehiclePlacements.ts` |
| Renderer | `apps/client/src/world/vehicles/VehicleFleet.tsx` |
| Dev preview | `?vehiclePreview` (near) / `?vehiclePreview&lod=far` (dev builds only) |

To rebuild the game copies:

```
node tools/asset-pipeline/optimize-vehicles.mjs [id …]
```

## Normalisation

Every game copy is normalised the same way:
- in metres, scaled to the real car's length;
- nose toward +Z and up +Y;
- centred on X and Z, with the tyres on y = 0.

Transforms are baked into the vertices, so there are no runtime transforms. Each car's facing,
scale and ground contact was checked visually in `?vehiclePreview`, from the front, side and
rear, next to a 1.8 m post.

## Detail levels and loading

| Level | Contents | Draw calls | When |
|---|---|---|---|
| Far | Exterior only, about 4k triangles (BMW 15k, Century 7k), one vertex-coloured material | **1 per type**: all cars of a type are one InstancedMesh | Loaded progressively after entering the world (420 KB for all nine). Shown up to the draw distance. |
| Near | Full model: interior, original materials, textures ≤ 1024 px WebP | 10–56 per car | Loaded only when the player is within the near radius (plus 3 m preload). Released 20 s after it's no longer needed. |

| Preset | Near radius | Draw distance | Shadows |
|---|---|---|---|
| Low | 6 m | 90 m | none |
| Medium | 9 m | 130 m | far cars only |
| High | 18 m | 180 m | far and near |

Nothing vehicle-related blocks the Enter World screen.

How the models were reduced:
- **Painted body panels:** simplified gently, with their normals rebuilt from the simplified
  surface. Without that, glossy paint looks crumpled.
- **Everything else** (tyres, rims, chrome, interior): simplified with panel borders locked.
- **Far models:** use one colour per part, taken from the texture sampled at that part's
  vertices, so atlas textures give the right colour.

## Models

Columns: source size, triangles (source → near → far), near file size, near draw calls, far
file size, and size (L × W × H, m).

| Id | Source | Triangles | Near | Near calls | Far | Size |
|---|---|---|---|---|---|---|
| `toyota_corolla_e100` | 0.37 MB | 3,658 → 3,658 → 2,577 | 0.05 MB | 13 | 26 KB | 4.27 × 1.87 × 1.38 |
| `toyota_hiace` | 1.23 MB | 9,383 → 9,383 → 2,891 | 0.23 MB | 10 | 28 KB | 4.70 × 2.19 × 1.94 |
| `bmw_e36_m3` | 5.14 MB | 67,320 → 35,464 → 14,846 | 0.89 MB | 14 | 105 KB | 4.43 × 1.80 × 1.30 |
| `toyota_supra_a70` | 5.22 MB | 78,879 → 49,897 → 3,676 | 1.39 MB | 15 | 35 KB | 4.62 × 1.80 × 1.32 |
| `toyota_century_g50` | 10.13 MB | 204,388 → 126,562 → 6,940 | 1.46 MB | 26 | 62 KB | 5.27 × 2.17 × 1.42 |
| `toyota_gr_corolla` | 20.14 MB | 482,036 → 68,738 → 3,948 | 1.18 MB | 24 | 39 KB | 4.41 × 2.07 × 1.49 |
| `pontiac_firebird_1970` | 19.97 MB | 518,337 → 158,279 → 4,000 | 2.09 MB | 17 | 53 KB | 4.86 × 1.85 × 1.28 |
| `mercedes_w201` | 26.26 MB | 185,750 → 97,630 → 4,061 | 4.00 MB | 56 | 40 KB | 4.41 × 1.80 × 1.31 |
| `buick_riviera_1963` | 35.00 MB | 286,089 → 69,543 → 3,996 | 1.34 MB | 16 | 41 KB | 5.30 × 1.93 × 1.25 |

In total, 123 MB of sources became 13 MB of game files.

Material changes made by the pipeline:
- **Spec/gloss to metal/rough:** the Century's specular-glossiness materials were converted,
  because three.js no longer renders that extension.
- **Transmission glass to blended glass:** done for the GR Corolla and the Buick. Transmission
  costs an extra full render pass, which is too expensive on mobile.
- **Edge outlines dropped:** the Century's 11 line/point primitives (SketchUp edge outlines)
  were removed.
- **Ground plane removed:** the BMW's 54 m backdrop plane was taken out.
- **Wagon variant unused:** the Corolla source also contains a wagon; only the sedan is used.
- **Hiace:** its skinning (an armature, no animation) was removed, and the model was scaled to
  the real H200 length.

Colours are authored. The Buick's "metallic brown" paint is stored as grey in the file, and is
kept as grey.

## What the models contain

No file has animation clips. Doors are not separate objects in any model. Wheels are separate
objects in the Corolla, Hiace, GR Corolla and Buick sources; in the game copies they are merged
by material, so no wheel can be animated yet.

| Model | Interior | Seats | Steering wheel | Separate wheels (source) | Separate doors |
|---|---|---|---|---|---|
| Corolla | none | no | no | yes | no |
| Hiace | partial | yes | yes | yes | no |
| BMW E36 M3 | partial | yes | yes | no | no |
| Supra A70 | partial (gauges) | yes | yes | no | no |
| Century | full (wood, navigation screen) | yes | yes | no | no |
| GR Corolla | partial | yes | yes | yes | no |
| Firebird | full | yes | yes | no | no |
| Mercedes W201 | **full** (leather, carpet, headliner, gauges, pedals, belts) | yes | yes | no | no |
| Buick Riviera | partial | yes | yes | yes | no |

**Enter/exit test vehicle: `mercedes_w201`** (`ENTRY_TEST_VEHICLE` in the registry). It has the
most complete cabin and seats, real metre scale and a four-door saloon layout. Doors are part of
the body mesh, so a door-opening animation would need the doors separated in a modelling tool
first. No vehicle entry/exit logic existed before, and driving is not enabled.

## Placement and collision

- **27 vehicles:** 19 parked on the apron in front of the arcade and 8 on the road. Every type
  appears at least twice.
- **Parked cars** are packed by their real widths with a 0.7 m gap. Most park nose-in, some
  reversed in. The aisles at s = 24 (the path to Iya Bisi's Kitchen) and s = 47 stay clear.
- **Road cars** keep the original lane positions and directions.
- **Colliders** are each model's measured footprint, so the minimap footprints match too. The
  left side (Mama Chidi's shop and the starter home) has no cars.

## Measured (desktop Chromium, manually advanced frames: not FPS)

These figures come from manually advanced frames because the browser pane was not compositing.
Times are the per-frame CPU cost of `advance()` and are not frame rates. Mobile and physical-phone
performance is not measured.

- **At spawn (Medium preset):**
  - the cars add 9 draw calls and about 136k triangles (all far);
  - the whole scene is 81 calls and 318k triangles, with a median frame cost of 4.2 ms;
  - no near model is loaded.
- **In the s = 24 parking aisle (Medium), with 2 near cars in range (Mercedes, 56 parts;
  Firebird, 158k triangles):**
  - the cars add 95 draw calls and 386k triangles, all in the main render pass;
  - the whole scene is 160 calls and 568k triangles, with a median frame cost of 8.8 ms
    (4.5 ms without cars).
  - Turning off near-car shadows on Medium did not change these counters; the shadow map does
    not appear to re-render every frame here.
  - The Mercedes and the Firebird are the heaviest near models. If phones struggle, cut the
    Mercedes' 56 material parts and lower the Firebird's near budget first.
- **Enter World:** not delayed by vehicles. All far models together are 420 KB.

## Entering and leaving a vehicle (no driving)

Code: `apps/client/src/gameplay/vehicleOccupancy.ts` (config, rules, safe exit) and
`gameplay/interactions.ts` (prompts). `LocalPlayer`, `ThirdPersonCamera`, `MobileControls` and
`VehicleFleet` read the occupancy store.

### Configuration

- **Per vehicle type** (`VEHICLE_INTERACTION`): seats, access points and ordered exit candidates,
  all in the model's local frame. Only `mercedes_w201` is configured. Its driver's side is +X
  (left-hand drive, checked in `?vehiclePreview`: the instrument cluster is on the +X seat).
- **Per vehicle instance** (`ENTERABLE_VEHICLES`): stable placement ids. Only `p11` is enabled:
  the Mercedes beside the s = 24 aisle, in front of Iya Bisi's Kitchen. Other cars don't
  advertise entry, and the store refuses them (`not_enterable`).

### Getting in

- **Prompt:** "Enter car" appears within 1.1 m of the driver's door, with the E key or the touch
  dock button (52 px tall).
- **On entry:**
  - held walking input is cleared, and the player state becomes "in vehicle";
  - the character is hidden and no physics runs, so the car's collider can't push the player out.
    The hidden player is parked at the driver's seat, so the minimap and detail loading follow
    the car;
  - the camera switches to an exterior orbit around the car (starts behind it at 6.5 m; zoom
    4.5–10 m);
  - the joystick and walking buttons hide, the camera drag zone stays, and "Exit car" shows;
  - the car stays stationary and is pinned to its near model.

### Getting out

Exit candidates are tried in this order:
1. the driver's door, then the driver's side rear;
2. the passenger door, then the passenger side rear;
3. behind the car, then in front of it.

A spot is accepted only if:
- it is inside the playable bounds;
- its ground is within 0.35 m of the car's level;
- no collider overlaps it (`physicsWorld.isSpaceFree`, radius 0.40 m);
- nothing solid lies between the seat and the spot (camera raycast).

If no spot passes, the player stays inside with the message "There's no safe space to get out
here." Using a fallback says so ("Driver's side blocked: you got out on the passenger side.").
On exit, the character, walking controls and walking camera distance come back.

### Conflicting states

- A 600 ms transition lock, plus the prompt's 250 ms guard, makes repeated presses or taps do
  nothing extra.
- Open menus hide the prompts and clear held inputs.
- Reset spawn, Leave World and Enter World all clear occupancy.

### Visual limitation

The character has no sitting animation and the models have no separate doors. So the
character is **hidden while inside**: no door animation, no standing figure in the cabin and
no deformation. Driving, wheel rotation and door animation are a later stage. Doors would first
have to be separated from the body mesh.

![In-car camera](reference/vehicles/in_car_camera.jpg)
