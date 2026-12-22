# INT-02 plan: one wallet, held by the server (22 December 2026)

**Status: the server side is built and tested, and is on `integration/dec22` for Crusher's review. It is not merged, not deployed, and no
player uses it.**
For Sulex (owner, frontend) and Crusher (backend). Sections 1 to 14 are the plan as written at commit `dce7527`, kept for the
reasons behind it. This first part says what was decided and what was built; **where they differ, this part is right.**

## A. The owner's decisions, 22 December 2026

| # | Decision | How it is built |
|---|---|---|
| **D1** Existing balances | Keep legitimate balances. Check where the money came from. Flag what is suspicious. Never silently erase or reset. Starting money is for genuinely new players only | `tools/reconcile/post-opening-balances.mjs`. A balance whose history adds up is kept in full, with cars, homes, clothes and items. A doubtful one is **left as it is and listed for the owner**, with reasons |
| **D2** Guests | One verified conversion, at most ₦15,000, protected against repeats, reinstalls and account farming | `guest.convert`. The request carries no amount; the server works it out from the save's history |
| **D3** Unlimited earnings | Removed. Every payment is a real, checked, completed activity, with adjustable cooldowns and limits | Missions with steps, places and times. A song is promoted once. Royalties have a daily limit. The federal allocation pays nobody |
| **D4** Parcels | Five paid a game day, each a separate job collected, delivered and completed | Counted together with the run for two, on the database's clock |
| **D5** Sending money | Confirmed, eligible friends only, ₦50,000 in any 24 hours | `transfer.prepare`, then `transfer.confirm`; both wallets change together; a receipt each |
| **D6** Music checkout | False verification off at once. Real-money payments stay off | Changed (section D), here and in the main development folder |
| **D7** Salaries | Later. **Stays on the master roadmap** | Listed as off, with this reason |
| **D8** Vehicle rentals | Later. **Stays on the master roadmap** | Listed as off, with this reason |

## B. The 13 device money functions

| Device function | On the server |
|---|---|
| `startOrigin` | `origin.choose` |
| `deliverParcel` | `job.accept`, `job.collect`, `job.deliver`; `activity.deliver` for two |
| `checkout`, `servicePurchase` | `shop.checkout` |
| `payForService` | `service.buy`, `tip.give`, `music.record`, `music.promote` |
| `creditEarnings` | `mission.step`, `music.claim`. **Off:** the federal allocation |
| `chargeOnce` | `home.rent`, `home.buy`, `home.pay`, `property.buy`, `vehicle.buy`. **Off:** taxi fares |
| `refundOnce` | `taxi.cancel`. **Off** with the taxi |
| `testTopUp` | **Off.** Development builds of the device game only |
| `buyOutfit` | `outfit.buy` |
| `tipCash` | `tip.give` |
| `placeRestaurantOrder` | `restaurant.order` |
| `sendMoney` | `transfer.prepare`, `transfer.confirm`. **Off:** sending to a typed name |

A test fails if the game gains a money function, or a file that uses one, that is not in this list
(`apps/server/game/coverage.mjs`).

## C. Values

**Confirmed by the owner, 23 December 2026:** guest cap ₦15,000, once; five paid parcels a game day; ₦50,000 to friends in any 24 hours;
Hustler starts with ₦15,000 and 150 clout. The other origins keep their approved values: Graduate ₦25,000 and 60 clout, Family Provider
₦20,000 and 120, Returning Citizen ₦60,000 and 40, Connected Citizen ₦100,000, 100 clout and 15 street heat.

**Still provisional.** Every limit, confirmed or not, can be changed without a new build:

`node tools/reconcile/set-economy-rule.mjs <rule> <value> --reason "…"`. Each change is recorded.

| Rule | Value |
|---|---|
| Story missions | 6 paid a game day, each at most once |
| Custom missions | 2 a game day |
| Bullion escort; corporate merger | 1 of each a game day |
| Wait between paid missions; between parcels | 2 minutes; 30 seconds |
| Tailor orders | 6 a game day |
| Royalties | ₦4,100 a game day |
| How long two players must be friends before sending money | 24 hours |
| Starting, guest and refunded money cannot be sent to others | On |
| Age of a guest pass before converting | 30 minutes |
| Guest conversions from one network address | 20 a day |
| Balance that is reviewed by hand | Above ₦1,000,000, or above ₦100,000 of mission pay |

