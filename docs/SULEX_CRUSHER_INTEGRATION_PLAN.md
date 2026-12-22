# Sulex–Crusher integration plan (M0–M6)

Written 22 December 2026 for Sulex, Crusher and the owner. It lists:
- what each side needs from the other;
- the interface for every shared feature;
- the tests that prove an integration works.

It respects Crusher's existing roadmap: DB-02 to DB-08, the DB-05C taxi milestones, the eight-step ordered roadmap and
the schema reconciliation. **It does not change any backend code.** Feature IDs refer to
`docs/NAIJA_LIFE_MASTER_FEATURE_REGISTER.md`.

## 0. Sources and a missing document

Read for this plan:
- `docs/DATABASE_COMPLETION_TRACKER.md`;
- `docs/CRUSHER_SULEX_ALIGNMENT.md`;
- `docs/CRUSHER_RECOVERY_CHECKPOINT.md`;
- `docs/CRUSHER_HANDOFF_3768a7c.md`;
- `docs/SCHEMA_IDENTITY_RECONCILIATION.md`;
- `docs/AUTH_PERSISTENCE_CUTOVER.md`;
- `docs/PHASE02_AB_HANDOVER.md`;
- `docs/crusher-phase01-requests.md`;
- `docs/backend-economy-interfaces.md`;
- `docs/handover-crusher/` (01–06 and `reference/`);
- `docs/abuja/h01/crusher-handoff.md`;
- the recovery snapshots under `recovery/db/` and `recovery/pilot/`;
- the Master Life Simulation Design and Sulex Development Roadmap PDFs (22 Dec 2026).

**Crusher Development Roadmap PDF** (v1.0, 22 Dec 2026). The owner supplied it later the same day, and it is mapped in
§3a. Its M0–M6 match Sulex's reviews. Where it differs from the repository record or from owner decisions, the
difference is listed in §7 (K13–K16); neither side is overwritten.

## 1. Facts that shape every integration

1. **Crusher's server is not in the live tree.**
   - `apps/server/` holds only the account store: `accounts.mjs` (SQLite), `accountsPostgres.mjs` and `index.mjs`.
   - The DB lane exists only as inert `.snapshot` files. This covers migrations 001–012, the `/v1` routes, the taxi worker
     and the economy routes.
   - The snapshots live in `recovery/db/apps/server/`, with the pilot lane in `recovery/pilot/`. The GitHub copy is
     `checkpoint/crusher-dec21` (tip 3546243).
   - "Never overlay both trees" (`CRUSHER_RECOVERY_CHECKPOINT.md`).
   - So every DB-xx "verified" status is a historical result on Crusher's own trees. It cannot be run from this checkout.
2. **The game client is still local-authoritative.**
   - Money, jobs, ownership, housing, taxi charging and story all run in the browser (`gameplay/demoEconomy.ts`).
   - Accounts store a client save blob.
   - `authoritativeGameClient.ts` does not exist in `apps/client`.
3. **Online charging is disabled.** The server's taxi is estimate-only (DB-05B, P0). Charging needs separate approval
   (ordered roadmap step 7).
4. **Schema base chain (owner, 22 Dec).** The base is the DB lane (001–012, DB-05C.2-R2).
   - The pilot identity comes in as 013 and account saves as 014.
   - The pilot vehicle chain comes later under new numbers.
   - Applied migrations are never renumbered or concatenated.
5. **The owner's override (15 Dec).** Claude may do Crusher's integration tasks when the owner asks. Every such change is
   recorded in `docs/CRUSHER_HANDOFF_3768a7c.md`. This plan does not use that override: it only proposes.
6. **No channel to Crusher exists from this computer.** Packages go to `.local/handoff/`, and the owner delivers them.
   - The five Phase 01 requests (`crusher-phase01-requests.md`, 18 Dec) have no recorded answer.
   - Neither do the questions in `handover-crusher/01–06`.

## 2. Responsibility split (agreed lines, restated)

| Area | Sulex (visual and client) | Crusher (server and simulation) |
|---|---|---|
| World | Buildings, interiors, roads' look, props, lighting, streaming presentation, map art | Coordinates, collision, navigation, multi-level ground, streaming rules |
| Characters | Models, outfits, poses, animations, creation UI | Profile storage, age category, character capability validation |
| NPCs | Looks, animations, idle sets, presentation of routines | Schedules, personality, memory, relationships, simulation level |
| Needs | Cues, bars, icons, animations of eating/sleeping/washing | Need values, decay, effects, persistence |
| Economy | Wallet, receipt, shop and bank screens | Ledger, prices, idempotent transactions, refunds |
| Education and careers | Campus, workshop, course and job screens, chapter cards, dialogue UI | Course/contract IDs, eligibility, attendance, progress, payouts |
| Social | Invitation, friend and family screens; social animations | Relationship state, trust, permissions, reports and blocks |
| Housing | Listings, interiors, furniture placement UI, door anchors | Property records, rent cycle, ownership, placement validation |
| Vehicles | Models, LODs, rigs, seat/door anchors, garage/dealer/rental screens | Vehicle definitions, ownership, rental contracts, driving authority, physics |
| Transport | Boarding transition, driver look, kerb markers, delay/refund UI | Dispatch, routing, traffic, settlement |
| Multiplayer | Presence, chat and profile presentation | Rooms, sync, validation, anti-cheat |

