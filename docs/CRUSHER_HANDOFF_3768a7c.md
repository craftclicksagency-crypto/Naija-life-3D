# Handoff to Crusher: backend and engine changes in commit 3768a7c

From: Sulex (frontend). Date: 14 December 2026.
Commit `3768a7c` ("Add Naija Life accounts, mobile opening, and city updates", 13 Dec 2026) changed systems that belong to
the backend/engine side under the agreed split (Visual Asset Master Checklist §23, Sulex roadmap rules 2–5, 12–14).

**Nothing has been reverted.** These changes are live and other features depend on them, so reverting could break working
gameplay. From today Sulex makes **no further changes** to the files and behaviour below. Each item is yours to adopt,
rewrite or replace.

How this list was produced: an audit of 97 of the 129 non-binary files in the commit. Every flagged change was re-checked
by a second reviewer who tried to disprove it. Result: 37 confirmed, 42 confirmed but smaller than first claimed (downgraded),
11 rejected. The 32 files not reviewed are performance test scripts, the README and small Android/iOS build files.
Rejected items are not listed here.

---

## 1. Urgent: decide before any real players

| # | Problem | Where |
|---|---|---|
| U1 | **The server stores the client's whole economy without checking it.** `PUT /api/accounts/save` accepts wallet, owned vehicles, armory, government and missions from the client and keeps them as the account's state. A modified client can give itself any balance or vehicle. | `apps/server/accounts.mjs`, `apps/client/src/App.tsx`, `apps/client/src/accounts/accountClient.ts` |
| U2 | **Police cars and the city bus can be bought.** All 15 new city vehicles have the `owned` role and a price, including `police_one`, `police_two`, `patrol` and `bus_city`. | `gameplay/vehicleEconomy.ts` (CAR_PRICES), `world/vehicles/fleetSpecs.ts` |
| U3 | **Old saves may lose paid outfits.** The wardrobe save shape changed, ownership is rebuilt from receipts, and the old for-sale outfits were removed from the catalogue. There is no refund or mapping for them. | `gameplay/demoEconomy.ts`, `wardrobe/catalogue.ts` (`ownedGarments`) |
| U4 | **Personal data now sits in a database nobody on the backend reviewed:** full name, age, city, state, password hash and save JSON in SQLite. | `apps/server/accounts.mjs` |

## 2. Hand over entirely (backend/engine code Sulex wrote)

