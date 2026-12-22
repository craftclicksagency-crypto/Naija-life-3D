# Server taxi on the live game server (roadmap M3), 22 December 2026

The plan is `docs/SULEX_CRUSHER_INTEGRATION_PLAN.md` §3a, M3 step 7: taxi and traffic parity, DB-05C.3 → C.4 → C.5.
It covers interface I-10 (ride snapshots) and register row TRN-12. The owner said "START M3 TAXI AND BUS SERVER WORK",
then approved this plan on 22 Dec 2026 ("yes start M3 that way"):

- move Crusher's taxi into the live server, as game actions in the M1 style, not his separate `server.mjs`;
- fix the estate building and the estate gate road on the server side, without touching client files;
- update the old-map test bounds (longer time limits; a new "outside the map" point);
- keep the bus client-only for now.

**Status: built and tested on disposable databases only. Not switched on, not used by the game client, not
committed.** The taxi runs only when the server starts in PostgreSQL mode (`NAIJA_ACCOUNT_STORE=postgres`, step 2,
awaiting the owner's switch decision) **and** with `NAIJA_TAXI=on`. **Online charging stays off**: a fare is taken only
in a disposable test schema, by Crusher's own ledger gate, unchanged.

## 1. Where it came from

Crusher's DB lane (DB-05C.1 to C.2-R2) exists only as inert snapshots in `recovery/db/apps/server`. Before this work
his taxi tests were rehearsed, git-ignored, against today's client (`.local/verify/taxi-lane`, live tree, and
`.local/verify/taxi-lane-head`, the committed tree). Both gave 8 passed, 4 failed out of 12. The same four failed in
both, so the cause was the committed "one connected city" change (4b944e8), not other sessions' unsaved edits:

| Failure | Cause |
|---|---|
| Estate pickup: `no_pickup_route` (2 tests) | OSM building 299278227 (tile `wuse2-sq4_3`) lies wholly inside the moved estate's walls; the server treated the estate street as blocked. |
| Then: the car stalls at the estate's south gate (423, 318) | The server's road test lacked the estate's mouth road, which the client counts as road (`withLinkRoad`, `linkPhysics.ts`). |
| `taxiArea(-700,-1100)` is now Wuse II | Wuse II grew to 37 tiles; that point was 49 m east of the last tile in Crusher's day. |
| Queue recovery: car still approaching after 6 s | The planner's nearest upstream vertex now gives a 41.6 m approach; six one-second steps do not cover it. |

## 2. What was built

| Part | File | What it does |
|---|---|---|
| Routing | `apps/server/game/taxi/routing.mjs` | Crusher's `taxiRouting.mjs`, import paths only changed. Road graph from the live client's OSM data; fare by `taxiQuote` (₦400 + ₦180/km + ₦15/min, minimum ₦600). |
| Motion | `apps/server/game/taxi/motion.mjs` | Crusher's `taxiMotion.mjs` plus the two map fixes above. W201 physics, pickup planning, door/exit poses, detours, signals, all from the client's own modules. |
| Traffic | `apps/server/game/taxi/traffic.mjs`, `lifecycle.mjs` | Crusher's `taxiTraffic.mjs` (paths only) and his `trafficLifecycle.ts` rules as plain JavaScript (that file never reached the live client). |
| Rides | `apps/server/game/taxi/rides.mjs` | Crusher's `taxiRide`, `taxiSettlement` and `taxiWorker` on the live per-player tables (see §3). |
| Position | `apps/server/game/position.mjs` | `POST /api/game/position`: where the player stands, from Crusher's `acceptMovement`. |
| Game routes | `apps/server/game/actions.mjs` | The taxi actions, `GET /api/game/taxi`, the position route and the in-process driver loop. |
| Server | `apps/server/index.mjs` | `NAIJA_TAXI=on` switches the taxi on; `NAIJA_TAXI_WORKER=off` leaves the driver loop to another process. |
| Tests | `tools/reconcile/taxi/*.test.mjs`, `tools/reconcile/testkit.mjs` | Crusher's five taxi tests ported, five new HTTP tests, and `disposableDb()` (§5). |

No migration: the taxi uses the DB lane's own tables (009 `street_vehicles`, 010 `taxi_settlements`, 011
`taxi_rides`, 012 `taxi_motion`), with 008 `player_worlds`, the ledger and 015's per-player lock. No client file changed.