**Frozen for Sulex** (`CRUSHER_HANDOFF_3768a7c.md` §2):
- `apps/server/*`;
- `busService.ts`, `EstateBus.tsx` logic;
- `vehicleOccupancy.ts`, `motorcade.ts`, `traffic.ts`, `trafficCore.ts`;
- `carPhysics.ts`, `vehicleDriving.ts`;
- the handling values in `fleetSpecs.ts`, `carPose.ts`;
- `clearParkingSpot`, `vehicleFootprint.ts`, `carDelivery.ts`;
- `streetNpcsCore.ts`, `streetNpcs.ts`, `StreetNpcLayer.tsx`;
- their tests.

**Shared paths** need a message before editing (`CRUSHER_SULEX_ALIGNMENT.md`, "Shared paths"):
- `App.tsx`, `LocalPlayer.tsx`, `InputManager.ts`;
- `autoDrive.ts`, `demoEconomy.ts`, `interactions.ts`, `localTransport.ts`, `missionsCore.ts`;
- `GameplayHUD.tsx`, `GeoMap.tsx`, `FullMap.tsx`, `JobsApp.tsx`, `MamaChidiShop.tsx`;
- `LinkWatcher.tsx`, `FleetVehicles.tsx`, `FleetCar.tsx`, `GeoTiles.tsx`;
- `accountClient.ts`, `movement.ts`, `vite.config.ts`;
- `docs/FRONTEND_ROADMAP.md`.

Several of these have uncommitted changes from other sessions today (22 Dec).

## 3. Milestone map: Sulex M-work against Crusher's roadmap

| Shared milestone | Sulex work (`FRONTEND_ROADMAP.md` §0) | Crusher work it depends on (existing IDs) |
|---|---|---|
| M0 Foundation | Inventory, protection, anchor and spawn lists | Ordered step 1 (schema, done as rehearsal) and step 2 (auth cutover, built, not switched); DB-02/03 |
| M1 First day | Room 7, food, commute, first shift, needs cues, receipts | Step 3 (economy and missions); DB-04 (`/v1/jobs`, `/v1/shops/mama-chidi/checkout`, `/v1/restaurants/iya-bisi/*`, `/v1/inventory`); DB-05 world checkpoint (spawn, home) |
| M2 Education | Campus, workshop, both openings, screens | **No existing Crusher milestone.** New work: course and contract records, eligibility, attendance, credits |
| M3 City life | Residents, taxi/bus presentation, LOD without losing occupants, bridge assets | Step 5 (world parity), step 6 (driving, walking and sync), step 7 (taxi and traffic parity: DB-05C.3 → C.4 → C.5); multi-level engine (`handover-crusher/04`) |
| M4 Ownership | Property cards, furniture placement, rental and garage screens | Step 4 (fleet licensing and authority); property records (`property-development-roadmap.md` P2–P5); `handover-crusher/03` and `/05` |
| M5 Expansion | Social, household, enterprise, construction, memories | DB-06 multiplayer (not started); new relationship, business and household services |
| M6 Quality | S7 evidence pack, visual recovery | Step 8 (release verification), DB-07 operations, DB-08 release |

## 3a. Crusher Development Roadmap (22 Dec PDF), task by task

Each Crusher task is listed with the Sulex work it pairs with, the interface it fills, and where it stands in the
repository today.

