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

## 8. Wuse II Stage B: estate integration and road connections (17 Dec 2026)

The owner approved Wuse II Stage B (Option C: the estate stays its own world, the starting neighbourhood within Wuse II)
and again asked Sulex's side to do the engine integration. Full write-up: `docs/abuja/wuse2-stage-b.md`. No district id,
server authority path, save format, database structure, movement rule or car-physics constant changed. Please review:

- **The Estate Link / Ahmadu Bello Way junction** (`link/linkJunction.ts`, new, pure). Both one-way carriageways of
  Ahmadu Bello Way (OSM ways 582886064 and 582886063, s1 tile) cross the link 48.8 m and 68.7 m from Dokolo Close.
  They used to dead-end at the link's walls. One module now defines the crossing geometry and everything below reads it.
  - **Collision** (`link/linkPhysics.ts`): the corridor walls (and their pillars and retaining walls) are cut where each
    carriageway's 7.09 m surface crosses (plus a 0.4 m margin), on both sides. That holds for both the Wuse piece and the
    estate world's reversed stub (`openingOnSegment`). There are no new colliders. A car can now leave the link sideways
    only through the openings, onto Ahmadu Bello Way.
  - **Ground** (`linkPhysics.ts` `linkGround`, `tiles/GeoTiles.tsx`, `tiles/tileData.ts`, `TerrainMesh.tsx`):
    - Inside the openings, on Ahmadu Bello Way off the link carriageway, the link's flat ground no longer applies;
      the tile's own surface does.
    - The tile ground is lifted to the link height (−8.44) at the crossings (`liftedGround`), blended over 55 m
      along Ahmadu Bello Way and 10 m to the sides. The surfaces meet flush: asphalt −8.44, sidewalk −8.29, kerb −8.26.
    - The terrain mesh no longer hides under the link inside the junction.
  - **Road surfaces** (`tools/geo/build-roads.mjs`, `public/geo/tiles/wuse2-s1/roads.json`, rebuilt): the s1 road
    surfaces keep Ahmadu Bello Way inside the openings, except on the link's own carriageway (|v| ≤ 3.5 m), where the
    link's asphalt is the junction box. Carriageway area 48,254 → 48,545 m². The road list is unchanged.
  - **Network** (`link/abujaNetwork.ts`): each carriageway gets a shared node on the link (`JUNCTION_NODES`), which makes
    two crossroads. The "no road through the walls" cut exempts the junction, and the link's points are now
    `[D0, both junction nodes, T, J1, G]`.
- **Routing** (`wuse2/geo/routing.ts`):
  - `END_CLOSE = 40`: a drive route's end may snap only to edges within 40 m of the nearest candidate. Without it,
    the w2-towers route ended 65 m away on Kashim Ibrahim Way once Ahmadu Bello Way joined the network.
  - `route()` takes an optional `areas: { a?, b? }`. `buildAbujaNetwork` takes an optional `areaHint` (the loaded
    area; `networkStore.ts` passes it).
  - Why: Abuja Estate's map placement lies over real s1 streets (Parakou Crescent, Nairobi Street). Before, a Wuse II
    point there started its route on the estate's Back Lane or roundabout. Now an end known to be in Wuse II never
    snaps to the estate's roads, and an estate end keeps the walled-grounds rule from §7.
  - With no hint and no areas nothing changes (all tests).
  - `localTransport.ts` passes the destination's district.
  - Open item: `NavigationWatcher` re-routes to a waypoint with no district, so its end keeps the old rule.
- **Gate boarding** (`link/abujaLink.ts`): `LINK_GATE.boardBack` 10 → 7 m. The board stays clear of the junction mouth
  (4.2 m) and the nearest gate-leg corner (5.4 m). New `ESTATE_VIEW_STUB = LW − 2`: the estate world draws the link's Wuse
  piece to within 2 m of Dokolo Close, so the junction can be seen through the gate.
- **Render-only:**
  - `LinkRoad.tsx`: the bend fills at T and D0 faced down and were culled (a pre-existing winding bug). They now show.
  - `EstateSurroundings.tsx`, mounted in the estate world: plain extruded massing of 375 real Wuse II buildings around
    the estate, plus the real junction road surfaces. No colliders, no physics, no network edges.
  - `Wuse2World.tsx`: the map publish carries only the link's Wuse piece.
- **Unchanged, and yours to decide:**
  - The junction has no stop lines, signals or priority rules. Traffic (`traffic.ts`) still spawns only on the main
    street and the link, so the AI never uses the junction.
  - The Parakou Crescent / Nairobi / Dakala / Misratah cluster in s1 joins the rest of Wuse II only west of the tile
    (square [−1,1], Stage C), so it is its own road island today. Routes from it are refused rather than invented.
