# Server handoff: M0–M5, INT-01 and INT-02 (22 December 2026)

For Sulex (frontend) and Crusher (backend).

## 1. Where things stand

| Work | Where | State |
|---|---|---|
| M0–M5, the audit and INT-01 | `integration/dec22` at `dce752797a8b6418efa95939efb60eb7857e33e3` | Pushed |
| INT-02: one server wallet | `integration/dec22`, one commit on top of `dce7527` | Approved by the owner for Crusher's review. **Not switched on** |
| The game players use | SQLite accounts and saves; money on the device | **Unchanged, and must keep working** |

`main` was not touched. Nothing was deployed. No production data was read or changed.

- Every request, answer and refusal: `docs/API_INTEGRATION_CONTRACT.md`.
- Decisions, limits and what the owner should know: `docs/INT02_UNIFIED_ECONOMY_PLAN.md`, sections A to G.

## 2. Test results

Run on 22 and 23 December 2026 on disposable databases (PostgreSQL 16 and PGlite).

| Run | Passed | Failed | Skipped |
|---|---|---|---|
| Code pushed before INT-02, `dce7527`: all 14 server test files | 88 | 0 | 0 |
| **Final INT-02 code: all 16 server test files** | **113** | **0** | **0** |
| Music store tests, `tests/geo/naija-beats.test.ts` | 6 | 0 | 0 |
| Phone browser test, `tests/mobile/09-naijabeats.spec.ts` | 0 | **1** | 0 |

- **Deliberate faults:** 21 were put into the code one at a time, and the tests caught all 21.
- **Also passed:** the client type check and production build; the real server starting on SQLite and on PostgreSQL, and
  staying up when its database connection was cut. These ran just before the last server fixes, which did not touch the client.
- **The music screen,** opened alone in Chrome at 390×844 and 1280×800: both buttons disabled, the closed notice shown, nothing
  saying "verified", the balance unchanged.
- **Not run:** the full geographic and mobile suites, play on a real phone, and any rehearsal on real data.

### Open defect: the phone browser tests

**The failing test is closed for `38eb5f3`; slow loading is still open.** `09-naijabeats` was run once, on 22 December, and stopped on the loading screen after 20 seconds.

- **Loading is slow, and that is part of the defect.** Times to the title screen on a development server, one run each, measured by
  the roadmap session on the earlier code: desktop 29.0 s (partly on battery), 390×844 11.6 s, landscape 20.8 s. On battery it
  passed 20 s in 3 of 6 other runs. They include the server's first compile, so they are not production times.
- **Retested on 23 December:** 09 and 10 passed 10 of 10 runs, unchanged, on a quiet computer (`docs/INT03_STAGE1_REPORT.md`).
  The roadmap session then ran both on its own copy of `38eb5f3`: 4 passed, 0 failed. Neither was on a real phone.
- **No waiting time was changed.** That waits for measurements of the loading screen itself.
- **Old starting values are corrected** in `09` and `10`: ₦15,000 and 150 clout, the Hustler's, are now checked at the start, and every
  later sum follows from them. The corrected tests passed on 23 December.

### Found and fixed during the final check

| Defect | Test that now guards it |
|---|---|
| A converted guest could also take an origin's starting money, when the converted sum equalled the server's starting money | "a converted guest never gets starting money as well…" |
| Songs in old saves were read from the wrong field: they did not come over, and their royalties were not checked | "royalties waiting in an old save…", "old balances (D1)…" |
| A paid meal still on the table was lost in the move | "old balances (D1)…" |
| Going back to the device lost the songs | "going back…" |

"to the server and back, each step repeated" moves one character with every kind of belonging over, back and over again.

| The owner asked for a test of | Where |
|---|---|
| Concurrent purchases, transfers and duplicate requests | `economy-races.test.mjs`, through two servers |
| Interrupted requests | `economy-races.test.mjs` |
| Insufficient funds | `economy.test.mjs` |
| Guest conversion | `economy.test.mjs`, `economy-races.test.mjs` |
| Moving to the server, going back, and repeating both | `economy.test.mjs` |
| Stale saves | `auth-cutover.test.mjs` |

## 3. Migrations

In `tools/reconcile/migrations`, applied in this order after the database lane's 001–012. All only add. Do not edit 013–017:
they are pushed.

| File | For | State |
|---|---|---|
| `013_game_identity` | Accounts, sessions, imported saves | Pushed |
| `014_account_saves` | Saves; stale-save refusal | Pushed |
| `015_game_authority` | Origins, needs, stored action answers | Pushed |
| `016_ownership` | Cars, homes, rent, properties, clock | Pushed |
| `017_social_business` | Friends, home sharing, run for two, tailor, achievements | Pushed |
| `018_unified_economy` | Limits, storage, meals, missions, music, rent contributions, transfers, guest passes, opening balances | INT-02, for review |

The server refuses to start on PostgreSQL when a migration it needs is missing.

## 4. Sign-in requirements

- `Authorization: Bearer <token>` on everything except `signup`, `signin` and `guest-pass`. Tokens last 7 days; a 401 means
  sign in again.
- The account always comes from the token. Never send an account id, price, reward or balance.
- The Android app's origin must be in `NAIJA_ACCOUNT_ORIGINS`, or it gets 403.
- An account without an age can connect with nobody, and there is no route to set one yet.

## 5. Sulex: the 11 wiring tasks

From the audit, with what INT-02 adds to each. None is connected today.

