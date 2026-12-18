# H01 technical handoff for Crusher

Status: **proposal, nothing implemented** (18 December 2026). Please review before H02 starts. Background: [master-plan.md](master-plan.md).

## Summary

Abuja Estate is today a separate world (`abuja-estate`) with its own coordinates, joined to Wuse II by a gate. The proposal moves its buildings into the Wuse II world and adds a starter community there.

**Recommended design: one world.** The community and the moved buildings live in the Wuse II frame (NL-WUSE2-TM metres, x east, z south) under the existing `wuse-2` location. There is then no second world, no gate swap and no coordinate conversion. The alternative, a separate `starter-community` world with its own gate, would keep every conversion listed below.

## What changes

| Area | Today | Proposed | Where |
|---|---|---|---|
| Default district | `DEFAULT_DISTRICT = 'abuja-estate'` | `'wuse-2'`; `App.tsx` also uses this constant to mean "in the estate", so those uses must be separated first | `packages/shared/src/worldRegistry.ts:175`, `App.tsx` |
| Player spawn | Estate street, s 3.5, u −7.6 | Outside the starter home in the community | `streetlife/layout.ts` `SPAWN`, the registry's spawn list |
| District transition | Gate line at T swaps worlds | Removed; sections load by distance | `world/link/*`, `LinkWatcher.tsx` |
| Missions | Four targets in estate coordinates: `estate-plaza`, `mama-chidi`, `estate-road`, `estate-staging` | Same ids, new `wuse-2` positions | `gameplay/missionsCore.ts:63-66` |
| Convoy | Forms at `estateToAbuja(-1.19, -18)` and drives the link | New staging point and route | `gameplay/convoy.ts:28` |
| Interactions | No location means `abuja-estate` | Make the location explicit, then change the default | `gameplay/interactions.ts:69` |
| Taxi, delivery, recovery, car carry | Convert between the two frames | Conversions go; check fares over the longer distance | `taxiDriver.ts`, `localTransport.ts`, `carDelivery.ts`, `carRecovery.ts`, `vehicleCarry.ts` |
| Traffic, NPCs, bus | Estate-specific routes and target counts | New community routes | `traffic.ts`, `streetNpcs.ts`, `EstateBus.tsx` |
| Collision | Estate boxes in the street frame | Wuse II prisms for moved buildings; new boxes for the community | `StreetContent.tsx`, `estateAdditions.ts`, `streetlife/physics.ts` |
| Navigation | Ends at z ≈ 1394.9 | Sections [2,5] and [3,5] plus one fictional lane onto way 28933603 | `tools/geo/tiles.mjs`, street map, road graph |
| Map | Estate inset and 15 estate places | Same place ids, new positions; community labelled fictional | `estatePlaces.ts`, `FullMap.tsx`, `Minimap.tsx` |

`relocation-inventory.json` holds the position and yaw for each newly matched building, and the ids to keep. Buildings that take over an existing copy use that copy's placement in `wuse2CopyPlan.ts`.

## Save migration

A save stores `version: 1`, a `location`, the player's position in that location's coordinates, and the poses of vehicles in the same location. An estate position read as a Wuse II position would put the player in the wrong place, so a version change is needed.

Proposed version 2, for saves with `location: 'abuja-estate'`:

1. Set `location` to `'wuse-2'`.
2. If the player stood in or near a moved building, put them outside that building's new door. Otherwise put them at the starter home.
3. Move vehicles to checked parking places near that point. Never drop, duplicate or charge for an owned vehicle.
4. Copy economy, ownership, missions, family and appearance unchanged. Missions in progress keep their ids and pick up the new target positions.
5. Keep the untouched version 1 save as a backup until the new one has loaded.

Saves already in `wuse-2` need only the version number, plus a check that the player is not standing inside a moved building.

**Release order matters.** `validateSave` in `apps/server/accounts.mjs:64` rejects any version other than 1. The server must accept versions 1 and 2 before any client writes version 2.

## Database

- **Relocation:** no table change. Saves are stored whole in `accounts.save_json`.
- **Property ownership:** needs a design from you. The wallet is part of the save that the client uploads, so a purchase checked only on the client could be forged. The [property roadmap](../../property-development-roadmap.md) lists what the frontend needs.

## Tests that will need new expected values

These refer to the estate's location or frame. Update them for the new design; do not loosen them.

- `tests/geo`: `abuja-network`, `estate-link`, `estate-roads`, `government-missions`, `mission-objectives`, `national-map`, `phone-next-step`, `physics-ownership`, `street-npcs`, `world-registry`, `wuse2-network`
- `tests/account-service.test.mjs`
- `tests/perf`: `abuja-journey`, `estate-after-travel`, `link-taxi-after-walk`, `mvp03-convoy-escort`, `mvp03-onfoot-mission`, `profile-stalls`, `repro-ajesa-float`, `street-npcs-playtest`, `wuse2-play`

New tests needed: version 1 to 2 migration (inside a home, on the street, in a car, mid-mission), the round trip to the community, and one entry and exit per moved building.

## Risks

- **Return route:** without sections [2,5] and [3,5] a car can reach the community but cannot legally leave.
- **Bridge:** the way out crosses the Wupa River on Herbert Macaulay Way. Check the road surface there.
- **Phone performance:** the community adds a dense cluster to the Wuse II world. It has not been measured.
- **Mission length:** the drive to Aminu Kano Crescent becomes 4.0 km in and 5.1 km out, so timers and fares need review.

## Questions for Crusher

1. Do you agree with one world instead of a second district?
2. Can the server accept save version 2 ahead of the client release?
3. Will property purchases and the wallet be checked on the server?
4. Who owns the migration code and its tests?
