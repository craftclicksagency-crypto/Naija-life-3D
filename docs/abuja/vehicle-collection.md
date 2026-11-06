# The approved vehicle collection: readiness report (2026-10-26)

## Decision and provenance

The user supplied nine car GLBs from `E:\NAIJA LIFE\3D CARS`. They are byte-identical (SHA-256) to the nine withdrawn last stage. The user approved using them, processed fresh through the replacement adapter, and:
- **Dropped** the Buick Riviera (CC-BY-NC-SA, non-commercial), and `corolla.glb` and `Hiace.glb` (no licence recorded).
- **Audited only** the Mercedes "Silver Lightning" FBX, without adding it (see below).

The six approved cars are built by `tools/asset-pipeline/build-fleet.mjs` (`fleet-config.mjs` lists them with their SHA-256). The build reads the sources and never writes to them. Licence, author and source page come from each file's embedded Sketchfab metadata. All six are labelled **CC-BY-4.0**, credited in the Help panel and on the dealership page. See [Licence verification](#licence-verification-2026-10-26) below: four are verified against their source pages, two are unresolved and block release packaging.

The withdrawn integration is unchanged and still switched off (`VEHICLE_MODELS_ACTIVE = false`). The new cars use their own ids, their own files (`/models/fleet/`) and the adapter (`world/vehicles/vehicleAdapter.ts` → `fleet.ts`), so the old models are never used.

## Licence verification (2026-10-26)

Each car was checked against its **source page** (the Sketchfab API, `api.sketchfab.com/v3/models/<uid>`: licence, uploader, title, downloadable), not only against the metadata inside the file. The file contents were also checked for signs of another origin (material, texture and node names). The record is [assets/licences/vehicles.json](../../assets/licences/vehicles.json).

| Car | Source page licence | Creator (page) | Result |
|---|---|---|---|
| 1982 Mercedes W201 | CC Attribution 4.0, downloadable | Dave Love SketchFab (Tyler_Dave) | **Verified** |
| 2023 Toyota GR Corolla | CC Attribution 4.0, downloadable | XENVOR creations (srineshchethiya) | **Verified** |
| 1970 Pontiac Firebird Trans Am | CC Attribution 4.0, downloadable | everhard | **Verified** |
| BMW E36 M3 | CC Attribution 4.0, downloadable | Martin Trafas (TinoD2; the file names an earlier profile, Bexxie) | **Verified** |
| 1997 Toyota Century | CC Attribution 4.0, downloadable | Randomness (throwbackthursdaymodels) | **Unresolved.** The page says the model comes "from 3D Warehouse" by another user (panyawat-B), so the uploader's licence holds only if that author's terms allowed it, and they are unchecked. A material named `vehiclelights128` matches a Grand Theft Auto vehicle texture name. |
| 1987 Toyota Supra Turbo | CC Attribution 4.0, downloadable | tonielpro520 | **Unresolved.** Every material is named after `jester` (a Grand Theft Auto vehicle), and the mesh was exported from a cleaned OBJ, which suggests a converted game asset. The page gives no origin. |

What follows from this:
- **Development is unchanged.** The two unresolved cars stay in the game (nothing removed silently).
- **Release packaging is blocked.** `npm run build:release` runs `tools/release/check-licences.mjs` first and stops while any shipped model is unresolved. `tests/geo/licences.test.ts` keeps the register and the shipped files in step and checks that the excluded models are not shipped.
- **To resolve:** confirm each model's origin with its uploader or original author, or replace it, with the owner's approval.
- **Credits** now also say that the models were modified (CC BY requires indicating changes).
- **Trademarks:** car makers' names and badges are trademarks, which no copyright licence covers. That needs its own legal review before release.

## Processing (per car, automatic and repeatable)

1. **Normalise:** metres at the real car's length, nose toward +Z, up +Y, tyres on y = 0.
2. **Centre on the wheel midline.** Side mirrors had skewed the bounding box by up to 3 cm.
3. **Find the moving parts** (`vehicle-detect.mjs`). The sources merge all four wheels into one mesh per material, so the detector works on geometry:
   - every mesh splits into connected pieces;
   - tyres are the round pieces touching the ground at the corners;
   - each wheel is every piece inside its tyre's cylinder (tyre, rim, disc), pivoting at the hub;
   - the steering wheel is a thin ring at dashboard height in front of a front seat, turning about its thinnest axis (the column).
4. **Near model** (interior; shown within 10 m, or while in use):
   - **Triangle budget, wheels:** about 2,800 triangles each, borders free.
   - **Triangle budget, exterior:** tolerance about 2 mm with seams locked. Larger tolerances pushed layered trim through the body as dark patches.
   - **Triangle budget, interior:** more aggressive.
   - **Textures:** the 8 most-used textures stay (≤ 1024 px WebP). Any other becomes its average colour and opacity, so glass stays see-through.
   - **Materials:** untextured opaque materials of similar finish are merged, with colours carried per vertex, to cut draw calls.