The **routes** of the bullion escort (Wuse II vault to Aminu Kano Crescent) and the merger (Ajesa Street to Harmattan Towers)
are also provisional. They are in `missions.mjs`, because they are places and not numbers.

## D. What to know before approving

1. **A guest brings at most ₦15,000, whatever their origin** (confirmed by the owner). A Hustler guest loses nothing. A guest who chose a
   richer origin has less than a new player with that origin. The conversion takes the place of starting money, never adds to it, and
   afterwards no origin can be chosen again.
2. **A careful cheat is still possible in old saves.** Saves come from the player's device. A false balance with a false but
   believable history passes the check. The guest cap limits the damage. For existing players, large balances go to the owner.
3. **Unclaimed music royalties count as money.** A guest's stay behind. An old save whose royalties are more than its studio and promotion
   payments explain waits for review (`unexplained_royalties`).
4. **Position comes from the client,** held to a car's speed. The server cannot see whether the player is driving, has a
   convoy, or performed on stage.
5. **Rent help can use starting money.** It cannot be taken out as cash, and is at most one week's rent at a time.
6. **Shops do not check where the player is** yet.
7. **Many phones share one network address** on mobile networks, and behind a proxy the server sees only the proxy's address.
   The limit of 20 guest conversions a day must be looked at with the real hosting.

**The music change:** `gameplay/naijaBeatsCore.ts`, `gameplay/naijaBeats.ts`, `ui/phone/NaijaBeatsApp.tsx` and their two tests.
Nothing can be marked as paid. The Paystack window is gone, also when a key is set. The upload form stays, with "Paid song
uploads are closed for now. No payment was taken."

## E. Standing (clout, street heat, approval)

The server now keeps its own clout, heat and approval, changed only by its own actions. The device also changes them for
things that cost nothing, such as posts and crimes, and those have no server action. So the two differ. On the server they
decide only what a player may *buy* (the licence, dates). Moving the free actions over is later work.

## F. Differences from the plan below

| Plan | Built |
|---|---|
| New accounts start as `server` | **Everyone** is `device`, new and old. Nothing can set `server`; a test checks this |
| Prices in `packages/shared/src/economyCatalogue.ts` | `apps/server/game/priceList.mjs`, compared with the game's own prices by a test, and sent to the client by `GET /api/game/economy`. The client's files were not touched |
| `mission.complete` | The last `mission.step` pays |
| Opening balance as a difference from starting money | The wallet is set to the balance found; each car and property is a charge matched by the opening entry, so every deed has its payment |

## G. Going back

- **The game today is unaffected:** it runs on SQLite and the device wallet. Migration 018 only adds, so it can stay.
- **After a future switch:** `tools/reconcile/restore-device-economy.mjs` writes the server's balance and goods into the save and
  keeps the save as it was. It has a dry run.
- **Before any switch:** back up, rehearse on a copy of the real data, and settle every balance waiting for review.

---

# The plan as written

## 1. In short

- The game today has two economies. The one players use lives on the device, in `gameplay/demoEconomy.ts`. The server's
  is built and tested, but no screen uses it.
- 13 device functions change the balance, and loading a save sets it. The server already covers starting money, the
  parcel wage, rent, homes, properties, cars and (switched off) taxis. The rest need server work, a decision or removal.
- The server wallet is switched on **per account, all at once**, and only when every money feature that account can reach
  is on the server or switched off. Never half and half: two balances would disagree within minutes.
- Eight decisions are needed first (section 3). Three need attention before anything else:
  - **a fake real-money checkout**;
  - **unlimited free money** in five places;
  - **what "existing balances preserved" means**, because it changes an earlier decision.

## 2. Every place money moves

**Server** column: *Ready* = the action exists and is tested. *Part* = exists but does less than the game. *New* = to build.

### Spending