| Area | Files / parts |
|---|---|
| Account server, auth, sessions, rate limits, CORS | `apps/server/accounts.mjs`, `apps/server/index.mjs`, `tests/account-service.test.mjs`, the `naija-accounts` plugin block in `apps/client/vite.config.ts`, the `start` script in `package.json` |
| Save contract and conflict policy | Save validation in `accounts.mjs` (a hard-coded location list instead of the district registry; a stale write still reports success), the device-vs-account "newest wins" rule in `GameLauncher.tsx`, "Import a save from this device" in `App.tsx` |
| Estate bus simulation | `gameplay/busService.ts` (speeds, acceleration, 10 s dwell, blocking, route coordinates); the `ahead()`/blocked logic and dwell-gated boarding in `world/vehicles/EstateBus.tsx` |
| Seat permission | The `BUS_KEY` special case in `gameplay/vehicleOccupancy.ts`. It needs a proper "passenger-only seat" permission. |
| Motorcade | `gameplay/motorcade.ts` (formation and spawn rules), the motorcade scheduler in `gameplay/traffic.ts` (motorcades are excluded from the density cap, which is a mobile performance risk) |
| Traffic | `gameplay/traffic.ts` (camera-frustum despawn, street cars as obstacles, new types in the random pool), `gameplay/trafficCore.ts` (`keepLane`, yaw from axle chord) |
| Vehicle physics | `gameplay/carPhysics.ts` (multi-circle collision; it fixes clipping through posts, so don't revert without a replacement), `gameplay/vehicleDriving.ts` (frame clamp 0.05 → 0.125 s), handling constants for the 15 new vehicles in `world/vehicles/fleetSpecs.ts` (placeholders), two-wheel ground pose in `carPose.ts` |
| Vehicle placement | `clearParkingSpot` in `FleetVehicles.tsx`, `vehicleFootprint.ts`, kerb-spot rules in `gameplay/carDelivery.ts` |
| Pedestrian simulation | Blocked-pedestrian detour in `gameplay/streetNpcsCore.ts`; route changes in `gameplay/streetNpcs.ts`; `ankaraWalkers()` in `world/wuse2/wuse2Npcs.ts` (up to 20 extra pedestrians); the 0.85 m free-space rule and the non-solid hidden NPCs in `world/StreetNpcLayer.tsx` |
| Tests that fix engine behaviour | `tests/geo/car-physics.test.ts`, `traffic.test.ts`, `motorcade.test.ts`, `street-npcs.test.ts`, and the price/bus/motorcade cases in `city-vehicles.test.ts` |

## 3. Values that need your sign-off

- Prices for 36 new garments (`wardrobe/catalogue.ts`) and 15 vehicles (`vehicleEconomy.ts`). These should move to backend-owned values.
- Walk and sprint speeds for each character look, including children and Red Rider (`character/config/characterAssets.ts`).
- Touch steering deadzone and curve, and no diagonal normalisation (`engine/input/InputManager.ts`). Take these into account when tuning Auto Drive and handling.
- The bus is free (no fare).

## 4. Policy questions for you and the owner

1. **Under-18 / child mode:** characters under 18 skip careers, jobs, missions, the full map and the normal HUD (`CharacterCreationScreen.tsx`, `App.tsx`). Should these rules be defined and enforced on the server?
2. **Mandatory sign-in:** the whole game is now behind sign-in (`main.tsx`). Do we need an offline or guest path?
3. **Face likeness:** the backend likeness provider stub was removed. Six on-device face ratios are now saved in the profile (`packages/shared/src/wardrobe.ts`). Is that field acceptable in the shared contract?
4. **The 18+ checkbox was removed** from the welcome screen, and age is asked instead. Please confirm.

## 5. What Sulex keeps (no action needed)

Account, welcome, world-entry and character-creation **screens**; HUD, driving HUD, mobile controls, loading overlay and
settings; camera; character models, appearance, seated poses and NPC casting; garment assets; wardrobe, profile and
dealership phone apps (presentation); vehicle models, LOD tooling (`tools/asset-pipeline/*`), `cityFleet.json` asset metadata,
seat and door positions, cabin preparation; Android/iOS launch configuration.

Sulex will adapt `accountClient.ts`, the save upload and the wardrobe/dealership screens to your contracts as soon as you publish them.

## 6. Changes made in your systems on the owner's instruction (16 Dec 2026)

The owner asked Sulex's side to do this work directly. Please review the changes:

- **Estate street extended** (owner decision 16 Dec: "Extend the Estate street"; `world/streetlife/layout.ts`, `StreetContent.tsx`):
  - `PLAYABLE.sMax` is 296 (was 146). The road was already drawn to s 330. A low wall crosses the street at s ≈ 297; the far background apartment blocks (s 172–310) are gone, and the far tree belt starts past the wall.
  - The original Estate is restored as it was before the uploads: the six houses (s 33–123), the six commercial blocks (s −26, −6, 79, 98, 115, 132), the one-piece compound fence with only the starter-home gate.
  - The owner's 12 uploaded buildings stand on the extension (s 154–291), as made (`world/buildings/estateAdditions.ts`). Their colliders come from `estateCollision()`: the footprint as a ring around a closed room, the room's walls, its furniture and counters.
  - New closers: "Back of arcade" closers run on to the new end; garden-hedge planters (visible, solid) close the gaps between the homes; one box closes the compound behind the fence where it ends at s 150.
  - The compound fence keeps its open railings to s 150 on every quality (was a solid black panel past s 80, or s 45 on Low).
  - `tests/geo/estate-link.test.ts` now allows `sMax` to grow (every other bound is still pinned). New `tests/geo/estate-extension.test.ts`.
- **Entering the uploaded buildings** (`world/buildings/estateInteractions.ts`): "Enter <name>" at each model's own front door moves the player into its room; "Exit to the street" puts them back at the door. Both use `playerPlacement.requestWithCamera` (new in `engine/playerPlacement.ts`), which also snaps the third-person camera behind the player (`engine/camera/ThirdPersonCamera.tsx`) so it does not swing through a wall. A dev hook `setup.placePlayerFacing` does the same for tests.
- **Shops and clinics sell** (`gameplay/services.ts`, `ui/ServicePanel.tsx`, `gameplay/demoEconomy.ts`, `packages/shared/src/contracts.ts`):
  - The counter in the Estate Supermarket, Corner Market and Mini Mart opens the existing service panel ("Buy"); the clinic and hospital reception opens "Pharmacy". Purchases go through `economy.servicePurchase` (wallet, receipt, Bag), as the Wuse II kiosk does.
  - Estate places live in `ESTATE_SERVICE_PLACES` in `services.ts` (fictional, so not in the shared places registry); `servicePlace()` looks up both.
  - New items `ESTATE_GOODS` (bread, noodles, garri, biscuits, plantain chips, malt, yoghurt; paracetamol, oral rehydration salts, first-aid kit, antimalarial course), generic, no brands. `ShopItem.category` gains `'medicine'`; the Bag says "Use" for it. `consumeItem`'s unknown-item message now reads "That can't be used."
  - The healthcare handler sells where `STOCK` lists medicine and stays "Opening soon" elsewhere (the Wuse II pharmacy).
  - **There is still no health stat**, so medicine does nothing when used, and nothing hurts the player. A health system is yours to design.
- **Wuse II copies** (owner: "put the buildings in also in wuse 2"; `world/wuse2/wuse2CopyPlan.ts`, `Wuse2EstateCopies.tsx`, `Wuse2World.tsx`): six of the uploads stand on real OSM footprints (OSM ways 891293841, 891293833, 1279904791, 1274879732, 1274879743, 1274785877). Those buildings are left out of `StyledBuildings` and the prewarm (`STYLED_IDS`); their collider prisms are unchanged. The supermarket, market and clinic have a counter at the door (service places `w2-supermarket`, `w2-market`, `w2-clinic` in `services.ts`), on the nearest free standing spot.
- **Road network** (`world/link/abujaNetwork.ts` `estateStreetLine`): the Estate main street line now ends 2 m short of `PLAYABLE.sMax`, where driving stops; ending exactly on the edge put its last point a hair outside the Estate area (`tests/geo/abuja-network.test.ts`).
- **Map destinations** (`world/link/estatePlaces.ts`): the 12 places now target the pavement at each building's front door on the extension.
- **HUD location** (`ui/Minimap.tsx` `locationName`): "Inside <building>" while in a building's room; "Shop fronts" on the extension's right side.
- **B1 bus "in my path" check** (`gameplay/busService.ts` new `inBusPath`, used by `world/vehicles/EstateBus.tsx`):
  - Before: anything beside the front half of the bus counted as in its path (`along > 0` from the bus centre). A player standing against the bus's side at a stop held it parked after its 10 s stop, while the bus body blocked the player.
  - Now: only something that reaches past the bus's nose holds it. The zone's far edge is unchanged (nose + 0.45 m + obstacle half-length + 0.65 × speed).
  - Unit test: `tests/geo/city-vehicles.test.ts`, "B1 is held only by what reaches past its nose".

Later on 16 Dec the owner approved the storyline and crime-economy fixes (roadmap §4, "Crime pays more than lawful work"). These do change economy and save code:

- **No robbery pays** (`gameplay/armoryCore.ts`, `ui/InGameHUD.tsx`):
  - The Street Hold-Up button is gone. `executeRobberyAction` is now an "Attempted Hold-Up": the wallet is unchanged, Heat rises, and Clout drops by `HOLDUP_CLOUT_LOSS` (15).
  - A robbery through Fire also pays ₦0.
  - `ROBBERY_MIN/MAX` are removed.
- **Vault Heist removed** (`gameplay/landmarkActionsCore.ts`): the action and its handler are gone, and it is refused even when armed. The Bullion Escort stays. The vault's map note (`world/wuse2/flagshipVenues.ts`) now reads "Open · Bullion Escort". (The vault is now the Wuse II "Irongate Bullion Vault"; see the last bullet.)
- **Missions** (`gameplay/missionsCore.ts`, `ui/phone/JobsApp.tsx`):
  - `fac_cartel_drop` is now "Recovered Stolen Goods": ₦16,000, +20 Clout, −10 Heat (was ₦25,000, +30, +25).
  - `fac_cartel_kidnap` is now a rescue: ₦20,000, +30 Clout, −15 Heat (was ₦35,000, +40, +35).
  - Custom missions no longer take a player-set reward. Pay is fixed per type by `CUSTOM_MISSION_REWARD`: delivery ₦12,000, escort ₦15,000, heist-kidnap ₦15,000, rally-show ₦12,000. Heat is −5 for security and politician factions and 0 otherwise.
- **Underworld ambush** (`gameplay/underworldCore.ts`, `ui/phone/LifeStyleApp.tsx`):
  - `KIDNAP_BOUNTY` is replaced by `AMBUSH_CLOUT` (30).
  - Paying gives no Clout. Intimidating gives no Clout and +10 Heat. Fighting off the ambush gives +30 Clout and no cash.
  - The test-threat grid in LifeStyle now shows in development builds only.
- **Story text** (missions, government, underworld, armory, landmarks, events, gist, romance, Naija Beats, wardrobe):
  - Real agencies and real venues are renamed: EFCC → "Capital Integrity Taskforce", Club Cubana → "Wuse II VIP Lounge". (The first stand-in, "Anti-Graft Bureau", was rejected by the owner the same day; see below.)
  - Tiers are renamed: Drifter / Fixer / Turned Witness / Reformed Mentor.
  - Old saves are migrated by exact phrase in `gameplay/retiredText.ts`. `tests/geo/story-text.test.ts` guards it.
- **No naira spraying; cash tips instead** (owner decision 16 Dec: throwing or scattering naira notes is an offence under the CBN Act s.21):
  - `economy.sprayCash` is now `economy.tipCash(amount, recipient)` (`gameplay/demoEconomy.ts`). Same rules: ₦1,000 costs ₦1,000 and gives +15 Clout per ₦1,000. The transaction id prefix is `tx_tip` (was `tx_spray`); the recipient is `street_vendor` "Street Vendor" by default (was `street_crowd` "Abuja Street Crowd").
  - `gameplay/nairaSpray.ts` is replaced by `gameplay/cashTip.ts` (`triggerCashTip`), and `world/effects/NairaSprayEffect.tsx` (flying notes) is deleted. HUD button "🤝 Tip ₦1k" (`data-testid="tip-cash-button"`, key G); the HUD toast is `hud-toast`.
  - The VIP Lounge action `spray-dancefloor` is now `tip-dj` ("Tip the DJ", same ₦1,000 and +20 Clout total). `LandmarkEnv.sprayCash` is now `tipCash(amount, recipient)`.
  - The animation state `spray_cash` (`packages/shared/src/movement.ts`) is now `give_cash`, clip hook `GiveCash`; no model has the clip, so it stands.
  - Gist, wedding and seed text no longer mentions "Naira Rain" or spraying. Saved text is migrated by exact phrase in `retiredText.ts`.
- **"Anti-Graft Bureau" renamed "Capital Integrity Taskforce"** (owner decision 16 Dec): cabinet title, raid button and toast, crackdown gist, mission `fac_pol_efcc` title and step, heat reason. Ids (`efcc_chairman`, `fac_pol_efcc`, `triggerEfccOperation`) are unchanged. `retiredText.ts` maps both the EFCC-era and the Bureau-era phrases straight to the new name.
- **Underworld career, women** (`screens/CharacterCreationScreen.tsx`): suggests Young Hustler (`f_starter_hustler`, model `woman_hustler`) instead of Ankara (`f_starter_casual`). Saved characters are unchanged.
- **Guest age** (`accounts/accountClient.ts` `setGuestAge`, `screens/AccountScreen.tsx` `GuestAgeGate`, `GameLauncher.tsx`):
  - A guest whose stored profile has no age is asked once, before the title screen. The age is stored in the offline profile only.
  - Under 18 gets the existing family filtering and the child looks.
  - Signed-in accounts are unchanged, because they already give an age at sign-up.
- **Adult and child looks stay apart** (`screens/CharacterCreationScreen.tsx`, `App.tsx` `onConfirmCharacter`):
  - Manage character offers only looks on the same side as the saved look.
  - A save cannot switch between an adult and a child look. The confirm handler also refuses it.
- **Underworld street scene** (`world/ThreatScene.tsx`, mounted in `App.tsx` for adult players in the world): it only reads `useUnderworld().activeThreat` and draws Street Runner and Mask Man. No rule changed. If you add new threat kinds, they will get the same pair.
- **CBD tile replaced by real Wuse II (owner approved option A, 16 Dec).** The OSM district audit put the square of the `cbd` tile (offset [0,1]) in Wuse II. The tile held hand-drawn roads, "Eagle Square Boulevard" and game-design buildings with made-up OSM ids (99000xx, 99100xx).
  - **Data:** `public/geo/tiles/cbd/`, `public/geo/features/cbd.json` and `tools/geo/build-cbd-tile.mjs` are deleted. The square is now tile `wuse2-s1` (`tools/geo/tiles.mjs`), built by the normal pipeline from OSM retrieved 2026-12-16 (136 buildings, 58 roads, all real OSM ids).
  - **Pipeline:** `build-roads.mjs` (tile mode only) leaves the Estate Link corridor free and adds nearby Wuse II roads to the seam. `fetch-heights.mjs` now records the tile's own raw path.
  - **Estate Link:** not moved. New `onWuseLink`, `RETAINING_DEPTH` and `gateBendClosure` in `world/link/abujaLink.ts`, used by `LinkRoad.tsx`, `linkPhysics.ts`, `LinkWatcher.tsx`, `abujaNetwork.ts` (no route edges through the corridor), `GeoTiles.tsx` and `Wuse2World.tsx`. Real Ahmadu Bello Way meets the corridor walls as two dead ends.
  - **Venues** (`flagshipVenues.ts`, `Wuse2Landmarks.tsx`, `landmarkActionsCore.ts`): `cbd-skyscrapers` is now `w2-towers` "Harmattan Towers" at OSM way 891293871, and `cbd-vault` is now `w2-vault` "Irongate Bullion Vault" at OSM way 1274879768. Both are fictional names; rewards are unchanged. `cbd-eagle-square` and its rally action are gone. Eagle Square has no map position because the places registry has none. The phone's campaign rally text is unchanged.
  - **Saves:** old wallet and gist text is migrated by exact phrase (`retiredText.ts`). Old saves may still hold the sender id `cbd-vault`; it is only a label.
  - **Tests:** `tests/geo/tiles.test.ts` and `abuja-cbd-landmarks.test.ts` cover the change. `tests/perf/wuse2-play.spec.ts` §15b assumes no tile at the spawn; `wuse2-s1` now loads there, so that spec needs updating.
- **Server:** `apps/server` was not changed. It holds no economy rules today, so the wallet, rewards and Heat stay client-side and a save can still be edited. That is the open item in section 1. Sign-up already validates age (1–120). Guest age is checked only on the device.

## 7. Phase 1 Stage B: the Estate's internal roads (16 Dec 2026)

The owner approved Stage B and asked Sulex's side to do the engine integration too ("Approved, do Crusher's integration
yourself and start Stage B"). Full write-up: `docs/abuja/estate-roads-stage-b.md`. Please review:

- **One pure module** (`world/streetlife/estateRoads.ts`) defines the new roads, surfaces, walls, lights, trees and markings. The roads are a roundabout at s 311 that replaces the end wall, plus the Back Lane, Service Road, Clinic Road and two gated stubs. Physics, driving, routing, the minimap, the map and the tests all read this module.
- **Street frame** (`layout.ts`): past s ≈ 340 the frame runs on straight. `worldToStreet` clamps its search, refines twice and inverts the straight part exactly. New `crossSectionGround` holds the old `groundAt` body.
- **Physics** (`streetlife/physics.ts` `registerEstateRoads`):
  - `groundAt` uses the estate roads' ground where they own it. Under every building the ground is unchanged (checked to 0.000 m).
  - The new walls are boxes; the lights and trees are cylinders.
  - The new walkable areas are bounds extensions. `PLAYABLE` and the original colliders are unchanged.
  - Every edge of a new area meets a wall, a building collider or the street (test).
- **Estate Link** (`link/linkPhysics.ts`, `LinkRoad.tsx`): the estate-side left wall opens 14 m at J1 (s −103 … −89), and the link's ground override skips it. `registerLinkEstate` takes an optional `estateOwns` callback.
- **Driving** (`link/estateDriving.ts`): the new asphalt is drivable.
- **Routing** (`wuse2/geo/routing.ts`): `routeBetween` takes an optional last argument, `snap: { a?, b? }`, which filters the edges the start and end may snap to.
  - Without it nothing changes.
  - `abujaNetwork.ts` uses it for points on the walled grounds: they snap only to the nearest estate road (and any other within 5 m). The off-road snap cost otherwise lets a route cut through a compound wall.
- **Network** (`link/abujaNetwork.ts`): six new ways, with ids −3 to −8: the ring (one-way, anticlockwise) and five two-way roads. The link gains a vertex at J1, the main street line ends at the ring, and `areaOf` covers the walled grounds.
- **Traffic** (`gameplay/traffic.ts`) is unchanged. It still spawns only on the main street and the link. Spawning on the new roads is yours to decide.
- **Removed (approved):** the end wall at s 296.6; the 6 backdrop-belt trees at s 302–325; one "Back of arcade" closer (s 140–154) at Clinic Road's mouth; one link verge tree at J1. The shade tree at s 150 moved to s 156.
- **Known issue, not caused by Stage B:** Enter Capital Offices puts the player at u 26.25. `PLAYABLE.uMax` (26.6) clamps them outside its room (u 26.8–34.4), so the camera sits inside the model. The hospital room is reachable only to u 26.6. A fix would make each room's interior a bounds extension.
- **Tests:** new `tests/geo/estate-roads.test.ts`.
