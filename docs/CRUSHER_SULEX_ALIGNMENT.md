# Crusher / Sulex alignment — 21 December 2026

Decision: preserve [Sulex's tip](https://github.com/craftclicksagency-crypto/Naija-life-3D/commit/47d089927a4caafe56ef602264cd981ca7d805eb) unchanged. The [recovery record](CRUSHER_RECOVERY_CHECKPOINT.md) covers provenance and tests. These are competing implementations, not a deployable stack.

## Comparison and release blockers

| Area | Recovered implementation | Integration and decision |
|---|---|---|
| Login, accounts, save | DB token hashes, sessions, verification/recovery, reset, deletion, profile and player worlds; pilot character validation and per-world positions | accounts.mjs uses SQLite, scrypt, seven-day sessions and save JSON. Preserve guest/mobile onboarding and existing accounts; prove mapping, password compatibility, revocation and save import before switching. |
| Economy and missions | Transaction boundary, ledger, retry keys, inventory, property, careers and mission state | Client demo economy, jobs, shop and wallet must render authoritative receipts. Reject replay, forged rewards and stale saves. No dual writers. |
| Physics and network | 23M timestep, handling, steering, corner clearance, collision shapes, safe exit, prediction, interpolation, reconciliation, input clock, occupancy locks, movement budgets, walking credit and private worlds | Keep current controls and camera. Rebuild server geometry and compare revisions, stale responses, reconnect and correction under latency before enabling driving. No proof of full shared-world replication. |
| Ownership | Pilot permission, reservation, integrity, vehicle position and disabled seed; DB private street fleet is separate | VR02 handoff: 15 accepted city rigs, 14 changed seat/exit definitions. VR03 five additional uploads are not licence approval. Map IDs, seats, exits, dimensions, prices and fallback to current fleet; do not activate old seeds. |
| Roads and taxi | DB quote/active, driver/seat/revision checks, durable motion, settlement, refund, directed replanning and ride-scoped traffic | 5b7ef5f joins Wuse II and Estate Link; aa32da8 New Dawn unfinished, 7e52138 bridge preview, 3cad98a/0f9f450 connections and boundaries. Do not infer drivable decks, heights or new routes from visuals. Revalidate carriageways and Dokolo heading; no Market Square route without graph coverage. |
| Congestion and sync | Private W201 queue replay, obstruction detection and bounded recovery | bc0c0e4 late registration, a1768af pavement exits, 954db5f route extension, 3b02162 kerb recovery and 47d0899 junction clearance. Browser traffic is not a trusted bus producer. Render server revisions; never settle from client arrival. Online charging stays off. |
| Mobile and assets | Neither pilot result is a phone performance gate | c8e0369 Android, 027bb17 LOD/fictional names, de7581a restrictions. Preserve guest mode, wardrobe, NPCs, kitchen, quality defaults and branding. Galaxy S7 work and icon/favicon refresh reported by owner; not independently device-verified. Keep twelve uploads unavailable and Century/Supra release holds. Retain saved ownership without loading or charging for absent models. |

## Migration inventory — independent histories

Number is the SQL filename prefix. Compare checksums even where names match. Integration has neither PostgreSQL chain.

| ID | DB lane | 23M pilot |
|---|---|---|
|001|initial|initial|
|002|financial_operations|financial_operations|
|003|auth_security|auth_security|
|004|economy_missions|economy_missions|
|005|transaction_boundary|unified_account_identity|
|006|identity|vehicle_authority|
|007|career_economy|vehicle_world_isolation|
|008|world|vehicle_integrity|
|009|street_fleet|vehicle_driving_state|
|010|taxi_settlements|player_world_positions|
|011|taxi_rides|walking_credit|
|012|taxi_motion|—|

## Ordered roadmap after owner review

Estimates in engineer-days, excluding external approvals. All rows remain launch gates.

1. **Schema and identity reconciliation, 3–5.** Next task only: compare both apps/server/migrations directories, db.mjs, migrate.mjs, server.mjs and integration apps/server/accounts.mjs and index.mjs. Design mapping of SQLite account/save IDs to DB 012 and pilot reservations, positions and ownership. Specify forward-only migration and rollback rehearsal; test on empty and populated disposable copies with transaction.test.mjs and database-persistence.test.mjs. Do not edit applied SQL.
2. Auth and persistence cutover, 4–7. Wire accountClient.ts and authoritativeGameClient.ts; test guest conversion, expired sessions, token cleanup, relay, rate limits, backups, scoped queries and restore.
3. Economy and missions, 3–5. Bind demoEconomy.ts, missionsCore.ts, wallet and job screens to idempotent operations; reconcile balances and inventory after disconnect.
4. Fleet licensing and authority, 4–6. Rebuild vehicle-contract and instances from filtered fleet; enforce availability server-side, validate boarding, exits, purchases, rentals and unavailable saves.
5. World parity, 5–9. Regenerate collision and road data, verify Wuse/Estate transitions, New Dawn and grade separation. Keep unverified areas closed.
6. Driving, walking and synchronization, 5–8. Port pilot protocol and reconciliation behind disabled flags; test stale input, collision, passenger correction, disconnect and cross-world isolation.
7. Taxi and traffic parity, 5–8. Connect trusted ambient and bus states, rerun both Estate handovers, detour, cancellation, duplicate settlement and refund with actual clients. Require separate approval before charging.
8. Release verification, 4–7. Restore licensed geo fixtures, resolve native module loading, run all regressions, full package build, S7 thermal/frame/memory tests, security/load/recovery drills and asset clearance. No production approval inferred.

## Shared paths against integration

Both sides touched these paths relative to each lane's own base (including independent additions). This is a conservative review list, not a claim every line conflicts. The two server entry designs also conflict semantically despite different filenames.

### db (33)

~~~
.gitignore
apps/client/package.json
apps/client/src/App.tsx
apps/client/src/character/GltfCharacter.tsx
apps/client/src/character/LocalPlayer.tsx
apps/client/src/engine/input/InputManager.ts
apps/client/src/gameplay/autoDrive.ts
apps/client/src/gameplay/carPhysics.ts
apps/client/src/gameplay/demoEconomy.ts
apps/client/src/gameplay/interactions.ts
apps/client/src/gameplay/localTransport.ts
apps/client/src/gameplay/missionsCore.ts
apps/client/src/gameplay/traffic.ts
apps/client/src/gameplay/vehicleDriving.ts
apps/client/src/main.tsx
apps/client/src/screens/WelcomeScreen.tsx
apps/client/src/ui/GameplayHUD.tsx
apps/client/src/ui/GeoMap.tsx
apps/client/src/ui/MobileControls.tsx
apps/client/src/ui/map/FullMap.tsx
apps/client/src/ui/phone/JobsApp.tsx
apps/client/src/ui/phone/ProfileApp.tsx
apps/client/src/ui/phone/WardrobeApp.tsx
apps/client/src/world/buildings/MamaChidiShop.tsx
apps/client/src/world/link/LinkWatcher.tsx
apps/client/src/world/vehicles/FleetVehicles.tsx
apps/client/src/world/wuse2/tiles/GeoTiles.tsx
apps/client/vite.config.ts
package-lock.json
package.json
packages/shared/src/movement.ts
apps/client/src/accounts/accountClient.ts
docs/FRONTEND_ROADMAP.md
~~~

### pilot (30)

~~~
apps/client/src/App.tsx
apps/client/src/accounts/accountClient.ts
apps/client/src/engine/input/InputManager.ts
apps/client/src/gameplay/autoDrive.ts
apps/client/src/gameplay/carPhysics.ts
apps/client/src/gameplay/demoEconomy.ts
apps/client/src/gameplay/interactions.ts
apps/client/src/gameplay/missionsCore.ts
apps/client/src/gameplay/traffic.ts
apps/client/src/gameplay/vehicleOccupancy.ts
apps/client/src/screens/AccountScreen.tsx
apps/client/src/ui/GameplayHUD.tsx
apps/client/src/ui/GeoMap.tsx
apps/client/src/ui/map/FullMap.tsx
apps/client/src/ui/phone/JobsApp.tsx
apps/client/src/world/buildings/MamaChidiShop.tsx
apps/client/src/world/link/LinkRoad.tsx
apps/client/src/world/link/abujaLink.ts
apps/client/src/world/link/estateDriving.ts
apps/client/src/world/link/linkPhysics.ts
apps/client/src/world/streetlife/physics.ts
apps/client/src/world/vehicles/FleetVehicles.tsx
apps/client/src/world/vehicles/fleetSpecs.ts
apps/client/src/world/vehicles/vehicleAdapter.ts
apps/client/src/world/wuse2/tiles/GeoTiles.tsx
apps/client/vite.config.ts
package-lock.json
packages/shared/src/movement.ts
tests/geo/car-physics.test.ts
docs/FRONTEND_ROADMAP.md
~~~
