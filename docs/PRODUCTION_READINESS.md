# NAIJA LIFE 3D — Production Readiness

Last audited: 2026-12-13  
Branch: `development/world-improvements`

This is the maintained production checklist. A check mark means the repository contains an implementation and the listed verification has passed; it does not mean the entire game is production-ready.

## Integration milestone 01 — audit status

| Item | Status | Evidence / limitation |
|---|---|---|
| Sulex commit identification | Verified | `3768a7c23d751d3e4f919a7ebb63f5cefd06afdd` is the latest identified `origin/main` commit; one commit and 297 changed paths were found after `d19e667`. |
| Local work preservation | Verified | Branch remains `development/world-improvements`; existing staged, unstaged, untracked work and `stash@{0}` were preserved; no index conflicts existed. |
| Authentication integration | Pending approval | Incoming SQLite account/token service conflicts with the existing PostgreSQL/session authority. Use the compatibility facade in `docs/INTEGRATION_AUDIT.md`; do not merge both services as production authorities. |
| Account compatibility façade | Partially implemented | `apps/client/src/accounts/accountClient.ts` now delegates sign-in, sign-up, restore, and sign-out to the existing authoritative client and shares its session token. Profile update and server-save methods remain explicitly unavailable until their server projections are implemented. |
| Gameplay/physics integration | Pending approval | Incoming launcher, save, vehicle, character, traffic, and world changes overlap existing authoritative systems and require contract-based reconciliation. |
| GLB/LFS asset verification | Blocked | Incoming `.gitattributes` marks selected GLBs for LFS, but local promisor/LFS retrieval could not verify actual model bytes on this laptop. |
| Integration regression verification | Pending | No merge has been performed; the required matrix is documented in `docs/INTEGRATION_AUDIT.md`. |

The project is not production-ready and the integration gate is not complete. Existing PostgreSQL, backup/restore, movement, economy, and mobile blockers remain unchanged until their documented verification is performed.

## Authentication and account security — current slice

| Capability | Status | Evidence / limitation |
|---|---|---|
| Frontend logout integration | Implemented | Client logout clears the session token in `finally`; the in-game pause menu exposes sign-out. |
| Email verification | Implemented in development mode | One-time tokens are hashed at rest and expire; delivery is provider-neutral. Configure a real provider before production. |
| Password recovery | Implemented in development mode | Generic responses prevent account enumeration; password reset revokes all active sessions. |
| Account recovery | Implemented | Deleted accounts use a separate expiring recovery-token flow. |
| Distributed rate limiting | Partially verified | PostgreSQL `rate_limit_buckets` uses an atomic upsert; JSON mode remains process-local. Live multi-instance PostgreSQL testing is pending because Docker/psql are unavailable on this laptop. |
| Account deletion | Implemented | Authenticated password-confirmed soft deletion revokes sessions and preserves financial history for audit/reconciliation. |
| Account security monitoring | Implemented in development mode | Security events are retained in state and normalized to PostgreSQL; `/v1/ops/security-events` is protected by `OPS_METRICS_TOKEN`. |

The focused JSON-mode authentication flow passed registration, email verification, logout, password recovery/reset, re-login and account deletion. Production email delivery, live PostgreSQL migration, distributed limiter concurrency and operational alerting remain release prerequisites.

## Movement security — current slice

| Capability | Status | Evidence / limitation |
|---|---|---|
| Movement response protection | Implemented | Rejected movement returns the last accepted position; the client reconciles its local transform. |
| Shared world-coordinate registry | Partially implemented | Existing shared district/world registry remains the contract; server movement now carries an explicit district id. A complete server-side geometry registry is still pending. |
| Continuous movement synchronization | Implemented | The authenticated world screen starts one in-flight position update per second and includes district/vehicle context. |
| Server-side speed validation | Implemented | On-foot movement is capped at 7 m/s; authorized vehicles use a 30 m/s ceiling, preserving the existing 28 m/s vehicle configuration. |
| Teleportation detection | Implemented | Jumps over 60 m or the elapsed-speed allowance are rejected and logged as movement security events. |
| Vehicle occupancy authorization | Implemented for released enterable vehicle | `p11` entry/exit is server-authorized and tied to the authenticated account before local occupancy changes. |
| Seamless city transition validation | Partially implemented | Connected-district transitions require a short-lived server-issued transition permit; live road traversal still needs end-to-end device testing. |
| Position reconciliation | Implemented | The server returns `acceptedPosition` and the client snaps back after rejection. |
| Anti-cheat stress testing | Pending | Focused JSON-mode test passed teleport and unauthorized-transition rejection; concurrent/load testing requires the planned test harness and PostgreSQL environment. |

Movement verification commands: `node --check apps/server/server.mjs`, `npm.cmd run build`, and a JSON-mode anti-cheat smoke test. The smoke test rejected teleport and unauthorized transition attempts with HTTP 409.

## Economy and mission engine — current slice