| Feature | Amount | Device code | Server | What is needed |
|---|---|---|---|---|
| Shop basket, Mama Chidi's | 1–10 of each item | `checkout`; `ShopPanels.tsx` | Part (`needs.eat`: one portion, eaten at once) | **new** `shop.checkout`: several lines, goods into the Bag |
| Estate and Wuse II shops, clinics | One item at a time | `servicePurchase`; `services.ts` | New | Same action, with each shop's own stock list |
| Medicines | ₦300–4,500 | Same | New | Add to the server's price list |
| Iya Bisi's Kitchen, takeaway and dine-in | Up to 20 portions | `placeRestaurantOrder`; `RestaurantPanels.tsx` | New | **new** `restaurant.order`, `restaurant.eat`, `restaurant.pack` |
| Clothes, Wuse Threads | Per garment | `buyOutfit`; `WardrobeScreen.tsx` | New | **new** `outfit.buy`, owned once |
| Tip to a street vendor or the DJ | ₦1,000 | `tipCash`; `cashTip.ts`, `landmarkActions.ts` | New | **new** `tip.give`: named recipients, fixed amounts |
| VIP table | ₦5,000 | `landmarkActionsCore.ts` | New | **new** `service.buy` from a fixed list |
| Sponsored post | ₦500 | `GistApp.tsx` | New | `service.buy` |
| Firearm licence, weapons | ₦5,000; ₦8,500–28,000 | `armoryCore.ts` | New | `service.buy`, giving the item; licence rule checked |
| Crew recruit | ₦2,000 | `missionsCore.ts` | New | `service.buy`, giving the crew member |
| Campaign rally | ₦3,000 | `governmentCore.ts` | New | `service.buy` |
| Date with a companion | ₦3,000–6,500 | `romanceCore.ts` | New | `service.buy`; adults only, not in family-safe mode |
| Wedding | ₦15,000 | `romanceCore.ts` | New | `service.buy`, once |
| Ransom; street "ground tax" | ₦10,000 (₦5,000 with a child); ₦2,000 | `underworldCore.ts` | New | `service.buy`; the server decides the amount |
| Music studio; song promotion | ₦2,500; ₦1,000 | `naijaBeatsCore.ts` | New | `service.buy`, with the song kept on the server |
| Weekly rent; first week | ₦3,000; ₦12,000 | `housingTick`, `takeHome`, `payRent` | Ready | Connect |
| Home purchase | ₦250,000; ₦750,000 | `takeHome` | Ready | Connect |
| Property purchase | ₦300,000–1,000,000 | `propertyOwnership.ts` | Ready | Connect |
| Vehicle purchase | From the server's list | `dealership.ts` | Ready | Connect. **Fix:** a development server offers cars this build cannot show |
| Taxi fare | Fare rule, minimum ₦600 | `localTransport.ts`, `taxiTrip.ts` | Ready, charging **off** | Section 8 |
| Tailor: opening, fabric, wages | ₦20,000; ₦1,200 a yard; ₦800 an order | None | Ready | New screen |
| **Vehicle rental** | None | **Does not exist** | **Does not exist** | Decision D8 |

### Receiving

| Feature | Amount | Device code | Server | What is needed |
|---|---|---|---|---|
| Starting money | ₦15,000–100,000 by origin | `startOrigin` | Ready (`origin.choose`) | Connect |
| Parcel wage | ₦3,500 | `deliverParcel` | Ready | Connect. **Differs:** the device allows the job once, the server allows it again and again (D4) |
| Parcel run for two | ₦3,500 each | None | Ready | New screen |
| Tailor orders | ₦7,000–14,000, less wages | None | Ready | New screen |
| Story missions | ₦15,000–22,000 | `missionsCore.ts` | New | **new** `mission.*`, section 5.4 |
| Custom missions | ₦12,000–15,000 | `missionsCore.ts` | New | Same. **Repeatable without limit today** |
| Corporate merger | ₦12,000 | `landmarkActionsCore.ts` | New | **One tap, no limit today** (D3) |
| Bullion escort | ₦18,000 | `landmarkActionsCore.ts` | New | **One tap, no limit today** (D3) |
| Federal allocation | ₦15,000 | `governmentCore.ts` | New | **A new claim key each time, so no limit today** (D3) |
| Music royalties | Saved per song | `naijaBeatsCore.ts` | New | **Promotion costs ₦1,000 and pays ₦3,500, no limit** (D3) |
| Regular salary | None | None | Table only (`player_employment`) | D7 |
| Test top-up | ₦100,000 | `testTopUp` | Never | Development builds only; must stay so |

