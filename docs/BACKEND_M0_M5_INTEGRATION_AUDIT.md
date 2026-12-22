# Backend M0–M5 integration audit (22 December 2026)

The question this answers: which backend features does the playable game actually use, and which exist only on the
server? It checks the code as it stands, not the plans.

**Short answer.** The playable game uses the server only for **accounts and saves**, on the **SQLite** store. Everything
built for M0–M5 on the PostgreSQL side runs and is tested on disposable databases, but **no game screen calls it yet**,
and the live server does not switch it on.

## 1. How the game reaches the server today

- **Account routes the client calls** (`apps/client/src/accounts/accountClient.ts`):
  - `signup`, `signin`, `signout`, `guest`, `me`, `save`.
  - Nothing else: no `/api/game/*` route is called by any screen.
- **Live account store.** `apps/server/index.mjs` defaults to **SQLite** (`accounts.mjs`).
  - The PostgreSQL store, and with it every `/api/game` route, starts only with `NAIJA_ACCOUNT_STORE=postgres` plus
    `DATABASE_URL`.
  - `pg` is a declared dependency since INT-01, so that mode starts from a normal install. It is still not switched on.
- **Paid actions.** `apps/client/src/gameplay/gameActions.ts` (uncommitted, another session) gives shop and restaurant
  screens the pending, refused and done states with a request key. The action still runs on the device. Its own note
  says the transport is to be swapped for `/api/game/actions`.
- **Production.** No production database was read or changed by any of this work. Every test database was disposable:
  PGlite in memory, or `naija_test_*` and `naija_disposable` on the local PostgreSQL 16 at 127.0.0.1:55432, created and
  dropped by the tests.

## 2. Feature by feature

| Milestone | Feature | Server | Game today | Status |
|---|---|---|---|---|
| M0 | Accounts, sign-in, 7-day sessions, guest progress carried | SQLite (live) and PostgreSQL (`accountsPostgres.mjs`) | SQLite version | **Connected** (SQLite). PostgreSQL version server-only |
| M0 | Save version 2 without wallet; stale-save refusal | Both stores | Client saves through `save` | **Connected** for saving. The client still saves version 1 (`SAVE_VERSION = 1`), with its device `economy.balance`; the PG store never applies it |
| M0 | Identity reconciliation, SQLite → PostgreSQL import | `tools/reconcile` | — | Server-only tooling; not run on real data |
| M1 | Wallet and ledger, one writer, request keys | `game/actions.mjs`, `wallet.mjs` | Device economy (`demoEconomy.ts`) | **Server-only** |
| M1 | Origins (K1 "Spread"), needs (eat, sleep, wash), parcel job | `actions.mjs`, `needs.mjs`, `catalogue.mjs` | Device versions | **Server-only** |
| M3 | Server taxi (quote, request, board, cancel, refunds), position reports | `game/taxi/*`, `position.mjs`, behind `NAIJA_TAXI=on` | Device taxi (`taxiTrip.ts`, W201 fleet) | **Server-only**; charging gated to test schemas |
| M3 | Buses | — | Device bus service | Not on the server |
| M4 | Game clock and rent cycle; homes rent, buy, leave, live | `ownership.mjs` | Device housing (`housing.ts`) | **Server-only** |
| M4 | Car dealership, plates, parking, licence-blocked cars in release | `ownership.mjs`, `ownershipCatalogue.mjs` | Device dealership | **Server-only**; police off sale is **connected** (client prices) |
| M4 | Estate properties | `ownership.mjs` | Device Estate app | **Server-only** |
| M5 | Friends, block, mute, report, public names only, age rules | `social.mjs` | Device neighbours and romance only | **Server-only** |
| M5 | Home sharing with permissions, help with rent | `social.mjs` | — | **Server-only**; no client screen |
| M5 | Parcel run for two | `shared.mjs` | — | **Server-only**; no live presence (DB-06) |
| M5 | Tailor business | `business.mjs` | — | **Server-only**; no client screen |
| M5 | Achievements | `achievements.mjs` | — | **Server-only** |

## 3. Backend completion tracker (update for `docs/DATABASE_COMPLETION_TRACKER.md`)

| Item | State on 22 Dec 2026 | Evidence | Remaining |
|---|---|---|---|
| Migrations 013–017 | Built; apply in order over existing players with every row unchanged | `migration-chain.test.mjs` (PGlite and PG16) | Run once on a copy of real data before any cutover |
| PG account store (M0) | Built and tested, not switched | `auth-cutover.test.mjs` | Store switch (D2), real-data rehearsal |
| Game authority (M1) | Built and tested | `game-authority.test.mjs` | Client transport; recurring salary (C1) |
| Server taxi (M3) | Built and tested, off by default | `taxi/*.test.mjs` | Client wiring; red-light queue rule; planning cost |
| Ownership (M4) | Built and tested | `ownership.test.mjs` | Client wiring; owned-home "Move out" in client; rentals (K15) |
| Social, household, shared run, tailor, achievements (M5) | Built and tested | `social-business.test.mjs` | Client screens; DB-06 presence; moderation; age-setting route |
| DB-06 multiplayer | Partly: friends, block, report on the server; no rooms, sync or chat | M5 | Presence, chat, capacity, moderator audit |
| DB-07 operations, DB-08 release | Not started in this work | — | As in the tracker |