| Crusher milestone and task | Pairs with (Sulex) | Interface | Repository state, 22 Dec |
|---|---|---|---|
| **M0** Identify the baseline: `checkpoint/crusher-dec21` (3546243e) vs `integration/dec18` (47d08992) vs local work | M0 inventory; FND-19 (dec18 side copy) | I-01 | A newer public tip exists: `integration/dec22` (8ed4a99, pushed 22 Dec). Compare against that too |
| M0 Compare histories: SQLite, DB 001–012, pilot 001–011, checksums | — | — | Done as design and rehearsal (`SCHEMA_IDENTITY_RECONCILIATION.md`; 013 and 014) |
| M0 Resolve identity: account, character, world, wallet, vehicle, reservation, ride IDs | Character manifest; vehicle IDs (`vehicleRigs.ts`) | I-01, I-03, I-11 | Partly (identity 013); vehicle and ride ID mapping open |
| M0 Rehearse migration twice, then restore | — | — | Rehearsed on PGlite; PostgreSQL 16 rerun and restore pending |
| M0 **Contract for Sulex:** account state, save versions, world and position, permissions, authoritative inventory, recoverable stale-write conflict, guest path kept | Saving indicator; conflict message; guest flow | I-01 | Not delivered; today a stale save answers `{ok:true}` |
| **M1** Action lifecycle: action ID, actor, target, expected revision, request key | Pending, rejected and success states on every action button; anchor IDs (S1) | I-03, I-06 | Not started |
| M1 Needs and time: elapsed-time decay with bounded catch-up; meal, sleep and wash apply once | Needs cues; eat, sleep and wash animations; washing point | I-05 | Not started (no needs in code) |
| M1 Economy: one wallet writer; room reservation, payment and home access in one transaction; single wage receipt | Rent card, receipt, wallet revision display | I-06, I-12 | Client-only today (`demoEconomy.ts`, `housing.ts`) |
| M1 Save migration: old and new versions; door mappings for old locations; validate vehicle placement | Door anchor list (S6); spawn list (S1) | I-01, I-04 | Client migration for the estate move exists (`movedCity.ts`); server side open |
| M1 Failure rehearsal: drop after rent commit; retry; two competing claims | Pending UI; one receipt shown | T-I05, T-I06 | — |
| M1 **Contract for Sulex:** action state, rejection reason, quote expiry, wallet revision, receipt ID, destination, next objective; pending ≠ success; guest vs online ownership | All M1 screens | I-06, I-07 | — |
| **M2** Record structure: programme, intake, application, enrolment, attempt, assessment, credit, fee receipt, qualification; portfolios and mentor contracts | Campus, workshop, education screens | I-08 | Not started |
| M2 Entry paths: never enrolled, studying, previously enrolled; a background grants no credit | Opening screen (EDU-01); former-student start | I-08 | Conflict K12 with the "Graduate" origin |
| M2 Transitions, assessment, re-entry with a versioned course map | Change-path and return-to-study screens | I-08 | — |
| M2 **Contract for Sulex:** available actions, next venue, schedule, recognised learning, fee breakdown; private background kept off public profiles | Timetable, results, quote | I-08 | — |
| **M3** NPC scheduler: stable identity, schedule, location; near detailed, far simplified, reconcile on arrival | Role idles, opening-hours signs, light NPC models | I-09 | Not started (waypoint loops only) |
| M3 Roads and physics: rebuild from the active world; one-way, access, transitions, safe exits; keep W201 parity and steering | Bridge kit; closed-road signs; seat and exit anchors | I-15, I-10 | Snapshot work only; the lane-aware exit is still requested |
| M3 Taxi and bus: match ride, driver, vehicle, seat, world, revision; render server snapshots | Driver look, kerb markers, delay and refund UI | I-10 | DB-05C.3 pending; charging off |
| M3 Deadlock handling: queue vs no progress; bounded wait; legal retry; one refund | Zero-speed waiting feedback | I-10 | C.2 recovery exists in the snapshot |
| M3 Integration scenarios: Link both ways, second pickup after a Market Square drop-off, bus blocking a lane, late registration, lost reply, restart, route to New Dawn | Recordings in MAC M3 | T-I09 | Market Square has no graph coverage (K14) |
| M3 Multi-level surfaces: level IDs kept; 5.5 m, 6 %, 2 cm | Bridge kit (approved 19 Dec) | I-15 | Engine not started |
| **M4** Fleet: licensed IDs, seats, capacity, collision, handling, permissions; unavailable saved models never spawn or charge | Rigs and metadata (S2); release fleet filter | I-11 | Client filter `releaseFleet.ts` exists; server open |
| M4 Rentals: an eligible new player collects an affordable vehicle; expiry mid-trip never ejects into traffic | Rental and garage screens | I-11 | Owner said rentals only when asked (K15) |
| M4 Parking and exits: kerb-side exits; decorative parking limit apart from owned and reserved | Parking visuals; 2–3 cars per district | I-11 | Not started |
| M4 Housing: property, lease, rent schedule, deposit, title, current home, safe door, access; exclusivity rule; no double allocation | Listings, Homes app, door anchors | I-12 | Client-only rules exist; owner chose "each player their own copy" (K16) |
| M4 Interior objects: parcel, floor, footprint, edits, access path, inventory | Placement UI | I-12 | Not started |
| M4 Decisions to obtain: rent, deposit, missed payment, holdings, police and bus, rental damage | — | — | Several already decided by the owner on 22 Dec (see K16) |
| **M5** Work and skill: versioned job prerequisites, objectives, reward IDs; portfolio route | Career screens; portfolio | I-07, I-14 | Not started |
| M5 Social history with scoped visibility; friendship apart from adult relationships; age mode on the server | Social screens | I-13 | Client romance and neighbours only |
| M5 Family and guests: invitations, residence, decoration and money permissions; private memories by default | Household and journal screens | I-13 | Not started |
| M5 Business orders: reserve stock and capacity, settle once, receipt | Tailor's enterprise kit | I-14 | Not started |
| M5 Shared events: permissions, windows, one reward each, block, report, leave | Event presentation | I-16 | DB-06 not started |
| **M6** Build and fixtures; database and server; real-client Playwright; performance with 1, 5, 10 and 20 clients; 30-minute S7 session with Sulex | S7 evidence pack; Playwright specs | T-I14 | Baseline figures conflict (K5) |
| M6 Milestone decision: verified in play / isolated test only / snapshot only / incomplete / blocked | This register's status words | — | Mapping in §3b |

