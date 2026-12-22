# Naija Life 3D database completion tracker

## 2026-12-21 — recovery review, not a cutover

DB-05C.2-R2 remains the last verified database milestone. PostgreSQL 16 rerun:
12/12 database/taxi tests and 391/391 separate pilot checks passed. These were
different clusters, not a combined schema. The pilot's 005–011 are incompatible
with this lane's 005–012. Never concatenate or renumber applied migrations.
Integration still uses SQLite. Keep charging and production driving disabled.
See [checkpoint](CRUSHER_RECOVERY_CHECKPOINT.md) and [alignment](CRUSHER_SULEX_ALIGNMENT.md).

2026-12-18 · DB-05C.2-R2 private traffic and recovery verified; online integration open · **Release blocked**. No production database changed.

## DB-05C.2-R2 - standalone traffic and taxi recovery

**Backend and offline browser gates passed separately. Release blocked.**
[Worker contract](backend-handoff.md). Same taxi_motion, taxi_rides, street_vehicles,
player_worlds, taxi_settlements and wallet_transactions. No migration or HTTP
change. Quote/active only; server actors, seat, driver and revision remain authoritative.

| Gate | 2026-12-18 local evidence |
|---|---|
| Default traffic | Existing road graph, TrafficCore, W201, mapped lights. 80 moving/queued agents sampled across 32 private worlds. Real leader queue replay matched after restore. No browser obstacle input. |
| Clearance and failure | 32/32 resumed after street obstruction removal with unchanged vehicle and driver; 99.52 ms batch after cooldown. Hard stop 8 s, extended hold 60 s; permanent junction cancelled. Directed detours 95 s and 72 s simulated. Replan 269.52 ms, simultaneous refund pair 25.63 ms, one credit. |
| Persistence/security | 12/12 server tests including two API workers, logout/re-login, restart, ownership, denial of forged actions and balanced ledger. Separate 20/20 concurrent debits. PostgreSQL 16 stopped with 0 test schemas. |
| Travel | Both accelerated DB crossings completed (871/940 ms wall). Existing offline desktop Estate Link regression passed both directions in 5.8 min. 57/57 targeted gameplay/geo tests; client TypeScript clean. |
| Overhead | 41 DB-backed tick samples p50/p95 9.43/16.36 ms. Idle query 1.74 ms. Four 32-taxi batches 346/319/161/122 ms. Local timings include physics and DB, not DB-only or production latency. |
| Remaining | Server ambient cars are ride-scoped, not yet the browser-rendered fleet. No trusted live bus service producer. Abuja Market Square gazetteer entries are outside the verified Wuse/Estate graph; no invented route. Separate Dokolo pickup heading, mobile, full geo and online settlement gates remain open. Charging disabled. |

## DB-05C.2-R1 — Estate Link return and recovery (2026-12-18)

**Focused pass; online charging disabled.** Supersedes the A11/A12 blocker diagnosis below.
[Handoff and reproduction](backend-handoff.md). No new migration or public route.
Existing taxi_rides, taxi_motion, street_vehicles, player_worlds, taxi_settlements and wallet_transactions.
Quote/active API only; internal server transitions retain owner, driver, passenger and revision checks.

