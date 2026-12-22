# Crusher backend handoff - DB-05C.2-R2 (2026-12-18)

**Supersedes R1's missing ambient producer note, not the online release gate.**
[Evidence and blockers](DATABASE_COMPLETION_TRACKER.md). No migrations, HTTP
changes or new client authority. Online charging stays disabled.

The [worker](../apps/server/taxiWorker.mjs) now runs [private traffic](../apps/server/taxiTraffic.mjs)
on moving ticks without any callback. Each ride owns up to four approved W201
ambient cars. These are game actors, not accounts, street ownership rows or paid
bus services. Spawn searches are bounded, away from the taxi, on directed through
roads. The worker checks the route against mapped road surfaces and buildings,
uses TrafficCore leader/yield/signal logic and oriented footprint checks at
20 Hz, and probes traffic in [taxi physics](../apps/server/taxiMotion.mjs) at 60 Hz.
A host-supplied trusted world replaces spawning, not existing checkpointed cars.
Never pass HTTP data as that provider. Browser traffic is not authoritative.

Only route geometry is cached across accounts (256 entries). Compact route
endpoints, cursor, actor IDs, station, speed, holds and a network fingerprint
travel with taxi_motion.progress. The existing revision CAS commits taxi and
traffic together. The fleet survives boarding; cooldowns and nonmoving phases
do not run an independent simulation. Do not reinterpret route IDs on a changed
network: mismatch rejects movement; a stale ride uses existing lease recovery.
Drain active rides before replacing geographic assets. No extra DB polling
loop: idle sleep 1 s, active sleep 250 ms, 32 rides/batch, four writes in flight.

An ordinary hard stop is detected at 8 simulated seconds. A continuously
immobile service hold gets 60 seconds without a metre of progress before
queue_timeout, not instant congestion. Three controlled retries, one directed
replan opportunity and 2/4/8/16 s cooldowns bound recovery. Moving actors are
not permanent graph closures; live collision checks still apply. A failed
unpaid dispatch cancels; a failed paid test ride refunds once via existing
settlement. Client departure, obstruction or arrival claims cannot settle it.

Test the default producer with [live replay](../apps/server/taxiTraffic.test.mjs)
and [batch clearance](../apps/server/taxiBatch.test.mjs); [recovery DB tests](../apps/server/taxiRecoveryDb.test.mjs)
include a never-clearing junction. Only use the isolated loopback disposable
database. Browser verification is separate from worker verification. Still
needed: shared actor rendering, an approved live bus feed, explicit Market
Square routing evidence, and online boarding/arrival/payment acceptance.

# Crusher backend handoff — DB-05C.2-R1 (2026-12-18)

**Supersedes C.2's A11 failure and base-road-only notes. Not a release approval.**
No HTTP or schema change. Keep online charging disabled. See the [tracker](DATABASE_COMPLETION_TRACKER.md).

- **Reproduction:** after A9 near Spar (-1699.621263, -1287.05657), dispatch to Iya Bisi.
  A11 refunded after 133.087 s and 134.167 s. The first Wuse capture at route station
  481/649 m and Estate take both retained the taxi. Before reseating, the reset avatar
  at Estate-local (3.976, 144.678) triggered a second crossing to Wuse with no seat,
  so travel correctly aborted a ride it could not carry. This was not a payment or road failure.
- [LinkWatcher](../apps/client/src/world/link/LinkWatcher.tsx) now waits for the ready district,
  matching placement and occupied passenger seat during a ride, and tests the taxi pose
  against both the crossing margin and routing side. Walking and owner-car gates are unchanged.
  Reproduce with: node node_modules/@playwright/test/cli.js test taxi-estate-return.spec.ts -c playwright.perf.config.ts --project=desktop
  (isolated local dev server only). This is a focused UI test, not online payment evidence.
- [Routing](../apps/server/taxiRouting.mjs) mirrors Wuse tile OSM deduplication and keeps
  tile bounds separate. [Motion](../apps/server/taxiMotion.mjs) consumes the road layers,
  footprints and mapped signals from the same sources. Restart workers to reload assets.
  No CBD inclusion, geographic edits, invented junctions or direct point-to-point shortcuts.
