# VR01: Functional vehicle rigging pilot (City Hatch)

17 December 2026. Scope: the rigging pilot only. The rental system and the parked-car changes are **not** part of
VR01 and were not started. Nothing was committed or pushed.

## 1. Summary

- The 15 city vehicles already register through the vehicle adapter, and the existing engine can drive them. A player
  still can't drive one in normal play, because the world never offers one as an enterable car (§2).
- The City Hatch (`city_car`) is now rigged as a development-only pilot. Its measured rig is in
  `apps/client/src/world/vehicles/vehicleRigs.ts`, and the existing `fleetSpec` → adapter → occupancy / driving /
  rendering chain uses it. No second driving system was added.
- In a development build, `?vehiclePilot=city_car` parks one working City Hatch at the kerb by the Estate spawn. It
  was driven in the real game on desktop and on two phone layouts: boarding, forward, braking, reversing, steering,
  parking, exiting and the passenger seat (§7).
- The pilot is compiled out of production and release builds. It changes no licence status: `city_car` stays
  `unresolved`, and the release gate still blocks it (§8).

## 2. Why the city vehicles cannot be driven (root causes)

Reproduced in the game on 17 Dec 2026 (`test-results/ui-shots/vr01-repro.spec.ts`, screenshots `png/vr01/repro-*`).

1. **No enterable instance in the world.** A car can be entered only when its placement is `drivable`
   (`gameplay/vehicleOccupancy.ts`, `usable`). Only two kinds of placement are drivable:
   - owned cars (bought at the dealership);
   - the street cars in `STREET_CAR_SEEDS` (`world/vehicles/FleetVehicles.tsx`). All eight seeds use the original
     cars (W201, M3, GR Corolla, Firebird).

   Players see the city vehicles only as:
   - AI traffic, which can't be entered;
   - traffic that ran out of route, which stops in its lane as a "parked" collider that can't be entered either
     (`gameplay/traffic.ts:319`; found by the Stage C.3 session);
   - motorcades;
   - the dealership.
2. **Once owned, they work.** A City Hatch bought through the development dealership hook entered and drove under the
   existing engine (24 km/h on the HUD, braking, reversing at the 5 m/s cap). So the engine was not the blocker.
3. **The models are not cabins.** All 15 are Meshy single-shell bodies with one material. They have:
   - no door, glass, seat, dashboard or steering-wheel meshes;
   - windows painted on the texture.

   As a result:
   - the seated player disappears inside the opaque body;
   - no first-person seat view is offered (`seatEyeLocal` returns null for `user-supplied` models);
   - the driver's hands have no wheel to hold.
4. **Seats, doors and steering were generic estimates, never checked against each body.** Without a measured
   steering wheel, `fleetSpec` places the driver behind an assumed wheel at `[0.36, 0.8, length × 0.08]`. Every city
   car has `drive: "unknown"` and `steering: null`.

## 3. Audit of the 15 city vehicles

Measured from each near model (`.local/vr01/audit15.mjs`, read only). Column notes:

- **Cabin tris:** body triangles inside the cabin volume. 0 means an empty closed shell.
- **Body offset:** the body's centre line at seat height, relative to the wheel track.
- **Pivots:** wheel pivot nodes on the measured hubs.
- **Tyre contact:** tyre bottoms at y = 0.

| id | name | licence | parts | cabin tris | body offset (m) | pivots | tyre contact | steering mesh | LOD set |
|---|---|---|---|---|---|---|---|---|---|
| bus_city | Abuja City Bus | unresolved | body + 4 wheels | 3118 | −0.061 | ok | ok | none | 4 |
| star_limo | Celebrity Executive SUV | unresolved | body + 4 wheels | 0 | 0.000 | ok | ok | none | — |
| sport_porsche | Zuma GT | unresolved | body + 4 wheels | 0 | +0.001 | ok | ok | none | — |
| car_two | Capital SUV | unresolved | body + 4 wheels | 0 | +0.001 | ok | ok | none | — |
| police_one | Police Response | verified | body + 4 wheels | 33 | −0.018 | ok | ok | none | — |
| patrol | Police Patrol | unresolved | body + 4 wheels | 0 | +0.003 | ok | ok | none | — |
| police_two | Security Interceptor | verified | body + 4 wheels | 2282 | +0.001 | ok | ok | none | 4 |
| bike_city | Midnight Rider | verified | body + fork + 2 wheels | (open) | −0.006 | ok | ok | n/a | — |
| bike_sport | Circuit Sport Bike | verified | body + fork + 2 wheels | (open) | +0.005 | ok | ok | n/a | 4 |
| city_jeep | Sahel Trekker | unresolved | body + 4 wheels | 0 | 0.000 | ok | ok | none | — |
| **city_car** | **City Hatch** | **unresolved** | body + 4 wheels | **0** | **−0.058** | ok | ok | none | — |
| puch | Kestrel RS | unresolved | body + 4 wheels | 7888 | 0.000 | ok | ok | none | — |
| sport_gt | Crimson GT | verified | body + 4 wheels | 12 | 0.000 | ok | ok | none | — |
| car_4k | Onyx Touring | unresolved | body + 4 wheels | 0 | +0.001 | ok | ok | none | — |
| car_d | Copper Touring | unresolved | body + 4 wheels | 0 | +0.001 | ok | ok | none | — |

