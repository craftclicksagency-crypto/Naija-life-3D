# Crusher / Sulex launch alignment — 22 December 2026

Development checkpoint, not a release. Based on [Sulex's integration tip](https://github.com/craftclicksagency-crypto/Naija-life-3D/commit/47d089927a4caafe56ef602264cd981ca7d805eb). See the [verification record](CRUSHER_RECOVERY_CHECKPOINT.md), [database tracker](DATABASE_COMPLETION_TRACKER.md) and [original comparison](https://github.com/craftclicksagency-crypto/Naija-life-3D/blob/3546243eb6010c49ea2f0e82c0eb6e5f509bc6ec/docs/CRUSHER_SULEX_ALIGNMENT.md).

## What is integrated and what stays separate

| Area | Sulex / integration | Crusher checkpoint and boundary |
|---|---|---|
| Accounts and saves | SQLite username login, guest profiles, age/character creation, local and server saves | Recovered email-based PostgreSQL auth, recovery, revocation, profiles, world checkpoints and inventory in a separate package. Read-only rehearsal against both stores. No conversion or credential reuse. |
| Money, careers and ownership | Local wallet, shop, dealership, vehicles and ordered missions | DB transactions, retry keys, ledger, receipts, inventory, ownership, progression, jobs and salary. Screens still use demo state. Never import a claimed balance, mission or entitlement as truth. |
| Physics and networking | Current input, traffic, camera, kerbs, exits, vehicle handling and world geometry | Keep Step 23M through G.4C (locked reservation and LEFT JOIN read), private worlds, prediction, reconciliation, movement credit and collision probes in the archived pilot. Its schema differs. No old seed, physics export or pilot walking/driving authority activated. Shared controller gets tight-turn recovery. |
| Travel | Wuse II, Estate Link junction, continued traffic routes, New Dawn lane, visual bridge/flyover pilot | Playable graph checks cover 37 built sections. Taxi service is narrower: Estate, Estate Link, base Wuse and wuse2-e1. A drawn street does not certify a pickup, exit, spawn or bridge deck. No invented Market Square route. |
| Taxi and traffic | Visible offline taxi, occupants and handovers; bus service and congestion handling | Separate preview with DB-owned W201, explicit dispatch, motion, resume and cancellation. Ride-scoped traffic; scheduled B1 uses shared service geometry, not a duplicate when a host provides traffic. No shared 3D actor binding, dynamic bus yielding, public boarding or online payment. |
| Fleet and mobile | Six base vehicles, 15 accepted city rigs, LOD work, 12 later uploads withheld, Android optimizations, icon and favicon; S7 testing reported by owner | Preserve licence filters, saved unavailable vehicles, controls and asset paths. Physical dimensions do not require publishing models. Keep Century/Supra holds. Chrome emulation is not a device benchmark. |

Shared baseline edits: [steering](../apps/client/src/gameplay/autoDrive.ts), [DEV entry](../apps/client/src/main.tsx), root scripts and targeted transitive lock updates, and separating [graph construction](../tools/geo/wuse2-connectivity.ts) from the OSM audit in two graph-only tests. No road tile, bridge assertion, model, release filter, normal server entry, character helper or SQLite handler replaced. The recovered [round trip](../tests/perf/taxi-estate-return.spec.ts) uses the current account/creator flow and also checks free pickup.

## Remaining roadmap

Estimates are engineer-days for one developer, excluding external approvals and device availability. They are not release dates.

| Stage | Priority | Acceptance gate | Days |
|---|---|---|---:|
| 01 Recovery | P0 | Existing work archived on GitHub. Review this separate implementation; never merge snapshots into runtime. | 0–1 |
| 02 Live taxi | P0 | Bind owner snapshots to a read-only world actor. Reconcile session, seat and door, both crossings, disconnect and exactly-once settlement/refund before considering charging. | 4–7 |
| 03 Traffic and buses | P0 | Render server actors, synchronize dynamic B1 holds, prevent duplicates, test queues, yielding and detours at load. | 4–7 |
| 04 Navigation | P0 | Tight turn fixed. Recheck Dokolo heading, lane choice and crossings; validate additional tiles and reject unsupported destinations. | 2–4 |
| 05 Fleet | P1 | Forward migration, 23M reservation, inputs, safe exit and reconciliation. Verify permissions and withheld fallback per rig. | 6–10 |
| 06 Rentals | P1 | Server leases, deposits, expiry, contention, reconnect, return and idempotent refunds. | 3–5 |
| 07 Parking | P1 | Kerb legality, occupancy, reservations and recovery without moving another player's car. | 2–3 |
| 08 New Dawn | P1 | Versioned district/spawn migration, collision-safe fallback and old-save rollback tests. | 3–6 |
| 09 Housing | P1 | Unique tenancy/title, rent ledger, permissions, eviction policy and save restoration. | 5–9 |
| 10 Bridges | P1 | Restore source audit, certify decks/ramps/undersides, height-aware collision, traffic and save level IDs. | 7–12 |
| 11 Economy and careers | P0 | Canonical identity, reauthentication, restore rehearsal and pilot reconciliation. Switch receipts, jobs and missions to one writer. | 6–10 |
| 12 Mobile | P0 | Measure frame pacing, thermals, memory, streaming and packet loss on S7 and a current Android phone. Test touch and resume. | 3–6 |
| 13 Unified regression | P0 | Restore original OSM sources, resolve dependency and licence findings, full suite, signed build, two-client latency/load and restore drills. | 4–7 |

**Next task:** a development-only observer for the server W201 in the 3D world. Start with [taxiPreview.ts](../apps/client/src/dev/taxiPreview.ts), [TaxiAuthorityScreen.tsx](../apps/client/src/dev/TaxiAuthorityScreen.tsx), [taxiCar.ts](../apps/client/src/gameplay/taxiCar.ts), [taxiDriver.ts](../apps/client/src/gameplay/taxiDriver.ts), [taxiRide.mjs](../apps/server/authority/taxiRide.mjs) and [the browser test](../tests/authority/taxi-preview.browser.mjs). Verify the same instance through stale revisions, reconnect, cancellation and district changes without enabling offline controls on that actor or touching the wallet. Plan stage 11 identity reconciliation in parallel.
