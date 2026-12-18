# F08.2-A — Vehicle optimisation pilot (17 Dec 2026)

Pilot vehicles: Security Interceptor (`police_two`), Abuja City Bus (`bus_city`), Circuit Sport Bike (`bike_sport`).
At that time the rest of the fleet still used the previous near/far models; batches B.1 and B.2 are below.

## F08.2-B.2 fleet optimisation, batch two (18 Dec 2026)

Three more vehicles: Police Response (`police_one`, licence verified), Crimson GT (`sport_gt`, verified) and City Hatch
(`city_car`, licence **unresolved**: the body shape; chosen because it was the last unoptimised type in ambient city
traffic). The rigging session confirmed the three rigs as final. Backup: `.local/backups/F08.2B2-2026-12-18/` (63 files,
`SHA256SUMS`). Evidence: `docs/assets/f08-2b2/` and `.local/evidence/f082b2/` (not in Git). Source, near and far files,
ids, sizes, wheel pivots, seats, anchors, collision and physics are unchanged. With this batch nine of the fifteen city
vehicles have four levels; `star_limo`, `sport_porsche`, `car_two`, `patrol`, `puch` and `car_d` do not.

### Original against optimised, B.2 (docs/assets/f08-2b2/audit.json, shape.json)

| Vehicle | Level | Triangles | Draw calls | File MB | GPU est. MB | Shape error p99 mm |
|---|---|---|---|---|---|---|
| police_one | near (before) | 107,470 | 5 | 3.06 | 69.8 | – |
| | far (before) | 54,430 | 5 | 1.08 | 18.0 | 24.9 |
| | lod0 | 35,944 | 5 | 2.02 | 34.9 | 7.2 |
| | lod1 | 16,054 | 5 | 0.80 | 9.0 | 17.3 |
| | lod2 | 7,254 | 1 | 0.26 | 2.0 | 88.8 |
| | lod3 | 1,500 | 1 | 0.05 | 0.16 | 96.6 |
| sport_gt | near (before) | 102,980 | 5 | 3.15 | 69.2 | – |
| | far (before) | 34,670 | 5 | 0.97 | 17.6 | 9.9 |
| | lod0 | 35,971 | 5 | 1.78 | 34.6 | 2.3 |
| | lod1 | 13,983 | 5 | 0.74 | 8.8 | 18.6 |
| | lod2 | 5,500 | 1 | 0.16 | 1.9 | 105.7 |
| | lod3 | 1,500 | 1 | 0.05 | 0.15 | 106.2 |
| city_car | near (before) | 93,770 | 5 | 3.20 | 69.0 | – |
| | far (before) | 33,844 | 5 | 1.09 | 17.6 | 8.1 |
| | lod0 | 35,883 | 5 | 2.02 | 34.8 | 2.8 |
| | lod1 | 13,971 | 5 | 0.79 | 8.9 | 11.0 |
| | lod2 | 5,500 | 1 | 0.13 | 1.9 | 59.1 |
| | lod3 | 1,500 | 1 | 0.05 | 0.15 | 58.3 |

All twelve levels are inside the approved ranges; extents moved 0 m.

### Defects found and fixed in this batch

- **Crushed LOD 2 (City Hatch).** Inside its triangle budget, but with a shape error of 180 mm against 58 mm for the simpler
  LOD 3. It now uses the voxel shell from LOD 2 (59 mm). A permanent test fails when LOD 2 is more than twice as far
  from the original as LOD 3; it was checked against the crushed file.
- **LOD 2 over budget (Crimson GT, 8,634 triangles).** Voxel shell from LOD 2, now 5,500.

### Visual comparison, B.2

Sheets in `docs/assets/f08-2b2/`: `<id>-desktop.png` (seven views), `<id>-portrait.png`, `<id>-640x360.png`,
`<id>-812x375.png`; columns near, far, LOD 0–3. Mean RGB difference to near, desktop side view, far / LOD 0 / 1 / 2 / 3:
Police Response 1.43 / 0.95 / 1.41 / 2.47 / 2.81; Crimson GT 1.14 / 0.77 / 1.30 / 1.99 / 2.14; City Hatch 0.77 / 0.52 / 0.88 /
1.49 / 1.64 (all views in `imgdiff.txt`). LOD 0 is closer to the original than the old `far` model in every desktop view.

### Benchmark, B.2, each vehicle alone

Full tables and the disturbed set: `docs/assets/f08-2b2/benchmark.md`. Same conditions as B.1: dev server, desktop GPU, phone
sizes are viewports, **not Android hardware**. One of nine sets was disturbed by another session and repeated.

| Vehicle, N = 20 | Viewport | FPS old → new | p50 ms | p95 ms | p99 ms | First view ms | Triangles | Draw calls | GPU est. MB |
|---|---|---|---|---|---|---|---|---|---|
| police_one | desktop-1600x720 | 51.3 → 66.3 | 20.1 → 15.2 | 25.1 → 21.6 | 27.9 → 25.9 | 459 → 459 | 1027008 → 174676 | 86 → 39 | 88 → 47 |
| police_one | portrait-390x844 | 61.8 → 103.9 | 16.5 → 9.4 | 19.9 → 14.1 | 21.4 → 16.0 | 385 → 397 | 1003189 → 190463 | 83 → 40 | 88 → 47 |
| police_one | landscape-812x375 | 67.4 → 129.1 | 15.1 → 7.3 | 18.9 → 11.8 | 20.9 → 15.1 | 383 → 376 | 1023560 → 102636 | 85 → 28 | 88 → 47 |
| sport_gt | desktop-1600x720 | 65.5 → 85.3 | 15.1 → 11.3 | 19.8 → 16.7 | 21.4 → 19.9 | 441 → 417 | 728369 → 126702 | 87 → 34 | 87 → 46 |
| sport_gt | portrait-390x844 | 81.7 → 118.1 | 12.5 → 8.1 | 15.7 → 11.4 | 17.5 → 14.2 | 488 → 465 | 681664 → 132754 | 83 → 36 | 87 → 46 |
| sport_gt | landscape-812x375 | 80.2 → 156.8 | 12.3 → 6.0 | 16.4 → 9.5 | 18.8 → 11.8 | 433 → 463 | 725815 → 72777 | 86 → 26 | 87 → 46 |
| city_car | desktop-1600x720 | 61.2 → 87.3 | 15.9 → 11.2 | 20.9 → 15.8 | 22.6 → 18.9 | 437 → 432 | 696051 → 123726 | 87 → 34 | 87 → 46 |
| city_car | portrait-390x844 | 62.8 → 93.7 | 16.2 → 10.3 | 19.1 → 14.9 | 22.2 → 19.9 | 436 → 474 | 655135 → 127784 | 83 → 35 | 87 → 46 |
| city_car | landscape-812x375 | 85.2 → 161.2 | 11.8 → 5.8 | 15.3 → 9.7 | 17.3 → 12.8 | 380 → 374 | 690725 → 67975 | 86 → 25 | 87 → 46 |