| # | Task | Server calls | INT-02 adds |
|---|---|---|---|
| 1 | **Transport** in `gameplay/gameActions.ts`. Show pending, then refused or done | `POST /api/game/actions`; `GET /api/game/actions/<key>` | **Fix the double charge first:** keep the request key after a lost connection, a timeout or a 500 |
| 2 | **Wallet** | `GET /api/game/state` | Full history and receipts. Use it only when `economyMode` is `server`; today it never is |
| 3 | **Clock** on day change and every few minutes | `POST /api/game/clock` | – |
| 4 | **Homes app.** Remove "Move out" on owned homes: today it deletes the deed | `GET /api/game/ownership`; `home.*` | Storage; `rentHelp` shows who helped |
| 5 | **Dealership and Estate apps.** Never spawn a car with `available: false` | `vehicle.buy`, `property.buy` | – |
| 6 | **Social screens:** friends, requests, block, mute, report; messages for under-18 and unknown age | `GET /api/game/social`; `friend.*`, `player.*` | Sending money to a friend: prepare, then confirm |
| 7 | **Home sharing**, three permissions, all off at first | `home.share*`, `home.help_rent` | Help now pays the rent itself: "₦1,000 paid towards Ada's rent" |
| 8 | **Parcel run for two** | `GET /api/game/activities`; `activity.*` | Report the position before collecting and delivering; daily limit |
| 9 | **Tailor's workbench** | `GET /api/game/business`; `business.*`, `order.*` | Daily limit |
| 10 | **Progress screen** | `GET /api/game/progress`; `achievement.*` | – |
| 11 | **Taxi**, only if the owner turns it on. W201 rules apply | `taxi.*`; `POST /api/game/position` | Still off |

**New with INT-02**, after task 1:

- **12. Shops, Bag, restaurant, clothes:** `shop.checkout`, `item.use`, `home.store`, `home.take`, `restaurant.*`, `outfit.buy`.
- **13. Services, tips, music:** `service.buy`, `tip.give`, `family.add`, `music.*`.
- **14. Missions:** `mission.*`. Take away the one-tap payments for the merger, the bullion escort and the allocation.
- **15. Guest money:** ask for a guest pass when guest play starts; `guest.convert` straight after the first upload.
- **16. Remove the box that sends money to a typed name.** The money goes to nobody.

**The false music payment** is corrected on this branch and in the main development folder. Nothing can be marked as paid until a server
checks real payments, which needs the owner's separate approval.

## 6. Crusher: what to know and do

**Run the tests** with `node --test` on `tools/reconcile/*.test.mjs` and `tools/reconcile/taxi/*.test.mjs`. For real PostgreSQL,
set `PG_TEST_URL` to a **disposable** server and `PG_BIN` to its `bin` folder.

**Rules to keep**

- `wallet.mjs` is the only code that changes a wallet.
- A new action between two players must be added to `PARTNER` in `locks.mjs`.
- Paid work goes through `requireAllowance`, `requireCooldown` and `recordPaid` in `rules.mjs`.
- A new way for money to move must be added to `coverage.mjs`, or a test fails.
- Nothing sets `economy_mode` to `server`. Do not add it without the owner's approval.

**Open work**

1. Review migration 018 and the server code.
2. A route to set an age after sign-up.
3. Confirm or change two taxi points: cars waiting at a red light count as a jam after 8 seconds, and planning a route takes
   1.6 to 5 seconds.
4. Package the game server: the Docker image serves only the client.
5. The real client address behind the hosting proxy, or the limits per address will treat everyone as one.
6. Live presence, chat and a moderator tool (DB-06).
7. Old unused guest passes are never deleted.

## 7. Before the database is switched

Every line needs doing, and the switch itself needs the owner's separate approval.

1. INT-02 reviewed by Crusher.
2. Every feature in `GET /api/game/economy` connected on screen, or its button hidden or explained.
3. The limits still marked provisional confirmed by the owner (plan, section C).
4. A rehearsal on a **copy** of the real data: import, `post-opening-balances.mjs --dry-run`, then `--apply`. Totals must match.
5. The owner decides every balance waiting for review.
6. The way back rehearsed: `restore-device-economy.mjs`.
7. The server stopped and backed up before the real import. SQLite is kept as it is.
8. Settings on the host: `NAIJA_ACCOUNT_STORE`, `DATABASE_URL`, `STARTER_ALLOWANCE_NAIRA`, `NAIJA_ACCOUNT_ORIGINS`.
   Never put their values in the repository.
9. **An activation step.** It does not exist, on purpose: it is built once the owner approves.
10. Phone and computer play checks in both modes.

Taxi fares need their own proof first: boarding, movement and arrival, then the owner's approval.

## 8. Recommended order

| Step | Sulex | Crusher |
|---|---|---|
| 1 | Read the API guide | Review INT-02 |
| 2 | Task 1, against a development PostgreSQL server | Age route; server packaging |
| 3 | Read-only screens: 2, 4, 6, 9, 10 | Client address behind the proxy |
| 4 | 3, 4, 5, then 12 and 13 | Support and fixes |
| 5 | 6, 7, 8, 14, 15, 16 | Rehearsal on a copy of the data |
| 6 | Both: every item in section 7, then ask the owner | |

The proposed next stage is in `docs/INT03_PLAN.md`. Until step 6 is approved, the live game stays on SQLite and the device wallet.
