# integration/dec18: development checkpoint of 18 December 2026

A development branch, not a release. It starts from `main` (`1de9d99`) and must not be deployed publicly.

## What is in it

- Copies of five local commits (Android project and estate expansion, Gost and the restaurant kitchen, the new Gost, the
  uploaded cars' data, the vehicle rigs), each without the files listed below.
- Wuse II Stages B to C.3: the estate joined to Wuse II, the road network of the built sections, the connector squares and
  the map. Roads come from OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0); terrain and imagery sources and their
  attributions are in `data/geo/tiles/*/manifest.json`. New sections have roads only; their buildings are not built.
- A release build keeps cars without a verified licence out of traffic and motorcades (`gameplay/releaseFleet.ts`), and the
  licence register has the stricter results of the 17 December marks audit.

- Cleaned copies of ten city cars, with badges and lettering painted out, and detail levels (F08.2) for nine vehicles. The
  owner made these models in Meshy AI Pro. Ten of the records stay unresolved because of car brands and body shapes, so a
  release build is still blocked.
- New Dawn Community and the road to it (H01 to H03), **unfinished**: new players do not start there. Its rooms on the west
  side use a model without a licence, which is not in this repository, so they are missing in development too.
- The first bridge (C.4-A to C.4-A.2), **a development preview, not in the game**: `?bridgePilot`. C.4-A.2 awaits approval.
- A fix for a taxi that never set off (`gameplay/taxiDriver.ts`, `tests/perf/taxi-second-ride.spec.ts`).
- Fixes for journeys that got stuck: road surfaces at the edges of the new sections no longer rise into walls; estate traffic
  goes round the estate's loop instead of stopping for good in its lane at the end of the road; traffic enters a junction only
  when it can get all the way through, gives way to the player's car crossing, lets side roads take their turn, and whole
  queues back out of a standoff; traffic finds more road before its route ends (`gameplay/trafficRoutes.ts`) instead of parking in the
  lane, and backs up once for a standing car across its way; a car parked with its nose over the road's edge can drive off again; and a taxi passenger gets out onto the pavement where there is one beside the door.

## What is not in it, and why

| Left out | Reason |
|---|---|
| Models and pictures of 12 cars: `escalade_2021`, `land_cruiser_2022`, `bmw_7_e38`, `suburban`, `maybach_vision6`, `cyber_car`, `defender_130`, `eqs_580_2021`, `civic_type_r`, `cullinan`, `dawn_2016`, `cybertruck` | No source page, creator or licence is recorded |
| Two further uploaded models kept outside the game files | Rights not confirmed |
| Seven source models over 100 MB: `Clinic.glb`, `Meshy_AI_Autumn_Hearth_Haven_20261118_texture.glb`, four trees, `Golf_Cart.glb` | GitHub's file limit. The game uses the smaller models built from them, which are here |
| The first upload of Gost's source model | Replaced by the second one, which is here |
| Original car models, painted source models, and one unidentified G63 | Size, and rights not confirmed |

None of these files is anywhere in the commits this branch adds to `main`.

## How the 12 cars are handled

`apps/client/src/world/vehicles/withheldVehicles.ts` is the one list. The fleet leaves those cars out, so the dealership,
the Help screen, traffic, previews and loaders never offer them or ask for their files.

- The Century carries the President in the convoy instead of the Escalade, with the second Jeep as escort, as before
  16 December.
- A saved game that owns one of them keeps the car, its plate and its place. My Cars says it isn't available to drive yet.
- Their measurements, specs, rigs and prices stay in the code, so a cleared car needs only its files, a licence record and
  its line removed from the list.

The release gate is unchanged: it still blocks these 12, the 1997 Century and the 1987 Supra.

## Tests that are skipped

Five tests in `tests/geo/uploaded-cars.test.ts` and `tests/geo/vehicle-rig.test.ts` are reported as skipped. Four of them
measure the 12 cars' model files; the fifth checks that the Escalade carries the President.
`tests/geo/withheld-vehicles.test.ts` and `tests/perf/withheld-vehicles.spec.ts` check the behaviour above instead.

Some geo tests read the raw map downloads, which are not in Git (`npm run geo:fetch`). Two tests fail on this branch and on
`main` alike: the Auto Drive lane check (0.85 m) and one place record missing from the raw download (`n5906529685`).

A third fails because of this branch's new sections: the main road network holds 99.2 % of the built length, where the test asks
for more. The convoy job's play test (`tests/perf/mvp03-convoy-escort.spec.ts`) fails at step 2 on this branch and on `main` alike.

## Deployment

`vercel.json` turns off Git deployments for this branch, and the Vercel project builds production only.
