# VR02: full-fleet functional rigging (15 city vehicles)

18 Dec 2026. Follows VR01 (`docs/assets/vehicle-rigging-vr01.md`; the City Hatch, approved by the owner).
Handoff to Crusher: `docs/assets/vehicle-rigging-vr02-crusher-handoff.md`.

## 1. Summary

- **All 15 city vehicles are rigged.** Each has its own measured rig in `world/vehicles/vehicleRigs.ts`:
  - **City Hatch:** `accepted`, unchanged from VR01.
  - **The other 14:** `accepted` by the owner on 18 Dec 2026.
- **Measured occupants replace the generic estimates.** Before VR02 every city vehicle used the same generic seat
  height (0.45 m), floor (wheel hubs) and roof (overall height). The measured values are:
  - seats;
  - footwell floor;
  - roof skin;
  - steering pose target;
  - boarding points;
  - exits;
  - grips and pegs on the two motorcycles.
- **Visible problems this fixed:**
  - occupants of the tall SUVs sat half a metre too low, legs through the sills;
  - the bus driver floated in the aisle;
  - riders sat 12 cm inside the saddle with hands 20 cm short of the bars.
- **Everything else is unchanged:**
  - ids, sizes, wheels, collision boxes and handling;
  - prices, roles and capacity;
  - licences.

  A test confirms only `seats`, `access`, `exits` and `eye` changed, and only for these 14.
- **One driving engine.** Every vehicle drives through the existing engine (`vehicleDriving`, `carPhysics`) as an
  isolated development pilot (`?vehiclePilot=<id>`, compiled out of production). Gameplay results are in §7.
- **No vehicle has separate doors.** Boarding uses the existing aligned transition. No door animation is faked.

## 2. Measurement method

- **Tool:** `tools/asset-pipeline/measure-vehicle-cabin.mjs`. It is read-only and writes a JSON report.
- **What it ray-casts:** each near model's `body` node in the fleet frame (metres, nose +Z, left +X, tyres on
  y = 0).
- **What it measures:**
  - the body sides at nine points, giving the cabin centre line;
  - the top profile along the driver's line;
  - the windscreen base (cowl);
  - a strict interior count;
  - every surface a vertical ray meets along both seat lines (roof, headrest, cushion, floor, underside).

  The vertical-ray surfaces separate a **closed shell** (roof and underside only) from a **modelled** cabin.
- **Modelled cabins and motorcycles:** I also took cross-sections (ASCII slices along x, z and plan heights) through
  the seats, steering wheel, grips and pegs. Each seat and wheel position below comes from those sections. The
  scratch scripts are git-ignored (`.local/vr01/slice.mjs`, `plan.mjs`, `.local/vr02/scan.mts`).
- **Brief item 7 (inspect the bus, Kestrel RS and Security Interceptor before assigning positions):**
  - All three were inspected first, in x-ray previews and sections. So was the Sahel Trekker, whose interior count was
    also high.
  - Only after that were occupant positions assigned.

## 3. Category rules (applied to each vehicle's own measurements)

| Category | Vehicles | Rule |
|---|---|---|
| Hatchback | City Hatch | VR01 (unchanged): generic seat height and floor, measured cabin centre, steering pose target |
| Closed-shell SUV / saloon / sports | Celebrity Executive SUV, Capital SUV, Onyx and Copper Touring; Police Response and Patrol (police); Zuma GT and Crimson GT (sports) | See the rule list below |
| Modelled cabins | Security Interceptor, Kestrel RS, Abuja City Bus | seat cushions, floor and steering wheel where the cross-sections show them |
| Partial cabin | Sahel Trekker | measured floor (0.72) and roof skin (2.05); no seats exist, so the SUV rule sets the seat height |
| Motorcycle | Midnight Rider, Circuit Sport Bike | saddle, grips and pegs from the sections; rider only; the fork node steers |
| Police | Police Response, Patrol, Security Interceptor | their body type's rule, with the roof skin read *below* the light bar and rack |
| Bus | Abuja City Bus | driver in the lowered cab; three passengers on the modelled seat rows; boarding at the door openings |

