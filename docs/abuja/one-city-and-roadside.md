# One city, and the roadside (19 December 2026)

Asked for by the owner on 19 December 2026. Both parts are in the same change.

## 1. Abuja Estate stands in Wuse II

- **Place.** The estate stands beside Sani Abacha Way, in Wuse II, drawn in the same scene as the district. From the
  estate you see the real streets; from the streets you see the estate. There is no loading screen and no change of
  scene at the entrance.
- **What did not change.** The estate keeps its own coordinates and its id `abuja-estate` in the code, so older saves open
  where they were made. `world/link/estateFrame.ts` places it in the Abuja frame, and `LinkWatcher.tsx` changes the
  player's coordinates as they cross the entrance.
- **What it is not.** The estate is a fictional place on real ground. OpenStreetMap maps no "Abuja Estate" there. Its
  ground covers parts of a few mapped service roads, and one closed stub was shortened.
- **The Abuja Gate** left the estate. It now spans the road from New Dawn Community at the edge of Wuse II
  (`world/link/CityGate.tsx`, `cityGatePlace.ts`), about 140 m inside the district boundary.
- **Adzope Crescent town** (`world/town`). The owner's town model, named after the real street beside it. Its centre is
  about 44 m over the official boundary, in Maitama. Buildings cannot be entered and there are no residents yet. The model
  is in `public/models/dev-only`: it ships only in the local game and the private test app, never in a release.
- **The pause at the entrance.** It came from shaders being rebuilt each time the number of lights changed. The number of
  lights now stays the same everywhere (`engine/scene/LampPool.tsx`): a lamp that is added borrows one of a fixed pool.

## 2. Street lights, trees and traffic lights

`tools/geo/build-roadside.ts` writes `public/geo/fictional/roadside.json`. Run `node tools/geo/build-roadside.ts` after
any change to roads, buildings, the estate, New Dawn or the town. A test fails if the file is out of date.

**Everything in this file is game decoration, placed by rule.** It is not mapped, and must never be described as the real
lights, trees or signals of Abuja. The 25 signals OpenStreetMap does map are still drawn from OpenStreetMap.

| | Count | Rule |
| --- | --- | --- |
| Street lights | 5,051 | Along every road, off the carriageway, clear of junctions, walls and doors |
| Trees | 10,347 | Behind the pavement, clear of junctions and buildings. The owner's four tree models |
| Traffic lights | 56 heads at 15 junctions | Where two differently named larger roads meet and no mapped signal is near |

- The rules keep 5 m clear around every mission and parking place, and leave the estate, New Dawn, the town and the gate
  as they were.
- **Cost.** Lights and trees are instanced and drawn only near the camera, nearer on weak phones. Night lamps are painted
  glows and pools of light, not real lights. All the traffic lights of a section are drawn in three meshes.
- **Off switch.** Build with `VITE_ROADSIDE=0` to leave the whole roadside out.
- **Junctions left without new signals:** those that lie across two sections, and Maitama Roundabout.

## 3. Road surface

Long road triangles cut through hills, so strips of ground showed through the asphalt. `world/wuse2/geo/drape.ts` now
splits any road triangle whose edge leaves the ground by more than 3 cm.

## 4. Older saves

New saves carry `city: 2`. A save without it is from before this change (`world/link/movedCity.ts`): a player who stood in
Wuse II on ground the estate now covers opens at the estate's starting place, and a car parked there, or where the town's
houses now are, stands on the estate's main street. Everything else in the save is kept.