### Moving money and giving it back

| Feature | Device code | Server | What is needed |
|---|---|---|---|
| Rent help from a friend | None | Part: goes to the owner's wallet, who can spend it | Section 6 |
| Send money | `sendMoney`; `WalletApp.tsx` | New | **The money goes to a typed name and vanishes.** D5 |
| Taxi refund | `refundOnce` | Ready | With the taxi |
| Refund of any other purchase | None | None | Not needed: payment and goods are saved together, or not at all |
| Selling a car, home or property | None | None | Not planned |

### The save itself

The device sends its whole economy, balance included, every 10 seconds. The balance in a save is whatever the device
says, so any player who edits it can have any amount. This is why the server never reads money from a save during play.

## 3. Decisions needed before work starts

| # | Question | Recommendation |
|---|---|---|
| **D1** | **Existing balances.** On 22 December you chose "imported accounts start with the standard allowance". INT-02 says "existing balances preserved". These conflict. | Preserve them: one "Opening balance" entry per account at the switch, from the save the server already holds, with cars, homes, properties, clothes and items. Odd balances are listed for you, not changed silently |
| **D2** | **Guest and offline players who sign up after the switch.** Their balance exists only on their device, so the server cannot check it. | Keep their progress and items. Bring the money once per account, up to a limit you set. No limit would let anyone sign up with any balance |
| **D3** | **Five unlimited earners:** merger, bullion escort, allocation, song promotion, custom missions. | Make each a real task or limit it to once per game day. Until then they stay off for server-wallet accounts |
| **D4** | **Parcel job:** once, or repeatable? The "Trusted courier" achievement needs 10. | Repeatable, with a limit per game day |
| **D5** | **Send money.** | Send only to a real friend's account, adults and same age group rules as today, with a daily limit. Remove the typed-name version |
| **D6** | **Real-money music upload** (section 4). | Switch it off now, in every build |
| **D7** | **Regular salary:** which job, how much, how often? | Leave out of INT-02. The parcel, shared run and tailor already pay |
| **D8** | **Vehicle rentals.** Nothing exists to migrate. You said rentals only when asked (K15). | Keep out of the switch. Rules for later are in section 5.6 |

## 4. Fix first: the music app's real-money checkout

`ui/phone/NaijaBeatsApp.tsx` offers a "Paystack Checkout" for ₦10,000 or ₦25,000 of **real** money. When no Paystack key
is set, tapping **Complete Verified Payment** creates a random reference, says "Payment Verified" and publishes the song.
**No payment takes place.** When a key is set, the app trusts the browser's word that it was paid.

Nobody loses money through the first path, but it presents a payment that never happened, against the project rules on
fake functionality. With a real key, a player could publish without paying. It must be off until a server checks each
payment with Paystack directly. That is a separate, real-money project and is not part of the game wallet.

This is Sulex's file; no change was made.

## 5. Design

### 5.1 One rule for every action

The server's action framework already gives most of what is required. INT-02 extends it instead of adding a second one.

| Requirement | How |
|---|---|
| No duplicate charges or rewards | One request key per intent, stored with its answer; a fixed ledger id wherever a thing can happen only once |
| No lost transactions | Payment, goods, receipt and stored answer are saved together or not at all |
| Atomic payments and refunds | The same transaction |
| Server-validated prices and rewards | The client sends *what*, never *how much* |
| Account isolation | The account comes from the sign-in token, never from the request |
| Stale balances | `expectedWalletRevision`; the client keeps only the newest revision |
| Complete history | Every change is one ledger entry; **new** `GET /api/game/wallet/history` and `GET /api/game/receipts/<id>` |
| Two players at once | Both players locked first (INT-01) |

**What the player gets must be saved on the server too.** If the server took the money for a weapon but the weapon lived
only in the device's save, a crash in between would take the money and lose the weapon. So every purchase records its
result on the server in the same transaction, using the existing `player_items` and `player_ownership` tables.