5. **Mid model** (exterior only, wheels still turning; 10–45 m): interior removed, larger tolerances, textures ≤ 512 px.
6. **Far model** (beyond 45 m): about 4k triangles, one material, one draw call.
7. **Checked against the untouched source in a dev preview** (`?fleetPreview`, `&src=` to compare). Three processing faults were found this way and fixed:
   - dark patches from layered trim;
   - a black windscreen, where an alpha texture had been averaged to black;
   - faceted chrome.

## Vehicle-by-vehicle

| | W201 (1982) | Century (1997) | GR Corolla (2023) | Supra (1987) | E36 M3 | Firebird (1970) |
|---|---|---|---|---|---|---|
| Fleet id | `w201_1982` | `century_1997` | `gr_corolla_2023` | `supra_1987` | `m3_e36` | `firebird_1970` |
| Author (CC-BY-4.0) | Dave Love (Tyler_Dave) | Randomness | XENVOR creations | tonielpro520 | Martin Trafas | everhard |
| Loads | yes | yes | yes | yes | yes | yes |
| Source file / triangles | 26.3 MB / 185,750 | 10.1 MB / 204,388 | 20.1 MB / 482,036 | 5.2 MB / 78,879 | 5.1 MB / 67,390 | 20.0 MB / 518,337 |
| Near / mid / far triangles | 95,405 / 42,961 / 4,044 | 100,815 / 83,117 / 3,965 | 63,666 / 27,629 / 3,950 | 61,651 / 42,853 / 3,481 | 35,166 / 18,413 / 3,837 | 124,394 / 81,932 / 4,000 |
| Near / mid / far file | 1.95 / 0.97 / 0.04 MB | 1.24 / 0.94 / 0.04 MB | 1.08 / 0.38 / 0.04 MB | 1.51 / 1.21 / 0.03 MB | 0.81 / 0.38 / 0.03 MB | 1.17 / 0.81 / 0.05 MB |
| Near textures / materials / draw calls | 8 / 24 / 54 | 8 / 11 / 20 | 3 / 13 / 28 | 7 / 9 / 26 | 8 / 11 / 26 | 4 / 15 / 33 |
| Size L × W × H (m) | 4.42 × 1.80 × 1.32 | 5.27 × 2.17 × 1.44 | 4.41 × 2.07 × 1.50 | 4.62 × 1.81 × 1.32 | 4.43 × 1.81 × 1.30 | 4.87 × 1.85 × 1.28 |
| Wheelbase / track (m) | 2.63 / 1.43 | 3.02 / 1.80 | 2.67 / 1.57 | 2.56 / 1.40 | 2.68 / 1.43 | 2.75 / 1.49 |
| Wheel radius | 0.28 | 0.31 | 0.32 | 0.33 | 0.32 | 0.33 |
| Wheels separate (made by the build) | yes, 4 nodes | yes | yes | yes | yes | yes |
| Steering wheel separate, turns | yes | yes | yes | yes | yes | yes |
| Doors separate | no (merged in the source) | no | no | no | no | no |
| Interior / first person | full cabin, clear windscreen | full cabin; source is plain white | cabin; good | cabin; **windscreen dark in the source** | partial cabin; dashboard sparse | full cabin |
| Missing textures | none | none | none | none | none | none |
| Seats (game) / doors | 5 / 4 | 5 / 4 | 5 / 4 | 4 / 2 | 4 / 2 | 4 / 2 |
| Top speed in town (game tuning) | 58 km/h | 61 km/h | 68 km/h | 68 km/h | 68 km/h | 65 km/h |
| Dealer price (game economy) | ₦60,000 | ₦150,000 | ₦180,000 | ₦95,000 | ₦110,000 | ₦125,000 |
| Roles | owned, **taxi** | owned | owned | owned | owned | owned |
| Adapter validation | passed | passed | passed | passed | passed | passed |

**Notes:**
- **Measured against the real cars:**
  - wheelbases are within 1 % of the real cars: W201 2.665 m, Century 3.025 m, GR Corolla 2.64 m, Supra 2.595 m, E36 2.70 m, Firebird 2.74 m;
  - the **Century source is about 8 % wider than the real car** (track 1.80 m at true length). It was left as modelled, not distorted.
- **All six are left-hand drive**, measured: the steering wheel is on the left.
- **Prices and top speeds are game configuration** (`gameplay/vehicleEconomy.ts`, `world/vehicles/fleetSpecs.ts`), not real-world claims.
- **Near triangle counts** are above the 40k target for the W201, Century and Firebird. Lower budgets visibly damaged the cars (layered trim). Their near model is only used for the car you are in or standing beside; everything else uses the mid or far model.

## Mercedes "Silver Lightning" FBX (audit only)

`SILVRLIGHt.fbx`:
- **File:** FBX 7.4, exported by Blender 2.93.2, with empty author, title and licence fields.
- **Geometry:** 29 meshes, 31,269 triangles, about 2.33 × 1.05 × 5.28 m (centimetre units).
- **Moving parts:** 5 Phong materials; named nodes for the wheels (`wheel_FL_wheels`, …), steering wheel covers (`wheel_cover_FL_pivot`), a detachable bonnet and light glows. There is no skeleton and no animation.