- Mean frame rate is higher with the new levels in all 18 cases used (5 and 20 vehicles). Triangles fall 4.5 to 10 times,
  draw calls 1.8 to 3.4 times, estimated GPU memory from 87–88 to 37–47 MB, model downloads per run by 15% (Police
  Response), 24% (Crimson GT) and 21% (City Hatch).
- **Weakest case:** five Crimson GTs on desktop, 90.9 → 97.1 FPS with p99 unchanged (16.1 → 16.2 ms). Five Police Response
  on desktop gained nothing in one of the two runs (75.3 → 74.3 FPS).
- Time to first view does not really change (0.37–0.49 s either way; up to 38 ms slower in some cases). Files come from
  this computer, so network delay is not measured.

### Spawn pop-in and switching, B.2

In the game, 150 s per recording, every frame recorded, old path against new path:

| Police Response, spawn → first visible | 1600×720 | 390×844 | 812×375 | 640×360 |
|---|---|---|---|---|
| old near/far path | 655 ms | 628 ms | 617 ms | 652 ms |
| four levels | 0 ms | 0 ms | 0 ms | 0 ms |

One spawn per recording. The City Hatch was already on the road when each recording began and the Crimson GT did not
appear, so **their in-game spawn delay was not measured**. In the new-path recordings Police Response and City Hatch used
all four levels, with 0 blank frames, 0 frames two levels off, at least 2.6 s between switches and 0 page errors.
Unoptimised cars in the same recordings still appear 293–688 ms late.

For all three, `lodload.spec.ts` holds every model file back by 1.5 s while the camera forces switches: 6 of 6 pass, 20
vehicles each, 549 level switches, 0 blank frames (1600×720 and 390×844).

### Remaining defects and limits (B.2)

- No Android hardware test. KTX2 stays experimental.
- Police Response LOD 2 has an angular front wheel, a rough grille and broken aerials; the Crimson GT's wing is thicker at
  LOD 2–3. Both levels are shown only when the vehicle is small on screen.
- Level switches are instant; windows are dark glass at the shell levels.
- Six city vehicles, and the other cars on the two-level path, still pop in. Old `far` files still ship.
- City Hatch stays out of release until its body-shape question is cleared.

## F08.2-B.1 fleet optimisation, batch one (18 Dec 2026)

Three more vehicles: Onyx Touring (`car_4k`), Midnight Rider (`bike_city`), Sahel Trekker (`city_jeep`). Selection
agreed with the VR02 rigging session; all three are ambient traffic types, so their spawn delay can be measured in play.
Backup before the work: `.local/backups/F08.2B1-2026-12-18/` (27 files, `SHA256SUMS`). Evidence:
`docs/assets/f08-2b1/` and `.local/evidence/f082b1/` (not in Git). Source, near and far files are byte-identical to the
backup; ids, sizes, seats, anchors, collision and physics are unchanged.

### Original against optimised (docs/assets/f08-2b1/audit.json)

GPU = buffers + textures as RGBA8 with mips: an estimate from the file, not a driver measurement.

| Vehicle | Level | Triangles | Draw calls | File MB | GPU est. MB | Shape error p99 mm |
|---|---|---|---|---|---|---|
| car_4k | near (before) | 102,996 | 5 | 2.49 | 69.0 | – |
| | far (before) | 27,805 | 5 | 0.72 | 17.4 | 3.2 |
| | lod0 | 35,995 | 5 | 1.45 | 34.6 | 2.2 |
| | lod1 | 15,940 | 5 | 0.61 | 8.8 | 20.0 |
| | lod2 | 5,500 | 1 | 0.15 | 1.9 | 60.7 |
| | lod3 | 1,500 | 1 | 0.05 | 0.15 | 56.6 |
| bike_city | near (before) | 125,994 | 4 | 3.68 | 70.3 | – |
| | far (before) | 42,649 | 4 | 1.15 | 17.8 | 11.0 |
| | lod0 | 27,967 | 4 | 1.72 | 34.5 | 2.6 |
| | lod1 | 9,992 | 4 | 0.73 | 8.8 | 11.5 |
| | lod2 | 4,632 | 1 | 0.23 | 1.9 | 55.3 |
| | lod3 | 898 | 1 | 0.04 | 0.14 | 31.0 |
| city_jeep | near (before) | 141,982 | 5 | 4.48 | 70.9 | – |
| | far (before) | 48,344 | 5 | 1.36 | 18.0 | 21.1 |
| | lod0 | 35,895 | 5 | 2.35 | 34.9 | 12.9 |
| | lod1 | 17,671 | 5 | 1.00 | 9.1 | 27.6 |
| | lod2 | 5,500 | 1 | 0.22 | 1.9 | 92.4 |
| | lod3 | 1,498 | 1 | 0.05 | 0.16 | 98.5 |