## 3. What changed from Crusher's design, and what did not

Kept as he wrote it: the tables, the phases and driver events, every check in them, the worker's SQL-clock ticks and
compare-and-swap, the two-minute driver lease, blocked-car recovery (three attempts, one re-plan, then cancel or
refund), and the ledger gate.

Changed, because the live server works one player at a time through tables, not through his all-accounts state object:

- **The player** is read from `player_worlds`, `street_vehicles` and `estate_seats` for that account only, locked.
- **Money** goes through the one wallet writer (`wallet.mjs` `postWallet`), with ledger ids fixed by the ride:
  `tx_taxi_<ride>` for the fare and `tx_taxi_refund_<ride>` for the refund. A ride can never be charged or refunded
  twice, even by two workers or two devices.
- **Locks.** Every transaction that touches a player's money or ride first takes the same per-player lock as the game
  actions (`game-actions:<account>`). So actions and the driver worker never cross, and cannot deadlock.
- **Route planning runs before the action's transaction** (1.6–5 s on the 37-tile map), as Crusher did, so no lock or
  connection is held while it runs. The transaction checks the plan belongs to the same ride.
- **His HTTP routes are not moved.** His `/v1/taxi/quote` and `/v1/taxi/active` belong to his separate server. The live
  server has the routes in §4 instead.

## 4. The contract for the client (Sulex's side of I-10)

Each action is an M1 game action: `POST /api/game/actions { requestKey, kind, params }`. Each is applied at most once,
retries are replayed, and refusals are stored with a reason (HTTP 422).