### 3b. Status words compared

| Crusher roadmap | This register |
|---|---|
| Verified in play | VERIFIED |
| Isolated test only | IMPLEMENTED — UNVERIFIED |
| Snapshot only | PLANNED in the live tree (noted "snapshot only") |
| Incomplete | PARTIAL or IN PROGRESS |
| Blocked | BLOCKED |

## 4. Shared features: interface, data, behaviour, responsibilities, tests

Each entry uses the same headings.

### I-01 Account, save and Continue (M0)

- **Interface.**
  - Today: `/api/accounts/{signup,signin,me,save,signout}`, with SQLite as the default and Postgres built but off.
  - Target: Crusher's `/v1/accounts/*` with server-owned save fields and optimistic revisions.
- **Data.** Stored per account:
  - `accountId` (server-made);
  - `characterId` with a capability manifest and `ageCategory`;
  - `originId`;
  - save version;
  - world and position;
  - home ID;
  - the wallet from the ledger, not the save blob.
- **Player behaviour.**
  - Guests keep playing.
  - Signing up carries guest progress (owner decision, 22 Dec).
  - Continue returns the same character, home, money and position.
- **Server.** Owns identity, sessions (7 days, owner decision) and the starter allowance (`STARTER_ALLOWANCE_NAIRA`). It
  rejects stale saves instead of answering `{ok:true}`.
- **Client.** Renders server state, keeps the guest local save, and shows "saving / saved / failed".
- **Depends on.** Ordered steps 1 and 2; the owner's switch decision.
- **Integration tests.**
  - sign up → play → reload → Continue, on desktop and a phone, with guest conversion;
  - a stale save is rejected with a visible message;
  - an Abuja Estate save opens after the estate's move.
- **Complete when.** The server store is switched with owner approval, in-game and phone tests pass, and the wallet comes
  from the ledger.

### I-02 Origins and starting money (M0/M1)

