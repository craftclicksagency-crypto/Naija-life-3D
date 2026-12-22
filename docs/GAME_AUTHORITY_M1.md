# Server authority for the first day (roadmap M1), 22 December 2026

The plan is `docs/SULEX_CRUSHER_INTEGRATION_PLAN.md` §3a, M1. It covers interfaces I-05 (needs and time) and I-06
(economy, jobs, receipts), and register rows FND-06, ONL-07, ECO-06 and ECO-08. The owner said "start M1" on 22 Dec 2026.

**Status: built and tested on disposable databases only. It is not switched on, not used by the game client, and not
committed.** It runs only when the server is started with `NAIJA_ACCOUNT_STORE=postgres` (step 2, which awaits the owner's
switch decision). The client still runs its own local economy (`demoEconomy.ts`); connecting it is Sulex's side of I-06.

## 1. Owner decisions applied

- **Starting money per origin ("Spread", conflict K1)**, confirmed by the owner on 22 Dec ("yes start M1"; also relayed:
  "yes, agree with Crusher's plan and continue"). A new character's wallet becomes its origin's amount, once:
  Hustler ₦15,000, Graduate ₦25,000, Family Provider ₦20,000, Returning Citizen ₦60,000, Connected Citizen ₦100,000.
- **Accounts moved from the old SQLite store keep the standard ₦25,000** (owner, 22 Dec). They cannot choose an origin's
  money.
- **Sign-ins last 7 days** (K2), unchanged from step 2.
- **Online taxi charging stays off.** No taxi, rental or housing action exists on the server (K14 and K15 untouched).
  Update, 22 Dec (M3): taxi actions now exist when the server starts with `NAIJA_TAXI=on`, with charging still off
  outside disposable test schemas (`docs/TAXI_SERVER_M3.md`). There are still no rental or housing actions.

## 2. What was built

| Part | File | What it does |
|---|---|---|
| Migration 015 | `tools/reconcile/migrations/015_game_authority.sql` | Wallet revision; `player_origins`; `player_needs`; `game_actions` (the action log). Additive. |
| One wallet writer | `apps/server/game/wallet.mjs` | The only code that changes a wallet. It locks the account, writes the ledger entry and the balance together, raises the revision, and refuses to go below zero. |
| Needs | `apps/server/game/needs.mjs` | Eight needs (0–100), decay on the server's clock with a bounded catch-up, and the eat / sleep / wash effects. |
| Prices | `apps/server/game/catalogue.mjs` | The game's own meal prices, the ₦3,500 parcel wage and the origin amounts. A test fails if they drift from the game. |
| Game routes | `apps/server/game/actions.mjs` | `GET /api/game/state`, `POST /api/game/actions`, `GET /api/game/actions/<key>`. |
| Account store | `apps/server/accountsPostgres.mjs` | Sign-up money now goes through the wallet writer. It requires 013–015 and accepts save version 2. |
| Server | `apps/server/index.mjs` | Mounts the game routes in PostgreSQL mode only. |

### The action lifecycle (I-06)

- Every action carries a **request key** that the client makes once per player intent and resends on every retry.
- The server runs the action and stores its outcome in **one transaction**, holding a lock for that player. So:
  - an action applies at most once;
  - a retry gets the stored answer (`replayed: true`);
  - the same key with a different request is refused (409 `request_key_reused`).
- **Outcomes:**
  - `succeeded` (200);
  - `rejected` (422) with a `reason`: `insufficient_funds`, `already_paid`, `wrong_step`, `job_already_active`,
    `origin_already_chosen`, `origin_after_activity`, `origin_not_available`, `unknown_attempt`, `not_active`.
  - Rejections are stored too, so a retry sees the same refusal. A refused action leaves nothing behind.
- **Pending** is the client's state until a reply arrives. After a lost reply, `GET /api/game/actions/<key>` says what
  happened: 404 `unknown` means nothing happened, and the same key may be sent again.
- **Wallet revision.** A screen can send the wallet revision it showed (`expectedWalletRevision`). If the money changed
  since, the action is not run, and the reply is 409 `stale_revision` with the current wallet. This is not stored, so it
  can be retried with fresh state.
- **Every answer carries the wallet's balance and revision.**

### Actions

| Kind | Does | Money |
|---|---|---|
| `origin.choose` `{originId}` | Sets the new character's starting money, once, before anything is earned or spent | One adjustment entry, "Starting money: <origin>" (none for Graduate, which already matches) |
| `needs.eat` `{itemId}` | Buys one portion and eats it | One charge, one receipt; hunger restored once |
| `needs.sleep` `{hours 1–10}` | Rest at home | Free |
| `needs.wash` | Wash at home | Free |
| `job.accept` `{jobId}` → `job.collect` → `job.deliver` `{attemptId}` | The parcel run, on the DB lane's `mission_attempts` | ₦3,500 wage once, with a receipt. The DB lane's `wallet_single_reward` index also refuses a second. |
| `job.cancel` `{attemptId}` | Gives up an active job | None |