- [Worker](../apps/server/taxiWorker.mjs): snapshot reads private street poses; speed is
  derived from same-world driver samples no more than three seconds apart. Prior samples
  persist in motion progress under the revision guard. The optional server-only liveWorld(owner)
  returns current TrafficCore actors in Abuja coordinates for dispatch, boarding and batch ticks.
  Signal/yield, stopped serviceStop (bus_stop or pickup), and moving queues do not accumulate
  jam time. Never deserialize these actors from HTTP. Seat/driver IDs stay reserved during
  recovery; the moving pose is taxi_motion.car, not a client position report. Only a verified
  final exit commits district-local player coordinates. Logout does not manufacture a refund.
- **Open integration boundary:** the standalone process observes PostgreSQL vehicles and
  mapped lights, but there is no independent server NPC/bus host in this checkout. Browser-only
  ambient agents are not trusted observations. The in-process actor adapter was verified with
  isolated TrafficCore fixtures, not a production fleet. Before online acceptance, bind a
  trusted private-world producer and prove browser/worker parity, including occupied doors,
  interruption, resume and settlement. No production payments or real-world load claims.

# Crusher backend handoff — DB-05C.2 (2026-12-18)

**C.2 supersedes the congestion notes below.** No change to HTTP, ownership,
fares, online charging, road data or the 012 schema. Read the [tracker](DATABASE_COMPLETION_TRACKER.md).

**Authority.** [Traffic](../apps/client/src/gameplay/traffic.ts) owns only
generated, non-drivable road agents. At route end retry a connected continuation
up to four times with backoff, then retire a stopped, empty ambient agent out
of sight or after 12 s stopped if still visible. This last case can visibly pop.
Do not recycle a player placement, take a service vehicle or clear a signal
queue. [Local transport](../apps/client/src/gameplay/localTransport.ts) still
delegates the visible demo ride to taxiDriver and uses local demo settlement.
No client event can write the headless path, hold, retry or arrival.

**Scheduler.** [Motion](../apps/server/taxiMotion.mjs) uses 60 Hz forward
physics, the W201 footprint, server road layers, mapped signal contracts and
private-world vehicle envelopes. A trusted obstruction sensor can return
kind, speed (m/s), and stop (signal, junction, bus_stop, pickup). There is no
live server bus/ambient feed yet. The base feature file has a bus stop but
no mapped traffic lights; do not invent traffic lights or infer a scheduled
stop from proximity alone. The worker reads persisted street cars; tests
inject the moving queue and service holds. Browser collision parity is open.

**Recovery.** Less than 0.5 m station gain while nearly stopped for eight
seconds records reason, cause, station, speed, position and elapsed time.
The [worker](../apps/server/taxiWorker.mjs) selects due blocked rows, waits
2/4/8 seconds before the three controlled retries and 16 seconds after the
last stall before cancelling/refunding. These are database-time cooldowns,
not sleeps while holding locks. On retry two it can exclude blocked edges,
plan forward from the actual heading and pre-drive the proposed lane with
collision checks. No reversing, manual coordinate offsets or lane snapping.
The original fare and destination remain fixed. The per-leg recovery object
stores attempts, stalls, last blockage, cooldown, replans and detours; the
replacement path commits with the motion revision. Finalization locks and
rechecks the revision. Do not run recovery for a waiting passenger seat.

**Diagnostics.** To the isolated C.1 invocation below add
[taxiRecovery.test.mjs](../apps/server/taxiRecovery.test.mjs) and
[taxiRecoveryDb.test.mjs](../apps/server/taxiRecoveryDb.test.mjs). The latter
stages database time and uses a fresh Node process mid-retry. The detour
probe is synchronous and bounded to 180 simulated seconds: benchmark
simultaneous reroutes before deployment. Historical blocked rows can lack
recovery metadata; default to the initial cooldown and bounded retries.
At 60 seconds of classified holds without station gain, stop renewing the
driver lease. The existing lease expiry then handles interruption without
driving through a legitimate stop. Interrupted pickup and paid legs remain
distinct. A conflicting parked vehicle rejects spawn rather than moving it.

