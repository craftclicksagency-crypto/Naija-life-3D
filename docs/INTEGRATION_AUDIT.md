# Naija Life 3D — Integration Audit 01

**Audit date:** 2026-12-13  
**Local branch:** `development/world-improvements` at `d19e667`  
**Incoming branch:** `origin/main` / `origin/sulex-latest` at `3768a7c23d751d3e4f919a7ebb63f5cefd06afdd`  
**Status:** Audit only. No merge, reset, commit, push, stash deletion, or file discard was performed.

## Repository checkpoint

- One incoming commit was identified after the known baseline `d19e667`.
- The incoming commit changes **297 paths**.
- The local branch contains staged, unstaged, and untracked backend, movement, physics, economy, test, and documentation work.
- Existing stash preserved: `stash@{0}` (`Naija Life 3D - Physics and backend development checkpoint`).
- `git ls-files -u` is empty; there are no existing index conflicts.
- Local work remains at the original checkpoint and is not merged with Sulex's commit.

## Sulex implementation assessment

### Strongly implemented or ready for controlled integration

- New opening/mobile experience, account screens, arrival and citizen-studio presentation.
- `GameLauncher` bootstrap, restore/save/sign-out visual flow, and account client presentation layer.
- New character, clothing, vehicle, bus, police and motorcade assets plus related frontend scenes.
- Public-transport and motorcade gameplay foundations, fleet presentation, traffic and NPC additions.
- New save-storage abstraction and frontend tests/tooling.
- Capacitor/mobile opening configuration and native project assets.

### Partial, unverified, or requiring reconciliation

- The incoming account service uses SQLite, username-based identities, and its own bearer tokens. It must not become a second production account authority.
- Incoming save endpoints accept client-provided save JSON. They must be adapted so wallet, rewards, inventory, ownership, missions, and positions remain server-authoritative.
- New GLB files are listed in incoming Git metadata, but actual model bytes could not be verified locally because the partial clone/LFS download could not retrieve all promisor objects. The incoming `.gitattributes` marks selected GLBs for LFS. This is a release blocker for asset verification, not evidence that the models are invalid.
- Incoming account and mobile tests have not yet been run against the unified backend.
- New vehicle identifiers and physics metadata need to be mapped to the existing authoritative fleet and occupancy contracts.
- Child character assets require explicit `ageCategory: child` capability metadata and must be excluded from romance, sexual, and other adult-only systems.

## Existing Crusher implementation assessment

### Implemented foundations to preserve

- PostgreSQL bridge, migrations, transactional persistence, JSON development fallback, metrics, recovery/backup tooling, and production configuration checks.
- Registration/login, secure sessions, logout, email verification, password recovery, account recovery, account deletion, and security-event monitoring.
- Authoritative wallet, shop, restaurant, inventory, storage, wardrobe, ownership, employment, salary, mission, and idempotency foundations.
- Movement response protection, continuous position sync, speed/teleport checks, transition permits, vehicle-entry authorization, and position reconciliation.
- Fixed-step physics helper, collision/ground recovery work, vehicle damage foundation, and targeted engine tests.

### Partial or still release-blocking

- Live PostgreSQL deployment/migration, backup/restore, and multi-instance concurrency remain unverified on this laptop because Docker, `psql`, `pg_dump`, and `pg_restore` are unavailable.
- Shared server-side geometry registry and full city-transition/device validation remain incomplete.
- Some legacy local economy reducers and advanced fictional systems still exist and require complete migration to authoritative transactions.
- Anti-cheat load testing, full mission coverage, full geographic regression, and real-device mobile verification remain pending.

## Actual overlap requiring manual reconciliation

### Accounts and bootstrap