| Action | Params | Result | Refusals |
|---|---|---|---|
| `taxi.quote` | `destination: { area, x, z }` (shared Abuja frame) | `rideId, fare, km, minutes, pickupMinutes, routeM` | `position_unknown`, `ride_active`, `vehicle_occupied`, `invalid_route`, `taxi_unavailable` |
| `taxi.request` | `rideId` (the player's yes to the fare) | `phase: 'dispatched'` | `stale_quote` (moved over 3 m, or the fare is over 2 min old), `blocked_spawn`, `no_pickup_route`, `ride_closed`, `unknown_ride` |
| `taxi.board` | `rideId` | `phase: 'paid', fare` | `invalid_boarding` (not within 3 m of the rear-right door, or the car not stopped and waiting), `blocked_door`, `charging_disabled`, `insufficient_funds` |
| `taxi.cancel` | `rideId` | `phase: 'cancelled'` | `ride_paid` (once in, the ride finishes or the server refunds it), `ride_closed` |

`GET /api/game/taxi` returns `{ available, recovered, ride, wallet }`:

- `recovered` is `refunded` or `cancelled` when this request closed a ride whose driver was lost (reconnect).
- `ride` holds `rideId`, `phase`, `fare`, `routeM`, `origin`, `destination` and `door`.
- `ride.car` holds:
  - `vehicleId` and `model` (`w201_1982`);
  - the driver `{ id, seat: 'driver', visible: true }`;
  - the pose `x, z, yaw, speed`, in the Abuja frame;
  - `leg`, `progressM`, `blocked`, `passengerSeated` and `revision`.

`POST /api/game/position { districtId, x, z, yaw?, jump? }` sets where the player stands:

- **First report.** It places the player.
- **Later reports.** A move is accepted at up to 30 m/s, counted over at most 10 s, but never over 60 m in one move. It
  is measured in the Abuja frame, so walking through the estate gate is one continuous move.
- **Too far or too fast.** Refused with 409 `movement_rejected`, which carries the last accepted position.
- **During a paid ride.** Refused with 409 `ride_active`, because the server carries the player.
- **Jumps.** `jump: true` (loading a save, the map's travel) is the client's word until fast travel runs on the
  server. It is refused while a ride is active.

The ride-hailing rules hold on the server:

- The W201 only.
- A driver on every car.
- The car leaves the kerb only after boarding: the trip leg starts in `taxi.board`, inside the same transaction as the
  fare.
- The fare is taken once.
- A paid ride that cannot finish is refunded once.
- The passenger is put down at a collision-checked exit within 40 m of the destination.

How the driver, the door and the boarding look is the client's work (`localTransport.ts`, `FleetCar.tsx`), which is
Sulex's to wire.

## 5. Tests (22 Dec 2026)

PostgreSQL 16.16 on 127.0.0.1:55432 (`PG_TEST_URL`; `PG_BIN` for `pg_dump`/`pg_restore`), and PGlite 0.6.4:

| Command | Result |
|---|---|
| `node --test tools/reconcile/taxi/taxiMotion.test.mjs taxiRecovery.test.mjs taxiTraffic.test.mjs` (Crusher's, no database) | 9 passed, 0 failed |
| `node --test tools/reconcile/taxi/taxiDb.test.mjs` (Crusher's two database tests, ported) | 2 passed, 0 failed |
| `node --test tools/reconcile/taxi/taxiServer.test.mjs` (new, over HTTP) | 5 passed, 0 failed |

Five faults were put in on purpose, one at a time, and the tests caught each. The files were restored and compared
byte for byte. The first four were caught by the HTTP tests, the fifth by Crusher's ported tests:

1. No door-distance check.
2. No ledger gate.
3. The car leaving the kerb without a passenger.
4. No 60 m jump limit.
5. The original map, without the two fixes in §1.

The changed test expectations, all owner-approved on 22 Dec, each say why in the test itself:

- `taxiMotion.test.mjs`: the estate-to-bank bound went from 150 to 900 simulated seconds.
- `taxiRecovery.test.mjs`: the estate-to-Spar bound went from 180 to 900 s (that trip is 3.75 km, 525 s simulated). The
  "outside the map" point moved from (-700, -1100) to (1100, -1100), 49 m east of the easternmost tile, as before.
- `taxiDb.test.mjs`, the queue recovery test:
  - the pickup may take up to 30 one-second batches, not 6;
  - the two estate-gate crossings may take up to 600 two-second ticks, not 120;
  - while a car stands still, one real second passes per simulated second, because the server times traffic lights by
    the database clock. Rewinding the clock would otherwise hold a red light for ever. Crusher's crossings never met a
    light on his map.

Every per-second check in them is unchanged: no reversing, under 24 m per second, never blocked on a clear road.

Timings on this machine, shared with other work, so not production figures:

- 32 taxis, four one-second batches: 3,204, 1,422, 1,717 and 1,223 ms. Crusher measured 250 to 61 ms on the smaller
  map.
- Recovery batch 358 ms; re-plan 392–778 ms; two refunds at once 18–381 ms.
- Planning a pickup: 1.6–5 s. Loading the taxi's road graph: about 14 s.

## 6. Known remaining defects and open items

- **Not playable yet.** The client does not call any of this. The client conflict UI, the ride snapshots, and the driver
  and boarding presentation are Sulex's shared paths. No gameplay, desktop, mobile or screenshot test was possible, so
  none was run.
- **Charging stays off** outside disposable test schemas. Switching it on is DB-05C.5 and the owner's decision.
- **The bus stays client-only** (owner, 22 Dec). The server has no bus service producer; Crusher's ride code treats the
  bus as traffic only.
- **K14:** Abuja Market Square is not in the OSM road graph, so no scenario was run for it. **K15:** no rentals.
- **A queue at a red light counts as a jam.** A W201 stopped behind a car that is itself waiting at a red light is
  reported blocked after 8 s (only the car at the light reports `signal`). It then recovers, and on its second attempt
  may detour round an ordinary red-light queue. A two-road junction is red for up to 25 s, so it resumes in play. This is
  Crusher's existing behaviour, not changed here; it needs his decision.
- **Performance (C.5).**
  - Planning takes 1.6–5 s.
  - Batch times grew with the 37-tile map: 1.2–3.2 s for 32 taxis, against Crusher's 61–250 ms.
  - Nothing sustained was measured: the release and load gates are open.
- **Position checks are coarse.** Every move gets the car's 30 m/s limit, because the player's own cars are not on the
  server yet. Jumps are trusted.
- **No rate limit on `taxi.quote`.** Crusher had 30 a minute. Each quote costs one route search.
- **Still open from M1.** Recurring salary (C1), rent (I-12), store switch D2 and the `pg` dependency approval remain as
  in `docs/GAME_AUTHORITY_M1.md`.
- **Release gate.** The 1997 Toyota Century and the 1987 Toyota Supra still block release. The taxi uses only the W201.