- **Found while testing, pre-existing (yours):** in the estate, a player standing at the B1 bus's Market Square
  stop (for example, just dropped there by a taxi) is next to the bus standing at the stop. Two traffic cars stand
  still in that lane, apparently behind the bus (not confirmed), and a taxi booked from there queues behind them. Its `aiDrive` status stays `driving` at 0 km/h, so
  `watchRide`/approach never see `blocked` and never re-route. The journey spec fails at B1 for this reason.
  Suggested fixes, any of:
  - let a stationary queue count as blocked after a few seconds;
  - don't let the bus hold for a player who has a taxi booking;
  - let traffic pass a standing bus.
- **Tests:** `tests/geo/tiles.test.ts` (honest updates):
  - Road triangles are allowed in the corridor only inside the junction, never on the link carriageway.
  - Ahmadu Bello Way asphalt exists on both sides of each crossing.
  - Each carriageway forms a 4-edge crossroads, can be driven through, and is reachable from the estate spawn.

## 9. Wuse II Stage C.1: the road network of the 17 sections (17 Dec 2026, Sulex track; integration done by Claude)

Full report: `docs/abuja/wuse2-stage-c1.md`. No commit or push. Nothing here changes a district id, a save format, a server
path, car physics constants or collision validation. Please review:

- **14 new road-only tiles** (`wuse2-sq<x>_<z>`, `tools/geo/tiles.mjs` `roadsOnly: true`):
  - OSM roads, terrain, imagery and street features only; **no building colliders**, because no buildings are drawn.
  - The tile index has new fields `sides` (`window` / `tile` / `edge` per side) and `roadsOnly`; `files.plan` is absent
    for road-only tiles.
  - The district id stays `wuse-2` for every tile, although parts of the outer squares lie in neighbouring OSM districts
    (the HUD names the district from the OSM boundary, as before).
- **Playable bounds** (`GeoTiles.tsx` `boundsPolygon`):
  - a side facing another built section extends 0.5 m over the shared edge (was 2 m inside), so neighbouring squares join;
  - the side facing the window still reaches 3 m in;
  - the outer edge stays 2 m inside.

  Checked: the server (`apps/server/accounts.mjs` `validateSave`) validates a save's location id (`abuja-estate` or
  `wuse-2`) and finite coordinates, with no bounds check, so a position in any section saves and loads. A future server-side
  movement or bounds check must accept the union of the 17 squares.
- **Seams** (`tileData.ts` `deriveTile`): the seam strip where a tile's surfaces and ground reach past its square now
  exists only on the side facing the window (from `sides`; older indexes fall back to the offset). Ground between two
  tiles: each tile claims its own square, and terrain heights at all 504 seam vertex pairs are identical.
- **Route network** (`networkStore.ts`):
  - built once from the street-map file, which holds all 17 sections' OSM ways, with every tile's square as playable,
    whether or not the tile is loaded (before, a tile joined it only while loaded);
  - rebuilt only when a loaded tile brings ways missing from that file;
  - `areaAt` returns `wuse-2` for any point in a section, except on Abuja Estate's grounds (estate first, as before).
  - Network build: about 123 ms once per load. One route: about 16 ms (upper bounds, measured under load).
- **Estate snap rule** (`abujaNetwork.ts` `snapBehindWalls`):
  - an end known to be in `abuja-estate` snaps only to the estate's roads, its main street and the Estate Link;
  - an end in `wuse-2` never snaps to those.

  This fixes a route from the estate starting on a real street under the estate's placement (Parakou, Dakala), which
  became possible once section [−1,1] joined those streets to the main network.
- **Traffic** (`traffic.ts`): spawn candidates are limited to streets within 300 m of the player (the network is now
  6× larger).
- **Unchanged:** the estate, the link and its junction, `wuse2-e1` and `wuse2-s1` building data (136 / 247), car physics,
  occupancy, the ride fare and refund code.
- **Open for Crusher:**
  - whether the server needs the larger playable area;
  - AI traffic does not obey the 17 OSM traffic signals;
  - bridges and flyovers are flat, so a hand-driven car can cross between an expressway and a road below it where the
    surfaces overlap (the route network keeps them apart);
  - the expressways lead to the edge of the built area (report §4).