| Gate | Current evidence |
|---|---|
| Return journey | Reproduced double crossing during reseat. [Desktop regression](../tests/perf/taxi-estate-return.spec.ts) passed both directions (6.1 min test). Diagnostic pair 161.130 s to Estate / 192.196 s to Wuse including exit; 2/2 arrived, ground-level exits, one local demo fare each. Not the full A/B map and owned-car suite. |
| Trusted recovery | Private DB vehicle observation and server TrafficCore adapter tested; legitimate stops, stationary queue, directed Spar and Monrovia detours (95/72 simulated seconds), protected terminal refund. 177 road inputs including wuse2-e1; signal feature contract corrected. |
| PostgreSQL | 11/11 server tests; 2/2 accelerated district rides completed (421/486 ms wall). Concurrent private worlds, restarted worker with same driver/vehicle, logout/token revocation/login during paid blockage, one ledger credit under concurrent refund, 20/20 concurrency debits reconciled. Disposable PostgreSQL 16 stopped; zero test schemas left. |
| Timing | 8 s stalled threshold. Replan tick 231.20 ms; concurrent refund pair 19.96 ms. 41 DB-backed tick samples p50/p95 4.51/7.74 ms; idle poll 0.89 ms; 32-taxi batches 166/56/44/36 ms. Local single-run values include simulation, not production SLOs. |
| Regressions | Client tsc --noEmit clean. 57/57 targeted gameplay, link, traffic and tile tests. Full geographic source gates remain separate. |
| Open | Standalone worker has no trusted live ambient NPC/bus producer. No online browser settlement, full city parity, mobile or production load acceptance. The separate Dokolo-area pickup probe also stalled before the gate; do not extrapolate these two successful crossings to all pickup headings. |

## DB-05C.2 — traffic congestion and recovery

Preflight repeated C.1: 3 backend tests, 20 concurrent debits, 39 gameplay
regressions and TypeScript passed. No new migration or public endpoint. Reuses
012 taxi_motion.progress, leg, revision, tick_at and the path for the current leg.
The worker reads street_vehicles by owner, never writes to that registry.
See [Crusher handoff](backend-handoff.md) for recovery policy and limitations.

The reported Market Square blockage was reproduced by mechanism, not by exact
scene. On the Wuse II route to Spar an isolated 11 m bus stopped for 44 s
with its centre 5.44 m short: the old centre threshold was 1 m despite the
front-bumper braking model. A failed extension also latched permanently.
New ambient lifecycle uses front distance, route-end reason, speed and bounded
extension retries. No general parking, asset, rig, LOD or map changes.

Results from isolated scenarios, not a fleet-wide rate:

| Case | Result |
|---|---|
| Temporary holds | Signal, junction, pickup, bus stop and moving queue held 12 simulated seconds without a false stall. All 5 advanced within one second of clearance. |
| Multiple stopped vehicles | Bus and queue held the W201 without overlap; after clearance it reached pickup. |
| Two concurrent paid test rides | 1/2 completed via detour after a worker restart, 1/2 had no route and refunded exactly once under competing finalizers. Both terminal outcomes correct. One replan each. |
| Forward detour | 95 simulated seconds to Spar after the alternative was selected. No pose change during planning. |
| Geographic suite | 201/203 passed, none skipped. places-registry lacks data/geo/raw; street-features lacks the pinned raw osm-benchmark.json. Restore original manifest-matched inputs; do not synthesize fixtures. |

Final C.2 evidence (local PostgreSQL 16, Node 26): 9/9 backend tests in 20.76 s,
20/20 concurrent debits reconciled, zero test schemas remaining, 39/39 targeted
regressions and client type-check passed. A third private world rejected a
conflicting spawn; its parked vehicle was unchanged. A six-second ordinary queue
cleared without recovery. Cooldowns are database time; tests advanced timestamps,
not real player clocks.

| Measurement | Final local run |
|---|---|
| 144 physics samples per simulated second | median 2.86 ms; p95 7.23 ms |
| 40 DB-backed tick calls, including lifecycle work | median 9.45 ms; p95 23.20 ms |
| 32 taxis over four batches | 278, 99, 94, 81 ms; no idle writes |
| Replan including candidate validation and persistence | 371.62 ms (one observation) |
| Two simultaneous terminal refund calls, one credit | 35.90 ms combined (one observation) |

These are operation times, not isolated SQL timings or production SLOs.

**Abuja journey.** Unchanged desktop test timed out on welcome confirmation.
In separate diagnostic copies, A1–A10 passed after waiting for welcome and
following Continue directly into the world. A11 refunded after 116.8 s near
the Estate Link gate in Wuse II; A12 therefore failed. Mouse B1 reached the
board button but timed out. Keyboard activation passed B1 in isolation: 212.6 s,
one ₦600 demo fare, passenger out at ground height. Headless Estate–Spar took
119 simulated seconds excluding pickup. B2–B7 passed separately starting
with the vehicle actually parked and restored by A1–A9. The original test
is unchanged; no continuous A1–B7 pass. No proof of the exact Market Square
bus incident or live server-controlled boarding.