## 4. What Sulex needs to wire (frontend integration requirements)

Requests, answers and refusals for each: `docs/API_INTEGRATION_CONTRACT.md` (INT-01).

1. **Transport.** In `gameActions.ts`, add the server transport: `POST /api/game/actions {requestKey, kind, params,
   expectedWalletRevision?}`.
   - On a lost reply, `GET /api/game/actions/<key>`.
   - Show `pending` until an answer arrives, then `rejected` (with `reason`) or `done`.
   - Add the M4 and M5 reasons to `REASON_TEXT`:
     - `age_unknown`, `age_group`, `blocked`, `not_friends`, `not_accepting`;
     - `no_stock`, `no_capacity`, `not_ready`, `already_settled`;
     - `home_owned`, `government_vehicle`, `not_for_sale`, `clock_unknown`, `too_far`, `vehicle_unavailable`.
2. **Wallet.** Take it from `GET /api/game/state`; stop showing the device wallet when signed in to the server.
3. **Clock.** Send `POST /api/game/clock {minute}` on day change and every few minutes; take the server's minute back.
4. **Homes app.**
   - Read `GET /api/game/ownership`.
   - **Remove "Move out" on owned homes**: the server refuses it, and the client today deletes the deed with no refund.
5. **Dealership and Estate apps.** Buy through `vehicle.buy` and `property.buy`. Show `available: false` cars as
   unavailable, never spawned.
6. **Social screens.**
   - Friends, requests, block, mute and report (categories as in the M5 doc).
   - Public names only.
   - Under-18 and unknown-age messages.
   - An **age-setting step** for accounts without an age; today none can connect.
7. **Home sharing screen**, with the three permissions shown off by default.
8. **Parcel run for two**: invite, accept within 10 minutes, collect, deliver, leave.
9. **Tailor's workbench** (`GET /api/game/business`): stock, places, the regular's offer, ready time, the delivery
   receipt with its breakdown.
10. **Progress screen** (`GET /api/game/progress`): choose a path; show earned.
11. **Taxi.** Only if the owner turns server taxis on: quote, request, board and cancel, and position reports. The W201
    rules still apply.

## 5. Technical handoff for Crusher

- **Branch.** `integration/dec22`. The M0–M5 server work is in these commits:
  - c53fcd0 (identity);
  - 8ed4a99 (auth cutover);
  - 6af1d01 (M0/M1);
  - c15311b (M3 taxi);
  - c3b8d01 (M4);
  - 8adac8e (M5 files, brought over with Sulex's 22 Dec work);
  - the M5 verification commit on top.
- **Run the tests** with `node --test` on each `tools/reconcile/*.test.mjs` and `tools/reconcile/taxi/*.test.mjs`.
  For real PostgreSQL, set `PG_TEST_URL` to a disposable server and `PG_BIN` to its `bin` folder, or the pg_dump
  tests fail and then hang.
- **Migrations.**
  - 013–017 live in `tools/reconcile/migrations` until the DB lane is restored. They then become
    `apps/server/migrations/013…017`.
  - All are additive. 017 does not touch the lane's `player_profiles` (appearance); social settings are in
    `player_social_settings`.
- **Rules to keep.**
  - `wallet.mjs` is the only wallet writer; a static test enforces this.
  - Every ledger id is fixed by what it records (`tx_rent_<tenancy>_d<day>`, `tx_shared_<activity>_<account>`,
    `tx_order_<order>`), so retries cannot pay twice.
  - Two-player work takes both players' locks first, in a fixed order (`game/locks.mjs`, INT-01). A new action that
    changes another player's things must be added to `PARTNER` there, or it is refused at run time.
  - A deadlock would be logged and retried, but none should happen.
- **Decisions for Crusher.**
  - **The red-light queue counted as a jam after 8 s (M3).** A queue of cars stopped at a red light is treated as a jam
    once it has waited 8 seconds. This is Crusher's design; confirm or change it.
  - **Taxi planning cost (M3).** Planning a route takes 1.6–5 s and loading the road graph about 14 s.
  - **Exclusivity is not used (K16).** Every player gets their own copy of each home and property.
  - **The age-setting service.**
  - **DB-06 scope:** rooms, presence and chat.

## 6. Not connected, in one list

Nothing on the PostgreSQL side reaches players until all three of these happen:
1. the `pg` dependency is declared (done in INT-01);
2. the store is switched (D2) after a real-data rehearsal;
3. Sulex wires the transport and screens.

Until then the game runs its economy, housing, cars, taxi and social features on the device. The server copies are
tested and waiting.