### Needs and time (I-05)

- **The eight needs:** energy, hunger, hygiene, comfort, health, social, stress, motivation. 100 is best, except for
  stress.
- **Decay runs on the server's clock.**
  - Catch-up is capped at 8 hours, however long the player was away.
  - Decay alone never takes a need below 25, or stress above 75. So there are no unattended offline penalties.
- **A sleep is the player's own time skip.** It changes only that player's needs; no shared clock exists or moves.
- **The rates, start values, food satiety and effects are provisional game-design numbers for the owner to set**
  (`needs.mjs`, `catalogue.mjs` `satiety`). Happiness, which the owner listed, is not stored. It would be derived from the
  others, and that rule is not decided.

### Save version 2 (FND-06)

- **Version 2** is the client's save without what the server owns. It may not carry `economy.wallet` or
  `economy.transactions` (400). These come from `/api/game/state`.
- **Version 1** saves are still accepted from older clients, but nothing in them is ever applied to the server's wallet,
  needs or jobs.
- The stale-save conflict from M0 applies to both versions.

## 3. Checks run (22 Dec 2026)

`node --test tools/reconcile/game-authority.test.mjs`:
- with `PG_TEST_URL` (PostgreSQL 16.16, `.local/pgtest`): **13 passed, 0 failed, 0 skipped**;
- PGlite only: 11 passed, 2 skipped (the two real-server races).

Regression on PostgreSQL 16.16 in the same run:
- `auth-cutover.test.mjs`: 12 passed (now on migrations 001–015);
- `reconcile.test.mjs`: 9 passed.

Also `account-service.test.mjs` plus `guest-conversion.test.mjs`: 3 passed. In SQLite mode the server still answers
`/api/accounts/me` with 401, and has no `/api/game` routes (404).

Four deliberate faults, each caught by its own tests, then removed:
- stored outcomes not replayed → "a meal is charged once" and "lost reply and restart" fail;
- wallet allowed below zero → "not enough money" fails;
- unbounded catch-up → "needs decay" fails;
- moved accounts allowed origin money → "an origin is for a new game only" fails.

The tests cover:
- each origin gives exactly its money, once, and a replay is not a second credit;
- origins only for a new game: not after spending, and not for moved accounts (which keep ₦25,000);
- a meal retried three times: one charge, one receipt, hunger raised once; a reused key with a different request is
  refused;
- not enough money: refused, nothing written, the refusal replays, and something affordable still works;
- a stale wallet revision: 409, not stored, then succeeds with the fresh revision;
- needs: the decay rule, a 3-day absence capped at 8 hours and stopped at the floor, and sleep and wash applied once each;
- the parcel shift: the order of steps is enforced, the wage is paid once with one receipt, and another player cannot
  touch the attempt;
- **a lost reply and a restart mid-day:** every outcome can be read back after a server restart. Resending the whole day's
  requests changes nothing: meal, wash, sleep and wage each applied exactly once;
- save version 2 may not carry the wallet, and a version 1 save's wallet of ₦9,000,000 is never applied;
- **one wallet writer:** no server file except `game/wallet.mjs` writes a wallet or its ledger;
- the server's prices, wage and origin amounts match the game's;
- **real PostgreSQL:** four competing deliveries from two server processes pay once. The same request sent to both
  processes at once gives one action. Ten parallel ₦2,000 meals on ₦15,000 succeed seven times, and the wallet ends at
  ₦1,000, never below zero.

## 4. Not done, and open questions

- **The game client does not use any of this yet.** Wiring wallet, meals, the parcel job and needs to these routes is
  Sulex's side of I-06. Those are shared paths (`demoEconomy.ts`, `JobsApp.tsx`, `MamaChidiShop.tsx`), so coordinate
  first.
- **Positions are not checked.** The server does not yet verify that the player stands at the counter, bed or parcel
  desk. The anchor list (`docs/handover-crusher/anchors/anchors-v1.json`) is not yet verified in play.
- **Recurring salary** (`player_employment`) is not paid yet; only the per-shift wage is. The schedule needs the answer to
  Crusher's open question C1 ("salary payout").
- **Room reservation, rent and home access** in one transaction (M1 economy line, I-12) are not built. Rent rules exist only
  in the client.
- **Restaurant dine-in, the shop basket and inventory** (DB-04 routes in Crusher's snapshot) are not brought over. Only
  single-portion meals exist.
- **Happiness** is not modelled. All need numbers are provisional.
- **The importer** (`tools/reconcile/import-sqlite-accounts.mjs`) still writes moved accounts' starting ledger directly.
  It is a one-time tool outside `apps/server`. Its accounts start at wallet revision 0.
- **The `pg` dependency** is still not in `package.json` (step 2 open item).
