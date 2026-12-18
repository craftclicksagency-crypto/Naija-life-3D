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

## What is not in it, and why

| Left out | Reason |
|---|---|
| Models and pictures of 12 cars: `escalade_2021`, `land_cruiser_2022`, `bmw_7_e38`, `suburban`, `maybach_vision6`, `cyber_car`, `defender_130`, `eqs_580_2021`, `civic_type_r`, `cullinan`, `dawn_2016`, `cybertruck` | No source page, creator or licence is recorded |
| New painted copies of ten city cars (`bus_city`, `car_4k`, `car_d`, `car_two`, `city_car`, `city_jeep`, `patrol`, `puch`, `sport_porsche`, `star_limo`) | Their licence records are still unresolved. The versions already on `main` stay in use |
| Two further uploaded models kept outside the game files | Rights not confirmed |
| Seven source models over 100 MB: `Clinic.glb`, `Meshy_AI_Autumn_Hearth_Haven_20261118_texture.glb`, four trees, `Golf_Cart.glb` | GitHub's file limit. The game uses the smaller models built from them, which are here |
| The first upload of Gost's source model | Replaced by the second one, which is here |
| Vehicle detail levels (F08.2), the elevated interchange pilot (C.4-A), the New Dawn Community plans (H01, H02) | Not finished, or not approved for a commit |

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

## Deployment

`vercel.json` turns off Git deployments for this branch, and the Vercel project builds production only.
