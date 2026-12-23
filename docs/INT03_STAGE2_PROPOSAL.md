# INT-03 stage 2 proposal: one real journey on the server wallet (23 December 2026)

**Status: approved with conditions on 23 December 2026 (section 10). Not built yet.** For the owner, Sulex and Crusher. Based on `95b1a0a`.

## 1. What it proves

One test account, on a development server, plays the first day with the server holding its money:

| Step | What the player does | Server action | Balance |
|---|---|---|---|
| 1 | Creates a Hustler | `origin.choose` | ₦15,000 |
| 2 | Takes the parcel job from Mama Chidi | `job.accept` | ₦15,000 |
| 3 | Collects the parcel at her counter in New Dawn | `job.collect` | ₦15,000 |
| 4 | Walks about 88 m and delivers it at the parcel desk | `job.deliver` | **₦18,500** |
| 5 | Goes back and buys one jollof rice pack | `shop.checkout` | **₦16,500** |
| 6 | Eats it from the Bag | `item.use` | ₦16,500 |
| 7 | Closes the game, signs in, presses Continue | – | **₦16,500**, the same history, no second wage |

This is the smallest journey that both earns and spends. It is on foot, in one place, with screens that already exist, and needs no
taxi, car, rent or second player. The connection is cut or the game closed at every step, and the total must still be ₦16,500.

It changes the order in `docs/INT03_PLAN.md` slightly: the old stage 2 (the switch) alone would show nothing a player can use, so
this takes the switch and a thin part of stages 3, 4 and 5 together. The rest of those stages follows afterwards.

## 2. How the switch stays safe

The server wallet is used only when **all three** are true. Otherwise the game is exactly as today.

1. The game is a development build. The code is left out of every other build, and a test checks the built files.
2. The setting `VITE_SERVER_WALLET=pilot` is on.
3. The server says `economyMode: "server"` for that account.

Today nothing can make the third true, and a test guarantees it. Stage 2 needs **one** tool, `tools/reconcile/pilot-account.mjs`, that:
works only on a database named `naija_pilot`; refuses in production; and refuses an account that has a save, came from the old store or has spent
anything. The existing test is then narrowed to allow that one file and no other. **This is the owner's decision 1.**

If the setting is on but the server cannot be reached, the game says so and does not fall back to the device's money.

## 3. Frontend files

Paths are under `apps/client/src/`. `App.tsx` is deliberately not touched: the Continue fix (C1) is changing it.

| File | Change |
|---|---|
| **New** `gameplay/serverWallet.ts` | Starts the outbox for a pilot account; holds the server's balance, history, Bag, job, standing and needs; refreshes them after every settled action |
| **New** `gameplay/positionReports.ts` | Sends the position every 2 seconds while playing, and just before collecting and delivering |
| **New** `ui/PaymentNotice.tsx` | Says how an unfinished payment ended, after a restart, on any screen |
| `GameLauncher.tsx` | Starts and stops `serverWallet` with the session |
| `accounts/accountClient.ts` | Exports the server address it already works out |
| `gameplay/demoEconomy.ts` | For a pilot account, `useEconomy()` and `get()` show the server's values; `snapshot()` still gives the device's own. Every device function that moves money, goods or the job refuses. Device rent is paused |
| `gameplay/interactions.ts`, `ui/GameplayHUD.tsx` | Collect and deliver can wait for an answer. Today they finish at once |
| `screens/CharacterCreationScreen.tsx` | Waits for `origin.choose` before the character is made |
| `ui/DialoguePanel.tsx`, `ui/phone/JobsApp.tsx` | Accept and cancel the job through the server; show the daily limit as a wait |
| `ui/ShopPanels.tsx` | The counter pays through the server and shows the server's receipt |
| `ui/phone/BagApp.tsx` | Eating goes through the server |
| `ui/phone/WalletApp.tsx` | The server's balance, history and receipts. The box that sends money to a typed name is hidden |

Every other money button (restaurant, clothes, cars, homes, missions, music, taxi and the rest) stays visible and answers "Not part of this test yet.
Nothing was charged." It must never give the goods either; a test covers all 13 device money functions.

## 4. Server endpoints

All exist already. **No new endpoint and no database change is needed.**

| Purpose | Endpoint |
|---|---|
| Sign up, sign in, save | `/api/accounts/signup`, `signin`, `me`, `save` |
| Balance, job, needs, mode | `GET /api/game/state` |
| Bag; prices; history; receipts | `GET /api/game/belongings`, `economy`, `wallet/history`, `receipts/<id>` |
| Position | `POST /api/game/position` |
| The six actions above and `job.cancel` | `POST /api/game/actions` |
| Settling an unfinished one | `POST /api/game/actions/cancel` |

## 5. Payments

**Identifiers.** Made once per tap and saved on the device before sending (`gameplay/actionOutbox.ts`, stage 1). They are kept per account, apart from the
save, so loading, replacing or deleting a save does not lose them.

**No duplicates.** The server runs an identifier once. One unsettled payment blocks the next. A parcel pays one wage per job, whatever is sent.

**After a restart.** Closing the app signs the player out, so recovery runs at the next sign-in, before the world opens. Then:

| Closed during | What the player finds |
|---|---|
| `origin.choose` | If it went through, that origin is used and not asked again. If not, the choice is offered again |
| `job.accept`, `job.collect` | The server's job is the truth: the step is done, or it can be done again |
| `job.deliver` | Paid once, with the receipt; or not paid and still carrying the parcel |
| `shop.checkout` | Paid, with the goods in the Bag and the basket emptied, so it is not bought again by mistake; or not paid, basket kept |
| `item.use` | Eaten once, or still in the Bag |

**What the player sees.**

| State | Screen |
|---|---|
| Waiting | "Waiting for the server. Not confirmed yet." The button is locked. No coins, sound or receipt yet |
| Not known | "It may have gone through. Please do not pay again: we are checking." Never red, never called failed |
| Refused | The reason, and "Nothing was charged." The player can try again |
| Done | The server's receipt. Only now does the balance change |

**Balance.** Always the server's newest one, by revision. The device never adds or subtracts. It is read again at sign-in, after recovery and when the app
comes back to the front.

## 6. Saves

- **Real players:** no change. Same save version, same device wallet.
- **Pilot account:** still save version 1. The device economy inside it stays as it was at the start, and the server's balance is never written into it.
  Otherwise an old copy of server money could later be counted as the player's own.
- Position, appearance and clock save as today. Turning the setting off gives the device game back, unchanged.
- Existing players' saves cannot be put on the pilot. Moving them is stage 8, on protected copies.

## 7. Who does what

| Sulex | Crusher |
|---|---|
| Approve the changes to the shared screens in section 3, and the wording in section 5 | Review the cancel route and the outbox (`95b1a0a`) |
| Bring stage 1's `gameActions.ts` and `ActionStatus.tsx` into the main folder; it still has the older copies | `pilot-account.mjs`, the narrowed test, and a script that makes and deletes the `naija_pilot` database |
| Check the look on phone and desktop, portrait and landscape | Confirm the position rules in section 8 |
| Play the journey on a real Android phone | Decide the future of `development/world-improvements` (section 8) |

Claude does the wiring and the tests for both sides once approved, and records which side each change belongs to.

## 8. Risks

- **Two server designs exist.** `development/world-improvements` (`8241bb0`, 22 December) carries another server under `/v1`, with its own client
  (`authoritativeGameClient.ts`). It does not contain INT-01, INT-02 or the outbox, and replaces files they changed. It must not be merged into this
  line until Crusher says which design stays. **Decision 2.** This proposal assumes `/api/game`.
- **A long signal loss while carrying the parcel.** The server accepts moves of up to 60 m between reports, and the walk is 88 m. A player who walks further than
  that offline must collect the parcel again. No money is lost. The screen must explain it; Crusher may choose a kinder rule.
- **The position is still the player's word.** The server checks speed and place, not that the walk was really made. This is one of the seven
  open weaknesses, and stays open.
- **The server does not check that the buyer is at the counter.** The game's own check stays. Turning on the server's is a separate step in stage 4.
- **Slow loading** can stop phone tests on a busy computer.
- **C1 comes first if possible.** Step 7 depends on Continue, and the fix is not on this branch yet. Without it, the money can be proven but the place cannot.

## 9. Tests

**New, all automated:**

1. The whole journey against a real server, on PGlite and on PostgreSQL: ₦15,000, ₦18,500, ₦16,500.
2. The same, with the answer lost and with the game closed at each of the six actions: the same total every time, one wage, one purchase.
3. Double taps, two tabs and two devices.
4. All 13 device money functions refuse for a pilot account, and give nothing.
5. The switch: off by default; ignored without each of the three conditions; absent from the normal and release builds.
6. `pilot-account.mjs` refuses a wrong database, production, and an account with a save.
7. A pilot save holds no server money; a real player's save is the same before and after.
8. The walk with reports every 2 seconds is accepted; a map jump with the parcel is refused; a reload is not.
9. Two accounts on one device do not see each other's payments.
10. A real browser playing the journey through the game's own screens, in portrait, landscape and desktop, with a reload in the middle.

**Regression, unchanged:** all 152 server tests, the client tests, type check, production build, the licence gate, and phone tests 01, 02, 04, 05, 06,
08, 09 and 10 with the setting off.

**By hand:** the journey on a computer and on a real Android phone, with airplane mode during the delivery and the purchase; screenshots of all four states.

**Done when** all of these pass, the setting is off by default, and no real account or production database was touched. Then stop for review.

## 10. Decided by the owner, 23 December 2026

1. **Yes**, with its own credentials, no real player records, and nothing of it in production builds or servers. Asked: may one development-only tool put a new test account on the server wallet, on a database named `naija_pilot` only?
2. **Yes.** `development/world-improvements` is audited separately for anything worth keeping, and never merged whole. Asked: is `/api/game` the server design to continue with, rather than the `/v1` one on `development/world-improvements`? Recommended: yes. It has the tests,
   the economy and the safe payments.
3. **Yes.** C1 is independently verified and integrated before the gameplay work; isolated tools and tests may be prepared meanwhile. Asked: should C1 reach `integration/dec22` before stage 2 starts? Recommended: yes.