Notes:

- The bus, Security Interceptor and Kestrel RS have some geometry inside the cabin volume. It may be a partial
  interior or inner panels, and needs a visual check before those three are rigged.
- `city_car_near.glb` also carries eight unused Meshy bones (found by the Stage C.3 session). They are harmless and
  are not used by the rig.

For comparison, the **Mercedes W201** (the reference rig) has:

- 21 materials, including real glass and interior;
- a measured `steering_wheel` node (centre `[0.333, 0.757, 0.473]`, axis `[−0.01, −0.528, 0.849]`, radius 0.186);
- wheel pivots on the hubs;
- seats behind the measured wheel;
- see-through glass handled by `prepareCabin`.

## 4. The City Hatch rig

### What was separated

| Part | Result |
|---|---|
| Wheels | Already separate (`wheel_FL/FR/RL/RR`, pivot on each hub, built by `tools/asset-pipeline/rig-city-fleet.mjs`). Verified: pivots within 5 mm of the hubs, tyres on y = 0. |
| Body | Already its own node (`body`). |
| Steering | Front wheels steer about the vertical axis at their hubs. This is drawn by `FleetCar` from the simulated steer, and the test checks the drawn angle against the simulation. The model has **no steering-wheel mesh**, so none is turned. |
| Doors | **Not possible.** The doors are part of one closed shell with one 4096 px texture. Cutting them out would open holes into an empty body with no door edges, jambs or interior. Boarding uses the existing aligned transition (`gameplay/boarding.ts`); no door rig is faked. |

### Measured values (`vehicleRigs.ts`, checked against the GLB by `tests/geo/vehicle-rig.test.ts`)

| Value | City Hatch | Before VR01 (generic) |
|---|---|---|
| Cabin centre line | x = −0.045 (measured −0.046) | x = 0 (wheel track) |
| Driver seat | [0.315, 0.45, −0.29] | [0.36, 0.45, −0.27] |
| Front passenger | [−0.405, 0.45, −0.29] | [−0.36, 0.45, −0.27] |
| Rear seats | [0.315 / −0.405, 0.45, −1.19] | [±0.36, 0.45, −1.17] |
| Steering pose target (hands only, no mesh) | centre [0.315, 0.82, 0.33], axis [0, −0.42, 0.91], r 0.18 | none: hands not posed |
| Roof over driver / rear seat | 1.38 / 1.33 m | not checked |
| Beltline at the cowl (z = 1.0) | 0.93 m | not checked |
| Body sides at seat height | +0.82 / −0.91 m | not checked |
| Door access points | ±1.48 m at the front and rear doors, reach 1.25 m: all ≥ 0.3 m outside the body, between the axles | same |
| Exits | driver / passenger sides (front and rear), behind, in front: all clear of the body | same |
| First-person eye | none: closed cabin (`firstPerson: false`) | none |
| Collision box | 4.32 × 1.96 × 1.41 m (includes the mirrors) | same |
| Handling | unchanged game tuning: 24 m/s, reverse 5 m/s, accel 8.5, brake 15, lock 0.58 rad, wheelbase 2.656 m | same |

The test re-measures the following and fails if any rig value drifts from the model:

- head room at every seat: at least 0.8 m from seat to roof;
- seat width between the body sides;
- the steering position behind the cowl and under the beltline;
- access points outside the body;
- exits clear of the body;
- wheel pivots and tyre contact.

Seats were derived as follows:

- the driver sits behind the steering position;
- the rear seats sit 0.9 m behind the front seats;
- every seat mirrors about the measured cabin centre.

Left-hand drive puts the driver on +X.

### Limits recorded in the rig

- People inside cannot be seen from outside, because the windows are painted. In the x-ray views they sit correctly
  (`png/vr01/preview-after-city_car-xray-*.png`).
