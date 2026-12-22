# 1. Accounts, saves and money

**Status:** the screens work. The server stores progress but does not check it. **Online accounts are switched off by default:** players enter as
guests, with the save on their own device. `VITE_ENABLE_ACCOUNTS=true` switches them on. Please settle the points below first.

## The main problem

`PUT /api/accounts/save` takes the whole save from the client. `validateSave` (`apps/server/accounts.mjs`) checks the version, the time, the
location and the position, but only that `economy` is an object. **A modified client can give itself any balance or vehicle.** A stale save is
ignored by the database, yet the reply is still `{ ok: true }`.

## What we need

| # | Need | Today | Waiting for it |
|---|---|---|---|
| 1 | **Who owns saved data.** We recommend that the server holds wallet, inventory, vehicles and jobs, and the client only sends requests | The client uploads everything | All money features |
| 2 | **An error for a stale save** | The reply is "ok" | A message to the player |
| 3 | **Origin:** an `originId` set once at creation, checked against a fixed list, with a starting balance set by the server | No origin exists; everyone starts with ₦25,000, set in the client | Character creation |
| 4 | **Story progress:** chapter, completed beats and choices, saved per character. A beat is accepted only if it is open | Not stored | First chapter |
| 5 | **Salary:** a server payment with an id that can be paid only once | ₦3,500, calculated in the client (`DELIVERY_JOB.wage`) | First chapter |
| 6 | **A review of the personal data we store:** full name, age, city, state, password hash and save | SQLite, not reviewed by a backend developer | Real players |
| 7 | **Old outfits:** old saves may lose paid clothes, because the wardrobe format changed. A refund or a mapping is needed | Nothing is done | Players with old saves |

Proposed endpoints are in [backend-economy-interfaces.md](reference/backend-economy-interfaces.md).

## Questions for you

1. Does the server take over wallet, inventory, vehicles and jobs?
2. Should the rules for players under 18 be enforced on the server? Today only the client applies them.
3. Is it acceptable to keep the six face measurements in the shared profile (`packages/shared/src/wardrobe.ts`)?

## Done when

- A changed client cannot raise its balance, or add a vehicle or an item.
- Sending the same request twice charges or pays once.
- A stale save returns an error.
- Origin, story progress and salary survive signing out and in again.

When you publish the contracts, we connect the account, wardrobe and dealership screens to them.

**More detail:** [requests for the first chapter](reference/crusher-phase01-requests.md), and the [full handoff](reference/CRUSHER_HANDOFF_3768a7c.md), sections 1 to 4.