**Browser reproduction (demo, not a production settlement).** Use the desktop
project of [the performance config](../playwright.perf.config.ts) and
[Abuja journey](../tests/perf/abuja-journey.spec.ts). The unchanged spec timed
out at the 15 s welcome action. Supplemental runs in temporary copies waited
for the confirmation checkbox before using it. Continue currently takes the
player straight into the world, so observe the map control and ready location
rather than a second Enter World button. Mouse boarding hit the 20 s timeout;
keyboard activation via Enter on the same taxi-board control enabled an
isolated B1 run (start in Estate, grant demo test funds, use the original
taxiTo('spar') and B1 check). In the full keyboard diagnostic the A11 ride
refunded on Estate Link Road before the return crossing. The screenshot did
not establish the blocker as a bus. Capture local AI status, actual obstacles,
gate coordinates and location handoff together on the next live run. The
independent B2–B7 diagnostic uses the car parked by A1–A9, not a fabricated
car or a claim that the preceding taxi legs passed.

## DB-05C.1 (2026-12-18)

Scope: headless simulation only, branch development/world-improvements. See
[tracker](DATABASE_COMPLETION_TRACKER.md) for evidence. No production rollout.

**Audit.** [Local transport](../apps/client/src/gameplay/localTransport.ts) and
[taxi driver](../apps/client/src/gameplay/taxiDriver.ts) still control demo dispatch,
door interaction and visible NPCs. Online mode only requests estimates. DB-05B
stored the player and settlement but took trusted driver events. The new
[worker](../apps/server/taxiWorker.mjs) generates movement from the saved origin and
server route, not avatar position packets. The saved player stays at pickup until
validated completion; use the motion checkpoint for an in-transit passenger.

**Dependencies.** Node with TS stripping, three, pg, migration 012, shared registry,
client-side pure engine sources, fleet manifest, Wuse II streets, benchmark and
road layers must ship together. Current graph covers the 88-road base data and
Estate Link, not dynamically loaded expansion tiles. The W201 uses measured
collision dimensions, steering, wheelbase and rear-right access in the existing
fleet contract. No edits to frontend, rigs, geometry or parking.

**Lifecycle.** A quote is not consent. After authenticated consent, the internal
assignment operation reserves one driver and vehicle. Dispatched/approach follows
a directed lane to pickup. Waiting requires the stopped vehicle and unobstructed
door. Board checks account, saved player within 3 m, competing seats, original
route fare and unique passenger reservation in the charge transaction. Paid/trip
integrates 60 Hz steps in database-clock batches of 1–2 s. Arrival requires actual
lane end within 3 m, speed below 0.05 m/s, same passenger, checked exit and DB-05B
destination district and 40 m proximity. Completion saves exit and clears seat.
Never forward browser events to advanceRide. No public dispatch or board route.
Debits are restricted to isolated test schemas of naija_disposable.

**Operation.** With an isolated migrated database, run node apps/server/taxiWorker.mjs
from repo root. It polls every 250 ms, up to 32 due rides. It does not convert
estimates into bookings. Multiple workers can compute a tick, but only one revision
commits. Restart the same command against the same database to resume; pending pickup
and arrival finalize transactionally. Lease renewal is throttled to 30 s. Beyond
two minutes without renewal the worker or Continue cancels unpaid rides or refunds
paid ones. Inspect taxi_motion.progress.blocked for cause, position and duration;
less than 0.5 m progress over eight seconds triggers the stall path. No automatic
passing, traffic rerouting, signal integration or live bus feed in this milestone.
Static checks use road layers and benchmark building footprints, not full live
scene collision. Verify all doors, road expansion and signal contracts before enabling.

**Repeat verification.** Set NAIJA_TEST_DATABASE_URL to a disposable loopback
naija_disposable database only. Run node --test --test-concurrency=1 --test-timeout=20000
apps/server/transaction.test.mjs apps/server/taxiMotion.test.mjs apps/server/taxiBatch.test.mjs.
Tests create and remove their own schemas. Never point the standalone concurrency
script at a shared database; its migrations need their own disposable search path.

## Original backend handoff — NAIJA Life (Milestone 1 to Milestone 2)

**Author:** Developer 1 (Frontend Lead)  
**Target Audience:** Developer 2 (Backend Lead)  
**Status:** Ready for Review  
**Package Reference:** `packages/shared`

---