All twelve levels are inside the requested ranges; extents moved 0 m. Shape error = 99th percentile of the distance from
the original's outer surface to the level (`tools/asset-pipeline/check-lod-shape.mjs`). Level 0 carries about twice the
GPU memory of the old `far` model, and on the Touring more triangles; it is shown only close up, where the old path drew
`near`.

### Two defects the tests did not catch

- **Crushed LOD 1 (Touring body, Trekker wheels).** All 47 tests passed, but the renders scored worse at LOD 1 than at
  LOD 2, and looking confirmed it. Below a certain triangle count meshoptimizer's permissive mode makes destructive
  collapses (shape error 437 mm and 77 mm). The builder now detects the jump in reported error and stops before it;
  the shape errors became 20 mm and 28 mm. The A.1 pilots build byte-identical with the guard. A permanent test now limits LOD 0 to
  20 mm and LOD 1 to 35 mm for all six optimised vehicles.
- **LOD 2 over budget** (Touring 13,839, Trekker 8,807 triangles in the first build): both now use the voxel shell from
  LOD 2, as the bus does.

### Visual comparison

`docs/assets/f08-2b1/<id>-desktop.png`, `<id>-640x360.png`, `<id>-portrait.png` (columns near, far, LOD 0–3). Mean RGB
difference to the near model, desktop side view, far / LOD 0 / 1 / 2 / 3: Touring 1.31 / 0.94 / 1.49 / 2.07 / 2.69;
bike 0.25 / 0.18 / 0.28 / 0.53 / 0.63; Trekker 1.86 / 1.23 / 1.83 / 2.94 / 3.46 (all views in `imgdiff.txt`). LOD 0 is closer
to the original than the old `far` model in every view.

### Benchmark, each vehicle alone

Full tables, both sets: `docs/assets/f08-2b1/benchmark.md`. Dev server, desktop GPU (ANGLE D3D11), vsync off; phone
sizes are viewports on this computer, **not Android hardware**. Six vehicle and viewport sets were disturbed by disk activity
(other sessions, and one repository check by this one) and repeated; the contaminated set is kept, labelled and not used below.

| Vehicle, N = 20 | Viewport | FPS old → new | p50 ms | p95 ms | p99 ms | First view ms | Triangles | Draw calls | GPU est. MB |
|---|---|---|---|---|---|---|---|---|---|
| car_4k | desktop-1600x720 | 56.8 → 73.7 | 17.0 → 13.4 | 25.9 → 17.8 | 34.3 → 21.1 | 587 → 523 | 631898 → 144882 | 86 → 37 | 87 → 46 |
| car_4k | portrait-390x844 | 84.0 → 95.3 | 11.5 → 9.8 | 19.9 → 16.9 | 24.7 → 22.1 | 476 → 491 | 594352 → 156788 | 83 → 37 | 87 → 46 |
| car_4k | landscape-812x375 | 87.5 → 131.2 | 11.2 → 7.3 | 15.6 → 11.3 | 18.8 → 14.2 | 489 → 481 | 631700 → 81760 | 86 → 27 | 87 → 46 |
| bike_city | desktop-1600x720 | 64.3 → 85.8 | 15.0 → 10.9 | 22.3 → 17.8 | 28.4 → 22.7 | 918 → 484 | 882304 → 51049 | 69 → 24 | 89 → 46 |
| bike_city | portrait-390x844 | 76.1 → 171.3 | 13.1 → 5.4 | 16.6 → 9.2 | 19.5 → 11.4 | 400 → 400 | 835860 → 47885 | 67 → 23 | 89 → 46 |
| bike_city | landscape-812x375 | 70.0 → 139.8 | 13.6 → 6.5 | 21.2 → 12.9 | 26.8 → 17.1 | 555 → 460 | 889828 → 32953 | 70 → 21 | 89 → 28 |
| city_jeep | desktop-1600x720 | 49.3 → 60.0 | 19.6 → 16.0 | 29.8 → 23.5 | 41.9 → 32.4 | 857 → 506 | 1014838 → 159035 | 85 → 38 | 90 → 47 |
| city_jeep | portrait-390x844 | 52.7 → 97.3 | 19.2 → 10.2 | 23.6 → 14.9 | 26.0 → 17.8 | 436 → 429 | 990766 → 179562 | 83 → 40 | 90 → 47 |
| city_jeep | landscape-812x375 | 58.5 → 137.9 | 17.4 → 6.8 | 21.5 → 11.4 | 23.9 → 13.6 | 400 → 394 | 1018159 → 89223 | 86 → 28 | 90 → 47 |

- The new levels give a higher mean frame rate in all 18 cases used. Triangles fall 3.7 to 27 times, draw calls 1.7
  to 3.3 times, estimated GPU memory from 87–90 MB to 22–47 MB, model downloads by 22% (Touring), 38% (bike), 34% (Trekker).
- **Weakest case:** five Tourings on desktop: 77.8 → 81.2 FPS, but p95 16.9 → 17.9 ms, p99 20.0 → 22.6 ms and first view
  543 → 593 ms. That is no measurable gain.
- **Absolute frame rates are not stable on this computer.** The clean repeats are often slower than the contaminated
  runs (Touring, 812×375, N = 5, old models: 128 against 181 FPS), so something other than the disclosed activity also
  varies. Only old against new within one run is comparable. No CPU reading was taken before the repeats.
- First view is nearly unchanged for the Touring (about 0.4–0.6 s); the files come from this computer, so real network
  delay is not measured.

### Spawn pop-in

In the game, 150 s per recording, old path against new path, every frame recorded (`lodgame.spec.ts`):

| Trekker, spawn → first visible | 1600×720 | 390×844 | 812×375 | 640×360 |
|---|---|---|---|---|
| old near/far path | 611 ms | 309 ms | 309 ms | 655 ms |
| four levels | 0 ms | 0 ms | 0 ms | 0 ms |

