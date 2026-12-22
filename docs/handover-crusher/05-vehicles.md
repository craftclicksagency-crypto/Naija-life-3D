# 5. Vehicles

**Status:** all 15 city vehicles have measured seats, doors and exits, and the owner accepted them on 18 December 2026. Vehicle definitions, prices,
ownership and driving rules exist only in the client.

## What we need

1. **A vehicle definition on the server for each type:** category, seats, which seat may drive, collision box, speed limits for plausibility checks,
   price, and whether its licence is cleared. The values for all 15 are in the [vehicle handoff](reference/vehicle-handoff.md), §2.
2. **Who may take the driver's seat:** the owner, a renter during the rental, or an NPC driver. The development test car must never work in production.
3. **Flags for "may be owned" and "may be rented" per type.** Today a player can buy police cars (₦165,000 to ₦270,000) and the city bus (₦260,000).
   The owner decides; please do not fix the answer in code.
4. **A block on unlicensed models.** Ten of the 15 have an unresolved licence. A release build must not sell, rent or spawn them. Today it keeps them
   out of traffic and motorcades only. The estate bus, the dealership and parked cars are not filtered (`gameplay/releaseFleet.ts` has the rule).
5. **A safer exit.** After a drive the player is usually set down in the traffic lane, even when the kerb side is free. `findSafeExit`
   (`gameplay/vehicleOccupancy.ts`) knows nothing about lanes. Proposal: among the spots that pass today's checks, prefer one where
   `isDrivable(x, z)` is false.
6. **Rentals, later.** They need a start and end time, a return rule, damage liability and a refund rule. Please do not start before the owner asks.

Five newer cars (EQS, Civic Type R, Cullinan, Dawn and Cybertruck) can be driven in development. Their sources are unknown, so **they cannot be
released**. The owner has not accepted their seating yet.

## Done when

- The server refuses a sale, rental or spawn of a type that is not allowed.
- Only an allowed person can drive; passengers only need a free seat.
- A car parked at the kerb lets its driver out on the kerb side, and a test covers it.
- The existing messages and exit tests still work.