- **Interface.** `originId` on the profile. The server credits the starting balance once.
- **Data.** Origin table, `packages/shared/src/origins.ts` (owner's "Spread", 22 Dec):

  | Origin | Starting money |
  |---|---|
  | Hustler | ₦15k |
  | Graduate | ₦25k |
  | Family Provider | ₦20k |
  | Returning Citizen | ₦60k |
  | Connected Citizen | ₦100k |

- **Conflict to resolve.** Two owner decisions overlap:
  - the server currently credits a single `STARTER_ALLOWANCE_NAIRA` (₦25,000);
  - the owner chose per-origin amounts.

  The server should credit the origin's amount from the same table. Owner to confirm.
- **Player behaviour.** Choose an origin and see its money and challenges before confirming.
- **Server.** Credits once, idempotently.
- **Client.** Shows the origin cards; never credits money itself once the server is live.
- **Tests.** Each origin gives exactly its amount once; a reload does not add it again.

### I-03 Interaction anchors and IDs (M0, used by every milestone)

- **Interface.**
  - A versioned list, exported from `gameplay/interactions.ts`, `world/vehicles/vehicleRigs.ts`, `roomLayout.ts` and
    `slumRoomPlan.ts`.
  - The list holds: interaction ID, kind (stand, sit, lie, use, enter, board), world, level, position, facing, approach
    point, exit point, model version, and status (available, blocked, restricted).
- **Data owner.** Sulex produces the list. Crusher validates distance and occupancy on the server.
- **Player behaviour.** A prompt appears only where an action is possible. An occupied or blocked spot says so.
- **Tests.** Every listed anchor is reachable on foot. No two anchors overlap. Exits land on walkable ground, not the
  carriageway (VR02 open item: lane-aware `findSafeExit`).
- **Complete when.** The list is committed and its version is pinned on both sides.

### I-04 Safe spawn and home (M0/M1)

- **Interface.** Server field `homeId` → spawn anchor. It replaces the fixed `starter_home` and the
  `DEFAULT_DISTRICT = 'abuja-estate'` default.
- **Data.** Spawn candidates from Sulex: the Room 7 mattress (`WAKE_POINT`), the New Dawn street point, and the door of
  every owned home.
- **Behaviour.** A new game wakes in Room 7. Reload wakes at the current home. If entry fails, the player stays at the
  previous safe spot.
- **Tests.** Spawn never lands in a wall or on a road. A missing dev-only model never blocks the start.

### I-05 Needs and time (M1)

- **New for Crusher.** There is no existing milestone. Proposed for step 3 or a new step.
- **Data.** Values (0–100) and a decay rule per need:
  - energy, hunger, hygiene, comfort, health;
  - social connection, stress, motivation;
  - happiness as a derived value. The owner's list includes it; the master design lists the other eight.
- **Player behaviour.** Only the most useful hints show. Recovery options are affordable. There are no offline penalties
  in the pilot.
- **Server.** Stores values, applies decay on the player's own clock, and validates actions (eat, sleep, wash).
- **Client.** Shows cues, plays the animation, and sends action requests.
- **Time rule.** A private time skip (sleep) must not move a shared city clock.
  - Today `sky.passTo` moves the local clock, which is correct in single player.
  - In multiplayer, the shared clock must split from the personal planner.
- **Tests.**
  - Needs survive reload.
  - Eating reduces hunger once per purchase.
  - Sleeping restores energy once.
  - No need can reach a state with no affordable recovery.

### I-06 Economy, jobs, shops and receipts (M1/M4)

- **Interface.** DB-04 routes exist in the snapshot:
  - `/v1/jobs`;
  - `/v1/shops/mama-chidi/checkout`;
  - `/v1/restaurants/iya-bisi/*`;
  - `/v1/inventory`;
  - `/v1/economy` (purchase receipts).

  All take an `Idempotency-Key` and use integer naira.
- **Data.** `WalletTransaction`, `DeliveryJob*`, `ShopItem`, `OrderReceipt`, `PurchaseReceipt`, `InventoryEntry`,
  `ActionResult` (`packages/shared/src/contracts.ts`).
- **Behaviour.**
  - One charge and one receipt per action.
  - The action stays disabled while pending, with a way to check its status.
  - A changed quote is shown before confirming.
- **Server.** Prices, payouts, idempotency, refunds.
- **Client.** Never overrides a confirmed quote. Shows pending, failed and completed states.
- **Tests.**
  - Retry after a lost connection gives one receipt.
  - Insufficient funds are refused cleanly.
  - The salary is credited once (today `DELIVERY_JOB.wage` is ₦3,500 on the client).

### I-07 Story, chapters and missions (M1/M5)

- **Interface.** Story state: chapter, beats completed, choices. Mission attempts (`mission_attempts` table in DB-04).
- **Behaviour.** A missed appointment offers a reschedule. A resident never awards the same job twice.
- **Client.** `DialoguePanel`, chapter cards, objective HUD.
- **Server.** Decision outcomes, rewards, repeat protection.
- **Tests.** Leave mid-chapter, reload, and resume at the same beat.

### I-08 Education (M2, new)

- **Interface (proposed).**
  - `/v1/education/courses`, `/registrations`, `/attendance`, `/practicals`, `/results`;
  - `/v1/apprenticeships/{contracts,portfolio}`.
- **Data.**
  - Course and contract IDs, fees and aid, eligibility, attendance;
  - credits retained after leaving;
  - a return-to-study quote;
  - confirmed completion before any qualification is granted.
- **Behaviour.**
  - Both openings are side by side, with a start without enrolment.
  - Path changes are shown before confirming.
  - Pending or failed states show when the service is down.
- **Tests.**
  - Both starts survive save and reload.
  - A withdrawn student keeps credits.
  - A qualification appears only after confirmed completion.
- **Owner decisions needed.** Course length, time scale, campus site, fees.

### I-09 NPC routines and memory (M3)

- **Data.** Per resident:
  - schedule (open, break, home);
  - personality (reliability, curiosity, sociability), kept apart from cultural identity;
  - memory of outcomes with the player;
  - relationships with other NPCs.
- **Simulation level.** Nearby residents are fully simulated. Far residents follow simplified schedules. Off-screen
  updates happen on demand.
- **Client.** Role idles; an opening-hours sign; "next opening / alternative contact".
- **Server or simulation.** Schedules, memory, persistence.
- **Tests.** Leave a conversation, change district and return: the resident remembers and appears once.

### I-10 Ride-hailing and bus (M3), following DB-05C

- **Existing server work** (snapshots):
  - **C.1:** headless simulation; boarding checks within 3 m; arrival within 3 m at under 0.05 m/s and within 40 m of
    the destination; a lease renewed every 30 s.
  - **C.2:** stall recovery with retries at 2, 4 and 8 s, then cancel or refund at 16 s.
  - **C.2-R1:** Estate Link return.
  - **C.2-R2:** up to 4 ambient W201s per ride, a hard stop at 8 s and a hold at 60 s.

  Pending:
  - **C.3:** live visual driver, boarding consent, reconnect, collision and exit, tile parity;
  - **C.4:** browser settlement and refund;
  - **C.5:** release and load gates.
- **Client today.** `taxiTrip.ts`, `taxiDriver.ts`, `boarding.ts`, `localTransport.ts`.
  - No charge before boarding.
  - `chargeOnce('taxi:<id>')`.
  - One refund, `refund('taxi:<id>:refund')`.
  - The car moves only after boarding ends (`taxiDriver.ts:355–358`).
  - Tariff `TAXI_TARIFF` in `packages/shared/src/transport.ts:23` (₦400 + ₦180/km + ₦15/min, minimum ₦600, rounded
    to ₦50).
- **Sulex delivers for C.3:**
  - seat and door anchors for the W201 (already in `vehicleRigs.ts`);
  - the driver look;
  - kerb markers;
  - delay, reroute and cancel states;
  - the confirmed-refund receipt;
  - zero-speed waiting feedback;
  - passenger and driver kept visible through the Estate Link transition.
- **Rules both sides keep.**
  - Never settle a ride from a client arrival claim.
  - No public dispatch or board route.
  - Market Square has no graph coverage, so no route is invented there.
- **Tests.**
  - The Sulex M3 review check: both Link directions, a second booking near Market Square (blocked until coverage
    exists), a full bus, a blocked pickup.
  - One charge and one refund.

### I-11 Vehicles: ownership, rental, parking, driving authority (M3/M4)

- **Interface.** Server vehicle definitions, as requested in `handover-crusher/05`:
  - stable ID;
  - capability flags: ownable, rentable, police, bus;
  - licence status, which blocks unlicensed types;
  - a driver-seat rule;
  - instance IDs.
- **Behaviour.**
  - The garage separates owned, rented and unavailable vehicles.
  - A rental shows total cost, deposit, return site, expiry and damage terms.
- **Client.** Dealership (§10.3 layout), rental and garage screens, LOD switching without losing occupants.
- **Server.** Pricing, contracts, authority to drive, return and settlement.
- **Restrictions.** The 12 uploaded cars stay unavailable. Rentals start only when the owner asks. Police and bus
  ownership is an owner decision.
- **Tests.**
  - Rent → renew → return → restart shows the correct car.
  - An unlicensed type cannot be bought or rented.

### I-12 Housing and furniture (M4)

- **Interface.**
  - Property records: ID, OSM way, category, door anchor, interior ID, status.
  - Rent cycle and grace (owner: warning, then 3 game days' grace, then moved out with belongings to the Bag).
  - Ownership (each player has their own copy; several homes are allowed).
  - Placed furniture: item ID, position, rotation.
- **Today.** Client-only:
  - `gameplay/housing.ts`, the Homes app, the Estate app with 16 listings;
  - wallet single-payment cap ₦1,000,000;
  - committed in 1293626 and 62fdc79.
- **Server.** Owns records, one charge per purchase, the missed-rent rule, placement validation (doors and exits clear).
- **Tests.**
  - A rent retry after disconnect gives one receipt and one home.
  - Reload restores item positions.

### I-13 Social, relationships and household (M5)

- **Data.**
  - Relationship records (familiarity, trust, history, status);
  - invitations;
  - permissions for shared homes;
  - block, mute and report;
  - family-safe profile flags;
  - age category, so children appear only as family.
- **Today.** Client-only:
  - neighbour "Be friends?" (22 Dec);
  - romance companions as a fixed adult list (`romanceCore.ts`).
- **Tests.**
  - Declining romance has no penalty.
  - A blocked player cannot invite.
  - Private data never appears on public screens.

### I-14 Business and enterprise (M5)

- **Data.** Business records, stock, orders, employees, opening hours, reputation, per-order breakdown.
- **Behaviour.** Begin with one repeat customer at a tailor's workbench.
- **Tests.** One order gives one payment. Hiring is reflected in the cost breakdown.

### I-15 Multi-level roads and the bridge (M3)

- **Interface.** Already defined in `world/infrastructure/contract.ts` and `levels.ts`:
  - `levelMap().at(x,z)`;
  - `standOn(surfaces, groundY, wasY, 0.5)`;
  - `interchange-pilot-ab-nae.json`;
  - `closed-roads.json`.
- **Crusher builds.** Level-aware ground, collision, navigation and server checks.
- **Sulex keeps the preview isolated** until then, and delivers the deck, ramp, walkway, pier and underside references.
- **Owner decisions.** Two `access=no` ways (79854041, 620846780).

### I-16 Multiplayer presence (M5/M6)

- **Server.** DB-06 is not started: rooms, movement sync, nearby chat, friends.
- **Client.** Presence markers, chat and profile presentation, only once the server exists. No sample players (owner's
  no-demo rule, 22 Dec).

## 5. What Sulex needs from Crusher (ordered)

| # | Need | For | Status |
|---|---|---|---|
| C1 | Answers to the five Phase 01 requests: data ownership, `originId` balance, story state, salary payout, Auto Drive lane fault | M0/M1 | No answer recorded |
| C2 | Decision on the auth store switch and `authoritativeGameClient.ts` wiring (step 2 → 3) | M0 | Built, not switched |
| C3 | Save version 2 and a migration path; stale-save error | M0 | Requested (`handover-crusher/03`) |
| C4 | Economy and missions step 3 brought into the live tree (DB-04 routes) | M1 | Snapshot only |
| C5 | Needs service (new) | M1 | Not started |
| C6 | Education service (new) | M2 | Not started |
| C7 | DB-05C.3 visual driver, consent and reconnect contract | M3 | Pending |
| C8 | Multi-level engine | M3 | Not started |
| C9 | Vehicle definitions with flags; lane-aware exit | M3/M4 | Requested (`/05`) |
| C10 | Property records and rent rules on the server | M4 | Requested (`/03`, property roadmap) |
| C11 | Relationship, household and business records (new) | M5 | Not started |
| C12 | DB-06 multiplayer | M5/M6 | Not started |
| C13 | Server traces matched to S7 freeze timestamps | M6 | Not started |

## 6. What Crusher needs from Sulex (ordered)

| # | Deliverable | For | Status |
|---|---|---|---|
| S1 | Versioned interaction-anchor and spawn list (I-03, I-04) | M0 | Data exists in code; list not exported |
| S2 | Seat and door anchors for every rigged vehicle | M0/M3 | Done (`vehicleRigs.ts`, `docs/assets/seat-fits.md`, `vehicle-rigging-vr02-crusher-handoff.md`) |
| S3 | Origin table and starting amounts | M0 | Done client-side (`origins.ts`) |
| S4 | Housing rules as built (rent, grace, ownership) | M4 | Done client-side (`gameplay/housing.ts`) |
| S5 | Bridge kit and contract data | M3 | Done (`handover-crusher/reference/bridge`) |
| S6 | Room and interior plans with door and exit anchors | M1/M4 | In code (`roomLayout.ts`, `slumRoomPlan.ts`); not exported |
| S7 | List of Sulex changes inside Crusher's area since 19 Dec | M0 | Partly recorded (`PHASE02_AB_HANDOVER` §5); 22 Dec work not yet listed |
| S8 | Campus and workshop anchor list | M2 | Not started |
| S9 | Needs cue design and the action list (eat, sleep, wash, dress) | M1 | Not started |

## 7. Conflicts found, with recommendations

Neither side is overwritten.

| # | Conflict | Where | Recommendation |
|---|---|---|---|
| K1 | Starting money: server single allowance (₦25,000) vs per-origin "Spread" (₦15k–₦100k) | `SCHEMA_IDENTITY_RECONCILIATION.md` §3; `origins.ts` | **Decided by the owner, 22 Dec 2026:** new characters get their origin's amount from the shared table, credited once. Accounts imported from the old store keep the standard allowance |
| K2 | Session length: 7 days (owner) vs 24 h (Crusher `/v1`) | `AUTH_PERSISTENCE_CUTOVER.md` | The owner's decision stands; Crusher to align at cutover |
| K3 | "Relay" meaning: cutover doc says no such thing in the DB lane; tracker defines it as the email delivery relay (`AUTH_DELIVERY_URL/KEY`) | `AUTH_PERSISTENCE_CUTOVER.md` §5 vs `DATABASE_COMPLETION_TRACKER.md` DB-03 | Correct the cutover doc to cite the tracker definition, after Crusher confirms |
| K4 | `docs/backend-handoff.md` is the old Milestone 1 file; the DB-05C worker contract exists only in `recovery/db/docs/backend-handoff.md.snapshot` | tracker links | Add a pointer in the tracker. Do not overwrite the old file |
| K5 | S7 figures: the Sulex and Crusher PDFs say 25.7 / 14.3 FPS, 21.4 walking FPS and a 7.9 s entry stall; the recorded valid run says 26.3 / 14.8 FPS, and the 8 s entry freeze was a recorder fault (paused title). Later runs (19–21 Dec) measure a 0.57–0.60 s load freeze and walking at 33–52 FPS | Sulex PDF M6; Crusher PDF M6; `CRUSHER_HANDOFF` §13; `PHASE02_AB_HANDOVER` §3, §6 | Use the recorded figures with their dates. Do not compare against 7.9 s. Take a fresh repeatable baseline before claiming any gain (`CURRENT_DEVELOPMENT_STATUS.md` §6) |
| K6 | Milestone numbering: the new M0–M6 vs the existing Phases 01–08, H01–H07, P0–P6, DB-xx, ordered steps 1–8 | all roadmaps | Keep every existing number. M0–M6 are review groupings that map onto them (`FRONTEND_ROADMAP.md` §0) |
| K7 | Ownership split vs the owner's override ("do Crusher's tasks too") | `CRUSHER_HANDOFF` §6–7 | Keep the split as the default. Use the override only on an explicit owner request, and log it |
| K8 | Abuja Estate: original rule "must remain intact" vs the 19 Dec change (move into Wuse II) | HANDOFF Part 1 rule 3 | The 19 Dec rule governs. Old saves must still open; files kept |
| K9 | F07 "do not expand before completing playable areas" vs the owner's 22 Dec waiver to build all of Abuja | `FRONTEND_ROADMAP.md` §3 | Waiver stands; each area still passes its own S7 gate |
| K10 | Master design asks for a fictional campus; the owner's real-names direction | memory, `real-names-direction` | Campus is fictional (design says so). Real names only for real OSM places |
| K11 | Missed rent: owner rule (22 Dec) is warning, 3 game days' grace, then moved out; master design asks for "a recovery option" | `gameplay/housing.ts`; MD LS-06 | Keep the owner's rule. Propose adding a recovery offer (a shift or aid) during the grace days, if the owner agrees |
| K12 | "Graduate" origin (gives ₦25k and clout) vs Crusher M2 "a background grants no degree or unapproved credit" and the master design's "I left university" start | `origins.ts`; Crusher M2; MD LS-17 | Keep origins as background and starting money only. Education state comes from the education service. Rename or explain "Graduate" only if the owner agrees |
| K13 | Crusher M0 baseline names `integration/dec18` (47d08992); the newer public tip is `integration/dec22` (8ed4a99) with the auth cutover | Crusher PDF M0; git | Compare all three: dec21 checkpoint, dec22 and local |
| K14 | Crusher M3 scenario "second pickup after a Market Square drop-off"; the DB-05C.2-R2 record says Market Square has no graph coverage, so no route may be invented | Crusher PDF M3; tracker R2 "Remaining" | Run the scenario only after Market Square is in the road graph from OSM; until then mark it blocked, not passed |
| K15 | Crusher M4 rentals for new players vs the owner's "rentals only when asked" (VR01/VR02) | Crusher PDF M4; FR Ph04 | Owner decision. Until then rentals stay AWAITING APPROVAL |
| K16 | Crusher M4 "enforce the approved exclusivity rule" vs the owner's 22 Dec answer: several homes per player, each player their own copy | Crusher PDF M4; memory `housing-rent-buy` | The owner's answer is the approved rule: no exclusivity. Crusher to confirm the server matches it |

## 8. Integration test plan (joint)

| Test | Milestone | Proves |
|---|---|---|
| T-I01 Sign up, play, reload, Continue (desktop, phone, S7) | M0 | I-01 |
| T-I02 Guest to account conversion keeps progress | M0 | I-01 |
| T-I03 Each origin credits once | M0 | I-02 |
| T-I04 Anchor list matches the scene (automated: every anchor reachable and clear) | M0 | I-03 |
| T-I05 Disrupted first day (cancel meal, blocked chair, missed bus, reconnect after wages) | M1 | I-05, I-06 |
| T-I06 Payment retry after disconnect gives one receipt | M1/M4 | I-06, I-12 |
| T-I07 Both education starts survive reload; qualification only on confirmed completion | M2 | I-08 |
| T-I08 Resident memory across a district change | M3 | I-09 |
| T-I09 Taxi: Link both ways, blocked pickup, charge once, refund once | M3 | I-10 |
| T-I10 LOD change keeps occupants visible | M3 | I-10, I-11 |
| T-I11 Rent, renew, return car; restart shows the correct car | M4 | I-11 |
| T-I12 Furniture placement survives reload; doors clear | M4 | I-12 |
| T-I13 Relationship refusal without penalty; block stops invites | M5 | I-13 |
| T-I14 S7 freeze timestamps matched to server and loading traces | M6 | all |

A test counts only when it runs against the real server path, not a local stub. Until then, results are labelled "local
build only".