Cause: on the old path a new car shows nothing until its own far model has loaded; on the new path the small LOD 3 files
of all optimised vehicles are loaded in advance. Unoptimised cars in the same recordings still appear 305–703 ms late.
One spawn per recording. **The Touring and the Midnight Rider did not spawn in any recording**, so their in-game delay was
not measured; they use the same code.

For all three, `lodload.spec.ts` holds every model file back by 1.5 s while the camera forces switches: 6 of 6 pass, 20
vehicles each, 640 level switches, 0 frames in which a vehicle already seen was blank (1600×720 and 640×360).
In the game the Trekker had 0 blank frames, 0 frames two levels off, and at least 3.3 s between switches.

### Remaining defects and limits (B.1)

- No Android hardware test. KTX2 stays experimental; WebP ships.
- Level switches are instant (no cross-fade). Windows become dark glass from LOD 2 on the cars; the Trekker's LOD 3 is soft.
- LOD 2–3 have no automatic shape limit, only the visual check.
- Nine of the fifteen city vehicles, and the other cars on the two-level path, still pop in.
- The old `far` files of the six optimised vehicles still ship for `?fleetLods=off`.
- Release filtering of the Estate bus, dealership and parked cars is still documented only.

## F08.2-A.1 corrections (18 Dec 2026)

Same three vehicles; nothing else in the fleet touched. Backup of every affected file before the work:
`.local/backups/F08.2A1-2026-12-18/` (37 files, `SHA256SUMS` verified). Evidence: `.local/evidence/f082a1/` (renders,
frame logs, timings, encode results; not in Git). **Evidence lost:** the whole `test-results/` folder was emptied at
01:14 on 18 Dec (cause not found), taking the F08.1 and F08.2-A screenshots and probe scripts listed under "Visual
comparison" below; those paths no longer exist. The harness was rebuilt in `tools/vehicle-lods/` (Playwright config with
its own output folder outside `test-results/`; `lodcmp`, `bench`, `lodgame`, `ktxtime` specs; `imgdiff.cjs`,
`lodframes.cjs`, `sheet.cjs`).

### Texture and geometry quality (build-vehicle-lods.mjs, lod-rebake.mjs)

- **Normal maps restored on LOD 0 and 1.** The detailed model's surface normal (its own normal map applied) is baked
  into the frame three.js derives on the simplified mesh (no stored tangents), half the base-colour size, WebP q92.
  Police LOD 0 side view, mean RGB difference to the near model: no normal map 1.05, lossless 0.75, q92 0.83 (q92 kept:
  467 KB against 1,583 KB lossless). LOD 2 and 3 have none (below a pixel at their distances).
- **Bus lamps and small detail.** The blur came from one sample per texel and one texel density for the whole vehicle
  (measured source density: police 87–181 texels/m p10–p90, bus 54–109, bike 263–537; the old re-bake used 133, 84 and
  400 everywhere). Now 2×2 samples per texel, and charts get space in proportion to the source density under them
  (lamps, badges, lettering up to 2×; hidden insides 0.5×). A trial that kept the original UV seams at LOD 0 restored the
  lamps but tore the geometry (front-corner dents, wheel arches) and was rejected.
- **Bus windows (LOD 2–3) and bike LOD 3.** On voxel-shell levels a bake ray that passes through the shell into the
  open cabin now records dark glass instead of the nearest interior surface, so the blotched windows are clean glass.
  The bike's LOD 3 was a broken skeleton at ~900 triangles; it is now a 1.5 cm voxel shell (solid bike).
- Mean RGB difference to the near model, desktop 1600×720, before → after: police LOD 0 front 1.32 → 1.03, rear
  1.23 → 0.98, three-quarter 0.87 → 0.69, wheel 4.93 → 3.78; LOD 1 front 1.61 → 1.44, wheel 8.04 → 6.75; bus LOD 0 side
  4.77 → 4.22, front 3.77 → 3.10, wheel 8.56 → 7.06; bike LOD 0 wheel 2.38 → 1.92. The bus LOD 2–3 front scores worse
  (8.2 → 12.6) because the near model shows the cabin through the window and the glass does not; by eye the glass is
  the cleaner result. Bike LOD 3 shell: worse on body views (side 4.09 vs 1.37, the skeleton let the background match),
  better at the wheel (7.62 vs 14.84).
- Unchanged: triangle budgets, draw calls, extents (0 m), node names (`body`; `wheel_*`/`steer_FL` on near, LOD 0 and
  LOD 1, VR01/VR02 contract checked by `tests/geo/vehicle-rig.test.ts`), origin and frame.

### Level switching (FleetCar.tsx)

- **The "LOD 3 at 8 m" reading is explained.** The old probe sampled once a second and measured the distance to the
  vehicle group, which sits at the origin; it caught a freshly mounted, not-yet-placed mesh. The new probe
  (`tools/vehicle-lods/lodgame.spec.ts`) records every rendered frame: level shown, distance and projected size,
  visible meshes and their positions. Selection uses the live position (`p.world` is updated in place each frame) and
  the screen-size formula is unit-tested.
- **A real defect it found:** when a newly spawned traffic car switched 3 → 2 before its LOD 3 file had loaded, the
  placeholder suspended and the scene-level Suspense hid every vehicle (the bus included) for 0.2–0.4 s (40 frames).
  Fixed: no level is chosen until one has loaded, every placeholder has its own Suspense, all LOD 3 files are preloaded
  on the first optimised vehicle, and the next finer level is prefetched when the vehicle is within 1.6× of its switch
  size. After the fix (desktop and 640×360): 0 blank frames, 0 vehicles hidden by an ancestor, 0 drawn away from their
  position, 0 frames two levels off; shortest gap between switches 4.1 s.
