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