Clout and street heat decide some prices and permissions. They move to the server with the features that depend on them.

### 5.2 Request keys that survive a restart (client)

**New** `gameplay/actionOutbox.ts`, used by `gameActions.ts`:

1. Before sending, save `{key, kind, params, accountId, createdAt}` in the device's storage.
2. Send. On 200 or 422, record the answer and remove the entry.
3. On a lost connection, timeout or 500, **keep the entry and its key**. Show "Checking your payment…", never "failed".
4. On start, reconnect or return to the app, ask `GET /api/game/actions/<key>` for each entry. If stored, use that answer.
   If `unknown`, send again with the same key when it is recent; drop it, uncharged, when it is older than 15 minutes.
5. One money action at a time per account. Entries of one account are never sent for another.
6. If storage is blocked, money actions are refused with a clear message.

Keys use `crypto.randomUUID()`, not the clock and `Math.random`. The server keeps stored answers for at least 90 days.

### 5.3 One price list

**New** `packages/shared/src/economyCatalogue.ts` holds every price, wage and stock list, read by both the client and the
server. Today the numbers are typed twice and a test compares them. All values stay as they are now.

### 5.4 Missions and other rewards

`mission.start`, `mission.step`, `mission.complete`:

- The server holds the steps. Each step is accepted only in order, near its place (from the position the server holds,
  `POST /api/game/position`) and not faster than it could be done.
- One reward per run, with a fixed ledger id. The amount comes from the server's list by mission or custom type.
- Limits per game day from D3. The game day comes from the server's clock.

The position is still reported by the client. The server's speed limit makes cheating slow, not impossible. That is
acceptable for fictional money; it would not be for real money.

### 5.5 Offline play

Offline and guest play keep the device wallet, clearly labelled, with its own save. The two never mix or merge except
once, at sign-up, under D2. A signed-in player with no connection can keep walking and driving, but cannot spend.

### 5.6 Vehicle rentals (only if D8 says yes)

`rental.quote`, `rental.start`, `rental.return`: fare and deposit taken together at the start; deposit back once on
return; a rental left open ends itself at its time limit, so a crash cannot trap the deposit; one rental at a time; only
cars whose rights are cleared; the W201 rules for ride-hailing are unaffected.

## 6. Rent help paid straight to the rent

**Now:** a friend's help lands in the owner's wallet and can be spent on anything.

**New behaviour of `home.help_rent`:**

1. The guest's wallet is charged. The money goes to a **rent contribution** for that home and that week, never to the
   owner's wallet.
2. It counts against the overdue week if there is one, otherwise the next week due.
3. When the rent falls due, the owner pays only what is left. If friends have covered it all, the owner pays nothing.
4. If the rent is overdue and the help completes it, it is paid at once and the warning ends.
5. Help can never exceed what is left (already built).
6. If the owner leaves, buys the home or is moved out before the money is used, each guest gets their part back, once.

**Records.** `home_rent_contributions` (who, which home and week, amount, `held`, `used` or `refunded`) and
`home_rent_payments` (one row per home and week: total, from friends, from the owner). The second table is what stops a
week being paid twice; today that relies on an owner's ledger entry, which will not exist when friends pay it all.

**Refunds and locks.** Moving out must not lock every guest: that would bring back the deadlock INT-01 removed. The refund
is written as a **pending credit**, and the guest's wallet takes it, once, at the guest's next request.

**Always true:** money charged to guests = used + refunded + still held.

**On screen:** "₦1,000 paid towards Ada's rent. ₦2,000 left." The owner sees who helped and what they still owe.

## 7. Database changes

One new migration, `018_unified_economy.sql`. It only adds; 013–017 are not edited.

| Addition | For |
|---|---|
| `accounts.economy_mode`: `device` or `server` | The switch, per account. New accounts start as `server`; imported ones as `device` until their opening balance is posted |
| `wallet_openings` | One row per account: balance found, amount posted, flags, who approved |
| `home_rent_contributions`, `home_rent_payments` | Section 6 |
| `wallet_pending_credits` | Refunds taken at the player's next request |
| `player_home_items` | Storage per home (`player_items` has only one "home") |
| `restaurant_orders` | Dine-in meals in progress |
| `mission_runs`, `player_tracks`, `player_standing` | Missions; songs and royalties; clout, heat and career |
| Index on `wallet_transactions(account_id, created_at, id)` | Paged history |