- `apps/server/accounts.mjs` ↔ `apps/server/server.mjs`, `apps/server/db.mjs`
- `apps/server/index.mjs`
- `apps/client/src/accounts/accountClient.ts`
- `apps/client/src/GameLauncher.tsx`
- `apps/client/src/screens/AccountScreen.tsx`
- `apps/client/src/screens/WelcomeScreen.tsx`
- `apps/client/src/main.tsx`
- `apps/client/src/App.tsx`
- `apps/client/src/gameplay/saveGame.ts`
- `apps/client/src/gameplay/saveStorage.ts`

### Gameplay, physics, and vehicles

- `apps/client/src/gameplay/demoEconomy.ts`
- `apps/client/src/gameplay/vehicleEconomy.ts`
- `apps/client/src/gameplay/vehicleOccupancy.ts`
- `apps/client/src/gameplay/vehicleDriving.ts`
- `apps/client/src/gameplay/carPhysics.ts`
- `apps/client/src/gameplay/traffic.ts`
- `apps/client/src/character/LocalPlayer.tsx`
- `apps/client/src/character/config/characterAssets.ts`
- `apps/client/src/wardrobe/catalogue.ts`
- `apps/client/src/world/vehicles/fleetSpecs.ts`
- `apps/client/src/world/vehicles/FleetVehicles.tsx`
- `apps/client/src/world/wuse2/Wuse2World.tsx`
- `packages/shared/`

### Configuration and dependency files

- `package.json`
- `package-lock.json`
- `apps/client/package.json`
- `apps/client/vite.config.ts`
- `.gitignore`
- `.gitattributes`

## Critical architectural conflicts

1. **Two account databases:** incoming SQLite accounts versus the existing PostgreSQL/authoritative account store.
2. **Two token systems:** incoming account tokens versus existing secure session/revocation semantics.
3. **Two save authorities:** incoming client-submitted save JSON versus server-owned economy, inventory, missions, ownership, and movement state.
4. **Identity mismatch:** incoming username/full-name/age/location/state fields do not directly equal the existing email/account/profile model.
5. **Bootstrap conflict:** incoming `GameLauncher` changes initialization and save lifecycle while the local `App` still contains authoritative client wiring and development flows.
6. **Vehicle authority risk:** visual fleet additions must not implicitly grant ownership, occupancy, speed, or mission permissions.
7. **Child-safety boundary:** child assets must never enter adult-only interaction systems.
8. **Asset delivery risk:** LFS/promisor retrieval is incomplete, so model-byte verification and licensing evidence are pending.

## Safe integration strategy

1. Keep the current branch untouched until this report is approved.
2. Create a review/integration branch from the current checkpoint only after approval.
3. Introduce shared contract types and an account-client adapter first.
4. Reuse `GameLauncher` and the new opening UI only after it receives the existing authoritative account/session object.
5. Remove the incoming SQLite service from the production path; retain it only as a temporary fixture if tests need it.
6. Adapt save storage to send a validated server `SaveV1` projection. Never accept client wallet, reward, ownership, inventory, mission payout, or position authority.
7. Integrate assets and UI in small groups, then map every vehicle/clothing/character identifier to shared manifests and capabilities.
8. Add child capability restrictions before enabling new character assets.
9. Run the verification matrix below after each slice. Merge only after the matrix passes and the report is reviewed.

## Verification matrix

- Shared TypeScript validation and client production build.
- Server syntax, migrations, registration/login, recovery, logout, expiry, and deletion.
- Wallet transfer and economy concurrency/idempotency tests.
- Save/continue, conflict handling, and authoritative state restoration.
- Character capabilities, wardrobe ownership, child-system exclusion.
- Vehicle physics, new model loading, fleet metadata, occupancy, public transport, and motorcade missions.
- Movement validation, reconciliation, anti-cheat, district transitions, and geographic regression.
- Mobile launch, safe-area/resume/network interruption, and real-device performance.

## Approval gate

The first compatibility façade now exists at `apps/client/src/accounts/accountClient.ts` and shares the existing authoritative token/session transport. It intentionally returns an explicit not-integrated result for account profile updates and server saves; it does not fake persistence. The launcher wiring and server save projection remain the next reviewed slice.
