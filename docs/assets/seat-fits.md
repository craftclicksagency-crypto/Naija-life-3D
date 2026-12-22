# Seat fits: keeping people inside the cars

19 December 2026. Table: `apps/client/src/world/vehicles/seatFits.ts`. Used by `seatGeometry` (`fleet.ts`) and `SeatedFigure.tsx`.

A fit is `[right, up, forward, size]`: metres, and a share of the person's normal size. It moves the drawn person only. Seats, doors,
exits and the first-person eye do not move.

## How it was measured

Each car was drawn solid black and the person pink, from 18 directions, with the four characters that showed most. The number is the
largest pink area in any one view. The smallest move that hid the person was kept.

| Car and seat | Before (cm²) | After (cm²) |
|---|---|---|
| W201, rear | 134 to 144 | 8 to 10 |
| W201, driver / front passenger | not recorded here | 15 / 18 |
| M3 E36, driver / front passenger | 197 / 106 | 83 / 23 |
| M3 E36, rear | 608 and 826 | 127 and 49 |
| Supra, driver / front passenger | 129 / 176 | 20 / 36 |
| Supra, rear | 414 and 437 | 59 |
| Firebird, front | 231 and 200 | 9 and 6 |
| Firebird, rear | 660 | 68 |
| City Jeep, rear | 550 | 35 to 44 |
| Sport GT, front | 220 and 239 | 3 |
| BMW 7, front | 100 and 71 | 3 and 0 |
| BMW 7, rear | 80 and 84 | 39 and 35 |

## Limits

- The M3 driver (83) and one M3 rear seat (127), and the rear seats of the Supra and Firebird, still show a little. Those cabins are
  smaller than an adult figure. Sizes of 0.88 are already used there.
- The Abuja City Bus, the Security Interceptor and the open Dawn have no glass in their window frames, so people are seen through them.
- A new car, or a taller character, needs measuring again. The measuring page is a local tool (`.local/occ/`), not in the repository.
