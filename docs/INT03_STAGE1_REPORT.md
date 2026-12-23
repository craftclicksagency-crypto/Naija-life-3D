# INT-03 stage 1: safe payments (23 December 2026)

For the owner, Sulex and Crusher. Built on `integration/dec22` at 38eb5f3, in a separate copy of the project.
Accepted by the owner on 23 December 2026 for Crusher's review.
No game screen uses it, no account is on the server wallet, and players see no change. Stage 2 is not started.

## What a payment does now

1. The request is saved on the device, with an identifier that never changes, **before** it is sent. If it cannot be saved, it is not sent.
2. It is `pending` until the server answers. Only the server's own answer makes it `done` or `rejected`.
3. If the answer is lost it is `uncertain`: "It may have gone through. Please do not pay again: we are checking." It is never called failed.
4. The game asks again after 1, 3 and 8 seconds, and later when the connection or the app comes back, always with the same identifier.
   The server runs an identifier once and repeats its first answer.
5. After a restart, after 15 minutes, or if the clock was turned back, the server is asked to **cancel** it. If it had gone through, the
   receipt comes back. If not, it can never happen later, even if the first request is still on its way.
6. While one payment is unsettled, the same account cannot start another on that device.
7. The balance is the newest one the server sent. The device never calculates it.

| Asked for | Where |
|---|---|
| Persistent identifiers, retry, restart recovery | `gameplay/actionOutbox.ts` |
| No duplicate charge or reward | The server's request keys, and the new cancel route |
| Pending, successful, rejected, uncertain | `gameplay/actionOutbox.ts`, `gameplay/serverPayments.ts`, `ui/ActionStatus.tsx` |
| Server-confirmed receipts | `receipt()` reads `GET /api/game/receipts/<id>`. None is made on the device |
| Balance reconciliation | `reconcile()`, automatic after every recovery |
| Clear messages | `MESSAGES`: each says whether money moved, or that it is not known |

**One change from the plan.** The plan was to look a payment up after a restart and send it again if the server had not seen it. That could
charge a player for something they had walked away from, and a slow first request could still arrive later. The cancel route closes both.

## Files

- **New:** `apps/client/src/gameplay/actionOutbox.ts`, `apps/client/src/gameplay/serverPayments.ts`, `tools/reconcile/outboxkit.mjs`,
  `tools/reconcile/action-outbox.test.mjs`, `tools/reconcile/outbox-browser.test.mjs`, this report.
- **Changed, server:** `apps/server/game/actions.mjs` (route `POST /api/game/actions/cancel`). No database change.
- **Changed, shared with Sulex:** `apps/client/src/gameplay/gameActions.ts` (a lost answer keeps its key and is not stored as an outcome) and
  `apps/client/src/ui/ActionStatus.tsx` (shows `uncertain`). Today's device payments cannot lose an answer, so nothing changes on screen.
- **Changed, tests and documents:** `tests/geo/game-actions.test.ts`, `tools/reconcile/testkit.mjs`, `docs/API_INTEGRATION_CONTRACT.md`,
  `docs/INT03_PLAN.md`.

## Tests

Run on 23 December 2026 on disposable databases (PostgreSQL 16 and PGlite). No real account or production database was used.

| Check | Passed | Failed | Skipped |
|---|---|---|---|
| All 18 server test files | **152** | 0 | 0 |
| of which new: payments against the real server, on PGlite and on PostgreSQL with two servers | 35 | 0 | 0 |
| of which new: the same code in real Chrome, with reloads, real broken connections, full storage and two tabs | 4 | 0 | 0 |
| Client tests of the changed and nearby files | 12 | 0 | 0 |
| Client type check and production build | Clean | | |

No server or game file changed after the full run. One test file, `action-outbox.test.mjs`, had a small clean-up fix afterwards; it was run
again on PostgreSQL and PGlite: 35 passed, 0 failed, 0 skipped.

**Deliberate faults.** 18 faults were put into copies of the code, one at a time; an unchanged copy passed. Sixteen were caught. The other two
each removed one of two checks that guard the same thing, so the payment was still protected. With both checks removed, the tests caught it.