| Capability | Status | Evidence / limitation |
|---|---|---|
| Economy-wide concurrency testing | Partially verified | Existing PostgreSQL wallet concurrency test remains available; this laptop still lacks live PostgreSQL tooling. |
| Input and quantity validation | Implemented for released transactions | Shop, restaurant, storage, wallet, ownership and mission endpoints reject invalid identifiers, quantities, balances and objective claims. |
| Economy-wide database failure recovery | Partially implemented | Salary and ownership mutations roll back in-memory state on persistence failure; live database fault-injection remains pending. |
| Salary and employment system | Implemented | Server-controlled career catalog, qualification gates, employment records and due salary collection are available. |
| Business/property/vehicle ownership economy | Implemented foundation | Server catalog, wallet debit, duplicate ownership protection and PostgreSQL ownership records are available. Full gameplay-specific management is pending. |
| Server-controlled career income | Implemented foundation | Salary and mission rewards are generated by server catalog values, never client-submitted amounts. |
| Economic exploit monitoring | Implemented foundation | Economy alerts capture mission objective spoof attempts and protected operations export is available. Broader anomaly rules are pending. |
| Shared server-side mission registry | Implemented foundation | Registered delivery, security and business missions share one server registry. |
| Authoritative career mission integration | Partially implemented | New missions use server attempts, objective progression and payout; the legacy parcel route remains for backward compatibility. |
| Mission eligibility, difficulty, XP and reputation | Implemented foundation | Difficulty gates, career XP, reputation and mission progression are server-owned. |
| Mission failure/recovery and dynamic/daily/NPC/co-op missions | Pending | These require additional content rules, persistence semantics and multiplayer infrastructure. |

Focused verification passed mission discovery, acceptance, server-position-validated objective advancement and career application in JSON development mode. PostgreSQL concurrency, database fault-injection and production balancing remain pending.

## Game engine and physics — current slice

| Capability | Status | Evidence / limitation |
|---|---|---|
| Character movement controller | Implemented | Local player controller uses bounded acceleration, locomotion assets and collision-aware integration. |
| Walking and sprinting physics | Implemented | Existing character-specific speeds are preserved; long frames are now clamped through the shared fixed-step plan. |
| Collision detection / building accuracy | Implemented foundation | Box, cylinder, polygon, segment, circle, dynamic-vehicle and spatial-grid colliders are active. |
| Ground detection and recovery | Implemented | Ground sampling, ceiling limits, invalid-state recovery and safe-position tracking are active. |
| Character animation synchronization | Implemented foundation | Animation state is published from the same per-frame motion object used by rendering and camera systems. |
| Vehicle collision response | Implemented | Fixed-substep bicycle physics resolves obstacle collisions and road boundaries. |
| Stairs and elevation handling | Implemented foundation | Step tolerance, ground sampling and elevation smoothing are active; broader stair content testing remains. |
| Camera collision prevention | Implemented | Camera raycasts pull the chase camera in front of buildings and respect floors/ceilings. |
| Physics timestep optimization | Implemented | Character and vehicle loops share bounded deterministic timestep planning. |
| NPC collision management | Implemented foundation | Dynamic colliders and spatial-grid queries support moving traffic/NPC-style obstacles. |
| Vehicle damage physics | Implemented foundation | Collision impacts accumulate bounded damage and reduce severe-impact speed; repair gameplay is pending. |
| Environmental physics optimization | Implemented foundation | Spatial grid broad-phase queries avoid scanning all geographic colliders. |
| Engine stability testing | Partially verified | New fixed-step and vehicle-impact tests pass; long-duration/device testing remains. |
| Low-end device engine optimization | Partially implemented | Per-frame allocations are minimized in core loops and geometry is spatially indexed; real-device profiling remains. |

Verification added in `tests/geo/engine-stability.test.ts` and included in the geo test suite.

## Current release position

**Status: development / not production-ready.** The browser/client build is healthy and the development server has server-owned account, wallet, inventory, job, home, restaurant and wardrobe flows. The server is still a JSON development service, not a horizontally scalable production backend. Android release, PostgreSQL, multiplayer, continuous movement replication, and full device/regression verification remain outstanding.

## Audit baseline

- [x] Development branch and uncommitted changes audited without resetting user work.
- [x] Existing client, shared package, server, geo, mobile and performance test locations inventoried.
- [x] Existing TypeScript/Vite build verified after current changes.
- [~] Production checklist created from the master roadmap; statuses below are evidence-based for this audit.

## Milestone 1 — Backend security and server authority

### Implemented and verified in the current development service

- [x] Registration and login with bearer sessions.
- [x] Asynchronous password hashing.
- [x] Request-size and malformed-JSON rejection.
- [x] Atomic JSON save replacement and load validation.
- [x] Server-owned wallets, transfers, inventory, shop checkout, restaurant purchase/eat/pack, wardrobe, home storage/lights, and parcel jobs.
- [x] Idempotency on financially sensitive mutations.
- [x] Client actions abort when position synchronization fails.
- [x] Movement response gate: bounded distance by elapsed time, in-memory hot state, suspicious movement event logging, and no database write per position update.

### In progress

