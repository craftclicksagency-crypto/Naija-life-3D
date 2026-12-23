# Server API contract for the frontend (INT-01 and INT-02, 22 December 2026)

For Sulex: every server route that exists, what to send, what comes back, and which client files need connecting.
Everything marked **INT-02** needs migration 018 and is on `integration/dec22` for Crusher's review. If a route or action is not in this document,
it does not exist; section 13 lists the ones people are most likely to expect.

**Status today**

| Label | Meaning |
|---|---|
| **LIVE** | The game uses it now, on the SQLite store |
| **READY** | Built and tested on PostgreSQL. No screen calls it, and it answers 404 while the server runs on SQLite |
| **MISSING** | Not on the server |

Only accounts and saves are LIVE. Every `/api/game/*` route is READY. `GET /api/game/economy` lists every money feature and
whether the server runs it or it is switched off.

## 1. Rules for every request

- **Address.** The same base as `accountClient.ts` (`VITE_ACCOUNT_API_URL`, or the page's own origin). JSON both ways.
- **Sign-in.** Send `Authorization: Bearer <token>` on everything except `signup`, `signin` and `guest-pass`. The token comes from
  those two and lasts 7 days. A 401 means it has ended: ask the player to sign in.
- **Offline play has no token.** `isOffline(session)` players keep using the device economy; never call the server for them.
- **Other origins** (the Android app) must be listed in the server's `NAIJA_ACCOUNT_ORIGINS`, or they get 403.
- **Whole naira only.** Never send a price, a wage, a balance or an account id: the server knows them.

### Error answers

| Status | Body | Do |
|---|---|---|
| 400 | `{message}` | A client bug. Do not retry |
| 401 | `{message}` | Sign in again |
| 403 | `{message}` | This origin is not allowed |
| 404 | `{message}`, or `{status:"unknown"}` for an outcome lookup | See section 2 |
| 409 | `{code, message, ...}` | `stale_save`, `request_key_reused`, `stale_revision`, `movement_rejected`, `ride_active`, `seated`. A taken username has only `message` |
| 413 | `{message}` | Too large: 1 MB for a save, 8 KB for an action |
| 422 | The action envelope with `status:"rejected"` | A normal refusal. Show `message`; nothing was charged |
| 429 | `{message}` | More than 25 sign-in attempts a minute, or 60 guest passes an hour, from one address |
| 500 | `{message}` | Nothing was kept. Retry with the **same** request key |

## 2. Actions: the one way anything changes

`POST /api/game/actions`

```json
{ "requestKey": "shop_mfx1k2_a8d3kq", "kind": "needs.eat", "params": { "itemId": "jollof_pack" }, "expectedWalletRevision": 2 }
```

200:

```json
{ "actionId": "act_…", "requestKey": "shop_mfx1k2_a8d3kq", "kind": "needs.eat", "status": "succeeded",
  "result": { "itemId": "jollof_pack", "price": 2000, "receiptId": "rcpt_…", "needs": { "hunger": 100, "energy": 80 } },
  "wallet": { "balance": 23000, "revision": 3 } }
```

422:

```json
{ "actionId": "act_…", "requestKey": "…", "kind": "home.help_rent", "status": "rejected",
  "reason": "rent_overpaid", "message": "Only ₦2000 of this rent is left to pay.",
  "details": { "remaining": 2000, "weeklyRent": 3000, "dueDay": 8 }, "wallet": { "balance": 22000, "revision": 4 } }
```

**Request keys (idempotency). Required on every action.**

1. Make one key per player intent: 8 to 80 characters, only letters, digits, `-` and `_`. **No dots**, so an action kind
   such as `needs.eat` cannot be used as the prefix.
2. Send the same key on every retry. The server runs it once and answers the rest with the stored result plus
   `"replayed": true`.
3. No answer came back? While the player is still there, send it again **with the same key**. After a restart, or when it is
   old, use the cancel route below. `GET /api/game/actions/<requestKey>` only looks: 404 `unknown` means it has not
   happened *yet*, and a slow original can still arrive.
4. A 422 is final for its key. The player's next try needs a new key.
5. `expectedWalletRevision` is optional. If the money changed since the screen was drawn, the answer is 409
   `stale_revision` with the current `wallet`, and nothing is stored.
6. Keep the wallet with the highest `revision`. A replay carries the wallet as it was then.

**Cancelling a request nobody is waiting for (INT-03).** `POST /api/game/actions/cancel` with the same `requestKey`,
`kind` and `params`. If the action ran, the answer is its stored envelope, unchanged: a payment that went through is not
undone. If it did not, the answer is 422 with reason `cancelled`, kept under the key, so the original can never run later.

**Use the outbox, do not write this again.** `gameplay/actionOutbox.ts` does all of the above: it saves the request on the
device before sending, keeps the key, asks again, cancels after a restart and takes the newest balance. A screen uses
`useServerAction(outbox, kind)` from `gameplay/serverPayments.ts` and `ActionStatusLine`. The states are `pending`,
`uncertain`, `rejected` and `done`. Never show `uncertain` as failed. No screen is connected yet.

`GET`, `clock` and `position` need no key: repeating them is harmless.

## 3. Accounts and authentication — LIVE

| Request | Body | Answer |
|---|---|---|
| `POST /api/accounts/signup` | `{username, password, fullName, age, location, state}` | 201 `{token, account, save: null}` |
| `POST /api/accounts/signin` | `{username, password}` | 200 `{token, account, save}` |
| `GET /api/accounts/me` | – | 200 `{account, save}` |
| `PATCH /api/accounts/me` | `{fullName, location, state}` | 200 `{account}` |
| `POST /api/accounts/signout` | – | 200 `{ok: true}` |

- `account` is `{id, username, fullName, age, location, state}`. `age` can be `null` on an imported account.
- Username: 3 to 24 letters, digits or `_`. Password: 12 to 128 characters. Age: 1 to 120.
- Errors: 409 name taken, 401 wrong name or password, 429 too many tries.
- **Guest and offline play are on the device.** A guest who signs up keeps their progress because the client
  uploads it as the first save. Their money comes over once, with `guest.convert` (section 5).
- **Not idempotent:** a repeated `signup` gets 409. If the first answer was lost, sign in instead.
- **Client files:** `accounts/accountClient.ts`, `screens/AccountScreen.tsx`, `screens/WelcomeScreen.tsx`,
  `GameLauncher.tsx`. Connected; the PostgreSQL store gives the same answers.

## 4. Save and Continue — LIVE

| Request | Body | Answer |
|---|---|---|
| `PUT /api/accounts/save` | The whole save, with `version`, `savedAt` (ms), `location`, `player`, `economy` | 200 `{ok: true}` |
| `GET /api/accounts/me` | – | `save`: the newest save, or `null` |

- **Idempotent by `savedAt`.** The same save again is accepted. An older one gets 409
  `{code: "stale_save", message, serverSavedAt}`; load the newer one from `me`.
- **Version 1** is what the client sends now. Both stores accept it. PostgreSQL never applies its wallet, needs or jobs.
- **Version 2** is accepted by PostgreSQL only. It must not contain `economy.wallet` or `economy.transactions` (400).
- **To do:**
  - `GameLauncher.tsx` only logs a failed save. Handle `stale_save` by offering the newer save.
  - `gameplay/saveStorage.ts` and `gameplay/saveGame.ts`: move to version 2 when the wallet comes from the server.

## 5. Wallet and purchases — READY

`GET /api/game/state`

```json
{ "saveVersion": 2, "economyMode": "device",
  "wallet": { "balance": 23000, "revision": 3,
    "entries": [ { "id": "tx_…", "amount": -2000, "description": "Jollof rice pack", "at": "2026-12-22T19:36:23.734Z" } ] },
  "origin": "graduate",
  "needs": { "energy": 80, "hunger": 100, "hygiene": 80, "comfort": 72, "health": 90, "social": 60, "stress": 20, "motivation": 70 },
  "standing": { "clout": 30, "heat": 0, "approval": 0 },
  "job": null }
```

`economyMode` is `device` for **every** account. While it is `device`, keep showing and spending the device wallet: nothing
sets it to `server` until the owner approves the switch. `standing` is INT-02.

`entries` holds the latest 20. `job` is `{attemptId, jobId, state}` or `null`.

| Action | Params | Result | Refusals |
|---|---|---|---|
| `origin.choose` | `{originId}`: `hustler`, `graduate`, `family_provider`, `returning_citizen`, `connected_citizen` | `{originId, startingMoney}` | `origin_already_chosen`, `origin_after_activity`, `origin_not_available` |

- Any action that costs money can be refused with `insufficient_funds`, `details: {balance, needed}`.
- Receipts are written by the server and named by `receiptId`.
- Never send a price, amount or reward. `shop.checkout`, `restaurant.order`, `outfit.buy` and `service.buy` answer 400 if you do.
- **Client files:** `gameplay/gameActions.ts` (the transport), `ui/ActionStatus.tsx`, `ui/phone/WalletApp.tsx`,
  `gameplay/demoEconomy.ts` (`startOrigin`).

### Reading money and belongings (INT-02)

| Request | Answer |
|---|---|
| `GET /api/game/economy` | `{features, rules, items, shops, restaurantMenu, garments, homeCapacity, services, weapons, tip, music}`: every price, limit and stock list. Draw screens from this, not from numbers typed in the client |
| `GET /api/game/wallet/history?limit=30&before=<next>` | `{entries: [{id, amount, description, at, receiptId}], next}`, newest first. `limit` is 1 to 100. `next` is `null` on the last page |
| `GET /api/game/receipts/<receiptId>` | `{receiptId, transactionId, amount, at, receipt}`. Another player's receipt is 404 |
| `GET /api/game/belongings` | `{bag, wardrobe, homes, meal, standing, entitlements, songs}`: `bag` is `{itemId: quantity}`, `homes` is `{homeId: {itemId: quantity}}` |
| `GET /api/game/missions` | `{active, offered, custom, places}` |

### Shops, Bag, restaurant and clothes (INT-02)

| Action | Params | Result | Refusals |
|---|---|---|---|
| `shop.checkout` | `{shopId, lines: {itemId: quantity}}`, 1 to 10 of each | `{shopId, lines, total, receiptId}`; the goods go into the Bag | `unknown_shop`, `not_sold_here` |
| `item.use` | `{itemId}` | `{itemId, left, needs}` | `not_enough_items`, `unknown_item` |
| `home.store` | `{homeId, itemId, quantity}`, up to 20 | `{homeId, itemId, stored, carried}` | `storage_full` (`details.room`), `not_your_home`, `not_enough_items`, `unknown_item` |
| `home.take` | The same | `{homeId, itemId, stored}` | The same, but for `storage_full` |
| `restaurant.order` | `{fulfilment: "takeaway" or "dine_in", lines}`, up to 20 portions | `{fulfilment, lines, total, receiptId}`, and for dine-in `{tableId, orderId}` | `meal_in_progress`, `not_sold_here` |
| `restaurant.eat` | `{itemId}` | `{orderId, itemId, left, finished, needs}` | `no_meal`, `not_enough_items` |
| `restaurant.pack` | – | `{orderId, packed}` | `no_meal` |
| `outfit.buy` | `{outfitId}` | `{outfitId, price, receiptId, standing}` | `already_owned`, `not_for_sale` |

- `lines` in a result is a list: `{itemId, name, quantity, unitPrice, lineTotal}`.
- The server does not check that the player is standing in the shop. Keep the client's own check.

### Tips, services, family and music (INT-02)

| Action | Params | Result | Refusals |
|---|---|---|---|
| `tip.give` | `{recipientId}`: `street_vendor`, `w2-nightclub-dj` | `{recipientId, amount, receiptId, standing}` | `unknown_recipient` |
| `service.buy` | `{serviceId, …}`, below | `{serviceId, price, receiptId, standing}`, plus `entitlementId` when something is kept | `unknown_service`, and below |
| `family.add` | `{name}` | `{entitlementId, name, standing}` | `not_married`, `family_full` |
| `music.record` | `{title, artist, genre}` | `{trackId, title, artist, genre, price, unclaimed, receiptId, standing}` | – |
| `music.promote` | `{trackId}` | `{trackId, price, unclaimed, receiptId, standing}` | `already_promoted`, `no_such_track` |
| `music.claim` | – | `{amount, waiting, receiptId}` | `nothing_to_claim`, `daily_limit` |

| `serviceId` | Also send | Refusals |
|---|---|---|
| `vip_table`, `sponsored_post`, `campaign_rally`, `ransom`, `ground_tax` | – | – |
| `crew_recruit` | `{name, role}`: Driver, Bodyguard, Enforcer, Fixer, Campaign Manager or Lookout | – |
| `firearm_licence` | – | `already_owned`, `heat_too_high` |
| `weapon` | `{weaponId}` | `not_for_sale`, `already_owned`, `licence_needed` |
| `date` | `{companionId}` | `no_such_person`, `clout_too_low`, `adults_only`, `family_safe` |
| `wedding` | `{partnerName, familyName}` | `already_owned`, `adults_only`, `family_safe` |

A song can be promoted once. Royalties over the day's limit stay on the songs for another day.

### Sending money to a friend (INT-02)

| Action | Params | Result | Refusals |
|---|---|---|---|
| `transfer.prepare` | `{username, amount}` | `{transferId, to, amount, status, expiresInMinutes, limit, leftAfter}`. **No money has moved** | See below |
| `transfer.confirm` | `{transferId, username, amount}`, as shown to the player | `{transferId, to, amount, status: "sent", left, receiptId}` | See below, and `confirmation_mismatch`, `expired`, `already_paid`, `transfer_closed`, `no_such_transfer` |
| `transfer.cancel` | `{transferId}` | `{transferId, status}` | `transfer_closed` |

- Both steps can be refused with `not_friends`, `friendship_too_new`, `transfer_limit` (`details: {limit, left}`),
  `starting_money` (`details.sendable`), `insufficient_funds`, `no_such_player`, and the invitation refusals in section 11.
- Show the name and amount from the `prepare` answer, then ask for confirmation. Each step has its own request key.
- Starting, guest and refunded money cannot be sent. Show `details.sendable`, so the player knows what can.
- Remove the box that sends money to a typed name. It takes the money and gives it to nobody.

### A guest's money (INT-02)

1. When guest play starts, call `POST /api/game/guest-pass` with no body and no sign-in. 201 `{guestPass}`. Keep it with the
   guest save on the device.
2. After sign-up, upload the guest save (section 4), then send `guest.convert {guestPass}` before any other action.

| Action | Params | Result | Refusals |
|---|---|---|---|
| `guest.convert` | `{guestPass}` | `{amount, cap, capped, goodsBrought, originId}` | `already_converted`, `pass_used`, `unknown_pass`, `pass_too_new`, `no_save`, `after_activity`, `not_a_guest`, `too_many` |

- The amount replaces the starting money; it is not added to it. Do not send `origin.choose` afterwards: it is refused with
  `origin_already_chosen` or `origin_not_available`.
- Songs come over without their unclaimed royalties.
- The server reads the amount from the save's history, up to ₦15,000. Never send one.

### Before the server wallet is switched on

Every money feature must be in `features` as `server` with its screen connected, or as `off` with its button hidden or
explained. Off now: `federal_allocation`, `taxi`, `salaries`, `vehicle_rentals`, `real_money_music_upload`, `test_top_up`.
Two balances must never run side by side for one account.

- **Client files:** `ui/ShopPanels.tsx`, `ui/RestaurantPanels.tsx`, `ui/ServicePanel.tsx`, `gameplay/services.ts`,
  `ui/phone/BagApp.tsx`, `wardrobe/WardrobeScreen.tsx`, `gameplay/cashTip.ts`, `gameplay/landmarkActions.ts`,
  `gameplay/armory.ts`, `gameplay/government.ts`, `gameplay/romance.ts`, `gameplay/underworld.ts`,
  `ui/phone/GistApp.tsx`, `gameplay/naijaBeats.ts`, `ui/phone/NaijaBeatsApp.tsx`, `ui/phone/WalletApp.tsx`.

## 6. Hunger and energy — READY

| Action | Params | Result | Refusals |
|---|---|---|---|
| `needs.eat` | `{itemId}` | `{itemId, price, receiptId, needs}` | `insufficient_funds` |
| `needs.sleep` | `{hours}`: 1 to 10 | `{hours, needs, clock?}`; `clock` is `{minute, day, events}` | – |
| `needs.wash` | – | `{needs}` | – |

- Items: `puff_puff`, `meat_pie`, `suya_wrap`, `jollof_pack`, `water`, `zobo`, `chapman`, `bread`, `noodles`, `garri`,
  `biscuits`, `plantain_chips`, `malt`, `yoghurt`. Anything else is 400.
- Sleeping moves the player's game clock on, and any rent due is charged: read `clock.events` (section 9).
- The device shows hunger and energy with the same numbers as the server (`packages/shared/src/needs.ts`). The other six
  needs exist only on the server.
- **Client files:** `gameplay/demoEconomy.ts` (`needsNow`, `sleep`, `consumeItem`), `gameplay/homeRest.ts`,
  `ui/GameplayHUD.tsx`, `ui/ShopPanels.tsx`, `ui/phone/BagApp.tsx`.

## 7. Jobs and rewards — READY

| Action | Params | Result | Refusals |
|---|---|---|---|
| `job.accept` | `{jobId: "job_parcel_01"}` | `{attemptId, jobId, state, wage}` | `job_already_active`, `daily_limit` |
| `job.collect` | `{attemptId}` | `{attemptId, state}` | `wrong_step`, `unknown_attempt`, `too_far`, `position_unknown` |
| `job.deliver` | `{attemptId}` | `{attemptId, state, wage, receiptId}` | `wrong_step`, `already_paid`, `unknown_attempt`, `too_far`, `position_unknown`, `travelled`, `too_soon`, `cooldown`, `daily_limit` |
| `job.cancel` | `{attemptId}` | `{attemptId, state}` | `not_active`, `unknown_attempt` |

- One wage per attempt, ₦3,500, however often `job.deliver` is sent. After Continue, `state.job` has the open attempt.
- **New in INT-02:** five paid deliveries a game day (48 real minutes, on the server's clock), counted together with the parcel
  run for two. The player must be at a parcel counter to collect and at a courier desk to deliver, in the Estate or New Dawn.
- Send `POST /api/game/position` just before `job.collect` and `job.deliver`, or they are refused.
- `daily_limit`, `cooldown` and `too_soon` carry `details.retryAfterSeconds`. Show it as a wait, not an error.
- After `travelled` (map travel with the parcel), go back and send `job.collect` again.

### Missions (INT-02)

| Action | Params | Result | Refusals |
|---|---|---|---|
| `mission.start` | `{missionId}`, or `{missionId: "custom", objectiveType, targetPlaceId}` | `{runId, missionId, title, reward, step, steps}` | `mission_active`, `unknown_mission`, `daily_limit`, `cooldown` |
| `mission.step` | `{runId, step}`: the step just done, counted from 0 | The same with `status: "active"`; after the last, `{runId, missionId, status: "paid", reward, receiptId, standing}` | `wrong_step` (`details.step`), `too_far`, `too_soon`, `travelled`, `position_unknown`, `already_paid`, `not_active`, `no_such_run`, `daily_limit`, `cooldown` |
| `mission.cancel` | – | `{runId, status}` | `not_active` |

- Each of `steps` is `{id, label, placeId, radius, kind}`. Send the position first, then the step.
- `bullion_escort` and `corporate_merger` are missions now. Their one-tap payment buttons must go.
- The server checks place, order and time. It cannot check that the player is driving, has the convoy, or performed on
  stage: the client's own checks stay.
- **Client files:** `gameplay/demoEconomy.ts` (`acceptJob`, `collectParcel`, `deliverParcel`, `cancelJob`),
  `ui/phone/JobsApp.tsx`, `gameplay/interactions.ts`.

## 8. Taxi services — READY, off by default

The server must be started with `NAIJA_TAXI=on`; otherwise the actions are refused with `taxi_unavailable` and
`GET /api/game/taxi` is `{available: false, ride: null}`. **Charging is switched off** outside disposable test databases:
`taxi.board` is refused with `charging_disabled`. So a ride cannot be completed online yet. Keep the device taxi.

| Request | Body or params | Answer |
|---|---|---|
| `POST /api/game/position` | `{districtId, x, z, yaw?, jump?}` | 200 `{accepted: {districtId, x, z, yaw}, jumped}` |
| `GET /api/game/taxi` | – | `{available, recovered, ride, wallet}` |
| `taxi.quote` | `{destination: {area, x, z}}` | `{rideId, fare, km, minutes, pickupMinutes, routeM}` |
| `taxi.request` | `{rideId}` | `{rideId, phase}` |
| `taxi.board` | `{rideId}` | `{rideId, phase, fare}` |
| `taxi.cancel` | `{rideId}` | `{rideId, phase}` |

- `districtId` and `area` are `abuja-estate` or `wuse-2`.
- Position: 409 `movement_rejected` (over 60 m, or faster than 30 m/s), `ride_active` or `seated`, each with `accepted`,
  the last good position. Send `jump: true` after loading a save or travelling by map.
- `ride` is `{rideId, phase, fare, routeM, origin, destination, door, car}`. `phase` is `quoted`, `dispatched`, `waiting`,
  `paid`, `completed`, `cancelled` or `refunded`. `car` has the model, the visible driver, position, heading, speed and
  whether the passenger is seated.
- Refusals: `position_unknown`, `ride_active`, `ride_paid`, `unknown_ride`, `ride_closed`, `stale_quote`,
  `blocked_spawn`, `no_pickup_route`, `invalid_boarding`, `invalid_pickup`, `blocked_door`, `not_stopped`,
  `vehicle_occupied`, `driver_expired`, `charging_disabled`, `invalid_route`, `invalid_fare`, `ride_conflict`,
  `inactive_account`.
- **Client files, only when the owner turns it on:** `gameplay/taxiTrip.ts`, `gameplay/taxiCar.ts`,
  `gameplay/taxiDriver.ts`, `gameplay/localTransport.ts`, `ui/phone/RidesApp.tsx`. Buses are device-only.

## 9. Housing and rent — READY

`POST /api/game/clock` with `{minute}` (game minutes since the start of day 1) must come first: it creates the player's
clock and starter home. Send it on sign-in, on each new day and every few minutes.
Answer: `{minute, day, clamped, events}`. Take the server's `minute` back when `clamped` is true.
`events` are `{kind: "paid", homeId, amount, through}`, `{kind: "overdue", homeId, amount, daysLeft}` and
`{kind: "moved_out", homeId}`.

`GET /api/game/ownership` gives `{clock, vehicles, homes, properties, events, forSale}`. A rented home:

```json
{ "homeId": "slum_room", "name": "Zinc room", "tenure": "rent", "sinceDay": 1, "paidThrough": 7, "overdueSince": null,
  "livingIn": true, "weeklyRent": 3000, "nextDueDay": 8 }
```

An overdue one also has `graceDaysLeft`. An owned one has no `weeklyRent` or `nextDueDay`.

| Action | Params | Result | Refusals |
|---|---|---|---|
| `home.rent` | `{homeId}` | `{homeId, tenure, paidThrough, amount, receiptId}` | `already_rented`, `already_owned` |
| `home.buy` | `{homeId}` | `{homeId, tenure, price, receiptId}` | `already_owned` |
| `home.pay` | `{homeId}` | `{homeId, events}` | `already_paid`, `not_tenant` |
| `home.leave` | `{homeId}` | `{homeId, left}` | `home_owned`, `not_tenant` |
| `home.live` | `{homeId}` | `{homeId, livingIn}` | `not_tenant` |
| `property.buy` | `{listingId}` | `{listingId, price, receiptId}` | `already_owned`, `not_for_sale` |

- `homeId` is `slum_room` or `no12`; anything else is refused with `unknown_home`. Without a clock: `clock_unknown`.
- **Change needed:** the device lets a player "move out" of a home they own and loses the deed. The server refuses it
  (`home_owned`). Hide that button on owned homes in `HomeApp.tsx`.

### Sharing a home and helping with the rent

| Action | Params | Result | Refusals |
|---|---|---|---|
| `home.share` | `{homeId, username, permissions?}` | `{shareId, homeId, status, owner, guest, permissions}` | `not_your_home`, `not_friends`, `already_shared`, and section 11's invitation refusals |
| `home.share_answer` | `{shareId, accept}` | `{shareId, status}` | `no_such_share`, `share_closed` |
| `home.share_update` | `{shareId, permissions}` | `{shareId, permissions}` | `not_owner` |
| `home.share_end` | `{shareId}` | `{shareId, ended, by}` | `no_such_share` |
| `home.help_rent` | `{shareId, amount}` | `{shareId, amount, to, dueDay, remaining, rentPaid, receiptId}` | `rent_overpaid`, `no_permission`, `no_rent`, `no_such_share`, `insufficient_funds` |

- `permissions` is `{enter, decorate, payRent}`, all **off** unless sent as `true`. `home.share_update` replaces all three.
- **New in INT-01:** help for one week never comes to more than that week's rent. `remaining` says what is left; a refusal
  has `details: {remaining, weeklyRent, dueDay}`. The least is ₦100, or whatever is left if that is smaller. The helper
  gets a receipt.
- **New in INT-02:** the money goes to that week's rent, never to the owner's wallet, so "₦1,000 paid towards Ada's rent" is
  true. The owner pays only what is left. If the rent ends first, the helper gets the money back at their next request.
- `rentPaid` is `true` when this help settled rent already due. In `GET /api/game/ownership` a rented home has `rentHelp`:
  `[{username, amount}]`.
- **Client files:** `ui/phone/HomeApp.tsx`, `ui/phone/EstateApp.tsx`, `ui/HousingNotices.tsx`, `gameplay/housing.ts`,
  `gameplay/propertyOwnership.ts`, `gameplay/demoEconomy.ts` (`takeHome`, `payRent`, `moveOut`, `liveIn`,
  `housingTick`). Home sharing has no screen yet.

## 10. Vehicle ownership — READY. Rentals — MISSING

`GET /api/game/ownership`: `vehicles` are `{vehicleId, typeId, plate, price, parked, licence, available}`, and
`forSale.vehicles` are `{typeId, price, licence}`.

| Action | Params | Result | Refusals |
|---|---|---|---|
| `vehicle.buy` | `{typeId}` | `{vehicleId, typeId, plate, price, receiptId}` | `not_for_sale`, `government_vehicle` |
| `vehicle.park` | `{vehicleId, districtId, x, z, yaw?}` | `{vehicleId, parked}` | `not_owner`, `too_far` (over 15 m), `position_unknown`, `vehicle_unavailable` |

- Never spawn a car with `available: false`. Police cars are never sold; the city bus is.
- `vehicle.park` needs a recent `POST /api/game/position`.
- **There is no rental action or route.** `vehicle.rent` answers 400. Selling a car back is missing too.
- **Client files:** `ui/phone/DealershipApp.tsx`, `ui/phone/GarageApp.tsx`, `gameplay/dealership.ts`,
  `gameplay/vehicleOwnership.ts`, `gameplay/vehicleEconomy.ts`.

## 11. Social features — READY

`GET /api/game/social`

```json
{ "me": { "username": "ada", "ageGroup": "adult", "familySafe": false, "discoverable": true, "friendRequests": "anyone" },
  "friends": [ { "username": "bayo" } ],
  "requests": { "incoming": [ { "requestId": "fr_…", "from": "chi" } ], "outgoing": [ { "requestId": "fr_…", "to": "efe" } ] },
  "blocked": [], "muted": [], "shares": [], "npcs": [ { "npcId": "…", "kind": "neighbour", "status": "friend", "familiarity": 10, "trust": 10 } ] }
```

`GET /api/game/players/<username>` gives `{username, friend}`, or 404 when there is no such player, they are hidden or
either has blocked the other. Do not tell those apart on screen.

| Action | Params | Result | Refusals |
|---|---|---|---|
| `profile.set` | Any of `{familySafe, discoverable, friendRequests: "anyone" or "nobody"}` | All three | – |
| `friend.invite` | `{username}` | `{requestId, status, to}`; if they had asked first, `{requestId, status: "accepted"}` | `already_friends`, `already_invited`, `not_accepting`, and the invitation refusals |
| `friend.answer` | `{requestId, accept}` | `{requestId, status}` | `no_such_request`, `request_closed`, and the invitation refusals |
| `friend.cancel` | `{requestId}` | `{requestId, status}` | `no_such_request`, `request_closed` |
| `friend.remove` | `{username}` | `{username, friends: false}` | `not_friends` |
| `player.block`, `player.unblock` | `{username}` | `{username, blocked}` | `not_blocked` on unblock |
| `player.mute`, `player.unmute` | `{username}` | `{username, muted}` | – |
| `player.report` | `{username, category, note?, context?}` | `{reportId, status}` | – |
| `npc.answer` | `{npcId, answer}` | `{npcId, kind, status, familiarity, trust}` | `no_such_person`, `adults_only`, `family_safe` |

- **Invitation refusals**, for friends, home sharing and activities: `blocked`, `age_unknown`, `age_group`. Any action
  that names a player can also give `no_such_player`.
- Report categories: `harassment`, `cheating`, `offensive_name`, `unsafe_for_minors`, `spam`, `other`.
- `npc.answer`: `friend` or `declined` for a neighbour; `dating`, `declined` or `ended` for a companion.
- An account with no age connects with nobody, and **there is no route to set the age later**.
- There is no chat, no presence and no push: refresh `GET /api/game/social` when the screen opens and while it is open.

### Parcel run for two

`GET /api/game/activities` gives `{activities: [{activityId, kind, title, status, members: [{username, role, state, me}]}]}`.

| Action | Params | Result | Refusals |
|---|---|---|---|
| `activity.invite` | `{username, kind?: "parcel_pair"}` | `{activityId, kind, status, with, expiresInMinutes}` | `not_friends`, `already_busy`, and the invitation refusals |
| `activity.answer` | `{activityId, accept}` | `{activityId, status}` | `not_invited`, `expired`, `activity_closed` |
| `activity.collect` | `{activityId}` | `{activityId, state}` | `not_active`, `wrong_step` |
| `activity.deliver` | `{activityId}` | `{activityId, state, wage}` | `already_paid`, `not_active`, `wrong_step` |
| `activity.leave` | `{activityId}` | `{activityId, state}` | `not_taking_part` |

Any of them can give `no_such_activity`. Each player is paid ₦3,500 once. Collecting and delivering have the same place, time
and daily-limit refusals as the parcel job (section 7).

- **Client files:** `gameplay/housing.ts` (neighbours), `gameplay/romance.ts`, `ui/phone/MessagesApp.tsx`,
  `ui/phone/ProfileApp.tsx`. Friends, blocking, reporting and the parcel run have no screen yet.

## 12. Businesses and achievements — READY

`GET /api/game/business` gives `{tailor: null, openingFee}` before opening. After, it gives `{tailor, prices}`, where
`tailor` has `fabricYards`, `reservedYards`, `freeYards`, `assistants`, `places`, `reputation`, `ordersDelivered`,
`wagePerOrder`, `open`, `delivered` and `offer` (`null` when the bench is full).

| Action | Params | Result | Refusals |
|---|---|---|---|
| `business.open` | – | `{businessId, price, receiptId}` | `already_open` |
| `business.fabric` | `{yards}`: 1 to 100 | `{yards, cost, receiptId}` | `no_business` |
| `business.hire` | – | `{assistants, places, wagePerOrder}` | `no_room` |
| `business.dismiss` | – | `{assistants}` | `no_assistant`, `orders_in_hand` |
| `order.take` | – | `{orderId, customer, garmentId, garment, yards, price, readyMinute}` | `no_stock`, `no_capacity`, `clock_unknown` |
| `order.deliver` | `{orderId}` | `{orderId, price, fabricYards, fabricValue, assistants, assistantWage, net, profit, receiptId}` | `not_ready` (with `details.readyMinute`), `already_settled`, `order_closed`, `no_such_order`, `daily_limit` |
| `order.cancel` | `{orderId}` | `{orderId, status, fabricReleased}` | `order_closed`, `no_such_order` |

`readyMinute` is on the player's game clock (section 9). `net` is what the wallet receives.

`GET /api/game/progress` gives `{achievements: [{achievementId, title, goal, unit, done, chosen, earned, earnedAt}]}`.
The two are `trusted_courier` (10 parcels) and `master_tailor` (5 orders). The server awards them; the client never sends one.

| Action | Params | Result | Refusals |
|---|---|---|---|
| `achievement.choose` | `{achievementId}` | That achievement | – |
| `achievement.clear` | – | `{chosen: null}` | `nothing_chosen` |

**Client files:** none exist. Both need a new phone app, added in `ui/phone/PhoneShell.tsx` and `ui/phone/PhoneHome.tsx`.

## 13. Not on the server. Do not call or fake these

- Vehicle rentals; selling a car, home or property.
- The federal allocation: the server cannot tell who is president, so it pays nobody.
- Any real-money payment, including paid song uploads.
- Setting an age after sign-up; changing or resetting a password; deleting an account.
- Buses, chat, seeing other players live, push updates, a moderator tool.
- Any job but the parcel run, any business but the tailor, regular salaries.

## 14. Order to connect

1. **Transport:** built in INT-03 stage 1 (`gameplay/actionOutbox.ts`, section 2). Connect it against a development
   PostgreSQL server; the live game stays on SQLite.
2. **Read-only screens:** state, ownership, social, business, progress.
3. **Clock**, then **homes, dealership and Estate**. These have a full server version and an existing screen.
4. **New screens:** friends and safety, home sharing, parcel run, tailor, progress.
5. **Shops, restaurant, clothes, services, missions, music and transfers** (sections 5 and 7), on a development server.
6. **Save version 2** and the store switch, together, after a rehearsal on a copy of the real data.
