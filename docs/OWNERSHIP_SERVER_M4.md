# Ownership on the server (roadmap M4)

Status, 22 December 2026: built and tested on disposable databases. Not committed, not switched on for players, and
the client is not wired to it yet. Online charging stays off (the live store is still SQLite, decision D2).

## What it does

The server holds, for each player:

- **Cars** they bought. Each car has its own plate and its parked spot.
- **Homes** they rent or own, with the weekly rent cycle.
- **Estate app properties** they bought.
- **The player's game clock**, which decides when rent falls due.

Every player owns their own copy of every home and property, and may hold several (owner, conflict K16). Nothing is
allocated to one player only.

Every purchase is a game action (`POST /api/game/actions`, M1 framework, interface I-06). An action:

- charges at most once, with one ledger entry and one receipt;
- gives a retried request the stored answer (`replayed: true`);
- runs under the player's lock, so two server processes cannot apply it twice.

The server charges its own prices; any price the client sends is ignored.

| Action | Params | Notes |
|---|---|---|
| `vehicle.buy` | `typeId` | New car, plate `newPlate(n)`. Refused: `government_vehicle` (police), `not_for_sale`, `insufficient_funds`. |
| `vehicle.park` | `vehicleId, districtId, x, z, yaw?` | Only your own car, only within 15 m of where the server has you (`too_far`, `position_unknown`). |
| `home.rent` | `homeId` | Pays the first week now. `already_rented` / `already_owned`. |
| `home.buy` | `homeId` | Once. Buying the home you rent ends the rent. Deed in `player_ownership` (`home:<id>`). |
| `home.pay` | `homeId` | Pays overdue rent now, if there is money. |
| `home.leave` | `homeId` | Rented homes only. An owned home is kept (`home_owned`): choose another home to live in. |
| `home.live` | `homeId` | Which home you live in (one at a time). |
| `property.buy` | `listingId` | Once per player. Deed `property:<listing>`. |

Routes:

- `POST /api/game/clock {minute}` reports the game time; any rent due is stepped.
- `GET /api/game/ownership` returns cars (with licence and `available`), homes (rent due, grace days left), properties,
  recent home events, the clock, and what is for sale.

## Rent and the game clock

- The rules are `gameplay/housing.ts`, run on the server:
  - a week (7 game days) is paid in advance;
  - when a week cannot be paid there is a warning, then 3 game days' grace, then the player is moved out (`evicted`);
  - paying late in the grace keeps the home.
- The clock is per player, in game minutes:
  - The first report sets it. It never goes back.
  - It moves on at most 30 game minutes per real minute (a game day is 48 minutes of play), counting at most 10 real
    minutes between reports. Time away from the game never charges rent.
  - Sleeping (`needs.sleep`) moves it on by the hours slept.
- Each week's rent has a fixed ledger id, `tx_rent_<tenancy>_d<due day>`, so a week is paid at most once. Renting the
  same home again later is a new tenancy, and its weeks are new payments.
- Starting homes are set when the clock is first reported (as `demoEconomy.ts`):
  - **a new player** rents the zinc room, first week free;
  - **an account moved from the old store** keeps the homes its save held, checked field by field;
  - **an account whose save is from before homes could be rented** keeps No. 12, owned.

## Licences and release builds

Each car's licence status comes from the project's own records:

- `verified`: `assets/licences/vehicles.json`;
- `owner_made`: `cityFleet.json`;
- `unresolved`: the 1997 Century and the 1987 Supra;
- `unrecorded`: the 12 uploaded cars.

A development server sells every priced car. A server started with `NAIJA_RELEASE=1` (`release: true`):

- sells only `verified` and `owner_made` cars;
- does not sell the two dev-only listings (penthouse, hotel: local-only models);
- reports an owned blocked car as `available: false` and refuses to park (bring out) it. It is never spawned or charged.

Withdrawn models have no price and no record, so they are never sold.

## Police are not for sale

Owner, 22 Dec 2026: "keep bus for sale but police is under government".

- `police_one`, `police_two` and `patrol` have no price, on the client (`vehicleEconomy.ts`, `GOVERNMENT_VEHICLES`)
  and on the server.
- They stay in the city: escorts and patrols.
- `police_two` (named "Security Interceptor") is treated as police because of its id.
- The city bus stays for sale.

## Files

New:

- `tools/reconcile/migrations/016_ownership.sql`: `player_clock`, `player_vehicles`, `player_homes`, `player_home_events`,
  `player_properties`. Additive only. Deeds go in the DB lane's `player_ownership`.
- `apps/server/game/ownershipCatalogue.mjs`: prices and rules copied from the client, plus licence status.
- `apps/server/game/ownership.mjs`: the clock, rent, and the actions above.
- `tools/reconcile/ownership.test.mjs`: 14 tests.

Changed:

- `apps/server/game/actions.mjs`: new kinds and routes, the `release` option, and sleep moves the clock.
- `apps/server/index.mjs`: `NAIJA_RELEASE=1`.
- `apps/server/accountsPostgres.mjs`: requires 013–016.
- `tools/reconcile/auth-cutover.test.mjs`: chain default 016.
- `apps/client/src/gameplay/vehicleEconomy.ts`: police off sale.
- `tests/geo/city-vehicles.test.ts`: 12 for sale, 3 government-only, bus for sale.

## Not included, and known limits

- **Client wiring (Sulex):**
  - The Dealership, Homes and Estate apps still use the local economy. They do not call these routes yet.
  - The client Homes app offers "Move out" on an owned home and deletes it without refund; the server refuses.
    The client needs the same rule.
- **Bag transfer** on moving out stays on the client.
- **Sleep has no limit.** A player can sleep repeatedly to move the clock on. Today that only brings rent forward;
  revisit it when salaries recur (C1).
- **Not built:** car rentals (K15), furniture positions, and garages and parking spots (HSG-07).