- [x] Client sends continuous low-rate position synchronization while gameplay HUD is active; server movement state remains in memory.
- [~] Server movement validation currently covers the on-foot interaction path. Vehicle occupancy and vehicle-specific speed validation are not yet server-authoritative.
- [~] Shared coordinate registry and server-derived building/mission anchors are not complete.
- [~] Advanced fictional systems (romance, underworld, government, armory and Naira spray) still contain local reducer authority and must be migrated before removing local economy authority.
- [~] Comprehensive input validation and cross-endpoint concurrency tests are incomplete.

### Pending

- [~] PostgreSQL schema, migrations, pooling and transaction-backed state persistence are implemented; normalized wallet ledger synchronization is added, but live-database verification remains.
- [~] Production CORS allow-list, request timeouts and slow-request logging are implemented; HTTPS, distributed rate limits, session revocation persistence and refresh-token lifecycle remain.
- [~] Backup, recovery and scheduler scripts are implemented; restore drills and corruption testing remain.
- [~] API timing counters, protected metrics export and wallet reconciliation are implemented; versioning and external metrics shipping remain.
- [ ] Anti-cheat enforcement policy and stress testing.

## Minimum production release (realistic scope)

The first shippable release should be a single-player Android build with:

1. Stable Estate ↔ Wuse II travel and recoverable on-foot/vehicle movement.
2. Authenticated account persistence backed by PostgreSQL.
3. Server-authoritative wallet, inventory, jobs, restaurant, wardrobe, home and all released career rewards.
4. Complete login/logout/reconnect and network interruption handling.
5. Tested starter home, shopping, dining, jobs, wardrobe, wallet and selected career loops on low/mid-range Android devices.
6. Crash reporting, backups, monitoring, licensing review and closed testing release controls.

Multiplayer, businesses, property expansion, advanced NPC society simulation and additional careers are post-MVP unless they become release blockers for the chosen beta scope.

## Milestone 2 — Engine and world stability

- [~] Character movement, collision, ground recovery and animation synchronization.
- [~] Vehicle physics, occupancy and transition recovery.
- [~] Estate/Wuse II link and streaming.
- [ ] Camera collision, long-duration stability and low-end device benchmark gates.
- [ ] Full geographic regression and world-boundary validation.

## Milestone 3 — Gameplay and careers

- [~] Celebrity, political, mogul, cartel and security systems exist locally and have partial server integration.
- [~] Parcel delivery mission has server acceptance, objective proximity and payout protection.
- [ ] All career missions server-authoritative with ordered objectives and recovery.
- [ ] Career qualification, progression, cooldown and balancing systems.
- [ ] Vehicle ownership, businesses, property economy and additional career tracks.

## Milestone 4 — Multiplayer

- [ ] WebSocket transport and presence.
- [ ] Player/vehicle replication, interpolation and reconciliation.
- [ ] Multiplayer missions, messaging, reports, blocking and economy isolation.
- [ ] Load, latency and disconnect/reconnect testing.

## Milestone 5 — Mobile

- [~] Capacitor project and touch controls.
- [ ] Android debug/release APK and App Bundle verification.
- [ ] Real low-, mid- and high-range Android testing.
- [ ] Graphics presets, thermal/battery testing, memory budgets and crash reporting.
- [ ] Background/resume and network interruption handling.

## Milestone 6 — Release operations

- [ ] CI/CD, production configuration and secret management.
- [ ] PostgreSQL deployment, backups, monitoring and rollback.
- [ ] Security, licensing, privacy, terms, age rating and content review.
- [ ] Closed beta, acceptance testing, Play Store preparation and launch runbook.

## Verification record

### Passed in this audit

- `git status --short --branch` — branch and pre-existing modifications preserved.
- Repository/test inventory completed.
- `npm.cmd run build` — shared TypeScript validation and client Vite production build passed; existing large-chunk warning remains.
- PostgreSQL migration/backup/recovery code added but not live-verified because no `DATABASE_URL` was supplied in this environment.
- Server JSON fallback smoke test passed after async persistence integration; CORS allow-list returned the configured origin and registration completed successfully.
- `node --check` passed for `server.mjs`, `db.mjs`, `migrate.mjs`, `backup.mjs` and `recover.mjs`.
- PostgreSQL concurrency test added as `npm run db:concurrency --workspace=apps/server`; not run because Docker/PostgreSQL binaries are unavailable on this laptop.

### Not yet executed in this audit

- `npm run test:geo`
- Playwright mobile suite
- Backend sequential/concurrency/security suites
- Android Gradle build and real-device testing

## Next implementation order

1. Add shared coordinate/anchor contracts and derive interaction anchors from existing world geometry.
2. Add server vehicle occupancy and vehicle-specific movement validation.
3. Add movement reconciliation and client recovery handling.
4. Complete authoritative migration of advanced fictional systems, then run economy concurrency/regression suites.
5. Run live PostgreSQL migration, backup/restore, concurrency and reconciliation verification.
6. Replace the JSON development service with normalized PostgreSQL transactions before production claims.