- **Cross-fade not implemented.** It doubles draws during a fade and needs transparent or dithered materials; it could
  not be judged without Android hardware. Stability comes from the 15% band, 0.5 s dwell and the loading fixes.

### KTX2 textures (evaluated, not adopted; tools/asset-pipeline/compare-ktx2.mjs, tools/vehicle-lods/ktxtime.spec.ts)

Encoder `ktx2-encoder` 0.6.0 (MIT, Basis Universal WASM, offline); transcoder three's own
`examples/jsm/libs/basis` served locally (no network). Variants of the LOD 0 files: `ktxu` every texture UASTC + Zstd,
`ktxe` base and metal/rough ETC1S, normal UASTC. Results in `.local/evidence/f082a1/ktx2/`.

| File | WebP MB | ETC1S+UASTC MB | all UASTC MB | GPU textures RGBA8 → compressed (Android) | Load ms WebP / ETC1S / UASTC | Upload ms WebP / KTX2 |
|---|---|---|---|---|---|---|
| police_two_lod0 | 1.81 | 2.68 | 5.00 | 33.6 → 4.9 MB | 1131 / 1172 / 3195 | 99 / 5–7 |
| bus_city_lod0 | 2.09 | 2.75 | 5.78 | 33.6 → 4.9 MB | 2432 / 2238 / – | 101 / 10 |
| bike_sport_lod0 | 2.07 | 2.65 | – | 33.6 → 4.9 MB | – | – |
| police_two_lod1 | 0.69 | 0.94 | 1.68 | 8.4 → 1.2 MB | 737 / 637 / – | 14 / 2 |

Load = fetch + parse (WebP decode or Basis transcode), median of 5, desktop Chrome. On this desktop GPU every texture
transcodes to BC7 (8 bits/texel); the 4-bit ETC1 figure above is what three's KTX2Loader picks on ETC-only Android
GPUs and was not measured on a device. Visual difference to the WebP render: 0.14–0.36 mean RGB (wheel close-up up to
1.36); faint block stepping on a white door edge in ETC1S, none visible in UASTC. Encoding takes 2–5 min per vehicle.
**Decision: keep WebP for now.** KTX2 (ETC1S + UASTC normal) is the measured candidate for the Android build: about
29 MB less GPU memory per nearby vehicle and no main-thread upload stall, at 30–50% more download. Adopt after a test on
an Android device. The dev preview reads `_ktx` trial files (`FleetPreviewScreen.tsx`, DEV only); the game does not.

### Final files (docs/assets/f08-2a/a1/audit-after-a1.json)

| Vehicle | LOD 0 | LOD 1 | LOD 2 | LOD 3 |
|---|---|---|---|---|
| police_two | 35,640 tris, 1.81 MB, GPU ~34.8 MB | 13,934, 0.69 MB, ~8.9 MB | 6,109, 0.21 MB, ~2.0 MB | 1,496, 0.05 MB, ~0.16 MB |
| bus_city | 38,064, 2.09 MB, ~34.9 MB | 14,957, 0.85 MB, ~8.9 MB | 6,000, 0.16 MB, ~1.9 MB | 1,800, 0.07 MB, ~0.49 MB |
| bike_sport | 27,835, 2.07 MB, ~34.6 MB | 9,810, 0.78 MB, ~8.8 MB | 4,259, 0.25 MB, ~1.9 MB | 892, 0.04 MB, ~0.14 MB |

Textures LOD 0 2048 base + 1024 metal/rough + 1024 normal; LOD 1 1024 + 512 + 512; LOD 2–3 as before. The normal maps
cost about 5.6 MB GPU per LOD 0 and 1.4 MB per LOD 1, and the files grew by 0.3–0.5 MB (LOD 0). Draw calls and
extents unchanged. The final police LOD 0 is byte-identical to its trial build (the builder is deterministic).

### Benchmark, F08.2-A.1 (.local/evidence/f082a1/bench-final/, summary.md)

Same scene and method as F08.2-A, now on all four viewports, two runs per case (mean, both runs shown). **Conditions:**
dev server, desktop GPU (ANGLE D3D11), vsync off; the road-network session was finished and stopped, but another
session's video render (ffmpeg and headless Chrome) used about 30% CPU throughout; the three phone sizes are viewports
on the desktop GPU, **not Android hardware**.

| Viewport | N | FPS off → on | p95 ms off → on | Triangles off → on | GPU est. MB off → on |
|---|---|---|---|---|---|
| desktop 1600×720 | 5 | 64.6 → 86.9 | 23.6 → 15.0 | 321,915 → 44,867 | 131 → 48 |
| | 30 | 44.2 → 61.3 | 29.1 → 21.1 | 2,227,471 → 231,043 | 274 → 103 |
| portrait 390×844 | 5 | 112.3 → 157.9 | 12.3 → 8.1 | 317,711 → 45,930 | 131 → 74 |
| | 30 | 41.0 → 80.6 | 30.8 → 16.2 | 2,172,774 → 260,789 | 274 → 103 |
| landscape 812×375 | 5 | 81.8 → 127.5 | 24.4 → 13.9 | 332,951 → 23,301 | 131 → 45 |
| | 30 | 33.1 → 74.8 | 48.8 → 29.3 | 2,242,323 → 143,386 | 274 → 95 |
| landscape 640×360 | 5 | 79.5 → 129.3 | 27.8 → 16.7 | 328,345 → 22,889 | 131 → 45 |
| | 30 | 39.3 → 86.2 | 42.5 → 23.9 | 2,220,906 → 135,863 | 274 → 95 |

N = 10 and 20 in `summary.md`; LODs on is faster in every one of the 32 cases. Compared with F08.2-A (LODs on): GLB bytes
per run 7.57 → 9.08 MB and before the first view 2.4 → 3.9–7.0 MB (normal maps, LOD 3 preload, prefetch of the next
level); estimated GPU memory at N = 30 88 → 95–103 MB. First view still arrives sooner than with LODs off (409–726 ms
against 440–1,275 ms).

