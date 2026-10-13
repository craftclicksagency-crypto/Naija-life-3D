# Backend interfaces: delivery job, shop and wallet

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
- Only Mama Chidi's shop is enterable. Every other building is still solid.

## What the demo does today (for testers)

- All of the rules above, except server position and persistence, are enforced locally in
  `demoEconomy.ts`. A dev build exposes the store as `window.__economy` for inspection.
- Reloading the page resets wallet, inventory and job state. Leave World keeps them for the session.