## 1. Overview
In Milestone 1, the frontend established local 3D movement, grounded collision handling, mobile touch controls, and third-person camera mechanics. To prepare for **Milestone 2 (Multiplayer proof with two connected players in Wuse 2)**, the frontend has strictly separated local player input logic from character visual presentation (`CharacterView`).

`CharacterView` requires only:
1. `position: { x, y, z }`
2. `rotationY: number` (yaw in radians)
3. `velocity: { x, y, z }`
4. `animation: 'idle' | 'walk' | 'run' | 'action'`

This allows the same component to render remote players smoothly once server synchronisation messages arrive.

---

## 2. Proposed Shared Contracts (`packages/shared`)

### 2.1 Movement Inputs (`packages/shared/src/movement.ts`)
The client samples inputs at fixed intervals (or per animation frame with delta accumulation) and emits:

```typescript
export interface MovementInput {
  moveX: number;           // -1.0 (left) to 1.0 (right)
  moveZ: number;           // -1.0 (backward) to 1.0 (forward)
  isRunning: boolean;      // Shift key or mobile Run toggle
  actionRequested?: boolean; // Contextual interaction button
  sequence: number;        // Monotonically increasing client tick sequence
  timestamp: number;       // Date.now() on client
}
```

### 2.2 Transform & Presentation State
```typescript
export interface PlayerTransform {
  position: { x: number; y: number; z: number };
  rotationY: number;       // Facing angle in radians
  velocity: { x: number; y: number; z: number };
  isGrounded: boolean;
  animation: 'idle' | 'walk' | 'run' | 'action';
}
```

### 2.3 Network Synchronization Messages (`packages/shared/src/network-messages.ts`)

#### Client to Server
1. `JOIN_ROOM`:
   ```typescript
   {
     roomId: "wuse2_dev_district",
     characterId: string
   }
   ```
2. `PLAYER_INPUT`:
   ```typescript
   {
     input: MovementInput,
     estimatedPosition: { x: number; y: number; z: number } // For server anti-cheat / desync checks
   }
   ```

#### Server to Client
1. `PLAYER_JOINED`:
   ```typescript
   {
     player: CharacterProfile,
     transform: PlayerTransform,
     isSelf: boolean
   }
   ```
2. `PLAYER_MOVED`:
   ```typescript
   {
     characterId: string,
     transform: PlayerTransform,
     lastProcessedSequence: number,
     serverTimestamp: number
   }
   ```
3. `PLAYER_LEFT`:
   ```typescript
   {
     characterId: string,
     reason?: string
   }
   ```
4. `WORLD_STATE_SYNC` (Tick broadcast at 20Hz or 30Hz):
   ```typescript
   {
     tick: number,
     players: Record<string, PlayerTransform>
   }
   ```

---

## 3. Server Authoritative Movement & Reconciliation Strategy
- **Client Prediction**: The client moves immediately using local kinematics so movement feels instant (zero input latency).
- **Server Validation**: The server validates that player velocity does not exceed max walk speed (4.2 m/s) or run speed (8.0 m/s), plus a sensible latency leeway buffer.
- **Interpolation for Remote Players**: Remote players are smoothed using spherical/linear interpolation (`lerp` and `slerp`) over 100ms jitter buffers.

---

## 4. Environment & Coordinate System Agreements
- **Coordinate System**: Three.js right-handed coordinate system (+X right, +Y up, +Z forward towards camera / -Z world north).
- **Scale**: 1 unit = 1 metre.
- **Spawn Point**: Default spawn coordinates are `(0, 0, 0)` facing `rotationY = 0`.
- **World Bounding Bounds**: Test scene boundaries are `[-35, 35]` along X and `[-35, 35]` along Z.

---

## 5. Next Steps for Developer 2
1. Review the types in `packages/shared/src/`.
2. Propose any modifications to the message schema before implementing the Colyseus room handlers.
3. Agree on tick rates (propose 20 Hz for mobile bandwidth conservation).

---

## 6. Starter home: ownership, lights and storage (added after Milestone 1)

In the client demo, the starter home lives in the local demo economy store
(`apps/client/src/gameplay/demoEconomy.ts`: `home`, `toggleLights`, `depositToStorage`,
`withdrawFromStorage`). The shared type is `HomeState` in `packages/shared/src/contracts.ts`.
Everything is on the device only and resets on reload. The UI labels it as local demo state.