- **Tests:**
  - `tests/geo/wuse2-network.test.ts` (new, 8 tests);
  - `tests/geo/national-map.test.ts` (street map: all sections' ways; budget 360 KB);
  - `npm run test:geo`: 286 tests, 284 pass, 2 fail (both pre-existing), 0 skipped.

## 10. Wuse II Stage C.2: external road connections and highway infrastructure (17 Dec 2026, Sulex track; integration done by Claude)

Full report: `docs/abuja/wuse2-stage-c2.md`, with grade-separation requirements in §6. No commit or push. Nothing here
changes a district id, a save format, a server path, car physics constants or collision validation. Please review:

- **5 connector squares**: [1,3], [-1,0], [4,1], [2,-1], [-1,3] (`wuse2-sq…`, `tools/geo/tiles.mjs` with
  `roadsOnly: true, connector: true`).
  - They are road-only, like the C.1 squares: no building colliders.
  - The tile index has a new field, `connector: true`.
  - They hold only the arterials, the connection ways in `data/geo/connector-ways.json`, the ways a built section already
    holds, and Wuse II roads. Everything else is listed as mapped-only in `tile.json` (`connector`).
  - [2,-1] and [-1,3] lie outside Wuse II. The district id stays `wuse-2` for all squares.
  - The playable area is now the union of 22 squares. The server's `validateSave` checks only finite coordinates, so no
    change is needed now.
- **Route network**:
  - 144.99 km, 10 components; the main network holds 99.5 % of the length.
  - 0 missing, 0 invented and 0 artificial junctions or dead ends.
  - Connections to Nnamdi Azikiwe Expressway, Sani Abacha Way, Ahmadu Bello Way, Memorial Drive and Aguiyi Ironsi Street
    are tested; Memorial Drive can only be driven off.
  - In game: the network builds with 1,707 nodes and 2,066 edges, and the five auto drives across the connections all
    arrived with 0 collisions.
- **Bridges and flyovers (please own this)**:
  - The audit is in `data/geo/grade-separation.json` (`tools/geo/grade-separation.ts`): 17 tagged road-over-road crossings
    at 3 interchanges plus 1 underground ramp, and 13 bridges over water. There are no untagged road crossings.
  - In game, all of them are flat: one ground height per (x, z).
  - The route network has no junction at any crossing (tested).
  - Requirements: level-aware ground and camera floor, deck profiles, parapets, a layer and bridge flag on edges for
    traffic, level bridges over water, and closing or building the layer −1 ramps, with acceptance tests. Report §6.
  - Clearances are not in OSM. The 5.5 m / 6 % figures in §6 are design values awaiting approval, not survey data.
- **Map** (`FullMap.tsx`, `mapDataLoader.ts`, `nationalMap.ts` `StreetData.mapped` / `MappedRoads`):
  - drivable roads are drawn only inside the built squares;
  - mapped-only roads, from the new file `streets/wuse-2-mapped.json` (fetched by the map only), are drawn thin and
    dashed, with a legend;
  - the route network still reads only `streets/wuse-2.json`.
- **Unchanged:** server authority, vehicle physics, traffic code (the vehicle-audit session's separate F08.1 edit to
  `traffic.ts` is not part of this stage), the estate, missions, landmarks, vehicle locations, the older tiles' `tile.json`.
- **Tests:**
  - `tests/geo/wuse2-network.test.ts`: 11 tests (3 new);
  - `tests/geo/national-map.test.ts`: checks the mapped-only file;
  - `npm run test:geo`: 289 tests, 287 pass, 2 fail (both pre-existing), 0 skipped.

## 11. Wuse II Stage C.3: final road connectivity (17 Dec 2026, Sulex track; integration done by Claude)

Full report: `docs/abuja/wuse2-stage-c3.md`. No commit or push. Nothing here changes a district id, a save format, a
server path, car physics, collision validation or your engine architecture. Please review:

- **13 more connector squares, 18 in all.** These are road-only, with no building colliders.
  - The seven from the C.2 report: [5,1], [3,4], [4,4], [5,3], [5,4], [1,-1], [0,-1].
  - [3,0] and [4,0], for Aguiyi Ironsi Street and the way out of Red Sea Close.
  - The four enclosed squares [0,3], [5,2], [3,-1], [2,4], which closed one-way gaps on Sani Abacha Way, Herbert Macaulay
    Way, IBB Way, Shehu Shagari Way and Ladi Kwali Street.
  - The playable area is now the union of 35 boxes. `validateSave` checks only finite coordinates, so no server change is
    needed.
- **Route network:**
  - 184.8 km, 1,922 nodes, 2,376 edges.
  - Two pieces: the main network holds 99.97 % of the length. The other is a 52 m stub on the south edge of [2,3] whose
    OSM junction lies 0.14 m inside the unbuilt square [1,4].
  - No junction is missing or invented.
  - Every one-way gap is at the outer edge of the built area (tested in `wuse2-network.test.ts`).
- **Pipeline (`tools/geo`, mine):**
  - `build-benchmark.mjs`: road-only squares take a way if any segment crosses them, and merge the neighbours' raw road
    ways. The section-road rule counts every other built tile, connectors included.
  - `connector-ways.ts`: also finds the legal OSM entry or exit of a one-way gap.
  - `build-street-map.ts`: the street map drops `pts`.
- **Client (please check):**
  - `packages/shared/src/nationalMap.ts`: `StreetRoad.pts` is now optional, and `streetRoadPts()` derives lon/lat from
    `xz`. The route network still reads `xz` only.
  - `mapData.ts`: `DistrictMap.sections` and `DistrictMap.mapped` are new and optional.
  - `GeoTiles.tsx` publishes them. `GeoMap.tsx` draws a road as drivable only inside the sections, draws the rest dashed
    as "mapped only", and shades everything outside the sections. This applies to the minimap and the phone's Locations map.
- **Grade separation (still yours):**
  - The audit now finds 39 tagged road-over-road crossings and 33 road-over-water crossings, with 0 untagged road crossings.
  - All are still flat in the game.
  - The network has no junction at any of them (tested).
  - The C.2 §6 requirements stand.
- **The two failing geo tests.** Investigated; neither is weakened.
  1. `tests/geo/auto-drive.test.ts` "lane deviation on straights 0.85 m" (the limit is < 0.85 m).
     - It fails on one trip, (−1393, −1421) → (−1767, −1430). The peak is 0.855 m at (−1588.7, −1314.2), on a 6.8° bend
       just under the test's "straight" threshold, at about 5.4 m/s.
     - It first fails at df4be7c (MVP-04), which raised `AUTO_DRIVE_DEFAULTS` (cruise 8.3 → 15, junction 3 → 5.5,
       lateralAccel 1.4 → 3.2). With only `junction: 3` restored, all 8 trips pass (worst 0.60 m).
     - Not the cause: the data, the route network (`END_CLOSE`), and the 3768a7c collision-circle change (identical result
       with the previous physics).
     - **Your call:** tune the controller to hold the lane through gentle bends at junction speed (for example, a
       curvature-limited speed over the next 12 m), or lower `junction`. Do not relax the test.
  2. `tests/geo/places-registry.test.ts` "n5906529685 in the raw download".
     - This is environmental, not a code defect.
     - The test reads the 13 national places downloads `data/geo/raw/osm-places-*.json` (retrieved 26 Oct 2026). Their
       sha256 values are in `data/geo/manifest.json`.
     - `data/geo/raw/` is git-ignored, and those files are not on this machine.
     - Fix: copy them from the machine that built `apps/client/public/geo/places`, and check them against the manifest.
       Re-downloading would bring December OSM data into an October registry, and the registry would then need rebuilding
       with `build-places.mjs`.
- **Found in play, after the first report (18 Dec 2026):**
  1. **Signal poles in the road. Fixed, on the world side.**
     - At a crossing, the pole of a mapped OSM signal could stand in the middle of the cross road. One (node 1806159088,
       Kashim Ibrahim Street) stopped auto drive with "The road ahead is blocked".
     - Cause: `poleAt` in `StreetFeatures.tsx` moved the pole straight out on one side only. At a crossing that side is
       the cross road, asphalt all the way, so it fell back to a spot in it.
     - Now in `world/wuse2/polePlacement.ts`: the same search first, so every pole already at a kerb keeps its place;
       then the nearest free corner within 12 m on either side; never outside the pole's own tile (`GeoTiles.tsx`).
     - Measured in game over every tile: 9 of 28 poles on the carriageway before, 0 after. New test
       `tests/geo/pole-placement.test.ts`.
     - Nothing in signal timing, `signalsWorld` or auto drive changed.
  2. **Auto drive brushes an obstacle while overtaking. Yours, not fixed.**
     - In 3 of 7 real-game trips, the car's contact flag (`drivingState.collided`) was set for about 0.5 s while auto
       drive was in its `passing` activity, at 0.4–2.4 m/s.
     - Where: (927, 682) on the way to Sani Abacha Way North; (−1508, −748) on Ahmadu Bello Way; (1217, 1124) near
       Constitution Avenue.
     - It depends on where random traffic stops: earlier runs of the same trips had none. What was touched is not
       recorded.
     - Suggestion: check the pass offset against the stopped car's footprint plus `PASS_MARGIN` (`autoDrive.ts`), and
       log the collider id when `collided` is set during `passing`.
     - Samples: `docs/recordings/wuse2-stage-c3/drive-{sani-abacha-north,nae-north,constitution-5_4}-samples.json`
       (git-ignored, on this machine).

## 12. Wuse II Stage C.4-A: highway infrastructure pilot (18 Dec 2026, Sulex track; not in play)

Nothing in your systems was changed. C.4-A, C.4-A.1 and C.4-A.2 (final corrections and this handoff, 19 Dec 2026) are approved.
The owner's rule: the bridge stays out of the playable world until the multi-level road engine is ready.

**Start here:**

| What | Where |
|---|---|
| The contract (schema 2) | `data/geo/interchange-pilot-ab-nae.json`, written by `tools/geo/interchange-pilot.ts` |
| Reference reader: surfaces at a point, and which one a body is on | `apps/client/src/world/infrastructure/levels.ts` |
| Points with expected answers, to test your engine against | `data/geo/interchange-pilot-ab-nae-checks.json` (tolerance 2 cm) |
| Geometry, and loading it without a freeze | `bridgeKit.ts`, `kitLoader.ts` in the same folder |
| Level of detail | `lod.ts` in the same folder |
| Ground roads without the raised stretches | `tools/geo/pilot-ground-roads.mjs` (today only the preview's copy) |
| Dev preview | `?bridgePilot`; made-up test site with ramps on both sides: `?bridgePilot&site=sides` |
| Full specification | `docs/abuja/wuse2-stage-c4a2.md`, and `wuse2-stage-c4a1.md` for sizes |

**Approved values:** 5.5 m clearance, 6 % maximum grade, OSM alignments unchanged, own structure for ramp 169622029,
protected walkways. All other heights and sizes are design values, not survey data.

### The contract

`sectionColumns` names the columns of every `sections` row. One row is one cross-section, about a metre apart:

| Columns | Meaning |
|---|---|
| `s`, `x`, `z` | distance along the road; its centre in world metres |
| `ux`, `uz` | unit vector across the road, towards its right |
| `a`, `b` | offsets of the running surface's left and right edges along that vector |
| `y`, `ya`, `yb` | surface height at the centre and at each edge |
| `yo` | decks: height at the walkway's outer edge, without its kerb |
| `wk` | decks, **new in C.4-A.2**: the walkway's height above the road: 0.15 m, down to 0 at a crossing |
| `d1` to `d7` | **new in C.4-A.2**: how far the surface departs from the straight line `ya` to `yb` at each eighth of the width. Zero almost everywhere; up to 0.13 m at a wide ramp mouth over a dip |
| `g`, `ga`, `gb` | ground height at the centre and at the structure's outer edges |
| `kind` | 1 on piers (open underneath), 0 on solid fill |
| `walk` | 1 where a walkway runs outside the right barrier |
| `lo`, `ro` | 1 where the left or right barrier is open |
| `key` | 1: no level of detail may drop this section; 2: only the far level may |

Two rows can share one `s`: the cross-section changes there. Do not interpolate between them.

- `decks[]`: `tieInM` (where the road leaves the ground), `viaductM`, `supports[]` (`columns`, `columnM`, `lineDir`, `lineHalfM`),
  `openings[]` and `noses[]` (ramp mouths and tapers, each with `side`: 1 right, -1 left), `crossingsM` (where the walkway is
  crossed), `underLights[]`, `outerLeftM`, `outerRightM`.
- `ramps[]`: `osmIds`, `merge` (with `side`), `access`, `endsOnRamp`, `sections`, `supports`.
- `belowRoads[]`: the four carriageways that stay on the ground, unchanged.

### 12.1 Road elevation on several levels

Today every height comes from `physicsWorld.getGroundHeight(x, z)` (`engine/physics/collision.ts`), which has one answer per
point. `wuse2Physics.ts`, `GeoTiles.tsx` and `linkPhysics.ts` each wrap `groundSampler`.

1. **Add the height the caller is at now:** for example `getGroundHeight(x, z, fromY)`. The answer is the highest surface at
   most 0.5 m above `fromY`, otherwise the ground (`standOn` in `levels.ts`). With no `fromY`, keep today's answer, the ground.
2. **Give `fromY` in every call that follows a moving body.** Callers today: `LocalPlayer.tsx`, `vehicleDriving.ts`,
   `vehicleOccupancy.ts`, `FleetVehicles.tsx`, `traffic.ts`, `taxiDriver.ts`, `localTransport.ts`, `carDelivery.ts`, and `App.tsx`
   (save and restore). One that is missed will drop its body from the deck to the road below.
3. **On a section,** height at offset o runs linearly from `ya` to `yb`, plus `d1` to `d7` between the eighths
   (`surfaceY` in `contract.ts`). Leaving them out puts a step of up to 13 cm in front of ramp 585654962. Where a road runs underneath, the levels are at least
   6.5 m apart (5.5 m clearance and the 1 m deck), so 0.5 m never confuses them.
4. **A level changes only by driving** through a tie-in or a ramp. Past a nose the ramp's own sections take over; they start on
   the deck's surface, so there is no step. Where two surfaces overlap at a join they agree to within 3 cm.
5. **Camera.** `cameraFloor(x, z)` needs the same treatment: above the deck when on it, and a ceiling at the underside when below.
6. **Ground roads.** In play, the section's `roads.json` has to leave out the raised stretches (`GEO_CUT` in `build-roads.mjs`).
   Leave the terrain as it is.

### 12.2 Collision

`physicsWorld` colliders already have `minY` and `maxY`, so both levels can use the existing `addSegment`, `addPolygon` and `addCircle`.

| Part | Shape |
|---|---|
| Barriers | 0.9 m high, 0.4 m wide, outside `a` and `b`; none where `lo` or `ro` is 1 |
| Parapet | 0.9 m high, 0.3 m wide, outside the walkway |
| Fill (`kind` 0) | solid from the ground to the surface |
| Piers | a cylinder of `columnM` at each of `columns`; round their foot a plinth 1 m high |
| Abutments | a box 1.2 m thick along `lineDir`, `lineHalfM` each way |
| Underside | a ceiling at `y` − 1.0 m (decks) or `y` − 0.8 m (ramps) |
| Junction of two ramps | a 0.5 m post at each corner |
| Lamp posts | on the parapet, at `furniture.lamps` |

Where a barrier is open at a crossing, a car can physically reach the walkway. Either stop it there with an invisible collider for
vehicles only, or accept it.

### 12.3 Navigation

1. **Edges need a height.** The graph already has no junction where the two roads cross (tested). Lookups by position do not
   know that: `nearestEdge` and the snapping in `routeBetween` can pick the other level. Give edges their heights and compare them
   with the body's.
2. **Traffic, taxis and auto drive** set cars on the road with `getGroundHeight`: see 12.1. Check sight and gaps by level, so that
   a car below does not brake for one above.
3. **Minimap and map:** draw the deck over the road below, and take the street name from the level the player is on.

### 12.4 Ramp 169622029: leave it out of driving

**Checked on 18 Dec 2026:** OpenStreetMap tags the way `access=no`. The tag came with version 6 on 26 Aug 2025; versions 1 to 5
(2012 to 2023) had none. Our download of 16 Dec 2026 has it too, but the build drops `access`, so the game treats the ramp as open.

**The owner's decision:** keep the ramp and its no-entry sign, and leave it out of traffic, taxi and auto-drive routes.

- **Where:** driving in `routeBetween` (`world/wuse2/geo/routing.ts`), for the start, the end and the way between; and `isThrough` in
  `gameplay/traffic.ts`, which accepts it today (4.5 m wide, `trunk_link`) and spawns cars on it.
- **How:** carry OSM's `access` through `tools/geo/build-street-map.ts` and the tiles' `tile.json` to `RoadIn` and `GraphEdge`, then skip
  `access === 'no'` when driving. Keep the edge in the graph, so the map still draws the road.
- **Effect, calculated:** the ramp is 25 m long. With it closed, every junction that could be reached still can, and every one that led back still does.
  The direct turn from ramp 169622038 to Ahmadu Bello Way over it goes, and the built area has no other way between those two points.
- **Other closed ways in the network:** 79854041 (142 m; way round 2.8 km) and 620846780 (64 m; way round 4.9 km), both tagged as
  disused motorway links. Closing them cuts no junction off either. They are the same case; leaving them out needs the owner's word.
- Do not close `access=private` ways with the same rule: estates and compounds use them.
- A player can still drive up it by hand. The sign is the only thing that says no; add a barrier if that is not enough.

Figures: `data/geo/closed-roads.json`, from `tools/geo/closed-roads.ts`.

### 12.5 Pedestrians

- **The walkway** lies between `b` + 0.4 m and `b` + 2.2 m, at the surface height plus `wk`. It meets the ground pavement at both tie-ins.
- **Crossings** are at `crossingsM`: 3.2 m before each right-hand nose, and at each right-hand ramp mouth. The kerb comes down to the
  road over 2.4 m on each side, so there is nothing to step over. Ramp traffic should give way.
- **At a nose** the way runs along the outer walkway, across the marked crossing, then on along the deck's own walkway.
- **NPCs:** `streetNpcsCore.ts` reads one `groundY(x, z)`; it needs `fromY` too. Its `isCarriageway` has to answer by level.
- Ramps have no walkway, and the decks have none on the left.

### 12.6 Server validation

Today the server only stores saves: `validateSave` in `apps/server/accounts.mjs` checks that `x`, `y`, `z` and `yaw` are numbers, and
nothing checks movement. When it does, or when saves are checked:

1. **Accept a height** only if it is within 0.5 m of the ground or of a surface of the structure at that point.
2. **Refuse a change of level** without a path: between two reports, the height may change by at most 6 % of the distance travelled plus
   0.5 m, unless the player used a teleport the server allowed.
3. **Use the same data.** `levels.ts` has no browser code, so the server can run it; compare versions of the contract by `generated`.
4. **Store the height** in saves as now. On loading, choose the surface nearest to the saved `y`, not the ground.

### 12.7 Level of detail

The kit has three levels. `lod.ts` has the rule; only the preview calls it.

- **Distance** is to the nearest part of the structure (`footprint`, `distanceTo`), not to its middle: the decks are 360 m long.
- **Switch** to medium at 140 m and to far at 380 m. Go coarser 10 % later and finer 10 % sooner, at most every 0.5 s.
- **One level for the whole interchange.** Keep all three on the GPU and show one; changing `visible` costs nothing.
- **Small screens:** pass `scale` below 1. No value is proposed, because no phone has been measured.
- **Load with `loadBridgeKit`,** at least 600 m before the bridge, and add it to the scene only when its promise resolves. It works in a
  worker and links shaders in the background. Then call `setNight` at dusk and dawn. Budget: 1,539 KB of meshes, seven textures.
- **Collision must not depend on the level of detail.** Take it from the contract.

### Acceptance tests proposed

- A car on the expressway drives under at full speed without touching the deck; one on Ahmadu Bello Way stays on it.
- No level change except at tie-ins and ramps, also after save and load, teleport and network correction.
- Along the outer edge of a merge the surface is steeper than along its centre: up to 9.5 % over a few metres. Check that cars take it well.
- Each merge driven both ways at speed with no bump; ramp 169622029 onto ramp 368774505 included.
- Barriers stop a car everywhere except at the openings.
- A pedestrian walks from tie-in to tie-in on each walkway, over every crossing.
- No traffic, taxi or auto-drive route uses ramp 169622029.
- Traffic on both levels; the camera never inside the fill.
- All points of the checks file within 2 cm.

**Tests today:** `tests/geo/bridge-pilot.test.ts`, `bridge-levels.test.ts` and `bridge-sides.test.ts` (27 tests: design, geometry,
map data and the reference reader; no physics).

---

## 13. Android performance recovery, Phase 01 (18 December 2026, in progress)

The owner reported severe freezes, slow play, rough driving and late touch response on a Galaxy S7. The findings under
"For you to look at" come from reading the code; the causes are likely, not proven.

### Measured on the S7 (SM-G930V), one 5-minute run each, walking and standing on Ajesa Street

| | Low-end | Original |
|---|---|---|
| Average FPS | 26.3 | 14.8 |
| Frames within 30 FPS | 59 % | 18 % |
| Wait from entering to the first drawn frame | 1.0 s | 0.7 s |
| Longest freeze in play | 1.7 s | 5.4 s (16 shaders built) |
| Finger to drawn frame, median | 66 ms | 124 ms |

**Recorder fault:** `DeviceRecorder.tsx` counts the time on the title menu, where `frameloop` is `never`, as one long freeze. The raw
reports show it as a 5 to 26 s freeze on entering the world. It is not real; the table above leaves it out. Time with the map or the
wardrobe open is probably counted in the same way.

The original run began on a warmer phone and lost USB 15 s early. Driving was recorded only with original graphics, in mixed play:
5.9 FPS in the estate, 3.6 in Wuse II. Not done: driving on low-end, and 30 minutes on low-end in a built-up place.

### Changed in engine-side files

| File | Change | Who gets it |
|---|---|---|
| `engine/deviceProfile.ts` (new) | Decides once at start whether the device is a low-end phone. Force it with `?deviceProfile=low` or `full`. | All; only weak touch devices become `low` |
| `engine/scene/lowEndRendering.ts`, `lowModels.json` (new) | Cheaper lighting shaders; loads lighter copies from `/models/low/` when one exists. Originals are untouched. | Low-end only |
| `App.tsx` | Low graphics by default, pixel ratio at most 1.25, adaptive-resolution limits 26 to 50 fps. | Low-end only |
| `GltfCharacter.tsx`, `StarterHomeBuilding.tsx`, `Wuse2Landmarks.tsx` | Point lights are left out. | Low-end only |
| `StreetLifeLighting.tsx`, `GeoBuildings.tsx` | Smaller sky and facade textures. | Low-end only |
| `ui/MobileControls.tsx` | The joystick knob moves without a React render for each touch event. | All touch devices |
| `engine/input/touchStick.ts` (new), `InputManager.ts`, `ui/MobileControls.tsx` | A thumb held on the stick while getting in or out of a car keeps working, re-centred where it is. A touch that vanishes no longer blocks the stick. Driving has a 0.2 throttle dead zone, so hard steering does not brake. | All touch devices |
| `index.css`, `ui/useBodyClass.ts` (new), `ChatBox.tsx`, `DrivingHUD.tsx`, `PhoneShell.tsx`, `EstateBus.tsx` | Fallbacks for Chrome 101, which the S7 uses: no `dvh`, `:has()` or `color-mix()`. | All |
| `perf/` (new), `NaijaPerfPlugin.java` (debug builds only), `MainActivity.java` | Recorder for phone tests. | `--mode android-perf` only |

Vehicle physics, road data, saves, accounts and the database were not changed.

### For you to look at

1. **Two point lights belong to the player's own group** (`GltfCharacter.tsx`). Hiding the player, for example in first person or on
   boarding, changes the number of lights, and three.js then rebuilds every lit shader. Other phones still have this. A fix for
   everyone is to keep the lights outside the hidden group and set their intensity to 0.
2. **The whole estate mounts behind the opening screen,** and the title waits for all its loaders.
3. **Wuse II is prepared partly on the main thread** (facade arrays, terrain, buildings). Touch devices start only within 160 m of the gate.
4. **Cars without their own LOD files** use `far` copies of 28,000 to 56,000 triangles.

## 14. Phase 02: startup and Wuse II arrival (19 December 2026, awaiting approval)

The full report, with phone results, every changed file and the open problems, is [PHASE02_AB_HANDOVER.md](PHASE02_AB_HANDOVER.md).

Three separate changes, each reversible on its own (`git apply -R --ignore-whitespace`, last one first):
`.local/evidence/phase02/patches/1-arrival.patch`, `2-p02b.patch` and `3-p02b-second.patch` (kept on Sulex's PC, not in Git). Safety checkpoint before all three:
local branch `perf/phase-02`, tag `phase-02-start`. Do not push it: it holds car models without cleared rights.

**Measured on the S7.** The longest freeze while loading fell from 5.8 s to about 0.6 s (target: under 0.5 s). Frozen time after arriving in
Wuse II fell from 30 to 35 s to about 13 to 15 s, but three or four freezes over one second remain.

### What was slow (measured on the S7, low-end graphics)

- **Startup:** the main thread froze for about 6 to 7 s behind the loading cover. Building the street geometry took about 3.4 s, painting
  the street textures about 2 s, and the estate road strips about 0.3 s. The route network then took 0.9 s in one block.
- **Arriving in Wuse II:** 21 freezes, 30.5 s in total, the longest 4.7 s.

### Changed in your systems

| File | Change | What stays the same |
|---|---|---|
| `world/link/abujaNetwork.ts` | The network can be built in small steps (`abujaNetworkJob`). | `buildAbujaNetwork` has the same signature. All 2,332 edges and three test routes were byte-identical to before. A later change only made it pause more often. |
| `world/link/networkStore.ts` | The first build is spread over frames. A build that a newer one has replaced is thrown away. | `get()` is `null` until the network is complete, then it is published once as a new object and never edited. Traffic, taxis and auto drive see the same thing as before, possibly a little later. |
| `world/link/LinkWatcher.tsx` | Prepares the estate street as the player nears the gate from Wuse II. | The crossing itself, and the position and vehicle it carries over. |
| `world/wuse2/wuse2Physics.ts`, `wuse2Data.ts`, `wuse2Npcs.ts`, `wuse2Places.ts`, `tiles/`, `geo/` | Terrain, road layers and tiles are prepared in workers or in steps before they are shown. | Road data, collision rules and NPC behaviour. |
| `App.tsx`, `world/streetlife/` | The estate street is built in a worker and mounted over several frames. The loading cover waits for all of it, and for its shaders (`engine/scene/warmScene.ts`, new). | Street geometry, colliders and trees were byte-identical at all three graphics levels. |

`engine/timeSlice.ts` (new) is the shared helper: a job is a generator that pauses between steps. `atOnce(job)` runs it in one go.

No change to vehicle physics, traffic rules, saves, accounts, the server or the database. No backend change is needed.

### Found while testing, not changed: graphics memory is not freed after trips

Each round trip between the estate and Wuse II leaves textures on the graphics card, and the number never levels off. Over six trips on
desktop (dev build), textures went from 73 to 205 with the code from before Phase 02, and from 76 to 189 with both changes in. So it
is older than this work. Logs: `.local/evidence/phase02/tests/leak-old.log` and `leak-new.log`.

| Left behind on each trip | Cause | Proposed fix |
|---|---|---|
| One 4096 x 4096 shadow map (about 67 MB) | `Sun` in `world/wuse2/Wuse2World.tsx` makes a new light on each visit. It is drawn as a `primitive`, which React Three Fiber does not dispose. | Dispose the light when `Sun` unmounts. |
| Two 1536 x 2048 sky reflections (about 25 MB each) | `StreetLifeLighting.tsx` disposes the render target's texture, which three.js ignores. The second copy probably comes from React StrictMode, so release builds may leave only one. | Keep the render target and dispose that. |
| About 7 to 15 small textures | Probably the bone textures of character skeletons (the sizes fit; not traced one by one). | Dispose the skeletons with the character. |

Sizes are calculated from the texture dimensions. The low-end profile turns shadows off and uses a smaller sky, so the Galaxy S7 should lose less
per trip; this has not been measured there. It is a possible cause of the blank estate seen on PC, not a proven one. It belongs to
P02-F and waits for the owner's approval.

## 15. People in vehicles and turning bike wheels (19 December 2026, uncommitted, awaiting approval)

The owner reported people coming through car bodies, bikes with no rider, and bike tyres that did not turn. Vehicle physics, traffic, boarding
rules, fares and saves were not changed.

| Problem | Cause | Change |
|---|---|---|
| No rider on a bike | The rider was a child of the detailed model, so nobody was drawn until that model had loaded. | `FleetCar.tsx`: `SeatedInCar` draws the people at the car's pose, whichever model is showing. |
| Tyres did not turn | Only the rims were in the wheel parts. The tyres were joined to the fork and body. | `split-bike-tyres.mjs` rebuilt eight bike files so each wheel part holds its whole tyre. `cityFleet.json` sizes updated. |
| Wheels still while loading | The smallest stand-in model has no wheel parts. | `FleetCar.tsx`: a stand-in with wheels is used where one is available. |
| People through the body | Seat positions did not fit some cabins. | New `seatFits.ts`; see [seat-fits.md](assets/seat-fits.md). |
| Hole in the W201 roof on low-end phones | The phone copy had been thinned too far. | `build-low-models.mjs` keeps more detail in close-up cars. |

`FleetCar.tsx` also stops waiting for a shader after 4 seconds, because three.js sometimes never answers.

Tyres are rebuilt from the clean lower quarter of the original tyre, repeated four times. A small piece of the Midnight Rider's swing arm turns with
its rear rim; it was already part of the rim.
