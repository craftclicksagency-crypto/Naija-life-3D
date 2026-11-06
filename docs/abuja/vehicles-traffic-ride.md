# Vehicles, traffic, signals, horns and the ride (2026-10-27/28)

Nothing was committed, pushed, merged or deployed.

## 1. Vehicle defects found by measurement, and their causes

A new diagnostic (`tests/perf/vehicle-diag.spec.ts`) drives a car in Wuse II (Auto Drive, then manual driving) and books a ride. On every frame it records each drawn car against the ground and against its own parts:
- the bottom of each tyre against the ground under it;
- the body's height change from one frame to the next;
- each drawn wheel node against its measured hub;
- frames in which the car has no visible mesh;
- an event log of jumps and level-of-detail switches.

Results are written to `test-results/vehicle-diag/<label>-<project>.json`.

| Defect (measured before) | Root cause | Fix |
|---|---|---|
| Wheels in the air or in the ground: tyre bottoms more than 5 cm above the ground in 11–13 % of wheel-frames (worst 26 cm), more than 5 cm into it in 7 % (worst 18 cm) | A car's height was the ground under its centre only, with no pitch or roll. On sloped terrain one axle floated while the other sank. | `world/vehicles/carPose.ts`: the body takes the plane through the ground under its four tyres (height = mean of the contacts, pitch front against rear, roll left against right), eased like a stiff suspension (rate 15/s). A placement snaps. `vehiclePlacements.vehicleTransform` applies pitch and roll. |
| The car shook in place: height flipped ±9–13 cm while it moved about 2 cm per frame at one spot (−1795, −1016) | The same single centre sample, standing across a step in the ground, landed on alternate sides of it | The same fix (four contacts, eased) |
| Cars blinked when switching level of detail: the newly loaded model was drawn for one frame at the world origin (logged as a 2 km jump). The ride car's first frame was drawn there too. | The cloned model was positioned only in its first `useFrame`, after its first draw | `FleetCar.tsx`: the model is placed at the car's pose when it is created |
| Moving cars passed through each other: the ride car had no collider while moving, and the player's own car had none while driven | Car colliders were static grid polygons, removed while a car was in use | `engine/physics/collision.ts`: moving-car colliders (`setDynamicPolygon`), updated every step. A car skips its own collider while it is stepped (`ignoreDynamic`, `withoutDynamic`). They are seen by walking, car physics, Auto Drive and the ride car, but not by camera or sight rays. |
| The ride car could stop with the player standing in its way | Pickup spots were allowed from 3 m away | Pickups are at least 6 m from the player |
| The character "did not enter the car" | The player was hidden the moment they were seated (no sitting clip, no doors), and the ride car pulled away at once | Seated figures and the boarding transition (section 3) |

**Found by the regression and fixed:**
- The ride car's pickup could lie past the player on a narrow street, so the car stopped short in front of them. Now the approach route never passes within the car's sensor reach of the player.
- The pickup could lie past the Estate Link gate. Walking to the door then changed area, which ends the booking. Now the stop and a margin round it must be in the player's area.
- Traffic stopped for good behind anything in its lane: a parked car, a waiting ride car, or a traffic car whose route had ended. The ride car and the player's car then queued behind it forever, and a ride was refunded.
  - Traffic now passes stationary non-traffic obstacles on the left, where the whole manoeuvre stays on the asphalt and nothing is coming.
  - A car stopped at the end of its route counts as parked, for traffic and for Auto Drive alike.
  - Routes are extended much harder.
  - A car holding a junction but stuck before it gives the junction up after 6 s.

**Checked and found fine:**
- Wheels stay on their hubs radially (at most 8 mm). The pivots sit 5–7 cm along the axle from the tyre centre, which doesn't move a spinning wheel.
- The owned car had no level-of-detail gap.
- The old "bonnet under the camera" screenshot came from the first-person view at the door, not from a defect.

