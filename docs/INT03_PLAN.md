# INT-03 plan: connect the game to the server wallet, on a development server (23 December 2026)

**Status: approved on 23 December 2026, one stage at a time.** Stage 1 is accepted
(`docs/INT03_STAGE1_REPORT.md`). Stages 2 to 8 are not started. For the owner, Sulex and Crusher.

## Goal

A test account can play a full day with the server holding its money, on a development server, on a phone and a computer. Real
players stay on SQLite and the device wallet throughout. Switching anyone over is a later, separate approval.

## Stages

| Stage | Work | Who | Done when |
|---|---|---|---|
| **1. Safe sending** | `gameplay/actionOutbox.ts` and `gameplay/gameActions.ts`: save the request and its key before sending; keep the key after a lost connection, timeout or 500; ask again on reconnect; after a restart, cancel what never ran | Sulex | The app is closed or cut off during a payment 50 times: charged once at most, and the screen always ends on the true answer |
| **2. One switch** | A development-only setting that puts one test account on the server wallet. In that mode every device money function refuses, so a missed screen fails visibly | Both | No screen changes the device balance in server mode. The setting cannot exist in a release build |
| **3. Reading** | Balance, history, receipts, homes, social, business and progress from the server | Sulex | Each screen matches the server, including after a reload |
| **4. Buying** | Shops, Bag, restaurant, clothes, homes, cars, properties, services | Sulex | Every screen has ready, checking, refused and done. Prices come from `GET /api/game/economy` |
| **5. Earning** | Position reports; parcels, missions, music, tailor. One-tap payments removed | Sulex; Crusher supports | Limits and waits are explained on screen. Missions can be finished by really playing them |
| **6. Other players** | Friends, transfers, home sharing, rent help, run for two; the age step | Sulex; Crusher adds the age route | Two test accounts on two devices complete each one |
| **7. Hosting** | Package the game server; the real client address behind the proxy; back up and restore | Crusher | The packaged server starts from a clean machine and survives a database restart |
| **8. Rehearsal** | On a **copy** of the real data: import, dry run, opening balances, going back | Crusher | Every total matches. The owner has the list of balances to review |

Stage 1 comes first. After it, 3 and 7 can run side by side. Stop after stage 8 for the owner's decision on switching.

## Updated roadmap, 23 December 2026

| Step | State |
|---|---|
| INT-01, INT-02 | On `integration/dec22` (`dce7527`, `38eb5f3`) |
| Stage 1 | On `integration/dec22` (`95b1a0a`). Crusher's review open |
| **Next: stage 2, one real journey** | Proposed in `docs/INT03_STAGE2_PROPOSAL.md`: the switch, with a thin part of stages 3, 4 and 5. Approved with conditions; waits for C1 |
| Rest of 3, 4 and 5 | After stage 2, screen by screen: shops and restaurant; clothes; homes and rent; cars and properties; missions and music |
| 6. Other players | After 5 and the age route |
| 7. Hosting | Can run beside stages 3 to 5 |
| 8. Rehearsal | Last. Then the owner decides on switching |

Not on this path: online taxi charging, real-money payments, salaries, vehicle rentals, merging into `main`, deployment.

## Risks to close in INT-03

| Risk | Answer |
|---|---|
| Position is reported by the client, held only to a car's speed | Record jumps per account, and list accounts that are often refused. Do not ban automatically |
| The server cannot see driving, the convoy or a stage performance | Keep the pay modest. Decide which missions need stronger checks |
| Shops do not check where the player is | Verify the shop counters in play first, then turn the check on |
| Address limits treat a proxy as one player | Read the client address only from a proxy we run |
| Clout on the server and on the device differ | Move the free clout actions over, or show only the server's |
| The guest cap can be farmed for progress, though not for money to send | Watch the number of conversions a day. Lower the rule if needed |

## Not in INT-03

- Switching real players, merging into `main`, deployment and real-money payments.
- Taxi charging, until boarding, movement and arrival are proven on a phone.
- Salaries and vehicle rentals. Both stay on the master roadmap.

## Decided by the owner on 23 December 2026

1. Safe transaction handling comes first.
2. The economic limits stay provisional and configurable.
3. A player without an age is asked **when they first open a restricted social feature**. Everything a single player does stays
   open without it. An age is never shown to anyone else.

## Weaknesses to close before any production activation

| Weakness | Stage |
|---|---|
| Balances in old saves cannot be trusted | 8. Doubtful balances already wait for a person and are never cut silently |
| Position and activity are claimed by the client | 5 |
| Shops do not check where the player is | 4, after the counters are verified in play |
| Starting money can reach another player through rent help | 6 |
| Guest conversions can be farmed | 7, because it needs the real client address |
| An account that went back to the device cannot safely return to the server | 8 |
| No rehearsal on real data yet | 8, on authorised, protected copies only |

Legitimate money is never taken away silently: anything doubtful is held, unchanged, for the owner to decide.

## Rules for the later switch

- **An account that goes back to the device must not simply be switched on again.** Its server balance is then out of date, and
  the opening tool rightly does nothing the second time. The switch must refuse such an account until a tool for a second opening exists.
- The phone loading time is an open defect (`docs/INT02_HANDOFF.md`, section 2). Measure it before stage 4, on a phone.
