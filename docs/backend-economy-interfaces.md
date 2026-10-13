# Backend interfaces: delivery job, shop, restaurant and wallet

In this demo the delivery job, shop and wallet run **locally on the player's device**.
The store is `apps/client/src/gameplay/demoEconomy.ts` and the shared types are in
`packages/shared/src/contracts.ts`. Money and items are fictional. They live in memory,
reset on reload, and are **not** server-secured or tied to an account.

This document defines the server API that must replace the local rules before any balance
or reward is treated as real.

## Principles for the authoritative version

1. **Client requests, server decides.** The client sends intents. The server holds job,
   wallet and inventory state and returns the result.
2. **Server-side proximity.** Collect, deliver and checkout are accepted only if the
   server's own record of the player's position (from movement replication) is within the
   interaction radius of the target. Client-reported coordinates are hints, never proof.
3. **Idempotency.** Every mutating request carries an `Idempotency-Key`. A repeat returns
   the original result and never applies the effect twice.
4. **One payout per attempt.** The wage is credited in the same transaction that moves the
   attempt to `delivered`. A unique constraint on `payoutTransactionId` per `attemptId`
   prevents double pay.
5. **Integer naira.** Amounts are stored as integers in a ledger table. The balance is
   always derived from, or reconciled with, the ledger.

## Job state machine

```
available ──accept──▶ accepted ──collect (near pickup)──▶ collected ──deliver (near dropoff)──▶ delivered (+wage once)
                          │                                   │
                          └──────────cancel──────────────────┴──▶ cancelled ──accept──▶ accepted (new attempt)
```

- Only one active attempt (`accepted` or `collected`) per player. A second accept returns `job_already_active`.
- `delivered` is final for this job definition. Accepting again returns `job_already_completed`.
- Cancelling never charges the player. Cancelling after `collected` forfeits the wage, and the parcel is returned.