### 6.1 Ownership
- Each new character is granted **one free starter home** (`acquiredBy: 'starter_grant'`) in the
  same transaction that creates the character. It has no price, no rent and no ledger entry.
- Keep one ownership row per `(homeId, ownerId)`. Every home action checks ownership on the
  server (`not_owner`). Guests and visitors wait for multiplayer and need their own permission
  model.
- The client never sends an owner id. The server takes it from the session.

### 6.2 Proposed endpoints
| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /v1/homes/me` | — | `HomeState` | — |
| `POST /v1/homes/{homeId}/lights` | `{ on: boolean, clientPos? }` | `{ lightsOn }` | `not_owner`, `too_far` |
| `POST /v1/homes/{homeId}/storage/deposit` | `{ itemId, quantity, clientPos? }` + `Idempotency-Key` | `{ inventory, storage }` | `not_owner`, `unknown_item`, `invalid_quantity`, `not_enough_items`, `storage_full`, `too_far` |
| `POST /v1/homes/{homeId}/storage/withdraw` | `{ itemId, quantity, clientPos? }` + `Idempotency-Key` | `{ inventory, storage }` | `not_owner`, `unknown_item`, `invalid_quantity`, `not_enough_items`, `too_far` |

### 6.3 Server validation (same rules the demo enforces)
- **Quantity:** a whole number from 1 to 20 per transfer. Reject fractions, zero, negatives and
  larger amounts.
- **Items:** only known food and drink item ids. Job items, such as the delivery parcel, can't
  be stored.
- **Deposit:** the player must carry at least `quantity`, and storage must stay within capacity
  (60 items in the demo). **Withdraw:** storage must hold at least `quantity`.
- **Position:** within 1.5 m of the cupboard, using the server's position record. The light
  switch is within 1.4 m.
- **Atomic move:** the inventory decrement and the storage increment (or the reverse) are one
  database transaction. Lock both rows (`SELECT … FOR UPDATE`). Total quantity per item
  (inventory + storage) must be unchanged by any transfer; add an invariant check or a test for it.
- **Idempotency:** a repeated `Idempotency-Key` returns the first result and moves nothing.
  The demo client also ignores double taps on the same button.
- **Lights:** these are home state for multiplayer, so visitors see the same lighting. Send the
  desired state (`on`), not a toggle, so repeats are harmless.

### 6.4 Not implemented (animations)
The character has only a walk clip. Sitting on the sofa, lying on the bed and sleeping are
**pending** until sit, lie and sleep clips exist. The Home app lists them as not available
yet. No standing character is ever placed on furniture.

---

## 7. Vehicle occupancy (entry/exit; no driving yet)

Client: `apps/client/src/gameplay/vehicleOccupancy.ts` (local only). For multiplayer, the server
must own occupancy.

- **Instance ids.** Vehicles have stable instance ids (placement keys such as `p11`).
  Enterability is configured per instance. Seats, access points and exit spots are configured
  per type, in the model's local frame.
- **Proposed messages.**
  - Client → server:
    - `vehicle.enter { instanceId, seat? }`
    - `vehicle.exit { instanceId }`
  - Server → room:
    - `vehicle.occupied { instanceId, seat, playerId }`
    - `vehicle.vacated { instanceId, seat, playerId, position, yaw }`
  - Errors: `too_far`, `not_enterable`, `seat_taken`, `already_in_vehicle`, `no_safe_exit`, `busy`.
- **Server validation.**
  - The player is within reach of the access point, using the server's position.
  - The seat is free, and the player is in no other vehicle.
  - One request per player is in flight; repeats are idempotent.
- **Exit placement.**
  - The server runs the same ordered candidate search: bounds, ground level, overlap with
    static colliders *and other players*, and line of sight.
  - It sends the chosen position, which the client applies.
  - With no safe spot, the player stays seated and gets `no_safe_exit`.
- **Lifecycle.** Disconnect, Leave World or respawn vacate the seat, using the same exit search
  or the spawn point.
- **Presentation.** Seated players are hidden, with a nameplate shown on the car, until sitting
  clips exist. Remote clients must not render a standing character inside the cabin.