**Opening balances** (after D1), in `tools/reconcile/post-opening-balances.mjs`:

1. Works on a stopped server, first as a dry run that changes nothing.
2. For each account it reads the balance in the save the server holds, and checks it against that save's own history.
3. It posts one entry, `tx_opening_<account>`, for the difference from the starter allowance, and brings over cars,
   homes, properties, clothes and items. Running it twice changes nothing.
4. It lists, without changing them, balances that do not match their history, contain test top-ups, or are above a limit
   you choose. Those wait for your answer.
5. It prints totals only: no names or personal details.

No sample players or sample transactions are created anywhere outside disposable test databases.

## 8. Online taxi charging stays off

Separate from the wallet switch. Every step needs evidence, on a phone as well as a computer:

1. **Boarding:** the player gets in at the rear door and is seated before the car moves.
2. **Movement:** the server's car follows the road with its visible driver, without passing through anything.
3. **Arrival:** the player gets out on the pavement at the right place.
4. **Money:** charged once at boarding; refunded in full, once, if the ride cannot finish, including after a restart.
5. The owner approves turning it on.

Until then, a server-wallet account sees "Taxis are not available online yet". It cannot use the device taxi, because that
would spend from a second balance. **This is a real loss for those players**, so it is a reason to finish the taxi checks
before the switch, or to accept the gap knowingly.

## 9. Order of work

| Stage | Work | Who | Needs |
|---|---|---|---|
| **0** | Decisions D1–D8. Music checkout off | Owner; Sulex | – |
| **1** | Migration 018, shared price list, `economy_mode`, history and receipt routes | Crusher | INT-01 pushed |
| **2** | Rent contributions (section 6) | Crusher | 1 |
| **3** | Shops, restaurant, Bag and home storage, medicines | Crusher | 1 |
| **4** | Clothes, tips, `service.buy`, clout and heat | Crusher | 1, D5 |
| **5** | Missions, music royalties, limits | Crusher | 4, D3, D4 |
| **6** | Outbox and transport, with the double-charge fix | Sulex | INT-01; can run beside 1–5 |
| **7** | Connect screens, one feature at a time, on a development server only | Sulex | 6 and the matching stage |
| **8** | Opening-balance tool, then a rehearsal on a **copy** of the real data | Crusher | 1–5, D1, D2 |
| **9** | Full check: every row of section 2 is on the server or switched off | Both | 7, 8 |
| **10** | Switch on for test accounts, then ask the owner about real players | Owner | 9; separate approval |

Stages 2, 3 and 4 do not depend on each other. After stage 9 comes a stop: **no switch without your approval.**

## 10. Files affected

**Server (Crusher):** `apps/server/game/actions.mjs`, `wallet.mjs`, `ownership.mjs`, `social.mjs`, `locks.mjs`,
`catalogue.mjs`, `ownershipCatalogue.mjs`, `apps/server/accountsPostgres.mjs`; new `shop.mjs`, `restaurant.mjs`,
`services.mjs`, `missions.mjs`, `music.mjs`, `standing.mjs`, `rent.mjs`; new `tools/reconcile/migrations/018_…sql`.

**Shared:** new `packages/shared/src/economyCatalogue.ts`; `needs.ts` and `origins.ts` unchanged.

**Client (Sulex):**