Browser and production are separate gates. No production debit route. The
client demo remains local, not a synchronized server ride. DB-05C.3–5 pending.

## DB-05C.1 — server taxi simulation

After 011 apply [012](../apps/server/migrations/012_taxi_motion.sql) in staging first.
Review the unique constraint build on taxi_rides for lock time. No backfill of
invented journeys. taxi_motion holds persistent W201 identity, owner/driver FK,
directed approach and trip paths, passenger, car, leg, progress, clock and revision.
The existing quote and active-ride endpoints remain the only taxi HTTP contracts.
No public event or movement setter. See [Crusher handoff](backend-handoff.md).

Evidence on local PostgreSQL 16 / Node 26.14: 3/3 tests passed in 14.40 s
(taxiBatch, taxiMotion, transaction including verifyTaxiWorker), 20/20 concurrent
debits reconciled, zero remaining disposable schemas. Baseline and final 39/39
gameplay regressions passed, client tsc --noEmit passed. Tests include cross-account
denial, two assignments/ticks/boardings, wrong door distance, forged HTTP events,
bad speed/progress, real lane traversal, separate-process resume, completion replay,
passenger isolation, paid interruption/refund and injected obstruction. Fixture
clock advances and player staging are isolated; no real-world pickup or browser proof.

Final timings: 144 physics samples per simulated second median 3.19 ms / p95 8.91 ms;
40 timed database-backed ticks median 7.40 ms / p95 21.80 ms, idle poll mean 1.89 ms.
32 private taxis, four one-second batches: sequential 290/209/187/166 ms; batched
read and four writes in flight 250/94/68/61 ms; repeat 275/107/74/69 ms.
128 checkpoint updates, no idle rewrites. Short local measurements only, not
production throughput. Lifecycle transactions still acquire the shared snapshot lock.

Open: DB-05C.2 traffic feed and automatic congestion recovery (Market Square not
reproduced); C.3 live visual driver, boarding consent, reconnect, collision/exit and
tile parity; C.4 browser settlement/refund; C.5 release and sustained load gates.
Charging blocked at ledger outside disposable tests. No rental changes.

## DB-05B durable taxi lifecycle and interrupted rides

Startup requires [011_taxi_rides.sql](../apps/server/migrations/011_taxi_rides.sql)
after 010. Rehearse the new unique constraint on settlements for lock time before cutover.
POST /v1/taxi/quote with Idempotency-Key saves an account-scoped estimate and returns
rideId after rechecking session, origin and occupancy. Unkeyed estimates remain read-only
for rides. No dispatch or debit on estimate. GET /v1/taxi/active returns the caller's
active ride or null and current balance. Driver identifiers are internal.

[Ride transitions](../apps/server/taxiRide.mjs) are internal only. One active driver
per ride and one active ride per account. Settlement FK binds owner, ride, fare and
route length. Dispatch requires a quote no older than two minutes. A trusted worker
must renew its lease within two minutes. POST /v1/checkpoint with resume rejects a
live lease; after expiry it cancels an unpaid ride or refunds a paid one once and
returns taxiRefund (balance and transaction) for Continue. No automatic background sweep.

Verified on disposable PostgreSQL 16: migration, concurrent keyed quotes, mismatched
driver and account, blocked/distant boarding, duplicate debit and refund, active lookup
across workers, concurrent resume after staged lease expiry, late arrival rejection,
arrival checkpoint and ledger reconciliation. Type-check and 39 targeted geo tests
passed. Driver events were test fixtures, not live physics or a process crash.

P0: online mode remains estimate-only. No production driver worker emits dispatch,
collision-checked passenger/exit poses, heartbeat or route completion yet. Do not
accept these as client claims. Verify live consent, visible pickup, cross-district
travel, actual worker failure, client reattachment, quote retention and load before enabling.