### Visual comparison, final files

`docs/assets/f08-2a/a1/`: `<id>-640x360.png` (rows side, front, three-quarter; columns near, LOD 0–3, at the smallest
phone viewport), `<id>-wheel-desktop.png` (wheel close-up, same columns), `ktx2-police-wheel-webp-etc1s-uastc.png`.
All renders, every viewport: `.local/evidence/f082a1/final-cmp/` (`imgdiff.txt` has the scores). Mean RGB difference
to the near model, desktop, LOD 0: police side 0.83, front 1.03, wheel 3.78; bus side 4.22, front 3.10, wheel 7.06;
bike side 0.21, wheel 1.92.

### Dependencies and duplicate files

- `draco3d`, `ktx2-encoder`, `potpack`, `three-mesh-bvh` are now declared devDependencies. A clean `npm ci` of the lock
  file in an empty scratch folder installed them, and the pipeline modules and every direct import loaded from it.
- The pilots' old `far` files (5.4 MB together) still ship, but load only with `?fleetLods=off`; `mid` is the same file
  as `near` (no duplicate). Pointing `far` at LOD 1 was agreed with VR01/VR02 but deferred: `rig-city-fleet.mjs:248`
  writes its own output to `entry.far.file`, so the next rig run would overwrite LOD 1. Needed first: that script must
  skip `far` for vehicles with levels (coordinated change).

## What changed

- Four new levels per pilot vehicle, `apps/client/public/models/vehicles/collection/<id>_lod0..3.glb`, recorded in
  `cityFleet.json` (`lods`). The previous `near` and `far` files are kept: `near` is still shown while a player sits in the
  vehicle (cabin, occupants), and `?fleetLods=off` restores the old near/far behaviour for comparison.
- Level choice by projected screen size (`apps/client/src/world/vehicles/lodSelect.ts`): level 0 above 70 px radius,
  1 above 30 px, 2 above 13 px, 3 below; 15% hysteresis band and 0.5 s minimum dwell. On a 720 px tall view
  (game camera, 50°) the boundaries are 32 / 76 / 175 m for the police car, 61 / 143 / 331 m for the bus and
  14 / 33 / 76 m for the bike; on an 844 px phone view they are 17% further.
- Ids, dimensions, model origins, wheel positions, seats, access anchors, collision footprints and physics are unchanged:
  the builder re-reads the manifest and refuses to write if any of them differ, and every level's bounding box matches
  the original exactly (extent change 0 m, `tests/geo/vehicle-lods.test.ts`).
- Originals: the source GLBs and the previous near/far files are untouched; a SHA-256-verified backup of every affected
  file is in `.local/backups/F08.2A-2026-12-17/` (27 files, `SHA256SUMS`).
- Licence status unchanged (bus `unresolved`, police car and bike `verified`); the release gate still blocks 19 issues.

## Method (tools/asset-pipeline/build-vehicle-lods.mjs, lod-rebake.mjs)

The Meshy models carry a UV atlas whose seams split about half of all vertices, so a seam-preserving simplifier stalls
far above the budgets (police ~47k, bus ~28k, bike ~41k triangles) and the permissive mode tears the textures. Every
level is therefore rebuilt and re-baked:

1. Weld by position, simplify each part with meshoptimizer (`simplifyWithAttributes`), locking each part's extreme
   vertices and their neighbours so silhouettes, wheels, light bars and bar ends keep their extents.
2. Creased normals at 40°, new planar UV charts packed into one atlas per level.
3. Base colour and metal/roughness baked from the original by ray casting (three-mesh-bvh), then dilated.
4. LOD0–1 keep wheels as separate nodes (they still spin and steer); LOD2–3 are one draw call.
5. Where the source body is not closed (the bus from LOD2, the police car at LOD3) a voxel shell of the original is
   built, smoothed, stretched to the exact original bounds and simplified.
6. Textures: LOD0 2048 base + 1024 MR, LOD1 1024/512, LOD2 512/256, LOD3 128/64 (bus 256/128), WebP; no normal map (F08.2-A; A.1 adds one on LOD 0–1).
7. Geometry stays meshopt-compressed and quantized (the existing pipeline and the decoder already bundled with drei).

## Geometry, textures and memory (tools/asset-pipeline/audit-vehicle-lods.mjs)

Before: `docs/assets/f08-2a/audit-before.json`. After: `audit-after.json`. GPU = buffers + textures as RGBA8 with mips
(an estimate from the file, not a driver measurement).

| Vehicle | Level | Triangles | Draw calls | Textures | File MB | GPU est. MB |
|---|---|---|---|---|---|---|
| police_two | near (before) | 182,786 | 5 | 2048 ×3 (base, MR, normal) | 3.52 | 71.9 |
| | far (before) | 115,543 | 5 | 1024 ×3 | 2.04 | 20.0 |
| | lod0 | 35,640 | 5 | 2048 + 1024 | 1.32 | 29.2 |
| | lod1 | 13,934 | 5 | 1024 + 512 | 0.52 | 7.5 |
| | lod2 | 6,109 | 1 | 512 + 256 | 0.21 | 2.0 |
| | lod3 | 1,496 | 1 | 128 + 64 | 0.05 | 0.16 |
| bus_city | near (before) | 104,938 | 5 | 2048 ×3 | 4.03 | 69.9 |
| | far (before) | 34,173 | 5 | 1024 ×3 | 1.30 | 17.7 |
| | lod0 | 38,064 | 5 | 2048 + 1024 | 1.83 | 29.3 |
| | lod1 | 14,957 | 5 | 1024 + 512 | 0.73 | 7.5 |
| | lod2 | 6,000 | 1 | 512 + 256 | 0.16 | 1.9 |
| | lod3 | 1,800 | 1 | 256 + 128 | 0.07 | 0.49 |
| bike_sport | near (before) | 168,790 | 4 | 2048 ×3 | 4.52 | 71.5 |
| | far (before) | 92,478 | 4 | 1024 ×3 | 2.03 | 19.5 |
| | lod0 | 27,835 | 4 | 2048 + 1024 | 1.71 | 29.0 |
| | lod1 | 9,810 | 4 | 1024 + 512 | 0.66 | 7.4 |
| | lod2 | 4,259 | 1 | 512 + 256 | 0.26 | 1.9 |
| | lod3 | 894 | 1 | 128 + 64 | 0.04 | 0.15 |