Its textures:
- **Referenced:** `car_mercedes_silver_arrow_df`, `_occ`, `_glows` and `car_bottom_df`.
- **Belong to this car:** the four supplied PNGs of those names are pixel-identical to the copies embedded in the FBX.
- **Supplied but not referenced:** `_df_mk_mask`, `_df_nm` (a normal map) and `_occ_mk_mask`.
- **No relation to the nine GLBs.**

Not added: the user decided audit only, and its licence is unknown.

## In the game

- **Dealership** (phone → Car Dealer):
  - browse, a 3D preview of the selected car only, specifications and price;
  - buying is confirmed once: one purchase id, so repeated taps can't charge twice;
  - delivered to a clear kerbside spot nearby, saved with the game.
- **My Cars:** owned cars, status, "Use for journeys" (active car) and "Find it" (walking route, across the Estate Link if needed).
- **Driving** (`gameplay/carPhysics.ts`):
  - acceleration, braking, reverse and steering;
  - collisions, and road boundaries in both areas (in Abuja Estate, its street and the Estate Link carriageway);
  - wheels turn with speed; front wheels and the steering wheel follow the steering;
  - first-person (seated eye) and third-person cameras; keyboard and the touch stick;
  - HUD: speed, auto-drive status, and Cancel.
- **Across the Estate Link:** the car, its speed, the seat and any auto-drive progress are carried into the other area. Tested both ways, by own car and by taxi.
- **Auto drive** (map → place → My Car → Auto drive):
  - follows the lane path of the connected road graph, slows for bends and junctions, and keeps a gap to obstacles and to people standing in the road;
  - stops at the destination; steer or brake to take over; Cancel.
  - It does not turn a car round: if the car faces away from the route, it says so.
- **Visible taxi** (the W201 with roof sign and stripes):
  - dispatched to a clear kerbside pickup, facing the way the ride will leave;
  - drives there along the roads and waits; the player gets in at a passenger door;
  - fare charged once, ride along the route (across the Estate Link if needed), stop at the destination, "Get out", then it leaves;
  - if no taxi can reach the player, the earlier journey screen is used and it says so.
  - A ride that can't finish is refunded once.

## Performance (measured, not assumed)

**Memory:**
- Only cars that exist in the loaded area are loaded: your own and the taxi.
- The near model loads only up close or in use.
- A model nobody uses is dropped from memory after 30 s.
- The dealership preview loads only the selected car's mid model.

**Controlled comparison** (one headless Chromium on this machine, 7–40 % background CPU; this setup's ceiling is about 50 fps):

| Situation | fps | p95 frame | Frames > 50 ms (4 s) |
|---|---:|---:|---:|
| Standing on the street | 49.7 | 37 ms | 1 |
| A parked car of the collection nearby | 48.3 | 37 ms | 1 |
| Sitting in it (near model, first person) | 48.7 | 37 ms | 0 |
| Auto-driving along the road | 48.5 | 33 ms | 1 |
| Driving manually (first seconds) | 43.1 | 65 ms | 8 (in 1.8 s) |
| Sprinting on foot (for comparison) | 39.7 | 65 ms | 28 |

- The car itself costs next to nothing: about 73 draw calls and 291k triangles for the whole frame in the car, against 77 calls and 270k triangles on foot.
- The stutters while moving fast come from the district's detail streaming in as you pass (the same when sprinting on foot), not from the vehicles.

**QA runs** (`wuse2-play.spec.ts`, dev server, CPU 82–100 % from other applications, so **INCONCLUSIVE**):

| | Walking | While auto-driving |
|---|---|---|
| Desktop | 60 fps | 26.5 fps |
| Phone portrait | 60 fps | 41.6 fps |
| Phone landscape | 60 fps | 33 fps |

The controlled comparison above is the reliable measure.

## Tests

- **Geo tests** (`npm run test:geo`): 125 / 125. New: `fleet.test.ts`, covering the six approved cars only, licences, budgets, measured wheels, spec validation, kerbside spots, and purchase idempotency.
- **QA** (`tests/perf/wuse2-play.spec.ts`): 75 / 75 on desktop, phone portrait and phone landscape. It covers:
  - the dealership purchase (double tap: one charge) and My Cars;
  - getting in by the door; the first-person eye in the cabin;
  - manual driving (keyboard / touch stick), braking, auto drive to a destination, getting out, and the car still parked there after save → reload → Continue;
  - the visible taxi: dispatched, stops at the kerb, one fare, ride, out at the destination; and a taxi ride across the Estate Link into Abuja Estate.
- **Headless runs:** auto drive from Abuja Estate across the Estate Link into Wuse II (258 m, arrived, still seated after the area change). The taxi ride Wuse II → Iya Bisi's Kitchen was also run.

## Limitations

- **Doors:** no opening doors, and no sitting animation. The character is hidden inside the car; the camera is at the seat.
- **Collision:** a car is a box for collisions, so it stops dead at the road edge rather than sliding along it.
- **Traffic:** other traffic is not simulated; the only moving cars are yours and the taxi.
- **The Supra's windscreen** is dark in its source model, which limits first-person visibility in that car.