## DB-05B taxi estimates, settlement and pose corrections

Startup now also requires [010_taxi_settlements.sql](../apps/server/migrations/010_taxi_settlements.sql).
Deploy the shared TypeScript tariff and registry, client road graph dependencies and
Wuse II streets JSON alongside the API. Tested on Node 26.14 with native TS support.
POST /v1/taxi/quote accepts only {area,x,z} in Abuja coordinates. Authentication,
seat checks, rate limit and saved origin precede routing. Base districts only.
Online taxi request shows an estimate, not a booking. No public payment/refund API.
Route search runs after commit. Observed slow quote 433 ms before, 382 ms after;
single observations, not a benchmark. Measure lock waits and cold/warm p95 under load.

Internal [settlement](../apps/server/taxiSettlement.mjs) uses the existing wallet
transaction boundary, one open paid ride per account, account-specific ledger FKs
and terminal completed/refunded states. Do not wire client assertions to it.
P0: authoritative dispatch, stable server ride identity, pickup and boarding proof,
arrival/failure detection, recovery of interrupted rides and wallet UI refresh.
Revalidate price and location before charging. Verify deployment packaging and tiles.

Disposable PostgreSQL 16 integration passed: two-worker quote parity, invalid destination
and forged fare rejection, no quote debit, internal concurrent debit/refund retries,
interrupted transaction rollback, cross-account denial, closed ride and reconciliation.
Movement rejection returns saved heading and coordinates; client resets the active
car simulation, ignores stale context and waits for placement. Type-check and 34 geo
tests passed. Live browser collision/exit and actual crash recovery remain unverified.

## DB-05B private street fleet

Require [009_street_fleet.sql](../apps/server/migrations/009_street_fleet.sql) after 008.
Drain older writers and rehearse the migration and restore before deployment.
Eight configured vehicles materialize on first entry, not as purchased assets.
POST /v1/vehicles/occupancy takes an Idempotency-Key, action, districtId, vehicleId
and seat (driver or front_passenger). One active street seat per private world.
POST /v1/position uses car x/z/yaw and vehicleId while driving; driver grace debt
survives worker switches. GET /v1/checkpoint adds streetCars, occupied and seat.
A revision-checked resume transfers control to that login without exposing session hashes.

PostgreSQL 16 disposable migration/API suite: 1 passed, 0 skipped, including concurrent
entry, distance, driver movement, clock skew, teleport rejection, passenger denial,
two-login handover, worker reload, account isolation and exit. Client type-check passed;
34 targeted geo tests passed, none skipped. Not browser, crash, load or device proof.

Blockers: verify collision and exit placement, rejected pose reconciliation and live
reconnect across districts. See taxi gates above. No approved mapping from generic
ownership to a street vehicle.

## DB-05 world checkpoint cutover

Production requires 008_world. Rehearse on a restored copy, compare district, pose, home
and occupancy records, drain all old writers, back up and apply with a migration role.
Do not mix versions. Existing movement timestamps migrate; outstanding travel permits
expire at cutover. Verify pre-existing positions and p11 occupants against geometry first.
The account is the private-world key. This is not a multiplayer room or shared fleet.

GET /v1/checkpoint returns the session account, transactions, active meal and checkpoint
(version, revision, savedAt, location, player x/z/yaw and occupied id). POST requires
Idempotency-Key and {version:1,revision,resume?}; stale revisions conflict. No client
save data is imported. Accepted position sync saves automatically. Resume releases a
parked seat and restores the approach point on foot. The client samples ground locally.
Use Estate Link for authenticated crossings. Demo saves stay local. Online transport
charges and refunds via the demo store are refused after online account hydration.

Disposable PostgreSQL 16: node --test --test-timeout=20000 apps/server/transaction.test.mjs
passed (1 pass, 0 failed/skipped): revision race, cross-account separation, forged field
rejection, permit and gate validation, stationary seat proximity/recovery, both crossings,
fresh-worker reload and DB-02–04 regression. Locations were staged in test tables.
No browser/device, abrupt process crash, sustained load or complete collision proof.