## Endpoints (proposed)

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /v1/wallet` | — | `{ balance, transactions[] }` | — |
| `GET /v1/jobs` | — | `DeliveryJobDefinition[]` plus the player's current `DeliveryJobAttempt` | — |
| `POST /v1/jobs/{jobId}/accept` | — | `DeliveryJobAttempt` (`accepted`) | `job_already_active`, `job_already_completed` |
| `POST /v1/jobs/attempts/{attemptId}/collect` | `{ clientPos? }` | attempt (`collected`) | `invalid_state`, `too_far` |
| `POST /v1/jobs/attempts/{attemptId}/deliver` | `{ clientPos? }` | `{ attempt (delivered), transaction }` | `invalid_state`, `too_far`, `already_paid` |
| `POST /v1/jobs/attempts/{attemptId}/cancel` | — | attempt (`cancelled`) | `invalid_state` |
| `GET /v1/shops/{shopId}/catalogue` | — | `ShopItem[]` (server prices) | — |
| `POST /v1/shops/{shopId}/checkout` | `{ lines: [{ itemId, quantity }], clientPos? }` | `OrderReceipt` | `empty_basket`, `unknown_item`, `invalid_quantity` (1–10 per line), `insufficient_funds`, `too_far` |
| `GET /v1/inventory` | — | `InventoryEntry[]` | — |
| `POST /v1/inventory/{itemId}/consume` | `{}` + `Idempotency-Key` | `{ itemId, left }` | `unknown_item`, `invalid_state` (none left) |
| `GET /v1/restaurants/{restaurantId}/menu` | — | `ShopItem[]` (server prices) | — |
| `POST /v1/restaurants/{restaurantId}/orders` | `{ fulfilment: 'takeaway' \| 'dine_in', lines: [{ itemId, quantity }], clientPos? }` + `Idempotency-Key` | `OrderReceipt` (+ `DineInOrder` for dine-in) | `empty_basket`, `unknown_item`, `invalid_quantity`, `too_far`, `invalid_state` (dine-in already active), `insufficient_funds`, `already_paid` |
| `GET /v1/restaurants/{restaurantId}/dine-in` | — | the player's `DineInOrder` with status `served`, or `null` | — |
| `POST /v1/restaurants/dine-in/{orderId}/eat` | `{ itemId, clientPos? }` + `Idempotency-Key` | `{ itemId, left, finished }` | `invalid_state`, `too_far` |
| `POST /v1/restaurants/dine-in/{orderId}/pack` | — + `Idempotency-Key` | `{ packed, inventory }` | `invalid_state` |

Every response uses the shared `ActionResult` error codes, so the UI messages already in
place keep working.

## Server-side validation checklist

- Prices come from the server catalogue, never from the client. The client sends item ids
  and quantities only; line totals and the order total are computed on the server.
- Each line's `quantity` must be an integer from 1 to 10. Reject non-integers, zero and negatives.
- The whole basket is paid in **one** transaction: either every line is charged and added to
  the inventory, or nothing is. One `OrderReceipt` per transaction.
- The balance check and the debit happen in one database transaction, using
  `SELECT … FOR UPDATE` or an equivalent lock.
- Proximity is checked against the server's position record. Use the same street-frame
  radius as the client (2.0 m for collect/deliver, 1.7 m around Mama Chidi's counter, which is inside the shop) plus a small latency
  tolerance.
- Rate-limit interaction endpoints, for example 5 requests per second per player.
- Audit log every state transition: attempt, player, timestamps, position used.

## Shop basket and checkout

Shopping happens inside Mama Chidi's shop. The player browses shelves and adds items to a
basket, then pays at the counter.

- **The basket is client-side and free.** Adding, changing or emptying it never touches the
  wallet. It does not need a server endpoint. Only checkout is authoritative.
- **Checkout happens at the counter.** The server checks the player is within the counter
  radius, then validates every line and the funds before it charges anything.
- **Insufficient funds** returns `insufficient_funds` and changes nothing. The client keeps
  the basket so the player can remove items.
- **Duplicate submission.** The client disables Pay while a request is in flight, and the demo
  empties the basket after a successful payment, so a repeat returns `empty_basket`. The
  server must also honour the `Idempotency-Key`.
- **Leaving the shop** with unpaid items puts them back (the basket is cleared) and charges
  nothing.

## Restaurant ordering (Iya Bisi's Kitchen)

Players order at the counter inside the restaurant. Client code:
- rules: `economy.placeRestaurantOrder`, `eatAtTable`, `consumeItem` and `packLeftovers` in
  `apps/client/src/gameplay/demoEconomy.ts`;
- UI: `apps/client/src/ui/RestaurantPanels.tsx`;
- layout and menu: `apps/client/src/world/buildings/restaurant.ts`.

### Authoritative order validation

The server checks these, in this order, before charging anything:

1. **Idempotency key.** If the key was already used, return the original receipt
   (`already_paid`) and charge nothing.
2. **Lines.**
   - At least one line (`empty_basket`).
   - Every item is on the menu (`unknown_item`).
   - Every quantity is a whole number from 1 to 10, and the order has at most 20 portions
     (`invalid_quantity`).
   - Prices come from the server menu. The client sends only ids and quantities.
3. **Position.** The player's server-side position is within 1.7 m of the counter (`too_far`).
4. **One meal at a time.** A dine-in order is refused while another is still `served`
   (`invalid_state`). Takeaway is always allowed.
5. **Funds.** The balance covers the total (`insufficient_funds`).

The debit, the receipt and the delivery of the food are written in **one transaction**.
Takeaway food is added to the inventory. A dine-in order is created with status `served`.

### Idempotent payments

- **Server.** Every order carries an `Idempotency-Key`, unique per player. The server stores
  key → receipt. A repeat returns the stored receipt and never charges twice. A failed attempt
  (for example `insufficient_funds`) does not use up the key, so the same order can be retried
  after adjusting it.
- **Demo.** A key is generated each time the menu opens, and again on **New order**. Paid keys
  are kept in `paidOrderKeys`. The Pay button is also guarded against double taps.

### Table assignment

- When a dine-in order is paid, the server assigns a table and returns `tableId` on the receipt.
- The demo has no other diners, so it rotates through Tables 1 to 3. A real server must pick a
  table that is free for everyone in the room and hold it until the order is `finished` or
  `packed`.
- Only the assigned table shows the "Eat at Table N" prompt, and only that table shows plates.

### Consumption

Each eat or drink request removes **exactly one portion**.

- **At the table:** the player must be within 1.4 m of the table's standing spot. If no portion
  is left, the request fails with `invalid_state`. When every portion is eaten, the order
  becomes `finished`.
- **From the Bag:** it removes one inventory item. With none left, it fails with `invalid_state`.
- **Repeats:** a repeated request with the same `Idempotency-Key` returns the first result. In
  the demo, buttons are guarded against double taps and the store refuses when nothing is left.

### Leftovers

- If the player leaves the restaurant while an order is `served`, every uneaten portion moves
  to the inventory in one step, and the order becomes `packed`. A second pack request fails
  with `invalid_state`, so food is never duplicated.
- The server should also pack leftovers when the player disconnects or after a timeout, so a
  table is never held forever.
- Re-entering the restaurant shows no plates and no table prompt for a packed order.

### Cancellation and refunds

- **Before payment:** closing the menu or going back cancels the order. Nothing is charged and
  nothing is stored.
- **After payment:** no cancellations or refunds. The kitchen starts cooking straight away. The
  review screen says so above the Pay button, before the player pays.
- Uneaten dine-in food is not refunded; it is packed into the Bag.
- Any future refund (for example by support) must be a separate ledger entry that references
  the original transaction. It must never be an edit to the original.

## Enterable buildings and interactions (client foundation)

These are client-side only and need no backend. They are listed here so later buildings
(restaurant, starter home) reuse them.

- `apps/client/src/world/buildings/enterable.ts` describes a building as data: footprint,
  wall thickness, ceiling, door and window openings, and solid fixtures. From that data it
  builds the wall colliders (with real door gaps), the interior box used to keep the camera
  below the ceiling, and an `isInside` test.
- `BuildingShell.tsx` draws the hollow shell (merged into one mesh). `InteriorLoader` mounts
  interior detail only when the player is within `interiorLoadRadius`, which keeps draw calls
  down on mobile.
- `apps/client/src/gameplay/interactions.ts` is a registry of proximity interactions (position,
  radius, priority, label, action). The HUD shows the closest available one, with E/F keys
  on desktop and a touch button on mobile.
- Buildings can stand on either side of the street (`side: 'left' | 'right'`). Commercial blocks
  can leave a ground-floor slot open for an enterable unit (`groundCutout`).
- Enterable: Mama Chidi's shop (left side) and Iya Bisi's Kitchen (right side, in the s = 24
  block). Every other building is still solid.

## What the demo does today (for testers)

- All of the rules above, except server position and persistence, are enforced locally in
  `demoEconomy.ts`. A dev build exposes the store as `window.__economy` for inspection.
- Reloading the page resets wallet, inventory and job state. Leave World keeps them for the session.