All twelve levels are inside the requested ranges (LOD0 25–40k, LOD1 8–20k, LOD2 3–8k, LOD3 500–2,000).
Materials: one per file, before and after.

## Benchmark (docs/assets/f08-2a/bench.json)

**Conditions — read before quoting:** dev server (Vite, unbundled), Chrome on this Windows desktop (ANGLE D3D11), vsync
and frame cap off, dpr 1, shadows on. `portrait-390x844` is a phone-sized viewport on the same desktop GPU: **viewport
testing, not Android hardware. Nothing here was measured on an Android device.** The machine was shared with another
session running gameplay tests (CPU about 68% with no benchmark running), so absolute frame rates vary by up to 40%
between runs; two runs collapsed outright (desktop N=20 LODs on: 17.9 fps; desktop N=30 LODs off: 1.9 fps). Each case
ran three times; medians below, each column's median taken separately, every run kept in the JSON.
Scene (`?fleetPreview&bench=N`, `apps/client/src/dev/FleetBenchScreen.tsx`): N pilot vehicles in turn, two lanes over
300 m; camera still for a third of 20 s, then 150 m out and back. "off" = `?fleetLods=off` (previous near/far models).

| Viewport | N | LODs | FPS (median; runs) | p50 ms | p95 ms | p99 ms | Triangles | Draw calls | GPU est. MB | First view ms | GLB MB first view / run |
|---|---|---|---|---|---|---|---|---|---|---|---|
| desktop 1600×720 | 5 | off | 52.4 (63.1, 39.2, 52.4) | 17.2 | 31.9 | 49.7 | 328,862 | 20 | 131 | 1277 | 8.88 / 17.43 |
| | 5 | on | 70.4 (97.5, 59.1, 70.4) | 13.3 | 22.8 | 31.5 | 44,042 | 11 | 41 | 471 | 2.38 / 7.57 |
| | 10 | off | 40.6 (55.3, 35.1, 40.6) | 21.6 | 43.2 | 57.8 | 759,214 | 40 | 201 | 1161 | 8.88 / 17.43 |
| | 10 | on | 82.4 (94.4, 64.4, 82.4) | 11.4 | 19.0 | 29.2 | 84,225 | 20 | 73 | 584 | 3.68 / 7.57 |
| | 20 | off | 37.2 (46.4, 24.2, 37.2) | 24.9 | 42.7 | 80.3 | 1,469,704 | 80 | 201 | 968 | 12.91 / 17.43 |
| | 20 | on | 51.6 (77.1, 51.6, 17.9*) | 18.4 | 31.8 | 42.4 | 164,984 | 41 | 80 | 624 | 5.20 / 7.57 |
| | 30 | off | 24.4 (29.1, 24.4, 1.9*) | 39.2 | 64.4 | 87.3 | 2,243,199 | 121 | 274 | 1444 | 12.91 / 17.43 |
| | 30 | on | 42.8 (49.5, 42.8, 39.3) | 19.5 | 39.5 | 51.0 | 230,875 | 58 | 88 | 866 | 5.20 / 7.57 |
| phone viewport 390×844 | 5 | off | 83.6 (74.6, 83.6, 86.1) | 10.4 | 21.9 | 31.8 | 319,129 | 19 | 131 | 1385 | 8.88 / 17.43 |
| | 5 | on | 91.4 (90.1, 91.4, 104.9) | 8.6 | 17.7 | 33.3 | 46,339 | 11 | 63 | 503 | 2.38 / 7.57 |
| | 10 | off | 65.7 (65.7, 70.1, 48.8) | 14.4 | 22.3 | 32.1 | 747,519 | 39 | 131 | 920 | 8.88 / 17.43 |
| | 10 | on | 106.6 (106.8, 106.6, 62.3) | 8.4 | 18.6 | 28.3 | 90,783 | 21 | 73 | 494 | 4.68 / 7.57 |
| | 20 | off | 49.1 (49.1, 49.7, 40.9) | 20.0 | 31.8 | 38.3 | 1,462,700 | 79 | 274 | 1065 | 12.91 / 17.43 |
| | 20 | on | 59.5 (58.3, 104.2, 59.5) | 16.1 | 21.6 | 30.4 | 172,362 | 40 | 88 | 664 | 5.20 / 7.57 |
| | 30 | off | 33.5 (31.0, 40.5, 33.5) | 28.2 | 40.9 | 50.9 | 2,182,962 | 117 | 274 | 1384 | 12.91 / 17.43 |
| | 30 | on | 54.0 (54.0, 74.8, 50.7) | 18.0 | 30.6 | 41.9 | 260,748 | 62 | 88 | 719 | 5.20 / 7.57 |

\* disturbed run (machine load). First view = from scene mount until every vehicle has a mesh on screen; the first
run's load bytes used an earlier, wrong metric and are excluded from the byte columns. GPU est. counts what is in the scene at the end of the run.
JS heap: 51–75 MB in all cases. Triangles, draw calls, GPU estimate and bytes do not depend on machine load; frame rates do.

Summary: triangles drawn fall 7–10×, draw calls about halve, estimated GPU memory falls 2–3×, GLB bytes over a run fall
from 17.4 to 7.6 MB, the first view arrives sooner, and the median frame rate is higher in every case.