The closed-shell rule:
- **Floor:** 0.10 m above the underside at the seat line.
- **Seat:** above the floor by 0.34 (SUV), 0.28 (saloon) or 0.20 (sports), and never closer than 0.90 m under the
  roof skin.
- **Steering target:** 0.60 m (upright windscreen) or 0.70 m (raked) behind the windscreen base, 0.36 m above the
  seat.
- **Seats:** 0.62 m behind the steering target; rear seats a further 0.90 m back.
- **Driver position:** 0.50 m inside the body side, which puts it 0.34–0.44 m from the centre line.

## 4. Vehicle-by-vehicle rigs

Seat values are the hip-point base, as `VehicleModelSpec.seats` uses it. The seated figure puts its hips 6 cm above it
and 15–20 cm ahead of it. All values are model-local metres.

| Vehicle | Cabin | Driver seat (x, y, z) | Floor | Roof skin | Steering target | Other seats | Boarding (z) | What was measured / decided |
|---|---|---|---|---|---|---|---|---|
| Abuja City Bus `bus_city` | modelled | 0.59, 0.92, 3.80 | 0.58 (front pair: 0.86) | 2.55 | 0.55, 1.30, 4.42, wheel modelled | −0.78, 1.24, 1.65 / 0.70, 1.24, −1.55 / −0.78, 1.24, −1.55 | 4.1 front doors, 0.8 middle doors | driver's cab seat; near-horizontal bus wheel (radius 0.22, tilted 45°); seat rows with cushions 1.23–1.27 forward of backrests at z 1.62 and −1.60; the front pair stands over the wheel arch, so its feet rest on the arch top (0.86); low floor 0.58; window apertures open |
| Celebrity Executive SUV `star_limo` | closed shell | 0.44, 0.85, −0.02 | 0.51 | 1.98 | 0.44, 1.21, 0.60 | front mirror; rear ±0.36, 0.85, −0.92 | 0.13 / −0.82 | upright windscreen (run 0.70 m) |
| Zuma GT `sport_porsche` | closed shell | 0.38, 0.42, −0.43 | 0.22 | 1.32 | 0.38, 0.78, 0.19 | passenger mirror | −0.28 | raked windscreen; two seats |
| Capital SUV `car_two` | closed shell | 0.44, 0.95, 0.00 | 0.61 | 2.07 | 0.44, 1.31, 0.62 | front mirror; rear ±0.36, 0.95, −0.90 | 0.15 / −0.80 | upright windscreen |
| Police Response `police_one` | closed shell | 0.37, 0.87, −0.07 | 0.53 | 1.96 | 0.37, 1.23, 0.55 | front mirror; rear ±0.36, 0.87, −0.97 | 0.08 / −0.87 | roof skin 1.96 under a 2.06–2.19 rack and light bar; narrow body (half-width 0.87) |
| Police Patrol `patrol` | closed shell | 0.43, 0.44, −0.24 | 0.24 | 1.34 | 0.43, 0.80, 0.38 | front mirror; rear ±0.36, **0.36**, −1.04 | −0.09 / −0.94 | light bar over the front seats (1.46) ignored; fastback roof, so the rear seat sits 0.8 m behind the front and lower |
| Security Interceptor `police_two` | modelled | 0.43, 0.74, 0.00 | 0.46 | 1.69 | 0.43, 1.04, 0.78 (pose target only) | front mirror; rear bench ±0.40, 0.78, −0.95 | 0.15 / −0.85 | front buckets (top 0.76, x ±0.42) and rear bench (top 0.79) from sections; roof skin lowest over the driver; the part in front of the driver could not be confirmed to be a wheel rim, so it is not claimed |
| Midnight Rider `bike_city` | open | 0, 0.88, −0.45 | pegs 0.33 | — | grips ±0.33, 1.15, 0.57 | — | −0.30 (rider's side) | saddle dip top 0.87; grips at the bar ends; pegs ±0.19, 0.33, 0.05 |
| Circuit Sport Bike `bike_sport` | open | 0, 0.84, −0.45 | pegs 0.33 | — | clip-ons ±0.32, 1.00, 0.64 | — | −0.30 (rider's side) | saddle top 0.84; rear-set pegs ±0.18, 0.33, −0.27 |
| Sahel Trekker `city_jeep` | partial | 0.36, 1.06, −0.45 | 0.72 | 2.05 | 0.36, 1.42, 0.17 | front mirror; rear ±0.36, 1.06, −1.32 | −0.30 / −1.22 | floor 0.72 (0.84 tub behind z −0.73), roof skin 2.05 under the rack; no seats, dashboard or wheel exist |
| City Hatch `city_car` | closed shell | 0.315, 0.45, −0.29 | hubs − 0.02 | overall height | 0.315, 0.82, 0.33 | VR01 | VR01 | unchanged (VR01, accepted) |
| Kestrel RS `puch` | modelled | 0.34, 0.37, −0.45 | 0.23 | 1.31 | 0.33, 0.77, 0.25, wheel modelled | passenger mirror | −0.30 | bucket cushions top 0.36–0.40 (x ±0.36), backrests from z −0.45, floor 0.23, steering ring at (0.32, 0.77, 0.25) |
| Crimson GT `sport_gt` | closed shell | 0.39, 0.22, −0.20 | 0.13 | 1.12 | 0.39, 0.58, 0.42 | passenger mirror | −0.05 | 1.13 m tall: seat 0.09 m over the floor; legs nearly flat |
| Onyx Touring `car_4k` | closed shell | 0.44, 0.66, −0.24 | 0.32 | 1.61 | 0.44, 1.02, 0.38 | front mirror; rear ±0.36, 0.66, −1.14 | −0.09 / −1.04 | raked windscreen |
| Copper Touring `car_d` | closed shell | 0.44, 0.66, −0.24 | 0.32 | 1.61 | 0.44, 1.02, 0.38 | as Onyx Touring | −0.09 / −1.04 | the same body as the Onyx Touring within 3 mm, so its measured values match |

**Wheel hubs, pivots, steering axes, wheelbase and dimensions:**
- Unchanged and re-verified for every vehicle: every `wheel_*` pivot is within 5 mm of its hub.
- Cars yaw their front wheel nodes by −steer about the vertical axis.
- Motorcycles yaw the `steer_FL` fork.
- The collision footprint is the unchanged `collision` box (the size column of the handoff table).
- Seats, boarding points and exits are all checked against the model: inside the body, or outside it, as appropriate.

## 5. Integration

- **`vehicleRigs.ts`:** the rig type gained:
  - `category`;
  - `occupants` (floor, roof, seats with an optional per-seat floor, `doorZ`, and `rider` grips and pegs);
  - `doors: 'none'`;
  - `cabin: 'partial' | 'open'`.
- **`fleetSpecs.ts` (`fleetSpec`):** for a rig with `occupants`, takes:
  - the seats;
  - boarding points beside the seats (or at `doorZ`);
  - exits at the same z;
  - the eye (unused).

  Without `occupants`, the generic estimates are unchanged (City Hatch, the original six, the owner's uploads).
- **`fleet.ts` (`seatGeometry`):** passes the rig's roof skin and floor, a per-seat floor, no steering wheel for
  motorcycles, and grips and pegs.
- **`SeatedFigure.tsx`:** a rider's hands go to the measured grips and the feet onto the pegs. Without them it falls
  back to the previous fixed pose.
- **Unchanged:** movement, collision, `vehicleOccupancy`, the driving engine, `FleetCar`, `cityFleet.json`, every
  GLB, roadside parking, the server and the database.

## 6. Doors

No city vehicle has separate door nodes or hinge pivots:
- **Cars:** the doors are part of the one body mesh (`doors: 'fused'`).
- **Motorcycles:** there are no doors (`doors: 'none'`).

Boarding uses the existing aligned transition (900 ms in, 700 ms out). No door animation exists or is simulated. The
bus's door leaves are also fused; its boarding points are at the measured door openings.

## 7. Gameplay results

**Method.** Each vehicle has an isolated development trial, `.local/vr02/vr02-drive.spec.ts` (git-ignored, run with
its own Playwright config on port 5196). It parks the pilot car on a Wuse II carriageway with
`?vehiclePilot=<id>`, then:

1. walks to the driver's boarding point and boards through the aligned transition;
2. checks the car stays still while boarding;
3. drives forward (rear wheel node must roll);
4. brakes to a stop;
5. reverses (within the vehicle's reverse limit);
6. steers (the drawn front-wheel or fork angle must equal the simulated steer within 0.08 rad);
7. parks, then exits, and checks the player stands clear and the car is solid and does not drift;
8. boards the front passenger seat (not on motorcycles) and checks a passenger cannot drive;
9. checks the wallet, ownership and transaction records are unchanged and there are no page errors.

Controls: desktop uses the keyboard; portrait 390×844 and landscape 812×375 use the touch joystick.

**Result: 32 of 32 trials pass.**
- Desktop: all 14 rigged vehicles. The first desktop run of 12 stalled on the title screen (the Play button did
  not appear within 90 s, before any vehicle code ran); the full desktop set was rerun and passed 12/12.
- Portrait: all 14.
- Landscape: 4 (the bus, a motorcycle, the modelled-cabin Interceptor and Kestrel RS).
- The City Hatch's trials are VR01's.

The numbers come from the browser, measured as the trial ran. FPS is the scene rate in that run on this
development machine; it is not a benchmark.

| vehicle | viewport | fps | forward m (speed m/s) | stop after (ms) | reverse m (m/s) | yaw ° / steer / front wheel ° | exit m from centre | player on carriageway | exit spots on carriageway | records unchanged | page errors |
|---|---|---|---|---|---|---|---|---|---|---|---|
| bike_city | desktop | 42.2 | 35.4 (22.2) | 1867 | -3.18 (-2) | -145.9 / 0.424 / -24.3 | 1.11 | false | 3/6 | true | 0 |
| bike_city | landscape | 59.0 | 14.21 (15.9) | 1508 | -3.39 (-2) | -76.1 / 0.267 / -14.9 | 1.11 | true | 5/6 | true | 0 |
| bike_city | portrait | 60.3 | 9.39 (13.33) | 1304 | -3.24 (-2) | -59.9 / 0.272 / -15.6 | 1.11 | true | 6/6 | true | 0 |
| bike_sport | desktop | 45.2 | 47.3 (24.7) | 1846 | -3.14 (-2) | -125.1 / 0.439 / -25.1 | 1.13 | true | 5/6 | true | 0 |
| bike_sport | portrait | 52.2 | 12.69 (15.16) | 1346 | -3.35 (-2) | -56.1 / 0.274 / -15.5 | 1.13 | true | 5/6 | true | 0 |
| bus_city | desktop | 38.8 | 18.05 (10.9) | 1331 | -3.16 (-3) | -55.9 / 0.659 / -37.7 | 4.53 | true | 3/6 | true | 0 |
| bus_city | landscape | 55.1 | 6.6 (7.22) | 1385 | -3.08 (-3) | -41.6 / 0.401 / -22.9 | 4.53 | true | 3/6 | true | 0 |
| bus_city | portrait | 35.3 | 15.15 (10.29) | 1342 | -3.04 (-3) | -29.5 / 0.412 / -23.5 | 4.53 | true | 4/6 | true | 0 |
| car_4k | desktop | 48.9 | 29 (19.14) | 1476 | -3.7 (-5) | -78.4 / 0.579 / -33.2 | 1.75 | true | 5/6 | true | 0 |
| car_4k | portrait | 56.5 | 10.33 (12.87) | 1143 | -4.91 (-5) | -42.1 / 0.36 / -20.6 | 1.75 | true | 5/6 | true | 0 |
| car_d | desktop | 49.9 | 28 (18.68) | 1418 | -3.2 (-5) | -87.7 / 0.579 / -33.2 | 1.75 | true | 5/6 | true | 0 |
| car_d | portrait | 42.9 | 10.61 (13.02) | 1192 | -3.36 (-5) | -57.9 / 0.349 / -20 | 1.75 | true | 5/6 | true | 0 |
| car_two | desktop | 41.8 | 29.49 (19.26) | 1459 | -3.38 (-5) | -80 / 0.579 / -33.2 | 1.73 | true | 5/6 | true | 0 |
| car_two | portrait | 45.2 | 10.94 (13.19) | 1285 | -3.93 (-5) | -67.1 / 0.375 / -22.5 | 1.73 | true | 5/6 | true | 0 |
| city_jeep | desktop | 41.9 | 30.01 (19.3) | 1715 | -3.11 (-5) | -83.1 / 0.578 / -33.1 | 1.76 | true | 5/6 | true | 0 |
| city_jeep | portrait | 44.1 | 18.99 (16.4) | 1628 | -4.22 (-5) | -60.6 / 0.349 / -20 | 1.76 | true | 5/6 | true | 0 |
| patrol | desktop | 46.2 | 30.95 (19.62) | 1664 | -3.47 (-5) | -83.6 / 0.579 / -33.1 | 1.73 | true | 5/6 | true | 0 |
| patrol | portrait | 47.3 | 11.1 (13.28) | 1413 | -3.27 (-5) | -63.2 / 0.412 / -23.7 | 1.73 | true | 5/6 | true | 0 |
| police_one | desktop | 39.5 | 41.61 (21.95) | 1751 | -3.59 (-5) | -56.2 / 0.49 / -27.9 | 1.86 | true | 5/6 | true | 0 |
| police_one | portrait | 38.3 | 8.98 (12.11) | 1718 | -3.8 (-5) | -50.7 / 0.354 / -20.2 | 1.86 | true | 5/6 | true | 0 |
| police_two | desktop | 35.1 | 43.42 (22.25) | 1704 | -3.09 (-5) | -79.4 / 0.578 / -33.1 | 1.77 | true | 5/6 | true | 0 |
| police_two | landscape | 51.0 | 13.8 (14.56) | 1328 | -3.03 (-5) | -66.9 / 0.403 / -23.4 | 1.77 | true | 5/6 | true | 0 |
| police_two | portrait | 53.1 | 11.15 (13.3) | 1215 | -4.3 (-5) | -65.7 / 0.412 / -23.6 | 1.77 | true | 5/6 | true | 0 |
| puch | desktop | 46.5 | 46.75 (24.51) | 2146 | -3.03 (-5) | -62.5 / 0.513 / -29 | 1.71 | true | 5/6 | true | 0 |
| puch | landscape | 47.7 | 11.86 (14.09) | 1402 | -3.39 (-5) | -77.4 / 0.41 / -23.5 | 1.71 | true | 5/6 | true | 0 |
| puch | portrait | 39.3 | 21.12 (17.82) | 2424 | -4.44 (-5) | -60.9 / 0.368 / -21 | 1.71 | true | 6/6 | true | 0 |
| sport_gt | desktop | 45.2 | 45.21 (24.15) | 2202 | -3.01 (-5) | -55.7 / 0.509 / -28.9 | 1.72 | true | 5/6 | true | 0 |
| sport_gt | portrait | 45.0 | 21.91 (18) | 1671 | -3.01 (-5) | -72.9 / 0.414 / -23.7 | 1.72 | true | 5/6 | true | 0 |
| sport_porsche | desktop | 41.5 | 34.23 (21.5) | 1595 | -3.5 (-5) | -136.6 / 0.579 / -33.2 | 1.68 | true | 5/6 | true | 0 |
| sport_porsche | portrait | 42.2 | 6.91 (11.04) | 2437 | -5.61 (-5) | -71.1 / 0.414 / -23.7 | 1.68 | true | 5/6 | true | 0 |
| star_limo | desktop | 34.0 | 50.32 (23.47) | 1901 | -3.84 (-5) | -30.1 / 0.511 / -29 | 1.75 | true | 5/6 | true | 0 |
| star_limo | portrait | 49.8 | 15 (15.08) | 1242 | -3.3 (-5) | -65.6 / 0.404 / -23.4 | 1.75 | true | 6/6 | true | 0 |

**Readings:**
- **Entry and exit:** every vehicle boarded through the aligned transition, with the car still (< 2 cm) while the
  player got in, and was parked and exited.
  - Exits land 1.1 m (motorcycles) to 1.9 m (cars) from the vehicle centre; the bus exit is 4.5 m from its centre.
  - The parked vehicle is solid again and does not drift.
- **Passenger:** a passenger board (front passenger; the bus's first row seat) passed on all 12 four-wheeled
  vehicles. The passenger gets no driving control and cannot move the vehicle.
- **Steering:** the drawn front-wheel (or motorcycle fork) angle matched the simulated steer on every run.
  - Cars turn their front wheel nodes.
  - The motorcycles turn `steer_FL`.
- **Reverse:** stayed within each vehicle's limit: bus 3 m/s, motorcycles 2 m/s, cars 5 m/s.
- **Records:** no run changed the wallet, ownership or transaction records, and no run had a page error.
- **Exit safety (brief item 11): not solved, only measured.**
  - In 31 of 32 runs the player stepped out onto the carriageway.
  - Only one exit (the Midnight Rider, desktop) left the player off it.
  - Of the six exit spots each vehicle offers, three to five lie on the carriageway in a trial lane. The current
    `findSafeExit` checks bounds, ground, free space and a raycast, but knows nothing of lanes.
  - A lane-aware proposal is in the Crusher handoff §4. It was not implemented, because movement and collision
    belong to Crusher's side and the brief asks for coordination.

**Visual evidence**
(`docs/recordings/vr02/`, git-ignored; working copies in `.local/vr02/png/`):
- `drive/<id>-<viewport>-01…08-*.png`: the eight steps of each trial (at the door, boarding, seated, driving,
  reversing, steering, parked and exited, passenger seat).
- `drive/<id>-<viewport>.json`: the measured numbers above.
- `xray/occ-<id>-xray-side.png` and `occ-<id>-xray-cab.png`: the fleet preview with the body made transparent,
  showing the seated driver and passengers, hands on the steering target, feet on the floor, head under the roof.
  For the closed-shell vehicles this is the only view of the occupants, because the windows are painted.

**Visual checks made:**
- *Motorcycles:* the rider sits on the saddle with hands at the grips (`drive/bike_city-portrait-390x844-04-driving.png`).
- *Kestrel RS:* the driver holds the modelled wheel (x-ray).
- *Sahel Trekker:* the occupants sit at the measured height; there is no interior to sit in (x-ray).
- *Bus:* the driver sits in the cab and a passenger sits on a row seat (x-ray).
- *Interceptor:* the exit stands the player beside the car at the kerb edge (`drive/police_two-portrait-390x844-07-parked-exited.png`).
- *Closed shells:* the occupants are hidden by painted glass in game, as expected (`drive/sport_gt-portrait-390x844-03-seated.png`).
- *Bus passenger in landscape:* the camera sat inside a tree canopy, so that frame shows only leaves
  (`drive/bus_city-landscape-812x375-08-passenger-seat.png`). The seat itself was confirmed by the occupancy
  state and by the x-ray.

## 8. Tests

All results are from runs on 18 Dec 2026:

| command | result |
|---|---|
| `node --test tests/geo/vehicle-rig.test.ts` | 7 pass, 0 fail, 0 skip |
| mutation check: Kestrel RS driver seat raised 0.37 → 0.55 m, then restored | 2 of 7 fail as they should ("front seats mirror", "cushions over the seats"); 7/7 after restoring (file byte-identical) |
| vehicle regression: `car-physics`, `car-pose`, `city-vehicles`, `fleet-visibility`, `fleet`, `uploaded-cars`, `vehicle-adapter`, `vehicle-lods`, `vehicle-rig` | 54 tests: 53 pass, 1 fail, 0 skip. The failure is F08.2-A.1's new `vehicle-lods` test ("LOD 0 and 1 carry a baked normal map"), written ahead of that session's LOD rebuild, which had not run yet; it reads only LOD records and no VR02 file. |
| vehicle regression rerun after F08.2-A.1's LOD rebuild (same 9 files) | 54 tests: 54 pass, 0 fail, 0 skip (LOD contract passes on the rebuilt `police_two`, `bus_city`, `bike_sport` levels) |
| `npm run test:geo` | 315 tests: 312 pass, 3 fail, 0 skip. Two were there before VR01: the Auto Drive lane check (deviation 0.85 m, from df4be7c; handed to Crusher) and "nothing invented" (git-ignored raw `osm-places-*.json` missing on this machine). The third is the F08.2-A.1 test above. |
| `npx tsc --noEmit -p .` (apps/client) | pass |
| `npm run build` | pass (1 min 6 s); no `vehiclePilot` string in `apps/client/dist` |
| `node tools/release/check-licences.mjs` | exit 1: "Release blocked: 19 licence issue(s)". Unchanged; VR02 changed no licence record. |
| VR02 driving trials (`.local/vr02/vr02-drive.spec.ts`) | desktop 2 + 12 pass (first 12-car run: 1 fail at the title screen, 11 did not run; rerun 12/12), portrait 14/14, landscape 4/4 |
| VR02 x-ray previews (`.local/vr02/vr02-preview.spec.ts`) | 14/14 pass |

**Before/after spec comparison** (`.local/vr02/compare-specs.mts`, against the VR01 backup):
- Only `seats`, `access`, `exits` and `eye` changed, and only for the 14 vehicles.
- Wheels, driving, collision, size, files, licence, roles, capacity and camera are identical for all 28 vehicle
  specs.

## 9. Known remaining defects

1. **Exits put the player on the carriageway** (31 of 32 runs; §7). The lane-aware exit is proposed to Crusher
   (handoff §4), not built.
2. **Occupants are hidden in 9 vehicles:** their windows are painted onto one opaque material, so the seated
   driver and passengers are invisible in game. Placement is proven only by x-ray.
   - Closed shells: the Executive SUV, Zuma GT, Capital SUV, Police Response, Police Patrol, Crimson GT, Onyx
     Touring, Copper Touring and the City Hatch.
   - Painted windows also hide the occupants of the Kestrel RS (one opaque material), the Interceptor (opaque
     grilles) and the Sahel Trekker (dark painted windows).
3. **No vehicle has opening doors.** Doors are fused into the body (motorcycles have none). Boarding is the aligned
   transition; no door animation is faked.
4. **No first person** in any of the 15: the cabins are closed or unverified, and the rule from VR01 stands.
5. **Security Interceptor:** the part in front of the driver could not be confirmed to be a steering-wheel rim, so
   the hands go to a pose target and nothing is claimed to turn.
6. **Sahel Trekker:** the model has no seats, dashboard or wheel inside; the occupants sit at measured heights in
   an empty partial cabin.
7. **Crimson GT:** only 1.13 m tall. The seat is 9 cm above the floor and the legs nearly flat. It fits, tightly.
8. **City Bus:** only four seats are rigged (driver, three row seats), to match the shared four-seat capacity.
   The other row seats are not usable; more would need a capacity decision.
9. **Motorcycles:** the rider's hands do not follow the handlebars when the fork turns. The modelled steering
   wheels on the bus and Kestrel RS do not turn either.
10. **The landscape bus-passenger screenshot is blocked by a tree canopy** (a camera occlusion issue, not a
    seat issue).
11. **10 of the 15 licences are unresolved**, so the release stays blocked. Only `police_one`, `police_two`,
    `bike_city`, `bike_sport` and `sport_gt` are verified.
12. **Owner decisions are needed** on police-vehicle ownership and bus driving and ownership (handoff §3).
13. **Server work is not done:** vehicle definitions, driving authorisation, ownership and rental access are
    Crusher's (handoff).
14. **All 15 rigs are `accepted`** (the 14 VR02 rigs by the owner on 18 Dec 2026). Acceptance covers the rigs in development only: it clears no licence and does not lift the release block.
15. **VR01's evidence screenshots were lost** when another session's run wiped `test-results/` on 18 Dec. VR01's
    numbers remain in its report.
16. **F08.2-A.1 rebuilt** the LOD files of `police_two`, `bus_city` and `bike_sport` after these runs. The vehicle regression, including the LOD contract, passes 54/54 on them. The driving trials ran before the rebuild.