## DB-04 economy and careers

DB-04 requires 007_career_economy. Stop older writers, back up, verify restore
and compare employment mirrors before the cutover. Migration consolidates snapshot jobs
in mission_attempts; divergent payloads, populated legacy jobs table, overlapping active
attempts or orphan reward references require manual reconciliation, not a reset.
No binary downgrade against the migrated database. Purchase receipts backfill from
available retry records; do not synthesize missing historical receipts.

POST employment/apply, missions/:id/accept and missions/attempts/:id/advance now require
Idempotency-Key. Deploy the updated client with the API. Retain the same key for retries
of one intent. Parcel and career routes share active assignment and cooldown rules.
Existing job controls use the parcel route; advanced career UI integration remains open.

PostgreSQL 16 disposable schema, two workers: final node --test --test-timeout=20000
apps/server/transaction.test.mjs run: 1 passed, 0 failed, 0 skipped. Covers populated
upgrade, resumed parcel delivery, duplicate final rewards, cooldown, XP qualification,
salary race, cancellation, cross-account denial, storage race, portion cap, receipts,
reconciliation and prior DB-02/03 assertions. Objective positions and due dates are
test fixtures, not proof of live traversal. Client no-emit TypeScript check passed.

## DB-03 identity cutover

Drain older binaries and follow the backup and verification steps below. DB-03 requires
006_identity (including 005). It moves active session and action token hashes and profile state
out of game_state; account credentials come from accounts. No mixed-version rollout or downgrade.
Use scheduled expiry cleanup for sessions and account_tokens before release (not yet provisioned).

POST /v1/accounts/profile accepts displayName, age, location and state only. Returns the
authenticated account view. Age is self-reported, not proof of adult access. The client adapter
now delegates updates to this endpoint; no visual files changed.

Configure server-only AUTH_DELIVERY_URL (trusted HTTPS relay) and AUTH_DELIVERY_KEY via secrets.
Relay receives POST JSON {type,email,token} with bearer authentication after commit, no redirects,
5 s timeout. Never log payloads. Types: email_verification, password_recovery, account_recovery.
2xx indicates acceptance only. Registration reports verificationDelivery; authenticated users
can POST /v1/accounts/resend-verification. Missing transport blocks recovery requests with 503.
Verify relay delivery, outage privacy/timing, durable retry and client UX before release.

PostgreSQL 16, isolated populated upgrade, two workers: final run 1 pass, 0 fail, 0 skipped.
Includes migrated session, isolated profile edits, missing relay, verification replay, expired
reset token, concurrent reset, logout, deletion, unauthenticated token recovery, expired session,
snapshot exclusion and DB-02 regression. Initial failure: wrapper masked delivery errors; corrected
and rerun. Client no-emit TypeScript check passed. Live email and device tests not run.
Source: [HTTP handlers](../apps/server/server.mjs), [repository](../apps/server/db.mjs),
[migrations](../apps/server/migrations), [client](../apps/client/src/gameplay/authoritativeGameClient.ts).
Paths below are relative to /v1. Proposed migration areas are not approved gameplay features.

## DB-02 deployment contract

Back up and rehearse restore first. Drain every legacy writer. Compare the snapshot, account IDs,
ownership, receipts and ledger before cutover. Run the server workspace db:migrate command with a
migration role; production startup checks 005. Configure STARTER_ALLOWANCE_NAIRA explicitly
(whole nonnegative naira, zero allowed); never use the test amount as a production default.
No API payload changes. Reuse the same Idempotency-Key after uncertain delivery.
Do not mix old and new writers: after the first persisted change the snapshot omits financial
and item fields. Do not roll back to an old binary against this database. Rehearse a forward
repair or isolated pre-cutover restore and reconcile intervening writes before any switchover.

## Evidence and gates