- The body sits 4–5 cm toward −X of the wheel track. This is a generation artefact: the +X tyres stand slightly proud
  of the door skin. Moving the wheels would break the symmetric track that the physics and LODs use, so it is recorded,
  not changed.

## 5. Integration (no competing system)

- `world/vehicles/vehicleRigs.ts` (new, pure): the rig standard and the City Hatch rig.
- `world/vehicles/fleetSpecs.ts`: a rigged car uses its cabin centre and steering position. Every unrigged car gets
  exactly the seats, doors and exits it had before (tested).
- `world/vehicles/fleet.ts` (`seatGeometry`): the driver's hands go to the rig's steering pose target when the model
  has no measured wheel.
- `dev/vehiclePilot.ts` (new, pure) and `world/vehicles/FleetVehicles.tsx`: the development pilot, added as one more
  street-car seed only when `import.meta.env.DEV` and `?vehiclePilot=<rigged id>`.
- `dev/FleetPreviewScreen.tsx`: `&rig` draws the rig anchors on each car:
  - collision box, white wireframe;
  - seats, blue;
  - door access points and their reach, green;
  - exits, orange;
  - eye, magenta.

  `&xray` shows the body at 30 % opacity, for checking seated figures inside a closed body.

How to look at it:

- `npm run dev`, then open `/?vehiclePilot=city_car` and walk to the City Hatch at the kerb beside the spawn ("Drive
  City Hatch").
- `/?fleetPreview&only=city_car&still&occupants&rig&xray` shows the rig in the preview.

## 6. Player and data safety

The pilot is a street car:

- not owned and not bought;
- not saved;
- no wallet change.

The gameplay test compares balance, transaction count and owned cars before and after, and they are unchanged.

Beyond that:

- No database, account-service or server file was touched.
- No test was weakened.
- No vehicle model, licence record or manifest (`cityFleet.json`) was changed.

Backups of every affected file, with checksums, are in `.local/backups/VR01-2026-12-17/`.

## 7. Gameplay results

### 7.1 Setup and controls

Chrome with a GPU, development server, the pilot at Estate street s = 100 in the kerb lane.

- **Setup step:** the pilot is moved there with the existing `setup.placeCar` hook. The Estate bus stops in that lane
  near the spawn, and driving into it would have measured the bus, not the car.
- **Controls:** keyboard on desktop; the on-screen touch joystick on phones.
- **Measurements:** each manoeuvre is held until a measured result, because the physics steps at most 0.125 s per
  frame. "Forward" is displacement along the starting heading, not path length (on the portrait run the car reached
  the curve at the end of the street).

### 7.2 Results by viewport

| | desktop 1600×720 | portrait 390×844 | landscape 812×375 |
|---|---|---|---|
| FPS (headless, not a phone) | 37.7 | 58.6 | 58.1 |
| Boarding: car still during the transition; driver seat; driving HUD | pass | pass | pass |
| Forward | 68.9 m, 24 m/s (cap) | 7.8 m, 11.4 m/s | 14.9 m, 15.1 m/s |
| Brake to a stop from | 24 m/s in 2.0 s | 11.4 m/s in 2.1 s | 15.1 m/s in 1.5 s |
| Reverse | 3.8 m at −5 m/s (cap) | 4.0 m at −5 m/s | 4.0 m at −5 m/s |
| Steering: heading change; drawn front-wheel angle vs simulated | −80.2°; −33.1° vs 0.579 rad | −68.0°; −23.6° vs 0.412 rad | −49.6°; −20.3° vs 0.358 rad |
| Park and exit: player 1.64 m from the car's centre; car solid again; no drift over 3 s | pass | pass | pass |
| Passenger seat: boards; cannot drive; phones show no stick | pass | pass | pass |
| Wallet, transactions, owned cars unchanged; no page errors | pass | pass | pass |

Wall-clock times are under emulation on a shared machine, not phone measurements.

### 7.3 Other checks

- With left lock from the kerb lane the kerb stops the car at the road's edge: it does not mount the pavement
  (seen on an earlier desktop run; the final run overwrote that screenshot).
- The player gets out on the driver's side. After these manoeuvres the car stood on the carriageway, so the player
  stepped onto the road (u ≈ −0.4 to −0.7), not a pavement. The ride-hailing rule of exiting onto the pavement applies
  to the W201 taxi, which VR01 did not change.

### 7.4 Evidence

Screenshots (`test-results/ui-shots/png/vr01/`):

- `pilot-<viewport>-01-at-driver-door` … `08-passenger-seat`;
- `pilot-<viewport>.json` (the numbers above);
- `preview-before-*` and `preview-after-*` (rig views and x-ray; after: the driver's hands reach the steering
  position);
- `repro-*` (reproduction).

Evidence specs are `test-results/ui-shots/vr01-pilot.spec.ts` (gameplay), `vr01-preview.spec.ts` (rig views)
and `vr01-repro.spec.ts` (reproduction), run with `test-results/ui-shots/vr01.config.ts` (own dev server on port 5196).

## 8. Licensing

- `city_car` is `unresolved` in `assets/licences/vehicles.json`. The concern is the Cupra Leon body shape, held for an
  owner-approved legal review. VR01 did not change that record.
- The pilot exists only in development builds: `pilotRequest` returns null when `DEV` is false (tested).
- A rig's `status` (`pilot` / `accepted`) is an engineering state, never a licence state.

## 9. For Crusher: server-side vehicle definitions (requests, nothing changed)

The server (`apps/server/`) has no vehicle code today. Ownership, prices (`gameplay/vehicleEconomy.ts`), purchases
and saves are client-side. Before rentals or any server-trusted driving, these need Crusher's decision:

1. **Vehicle definitions on the server:**
   - type id and class;
   - capacity;
   - price and rental rate;
   - licence-cleared flag;
   - rig status.

   The server should refuse to sell, rent or spawn a type that is not cleared, so a release build cannot be bypassed
   by a modified client.
2. **Authorisation to drive:** who may enter a driver's seat. The candidates are:
   - an owner;
   - a renter, during the rental window;
   - a street car, if those remain;
   - a ride-hailing driver (NPC only).

   The server must also validate that request.
3. **Driving specification as data:**
   - handling (max speed, reverse, accel, brake, lock);
   - collision box;
   - seats.

   Should the server hold these (anti-cheat speed checks), or only the client?
4. **Persisted pose:** saves keep an owned car's parked pose (`vehicleOwnership.setPose`). A rental needs a return
   rule and a pose authority.

## 10. Applying the standard to the other vehicles

For each vehicle, in this order:

1. **Inspect:**
   - parts: `body`, `wheel_*` pivots on the hubs (bikes: `steer_FL` and `wheel_RL`);
   - steering-wheel, door and glass nodes;
   - cabin triangles;
   - body offset;
   - tyre contact.

   Use `.local/vr01/audit15.mjs`, or fold it into `tools/asset-pipeline/inspect-vehicles.mjs`.
2. **Measure** by ray casting:
   - cabin centre;
   - roof at each seat;
   - beltline at the cowl;
   - body sides;
   - cowl position.

   From those, choose the steering position (or use the measured wheel).
3. **Add the rig** to `vehicleRigs.ts`, with:
   - `doors`, `cabin` and `firstPerson`;
   - the limits, in plain words.
4. **Extend `tests/geo/vehicle-rig.test.ts`** to the new id. The same checks apply.
5. **Look at it** in `?fleetPreview&only=<id>&rig&xray&occupants`:
   - front, rear, top and side;
   - seated figures inside, heads under the roof.
6. **Drive it** with `?vehiclePilot=<id>` through `vr01-pilot.spec.ts` (`CAR` / `KEY` to be parameterised), on desktop
   and both phone layouts.
7. **Licence:** the rig changes nothing. Clearing is the owner's, through `assets/licences/vehicles.json`.

Per-vehicle notes:

- **Bikes:** the seats need a rider pose, not the car derivation. They have a single centreline seat already, and no
  doors.
- **Bus:** 24 passengers but only 4 seats defined. Its boarding door is at the front right. It needs its own seat
  layout and a check of its cabin geometry.
- **Police Response, Security Interceptor, Police Patrol:** decide whether players may own or drive these at all
  (owner decision).
- **Kestrel RS, Security Interceptor, bus:** inspect the cabin geometry first; a partial interior may allow see-through
  glass.
- **Every closed shell:** occupants stay hidden and there is no first-person view. A modelled interior needs a new or
  remodelled model from the owner (Meshy shells cannot provide one).

## 11. Known remaining defects

- Occupants of the City Hatch are invisible from outside (painted windows). There is no first-person view in it.
- No door opens, by design (fused shell).
- The 4–5 cm body offset is visible as slightly proud +X tyres.
- The pilot is only in the Abuja Estate. The other 14 city vehicles are unrigged.
- City traffic that stops at a route's end still becomes an unenterable "parked" car (to be handled with the
  parked-car work, not VR01).
- The release build still offers unresolved cars at the dealership (known since F08.1). The release gate blocks
  packaging regardless.