## 2. The ride (ride-hailing) car

- **Model:** the 1982 Mercedes-Benz W201 only (already the only model with the taxi role). It keeps its own paint and body.
- **No taxi markings:** the roof sign and green stripes are removed. There is no branding.
- **Name:** the service is called **Ride** in the game. Drivers are fictional (a first name and initial). Plates are in-game identifiers (`GME 123 AB`). Neither is a real person or registration. It is not presented as any real company or partnership.
- **Interface:**
  - the map's journey panel (Ride: fare first, request);
  - a phone app, **Rides** (where to, which opens the map on the place; the booked car, plate and driver; distance; cancel for free);
  - the HUD panel: car, plate, driver, how far away, "Getting in…", the ride with metres to go, and a receipt (paid once, wallet, receipt number);
  - the car's position on the minimap while it approaches and during the ride.
- **Payment rules unchanged:** charged once at boarding, free to cancel before, refunded if the ride can't be completed (`gameplay/taxiTrip.ts`).

## 3. Driver, passenger and boarding

- **Seated figures (`character/SeatedFigure.tsx`, `character/animation/seatedPose.ts`):**
  - The citizen rig is the game's only licensed character, so the NPC driver reuses it and looks like the player model.
  - The pose is set on its skeleton: the torso reclined about 10°, two-bone IK for the limbs, hands on the measured steering-wheel rim at ten to two, and feet on the footwell floor (just under the wheel hubs).
  - The hips sit on the seat, and the body is lowered if the head would come within 10 cm of the roof.
  - The figures are children of the drawn car (they move with it exactly) and cast no shadow.
  - The driver's hands follow the wheel up to ±1 rad. Beyond that the hands hold (a real driver would shuffle).
  - Checked on all six cars in `?fleetPreview&occupants` (side, `driver` and `cabin` views). In the game the test measures head under the roof, feet on the floor and hands at the wheel.
- **Who is drawn:**
  - the ride car's driver, and each traffic car's driver;
  - the player in their seat in the third-person view. In first person the camera is at their eye and the figure is hidden.
- **Left-hand drive:** all six cars have the wheel on the +X (left) side, measured. Drivers sit there. The player boards the ride car at a rear passenger door and is never given its driver's seat.
- **Boarding (`gameplay/boarding.ts`):**
  - The models have no separate doors, so **no door opens**; that would be invented.
  - Entering, 0.9 s: the player turns to the door where they stand, fades out there, and fades in on the seat.
  - Leaving, 0.7 s: the reverse, onto the safe exit spot on the pavement.
  - The ride car pulls away only once boarding is over.
  - "Get in · pay ₦…" appears at the passenger door (E, or tap the prompt) as well as on the panel.

## 4. AI traffic (`gameplay/trafficCore.ts`, `gameplay/traffic.ts`, `world/vehicles/TrafficLayer.tsx`)

- **Movement:** each car follows the right-hand lane of a planned road route along its arc length, so it cannot leave the road. Speed comes from the Intelligent Driver Model, the standard car-following model:
  - gentle acceleration (1.4 m/s²) and a 1.3 s time gap;
  - a hard stop before the last 0.5 m;
  - slower in bends (a lateral limit of 1.6 m/s²);
  - city speeds of 29–38 km/h.
- **What it stops for:**
  - the car ahead;
  - any obstacle in the lane: the player on foot, the player's car, parked and ride cars;
  - a red light, or amber it can stop for comfortably;
  - the end of its route.
- **Junctions:** a car must hold the junction to enter it, first come first served. Cars arriving the same way may follow through. A car on the minor road also waits while a car on the major road (by OSM class) is close.
- **Spawn:**
  - through roads only (no service lanes or car-park aisles), 70–230 m from the player;
  - out of sight when closer than 150 m;
  - at least 14 m from any car or the player;
  - never in front of the player.
