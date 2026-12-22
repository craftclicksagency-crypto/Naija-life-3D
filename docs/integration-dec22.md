# integration/dec22: development checkpoint of 22 December 2026

A development branch, not a release. It starts from Crusher's `checkpoint/crusher-dec21` (`3546243`), which itself sits on
`integration/dec18` (`47d0899`), so both developers' work is here. It must not be deployed: `vercel.json` turns off Git
deployments for this branch.

## What is in it

- Everything on `checkpoint/crusher-dec21`, unchanged: the recovery documents in `docs/` and the inert `.snapshot` copies in
  `recovery/` (review material only; see `docs/CRUSHER_RECOVERY_CHECKPOINT.md`).
- Sulex's local work from 19 to 22 December, as one copy without the files listed below:
  - one connected city: Abuja Estate inside Wuse II, the Abuja Gate on the road from New Dawn, Adzope Crescent (the town
    model itself stays local, see below), roadside lights, trees and signals;
  - New Dawn Community as every new player's start, the starter room, housing, home rest and the home poses;
  - day, night and weather; the game's own songs; the steering wheel, pedals and speedometer; vehicle lamps;
  - the taxi and traffic fixes after 18 December; the Android performance work (low-detail models for phones);
  - Wuse II buildings and furnished rooms; three new building models the owner made in Meshy (22 Dec 2026):
    `assets/models/buildings/Building.glb`, `NL bank 01.glb`, `Niger Life building 001.glb`.
- One fix made while preparing this branch: New Dawn's rooms on the west side are drawn only when their model is on the
  machine (`__SLUM_KIT__` in `apps/client/vite.config.ts`, like `__TOWN_MODEL__`). Before, a copy without the model stopped
  at "Preparing New Dawn Community" in development. With the model (the owner's machine and test app) nothing changes.

Roads and buildings of Wuse II come from OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0).

## What is not in it, and why

| Left out | Reason |
|---|---|
| Models, low-detail copies and pictures of the 12 uploaded cars (list in `withheldVehicles.ts`) | No source page, creator or licence recorded |
| `models/dev-only/` (New Dawn's room kit, the Adzope Crescent town) | Not licensed for distribution (git-ignored, as before) |
| Painted source copies of the city cars (`apps/client/public/models/vehicles/* (badges painted out).glb` and the like) | Size; source models, not loaded by the game |
| Source models over 95 MB: four trees, `Clinic.glb`, `Meshy_AI_Autumn_Hearth_Haven…glb`, `Golf_Cart.glb` | GitHub's file limit. The game uses the smaller models built from them, which are here |
| The owner's Sketchfab uploads of 21 Dec (`Market El Naija`, `NaijaLyfe*`, clubs) | Git-ignored: local game only |

## How the 12 cars are handled

As on `integration/dec18`: `apps/client/src/world/vehicles/withheldVehicles.ts` is the one list and the fleet (`fleet.ts`)
leaves those cars out, so the dealership, traffic, previews and loaders never offer them or ask for their files. The
Century carries the President; a saved game that owns one keeps it, shown as not yet available to drive. Their entries are
also left out of `engine/scene/lowModels.json`. The release gate is unchanged and still blocks them, the 1997 Century and
the 1987 Supra.

## Checks on this branch (22 Dec 2026)

- `npm run test:geo`: 463 tests, 455 passed, 2 failed, 6 skipped. The two failures are the same as on the local branch (the Auto Drive lane check,
  0.85 m, and place record `n5906529685` missing from the raw download). Six tests are skipped: five measure the withheld
  cars' files, one the town model. Geo tests need the raw downloads, which are not in Git (`npm run geo:fetch`).
- `npm run build` passes.
- `tests/perf/withheld-vehicles.spec.ts` passes on desktop, phone portrait and phone landscape (dev server). Its start-screen
  wait was raised from 20 s to 240 s, as in `new-dawn-start.spec.ts`, because the world now loads behind the start screen.