| File | Change |
|---|---|
| `gameplay/actionOutbox.ts` (new), `gameplay/gameActions.ts` | Section 5.2 |
| `gameplay/demoEconomy.ts` | Stays for offline play. In server mode every money function refuses, so a missed screen fails visibly instead of spending from the wrong wallet |
| `ui/ShopPanels.tsx`, `ui/RestaurantPanels.tsx`, `gameplay/services.ts`, `ui/ServicePanel.tsx`, `ui/phone/BagApp.tsx` | Shops, food, Bag |
| `wardrobe/WardrobeScreen.tsx` | Clothes |
| `ui/phone/HomeApp.tsx`, `ui/HousingNotices.tsx`, `ui/HomePanels.tsx` | Rent, contributions, storage |
| `ui/phone/DealershipApp.tsx`, `gameplay/dealership.ts`, `ui/phone/EstateApp.tsx`, `gameplay/propertyOwnership.ts` | Purchases |
| `ui/phone/WalletApp.tsx` | Server balance, full history, receipts, sending to friends |
| `gameplay/interactions.ts`, `ui/phone/JobsApp.tsx`, `gameplay/missions.ts`, `gameplay/missionsCore.ts` | Jobs and missions |
| `gameplay/cashTip.ts`, `gameplay/landmarkActions.ts`, `gameplay/armory.ts`, `gameplay/government.ts`, `gameplay/romance.ts`, `gameplay/underworld.ts`, `ui/phone/GistApp.tsx` | Tips and services |
| `gameplay/naijaBeats.ts`, `ui/phone/NaijaBeatsApp.tsx` | Royalties; checkout off |
| `screens/CharacterCreationScreen.tsx` | `origin.choose` |
| `GameLauncher.tsx`, `gameplay/saveGame.ts`, `gameplay/saveStorage.ts` | Save version 2 without the wallet; `stale_save` |

## 11. Instructions for Sulex

1. Switch the music checkout off (section 4). This does not wait for anything else.
2. Build the outbox first. No money screen is connected before it works.
3. A money screen has four states: ready, checking, refused (nothing charged), done (with its receipt). Never show success
   before the server's answer, and never "failed" while the answer is unknown.
4. Take the balance only from the server's `wallet`, and only if its `revision` is higher than the one shown.
5. Do not calculate a new balance on the device. Prices on screen come from the shared list; the server's price wins.
6. Offline and guest players keep today's behaviour exactly.
7. Rent help says "paid towards the rent" only after section 6 is live.

## 12. Acceptance tests

Money tests run on disposable PostgreSQL 16 databases, through two servers.

| Must hold | Test |
|---|---|
| No duplicate charge or reward | Every money action sent 5 times at once with one key, 100 rounds: one entry |
| No lost transaction | Connection cut before sending, before the answer and after it: money and goods agree each time |
| Restart recovery | Close the app during a payment, reopen: the outbox settles it, charged once at most |
| Atomic | Force a failure at each write of each action: nothing is kept |
| Server prices | A request with its own price or reward is refused or ignored |
| Isolation | Another player's order, share, run or receipt cannot be read or used |
| Stale balance | Two devices spend at once: never below zero, both end on the same balance |
| Rent help | Contributions = used + refunded + held, after 100 mixed rounds of help, due days, leaving and eviction; no deadlocks |
| Opening balances | On a copy: every account's total equals its save, a second run changes nothing |
| Coverage | A static test fails if any client file changes the balance outside `demoEconomy.ts`, or a money feature has neither a server action nor an "off in server mode" entry |
| Limits | The five earners pay no more than their daily limit, also after a restart and on two devices |
| The game still plays | Full server suite, geographic suite, mobile suite and production build; the first day by hand on phone and desktop, in both modes |

Each server test is also checked by breaking the code on purpose, as in INT-01.

## 13. Going back

| When | How |
|---|---|
| Stages 1–9 | The live game stays on the device wallet and SQLite. Leave the switch off. Migration 018 only adds, so it can stay |
| A connected screen misbehaves in testing | Turn that feature off for server-wallet accounts; other features are unaffected |
| After an account is switched | **It cannot simply go back:** the device's old balance is out of date. A tool writes the server's balance and goods into the save, then sets the account back to `device`. This tool is built and rehearsed in stage 8, before any switch |
| A wrong entry | A correcting entry, never an edit or a deletion. The ledger stays complete |
| A failed import | Restore the backup taken with the server stopped. SQLite is untouched, so the old server can start again |

Stop and go back if any wallet differs from its ledger, any payment is taken twice, or a payment cannot be explained.

## 14. Other risks

- **Continue can put a player in the wrong place** (roadmap verification, C1). Missions that check position depend on this
  being fixed.
- **No game-server packaging.** The Docker image serves only the client.
- **Working code in several places.** Client files are being edited in the main folder by other sessions, so stage 7 starts
  from the latest version of each, not from this branch.