**Faults found and fixed on the way.** After a lost answer, `gameActions.ts` would have answered "lost" for ever under the same identifier.
It now has a permanent test.

**Screenshots** (test page, not a game screen; `test-results/int03/`, not in Git): `pending-390x844.png` waiting, `uncertain-390x844.png`
the line cut after the charge, `refused-844x390.png` a device with full storage.

**Not run in this stage:** the full map tests, and the phone tests other than 09 and 10. No game screen, road, vehicle or model file was changed.

| Area you asked for | What is tested |
|---|---|
| New and existing accounts | Choosing a start with the answer lost; one account on two devices |
| Guest conversion | Answer lost and app closed: converted once |
| Purchases | Seven kinds of failure; 50 interruptions with random restarts |
| Refunds | Rent help given back once. Taxi refunds are not covered: online taxis stay off |
| Jobs and rewards | Parcel accepted, collected and delivered over a failing connection: one wage |
| Rent | First week of No. 12 with the answer lost: charged once |
| Simultaneous | Double tap, two tabs, two devices, payment against cancellation, two servers on PostgreSQL |
| Slow and interrupted | Timeouts, dropped lines, proxy error pages, half answers |
| Restart during payment | Closed before sending, in transit, after the charge, and after the answer |
| Save and Continue | A save during an uncertain payment; the place and the payment are both right after a restart |
| Cross-account isolation | Another player on the same phone sees nothing of it; the server keeps their identifiers apart |

## Remaining risks

- **No game screen has used this.** It was tested with the real server and a small test page in Chrome, not by playing. That is stage 4.
- **Not tested on an Android phone.** Its storage can be cleared by the player or the system. A payment is then still charged at most once,
  but the game no longer knows to announce it; the balance and wallet history on the server stay right.
- **Two devices** can each make a payment at the same moment. Both are real purchases, each charged once.
- **An uncertain payment blocks new ones** until the server answers. This is deliberate. A long server outage therefore stops all buying.
- **If a server without the cancel route is put back**, unsettled payments stay uncertain until the new one returns.
- **The seven weaknesses you listed are still open**, each with its stage in `docs/INT03_PLAN.md`. None may be switched on before then.
- **Slow first loading** can still stop the phone tests on a busy computer (next section).

## Phone tests 09 (music) and 10 (presidency)

Run on 23 December 2026, 01:56 to 02:02, on mains power with nothing else running. No assertion or time limit was changed. These are
phone-sized Chrome windows on a computer, not a phone.

| Run | Passed | Failed |
|---|---|---|
| Both tests at 390x844 | 2 | 0 |
| Both tests from a cold start, at 375x812, 390x844, 812x375 and 640x360 | 8 | 0 |

Measured before the runs, on a development server, one run each; the test waits at most 20 seconds for the title screen:

| Load | Title screen after the sign-in reload |
|---|---|
| First ever, 390x844 | 15.3 s |
| Second and third, 390x844 | 6.7 s and 6.6 s |
| Landscape, 844x390 | 7.9 s |

The first load is slow because the development server prepares the game's files then. That leaves under 5 seconds to spare, which a busy
computer or battery power can use up. It is the likely cause of the failure on 22 December, but that failure was not reproduced. The earlier, slower
measurements stay in `docs/INT02_HANDOFF.md`. Loading on a real phone has not been measured here.

### What was tested on which commit

| Commit | Who | 09 and 10 |
|---|---|---|
| `f02a8ad` | Roadmap session | Outdated tests: they expected the old starting values. The game's own results were right |
| `38eb5f3` | Roadmap session, independently, on its own copy, at 390x844 and 812x375 | **4 passed, 0 failed** |
| `38eb5f3` with INT-03 stage 1 | This session, the runs above | 10 passed, 0 failed. **Not yet confirmed independently** |

The test failure is therefore closed for `38eb5f3`. Slow loading stays open as a performance defect, and nothing here was measured on a phone.
The roadmap session's other results are for `f02a8ad` only and do not count for later commits.
