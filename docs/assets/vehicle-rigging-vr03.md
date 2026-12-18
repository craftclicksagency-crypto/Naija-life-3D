# VR03: the owner's car uploads of 18 Dec 2026, rigged to drive

Status: **pilot** (rigged and driven in development, awaiting the owner's acceptance). Release is **blocked** for all
five: no source page, creator or licence was given, and the files carry none (see the licence section).

## The five cars

| Fleet id | Name in game | Length | Near / mid / far triangles | Cabin | Steering wheel |
|---|---|---|---|---|---|
| `eqs_580_2021` | 2021 Mercedes-Benz EQS 580 4MATIC | 5.216 m | 35.9k / 17.6k / 4.0k | modelled (low detail) | inside the body mesh: does not turn |
| `civic_type_r` | Honda Civic Type R (FK8) | 4.557 m | 144k / 46k / 4.0k | modelled | own node: turns |
| `cullinan` | Rolls-Royce Cullinan | 5.341 m | 161k / 45k / 4.0k | modelled | own node: turns |
| `dawn_2016` | 2016 Rolls-Royce Dawn | 5.285 m | 124k / 41k / 4.0k | modelled, roof down | own node: turns |
| `cybertruck` | Tesla Cybertruck | 5.683 m | 7.7k / 7.1k / 4.0k | modelled (low poly) | yoke inside the body mesh: does not turn |

Lengths are the real cars'. The built wheelbases match the real ones within 3% (checked in
`tests/geo/uploaded-cars.test.ts`). The Civic and the Cullinan stay above the 40k near-triangle target: the pipeline keeps
a car whole rather than damage it, as it did for the 16 Dec Escalade and Land Cruiser.

## Pipeline

1. The raw files were moved from the repository root to `assets/source/vehicles/` (git-ignored, never shipped).
2. `tools/asset-pipeline/uploaded-cars-config.mjs`: one entry each (SHA-256, nose direction, real length, budgets).
3. `node tools/asset-pipeline/build-fleet.mjs --uploaded <id>`: near (interior, wheel and steering-wheel nodes), mid and
   far models in `apps/client/public/models/vehicles/collection/`, measured specs in `world/vehicles/uploadedFleet.json`.
   `vehicle-lib.mjs` now also drops a source's animations along with its skins. Only the Dawn has any (15 door and
   roof clips), and keeping them made its far model 0.60 MB instead of 0.06 MB. No other car's output changes.
4. Dealership pictures: `tools/asset-pipeline/render-dealer-previews.mjs` into `models/vehicles/previews/`.
5. Game specs (`fleetSpecs.ts`) and dealership prices (`gameplay/vehicleEconomy.ts`, game values).

## Rigging method

Each car was measured on its own near model:

- `measure-vehicle-cabin.mjs --uploaded`: body sides, cabin centre line and windscreen base. The new `--uploaded` switch
  reads `uploadedFleet.json`; without it, the tool is unchanged.
- Side and cross sections (plane cuts): cushions, backrests, floor, dashboard and steering wheel.
- Vertical rays at each seat's hip point: cushion height and roof skin.

Rules applied:

- The seat (hip-point base) sits on the measured cushion. The hips go 0.2 m (driver) or 0.15 m (rear) ahead of it, just
  in front of the backrest.
- The driver sits in line with the steering wheel, with the hips 0.35–0.65 m behind it.
- The front passenger mirrors the driver across the car but keeps their own measured cushion height. The Civic's and the
  Dawn's passenger cushions sit 6–7 cm higher in the models.
- The Dawn's roof is down. Its occupants' roof is a nominal 2.2 m (as for a motorcycle), so nothing lowers the heads.
- No first-person seat view: user-supplied models never get one (existing rule in `seatEyeLocal`).

`tests/geo/vehicle-rig.test.ts` (the VR03 tests) measures every value again on the model. It checks:

- cushions under the hips;
- the roof skin and head room, or the open top;
- the floor under the driver's feet;
- a steering rim around the recorded centre;
- body sides and cabin centre;
- boarding points and exits outside the body.

## Gameplay check

The VR02 drive spec was copied to `.local/vr03/vr03-drive.spec.ts`, which reads `uploadedFleet.json`, and run in the real
game through the existing engine with `?vehiclePilot=<id>`. The run covers:

- boarding at the driver's door, with the car still while boarding;
- driving forward, braking to a stop and reversing within the car's limit;
- steering, with the drawn front-wheel angle matching the simulation;
- parking and exiting beside the car;
- the passenger seat, where a passenger cannot drive;
- no purchase and no wallet change.

The pilot is development-only and never clears a model for release. Results are in the milestone report.

## Licence

Release is blocked for all five. The concerns found in the files are recorded under `uploads` in
`assets/licences/vehicles.json`. That list is not made of licence records: the gate reports "no licence record" for each
car until a verified record is added to `vehicles`.

- **EQS:** its mesh names follow a commercial racing game's asset naming.
- **Dawn and Civic:** their names (`Calliper1_Gloss_A(Clone)`, `Wheel1A_3D`, `PlateEU_a_0_[plateeu_fm]`) point the same way.
- **Cybertruck:** a Sketchfab export; the page was not given.
- **All five:** makers' names, badges and designs are trademarks.

Ripped game assets cannot be cleared by a licence search. They need replacing before release.

## Limits

- **EQS:** some window glass is opaque black in the source. Its steering wheel is fused into the body mesh, and its
  steering-column direction was not measured (W201 value used).
- **Cybertruck:** the yoke is fused into the body mesh, and its column direction was not measured (W201 value used).
- **Dawn:** two doors, so its rear seats have no boarding point of their own, as in the other two-door cars. Its rear seats
  are tight.
- **Civic and Dawn:** the steering wheel sits close to the seat, so the driver's arms are bent.
- **Doors:** every door is part of the body. Boarding uses the aligned transition, with no door animation.