- **Removal:** out of sight and more than 280 m away (or more than 380 m in any case), or stuck out of sight. A car is never removed in view nearby.
- **Models:** the four cars with verified licences (W201, GR Corolla, E36, Firebird), never the Century or Supra (unresolved). They use the collection's levels of detail.
- **Density:** 6 on desktop and 4 on touch devices. It drops to 2 while the frame rate stays under about 30 fps, and recovers above about 45 fps.
- **Passing:** held 2.5 s by something that stays put and isn't moving traffic (a parked or waiting car, a person in the lane), a car passes it on the left at up to 4 m/s, with 0.5 m clearance. It does so only where the whole manoeuvre stays on the asphalt, clear of everything else, with nothing coming for 30 m beyond. Otherwise it waits.
- **Interaction with other systems:** traffic is a moving-car collider for everyone else. Auto Drive and the ride car wait behind traffic and never overtake it (`soft` obstacles), and waiting in traffic doesn't hand back control early.
- **Not saved:** traffic is created afresh around the player.

## 5. Traffic signals (`gameplay/trafficSignals.ts`, `gameplay/signalsWorld.ts`, `world/wuse2/StreetFeatures.tsx`)

- **Where:** only at OpenStreetMap signal nodes. The four heads at Aminu Kano Crescent / Kashim Ibrahim Way in the east tile form one junction (heads within 60 m).
- **Control:** each head controls the traffic that passes it heading into the junction. Its stop line is at the head, and a stripe is painted across the approach half of the road (APPROXIMATE).
- **Timings: FICTIONAL GAME TIMINGS**, not official Abuja signal data. OSM has no timing. Each road gets green in turn: 18 s green, 3 s amber, 2 s all-red. Two roads are never green or amber at the same time (tested over a full cycle).
- **Lamps:** the heads are lit by the live aspect.
- **Who obeys:** traffic, Auto Drive and the ride car stop at red. The player's own driving is not policed.
- **Platforms:** it works the same on desktop and mobile; there is no input involved.

## 6. Horns and sound (`engine/audio/audio.ts`, `engine/audio/horn.ts`, `gameplay/playerHorn.ts`)

- **The sound:** synthesised with Web Audio (two detuned tones around 410 and 492 Hz, soft-clipped and band-passed). No audio file, nothing to license.
- **Position:** played at the car, fading with distance (inverse, full within 4 m, silent beyond 150 m). The listener follows the camera.
- **Player:**
  - hold H, or the **Horn** button on touch screens;
  - at most 2 s per press, a new press only after 0.25 s, and only the driver has one.
- **AI:**
  - a traffic car honks only after being held for 4 s by something that isn't traffic (the player, a car left in its lane), with a short double tap;
  - once per car every 15 s, one AI horn at a time in the whole world, and at least 3 s between AI horns;
  - a car waiting in a queue or at a light never honks.
- **Settings:** Sound effects volume and Mute (saved on this device), plus a master limiter.
- **Clean-up:** horns stop when a car is removed or the area unloads.

## 7. Tests

- `tests/geo/traffic.test.ts`:
  - free driving, following without contact, an obstacle with the horn's limits, red and amber;
  - junction priority (never two conflicting cars in it; the minor road yields), bends, path extension and determinism;
  - the real Wuse II network: 6–8 cars over 90 s stay on the carriageway, never overlap and keep moving;
  - the four mapped signal heads: one junction, never green together, each head controls its own approach.
- `tests/geo/car-pose.test.ts`: tyres on a compound slope, a kerb under one wheel (no jump), snap and tilt cap.
- `tests/geo/boarding.test.ts`: the cross-fades and their timing.
- `tests/perf/vehicles-traffic.spec.ts`: sections A–D of the header, with screenshots in `test-results/visual/vehicles/` and time-sequenced traffic positions in `<project>-traffic-positions.json`.
- `tests/perf/vehicle-diag.spec.ts`: the before and after measurements above.
