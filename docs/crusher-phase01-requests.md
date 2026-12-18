# Requests to Crusher: closing Phase 01

From: Sulex (frontend). Date: 18 December 2026.

We need four agreements and one fix from you so that the first playable chapter can be finished: create a character, wake
up at home, do a first shift for Mama Chidi, get a first salary, ride into Wuse II. The frontend can build the screens
against clearly marked local stubs, but none of it counts as finished until your side exists.

The wider list of backend and engine changes to review is in `docs/CRUSHER_HANDOFF_3768a7c.md`.

| # | What we need | Needed for | Your answer |
|---|---|---|---|
| 1 | Who owns the saved data: client or server | Now | |
| 2 | Player origin and its starting balance | Character creation (Phase 02) | |
| 3 | Story progress stored on the server | First chapter (Phase 03) | |
| 4 | Salary paid by the server | First chapter (Phase 03) | |
| 5 | Auto Drive drifts out of its lane tolerance | Now: a failing test | |

## 1. Saved data

**Today:** `PUT /api/accounts/save` takes the whole save from the client. `validateSave` in `apps/server/accounts.mjs`
checks the version, time, location and position, but only that `economy` is an object. A modified client can therefore
give itself any balance or vehicle. A stale save is ignored by the database, yet the reply is still `{ ok: true }`.

**Please decide:**
- Does the server take over wallet, inventory, vehicles and jobs, with the client sending requests only? We recommend
  this; `docs/backend-economy-interfaces.md` already proposes the endpoints.
- Until then, can a stale save return an error, so that the client can tell the player?

## 2. Origin and starting balance

**Today:** no origin exists in the code. Every new player starts with ₦25,000, set in the client (`demoEconomy.ts`).

**We will build:** five cards (Hustler, Graduate, Connected Citizen, Returning Citizen, Family Provider) that send one id.

**Please provide:** an `originId` on the profile, set once at creation and checked against a fixed list, and the starting
balance for each origin, set by the server. The amounts are for you and the owner to decide.

## 3. Story progress

**Please provide:** current chapter, completed beats and choices made, saved per character. The client would send "beat X
completed" or "choice Y made", and the server would accept it only if the beat is open.

## 4. Salary

**Today:** Mama Chidi's delivery pays ₦3,500 once, calculated in the client (`DELIVERY_JOB.wage`).

**Please provide:** a server transaction for the salary, with an id that can be paid only once, which the wallet displays.

## 5. Auto Drive fault

`tests/geo/auto-drive.test.ts` fails: a car strays 0.855 m from its lane line on a nearly straight stretch; the limit is
under 0.85 m. One trip of eight fails, (−1393, −1421) to (−1767, −1430), with the peak at (−1588.7, −1314.2).

**Cause:** commit `df4be7c` raised the junction speed in `AUTO_DRIVE_DEFAULTS` (`autoDrive.ts`) from 3 to 5.5 m/s. With only that
value put back to 3, all eight trips pass and the worst deviation is 0.60 m.

**Please choose** a lower junction speed, or better steering at the present speed. We have not changed the controller or
the test. Evidence: `docs/abuja/wuse2-stage-c3.md` §11.