## Mesh compression (docs/assets/f08-2a/compression.json, tools/asset-pipeline/compare-mesh-compression.mjs)

| File | meshopt (shipped) KB | no compression KB | Draco KB | Geometry KB meshopt / Draco | Decode ms meshopt / Draco (Node) |
|---|---|---|---|---|---|
| police_two_lod0 | 1292 | 1846 | 849 | 921 / 478 | 10.0 / 64.7 |
| bus_city_lod0 | 1784 | 2393 | 1320 | 918 / 454 | 13.2 / 83.1 |
| bike_sport_lod0 | 1666 | 2120 | 1275 | 796 / 404 | 9.5 / 61.7 |
| police_two_near (before) | 3436 | 6358 | 2010 | 2481 / 1055 | 27.7 / 193.6 |

("No compression" keeps quantization.) Draco geometry is about half the size of meshopt but decodes 5–8× slower, and
drei loads its decoder from Google's CDN by default (`useGLTF` decoder path www.gstatic.com), which an offline Android
build cannot rely on; it would have to be self-hosted. Gzip saves only 7–10% on these files because textures dominate.
**Decision for the pilot: keep meshopt.** Draco would save about 0.4 MB per LOD0 file. The larger win is texture memory
(textures are about 96% of each level's GPU estimate): KTX2/Basis textures are recommended as the next step; they need a
transcoder in the client and were not set up in this pilot (evaluated in F08.2-A.1, above).

## Visual comparison

Same cameras, lights and renderer (`?fleetPreview&still&lod=…&only=…`). **These F08.2-A files were lost when
`test-results/` was emptied on 18 Dec (see F08.2-A.1 above); the paths are kept as a record only.** F08.2-A.1 renders:
`.local/evidence/f082a1/` and key images in `docs/assets/f08-2a/a1/`.
- desktop 1600×720, every view, near and lod0–3: `test-results/ui-shots/png/f082/cmp/desktop-1600x720/`
- phone viewport 390×844, side, front, three-quarter: `test-results/ui-shots/png/f082/cmp/portrait-390x844/` and the
  sheet `png/f082/cmp/portrait-390x844-sheet.png`
- bus wheel, near vs lod0: `png/f082/cmp/bus-wheel-near-vs-lod0.png`
- benchmark scenes at real distances: `png/f082/bench/<viewport>/bench-<N>-<on|off>-r<k>.png`
- real game, levels switching on the Estate bus and a traffic car: `png/f082/game/<viewport>/` (`levels.json` has the
  level and distance per second)

## Release exposure (audit only, nothing changed)

Release mode filters only ambient traffic and motorcades (F08.1, `gameplay/releaseFleet.ts`). Unverified vehicles can
still reach players through:
- the Estate bus service: always `bus_city` (`world/vehicles/EstateBus.tsx:115`), which is `unresolved`;
- dealership stock: every fleet car with role `owned` and a price (`ui/phone/DealershipApp.tsx:45`), no licence filter;
- parked cars and the Estate's own road cars: drawn from every vehicle type (`world/vehicles/vehiclePlacements.ts:56`).
Required correction (shared gameplay systems, not changed in this pilot): apply the `releaseFleet` filter to the
placement bag and the dealership list, and in release mode either hide the Estate bus or give it a verified vehicle.
Until then only the release gate prevents shipping them.

## Remaining defects and limits

- Not measured on Android hardware; phone figures are a viewport on a desktop GPU.
- Benchmarks ran on a shared, loaded machine; frame-rate figures are noisy (see the conditions above).
- *(Corrected in F08.2-A.1: normal maps on LOD 0–1, sharper lamps, glass on the bus shells, bike LOD 3 shell, the 8 m
  reading explained and a scene-wide vanish fixed, dependencies declared.)* Still: texels step in extreme close-ups
  (`wheel` view), hubs are more faceted than the near model, and the bus windscreen reads dark at distance.
- Level switches are instant (hysteresis and dwell, no cross-fade).
- Prefetched finer levels stay in memory once loaded (never unloaded while the scene lives).
- Vehicles on the two-level path (the 12 unoptimised vehicles, and every vehicle with `?fleetLods=off`) can be
  invisible for up to 3.7 s after they spawn while their far model loads (measured in F08.2-A.1; existing behaviour,
  not changed).
- The old `near`/`far` files for the pilots still ship (`near` for the occupied view; `far` only for the kill switch,
  5.4 MB, see "Dependencies and duplicate files"). The LOD files now total 9.1 MB (7.6 MB in F08.2-A).
- F08.2-A.1 findings, not fixed:
  - Bus: the near, LOD 0 and LOD 1 models show the lit cabin through the windows; LOD 2–3 show dark glass, so the
    window tone changes visibly at the LOD 1 → 2 switch (about 143 m on a 720 px view).
  - Police LOD 1: a small white smear on the front hubcap (wheel close-up); at its distances (32 m+) a few pixels.
  - Finer levels can arrive late on a loaded machine: in the final in-game probe (desktop, about 34 fps under another
    session's video render) a car showed the coarser level up to 3.2 s longer than wanted; never blank. Phone
    viewports: at most 0.55 s.
  - The A.1 levels load more up front: 3.9–7.0 MB of GLB before the first view (2.4 MB in F08.2-A), and about 15%
    more estimated GPU memory at 30 vehicles.
- Process note (18 Dec): during this work a mistaken `npm ci` in the repo root emptied the shared `node_modules`; it was
  restored the same minute from the unchanged `package-lock.json` (`npm install`; package files byte-identical, tsc,
  build and `test:geo` green afterwards). A Vite dev server already running at the time keeps stale dependency
  hashes ("The game could not load", 504 Outdated Optimize Dep) and must be restarted; the one on port 5173 (running
  since 16 Dec) was left alone, the final probe used a fresh server on 5174.