[PostgreSQL test](../apps/server/transaction.test.mjs): node --test --test-timeout=20000 apps/server/transaction.test.mjs
with NAIJA_TEST_DATABASE_URL pointing only at a disposable 127.0.0.1 database named naija_disposable.
Uses a unique schema. PostgreSQL 16: 1 pass, 0 failures, 0 skipped. Populated 004 mismatch
aborted, corrected fixture migrated twice concurrently, items and keys recovered. Two production-mode
workers, pool size one each: 12 same-key transfers, changed payload conflict, competing spends,
duplicate property purchase, forced checkout failure, rollback, retry and ledger comparison.
Earlier fresh-schema run passed before the populated fixture was added. No launch load result.

| System / priority | Existing implementation and endpoints | Tables / migration dependency | Remaining integration, security and test gate |
|---|---|---|---|
| DB-02 persistence P0 | Transaction per request, buffered response | game_state, schema_migrations, accounts; 005 | Global snapshot lock and whole-population reads remain. Replace with scoped queries as domains migrate; test load, crash and stale writers. |
| Wallet P0 | wallet, wallet/transfer; DB balances and retry records | accounts, wallet_transactions, idempotency_keys 005 | Tested above; verify recipient confirmation, client retry continuity, issuance policy and financial retention. No separate bank approved. |
| Items P0 | inventory, consume, shops checkout, restaurants orders/dine-in/eat/pack, wardrobe buy/select | player_items 005, purchase_receipts 007; equipped and dine-in state still snapshot | Checkout and storage race tested; verify consumption, leftovers, catalogue parity, equip and access. |
| Assets P0 | ownership, ownership/purchase | player_ownership 004, wallet 005 | Property retry tested. Validate actual asset mapping before enabling vehicles/businesses; no unapproved rental, furniture or management schema. |
| DB-03 identity P0 | accounts register/login/logout/verify-email/recovery/reset/delete, session | accounts, sessions, account_tokens 006 | Core tested above. Relay, access policy, expiry maintenance and full session lifecycle remain. |
| Character P1 | profile appearance/accessory/pillar; account update adapter | player_profiles 006 | Verify selection, visibility, settings, preferences and account switching with Sulex. |
| DB-04 careers P0 | careers, employment apply/collect-salary, jobs and missions | player_employment, mission_attempts, player_progression; 005 reward uniqueness, 007 ownership FK | Core tests above. Verify all local mission contracts, UI retry continuity, real anchors and live gameplay before release. |
| DB-05 world P0 | position, position/transition, checkpoint and online Continue | player_worlds 008 | Test live collision, stale movement streams, UI reconnect, device travel and crash loss window. |
| Transport P0 | vehicles/occupancy, position, checkpoint, taxi/quote, taxi/active | estate_seats 008, street_vehicles 009, taxi_settlements 010, taxi_rides 011, taxi_motion 012 | C.2 headless recovery verified; live traffic, continuous A1–B7 and C.3–5 open. Confirm ownership mapping and bus scope. |
| Housing P1 | home lights/storage/guests | player_items and player_worlds.home | Test guest revocation, entry and storage conservation. |
| Business and NPC P2 | Generic asset only; local interactions and fictional systems | No expansion migration until approved | Keep local rewards out of authoritative state. Confirm stock, sales, expenses, staff, relationships and story persistence scope. |
| DB-06 multiplayer P0 if included | No verified rooms, chat, friends, block, reports or RSVP API | Membership, messaging, events and moderation records after identity | Confirm beta scope; test two-player privacy, capacity, abuse reports, permissions and immutable moderator audit. |
| DB-07 operations P0 | ops metrics/reconcile/security-events/economy-alerts | operational_metrics, rate_limit_buckets, security_events, audit_events | Verify least privilege, configuration, retention, error tracking, TLS, backend routing, secrets, backup restore and rollback. |
| DB-08 release P0 | Client build and geo suite previously incomplete evidence | All approved phases | Run full regression, device gameplay, fault injection and load tests; record p95/p99 latency, transaction time, pool waits and mobile frame times. Resolve asset release gates. |

Each phase requires approval before advancing. Preserve Sulex's visual work and jointly review shared interfaces.
