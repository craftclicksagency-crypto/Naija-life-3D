# VR02 handoff to Crusher: server requirements for the 15 rigged city vehicles

18 Dec 2026. From the VR02 rigging session (frontend). **Nothing in `apps/server`, the database, movement or collision
was changed.** This lists what each rigged vehicle needs from the server before ownership, rentals or any
server-trusted driving can be built. Rigging report: `docs/assets/vehicle-rigging-vr02.md`.

## 1. What the client has now (for reference)

All of the following lives in the client today:
- vehicle definitions;
- prices (`gameplay/vehicleEconomy.ts`);
- ownership (`vehicleOwnership`);
- the driving physics.

VR02 changed only seats, boarding points, exits and the eye (unused) for 14 city vehicles. It changed nothing in:
- ids, sizes, wheels, the collision box or handling;
- prices, roles or capacity;
- licences.

A test proves this: before and after VR02, `fleetSpec` differs only in `seats`, `access`, `exits` and `eye`, and only
for those 14 vehicles.

- **Data source:** `world/vehicles/vehicleRigs.ts` (pure) → `fleetSpec` (`fleetSpecs.ts`) → `vehicleModels.register`.
- **Rig statuses:**
  - **City Hatch:** `accepted` (VR01).
  - **The other 14:** `accepted` by the owner on 18 Dec 2026.
- **Development pilots:** `?vehiclePilot=<id>` exists only in `npm run dev`. The pilot car is not owned, not saved and
  not charged. It is compiled out of production and release builds.

## 2. Per-vehicle requirements

| id | name | category | seats rigged (game capacity) | boarding points | size L×W×H (m) = collision box | handling: max fwd / rev (m/s), accel / brake, lock (rad) | client price (₦) | licence (release gate) | rig |
|---|---|---|---|---|---|---|---|---|---|
| `bus_city` | Abuja City Bus | bus | 4 (24) | front doors both sides, middle doors both sides | 10.5×2.56×2.75 | 16 / 3, 4 / 10, 0.66 | 260,000 | **unresolved** | accepted |
| `star_limo` | Celebrity Executive SUV | suv | 4 (4) | 4 doors | 5.0×2.19×2.02 | 24 / 5, 8.5 / 15, 0.58 | 490,000 | **unresolved** | accepted |
| `sport_porsche` | Zuma GT | sports | 2 (2) | 2 doors | 4.57×2.01×1.35 | 31 / 5, 8.5 / 15, 0.58 | 350,000 | **unresolved** | accepted |
| `car_two` | Capital SUV | suv | 4 (4) | 4 doors | 4.93×2.16×2.11 | 24 / 5, 8.5 / 15, 0.58 | 160,000 | **unresolved** | accepted |
| `police_one` | Police Response | police | 4 (4) | 4 doors | 5.1×2.42×2.55 | 24 / 5, 8.5 / 15, 0.58 | 270,000 | verified | accepted |
| `patrol` | Police Patrol | police | 4 (4) | 4 doors | 4.95×2.16×1.47 | 24 / 5, 8.5 / 15, 0.58 | 165,000 | **unresolved** | accepted |
| `police_two` | Security Interceptor | police | 4 (4) | 4 doors | 5.03×2.24×2.09 | 24 / 5, 8.5 / 15, 0.58 | 210,000 | verified | accepted |
| `bike_city` | Midnight Rider | motorcycle | 1 (1) | rider's side only | 2.16×0.83×1.26 | 25 / 2, 10 / 15, 0.44 | 22,000 | verified | accepted |
| `bike_sport` | Circuit Sport Bike | motorcycle | 1 (1) | rider's side only | 2.10×0.88×1.18 | 25 / 2, 10 / 15, 0.44 | 42,000 | verified | accepted |
| `city_jeep` | Sahel Trekker | suv | 4 (4) | 4 doors | 4.93×2.17×2.50 | 24 / 5, 8.5 / 15, 0.58 | 194,000 | **unresolved** | accepted |
| `city_car` | City Hatch | hatchback | 4 (4) | 4 doors | 4.32×1.96×1.41 | 24 / 5, 8.5 / 15, 0.58 | 72,000 | **unresolved** | accepted |
| `puch` | Kestrel RS | sports | 2 (2) | 2 doors | 4.58×2.08×1.33 | 31 / 5, 8.5 / 15, 0.58 | 325,000 | **unresolved** | accepted |
| `sport_gt` | Crimson GT | sports | 2 (2) | 2 doors | 4.55×2.14×1.18 | 31 / 5, 8.5 / 15, 0.58 | 420,000 | verified | accepted |
| `car_4k` | Onyx Touring | suv | 4 (4) | 4 doors | 4.86×2.20×1.65 | 24 / 5, 8.5 / 15, 0.58 | 109,000 | **unresolved** | accepted |
| `car_d` | Copper Touring | suv | 4 (4) | 4 doors | 4.86×2.19×1.65 | 24 / 5, 8.5 / 15, 0.58 | 118,000 | **unresolved** | accepted |

The licence column is the status in `assets/licences/vehicles.json`, read on 18 Dec 2026. "Unresolved" vehicles must
not be sold, rented or spawned in a release build. The release gate (`npm run release:check-licences`) still blocks
release with 19 issues.

## 3. What the server needs to decide and hold

1. **A vehicle definition per type id.** Held on the server, so a modified client cannot change it. It should hold:
   - category;
   - seat count and which seat may drive (the `driver` seat only, for every type);
   - the collision box above;
   - the handling limits above, for speed plausibility checks;
   - the price and a rental rate (if rentals come);
   - a `licenceCleared` flag;
   - the rig status.

   The server should refuse to sell, rent or spawn any type whose `licenceCleared` is false in a release environment.
   That means 10 of the 15 today.
2. **Who may take the driver's seat.** The candidates:
   - the owner;
   - a renter, only during the rental window;
   - a development pilot (never in production);
   - an NPC driver (ride-hailing or traffic).

   Passengers need no authorisation beyond a seat being free. A motorcycle has no passenger seat.
3. **Ownership of police vehicles (`police_one`, `patrol`, `police_two`): an owner decision.** The client
   prices them today (₦165,000–270,000), so a player can buy one. Whether a private player may own or rent police
   livery, or only use these in missions and motorcades (`gameplay/motorcade.ts` uses them), is for the owner to
   decide. Please hold a per-type `ownable` / `rentable` flag rather than hard-coding it.
4. **The bus (`bus_city`).**
   - It is priced like a private car today, though it carries 24.
   - Whether it may be owned, rented or used only as a public service is an owner decision.
   - Only four seats are rigged (driver and three passengers), so boarding beyond four needs more seats rigged first.
   - The boarding points are at the measured door openings (z 4.1 front, 0.8 middle), not beside the seats.
5. **Rentals (not built; VR02 did not implement them).** A rental needs:
   - a start and end time;
   - a return rule (place and parked pose);
   - who is liable for damage;
   - a refund rule.

   The client already persists an owned car's parked pose (`vehicleOwnership.setPose`), so a rental would need its own
   pose authority.
6. **Persisted pose.** If the server holds the authoritative pose of an owned or rented car, the client should send it
   at exit time. The exit spot is chosen by `findSafeExit` (see §4).

## 4. Safe exit positions: a movement and collision change for you to decide (not made)

**Finding, measured in the VR02 gameplay runs** (`docs/assets/vehicle-rigging-vr02.md` §7):
- After a drive, the player was usually set down on the carriageway: `__driving.isDrivable` was true at the exit spot.
- This happened even when one of the vehicle's configured exit spots was off the carriageway (on the kerb or verge).

**Root cause.** `findSafeExit` (`gameplay/vehicleOccupancy.ts:289`):
- takes the first configured spot that passes these checks:
  - in bounds;
  - ground within 0.35 m;
  - free space;
  - nothing solid in between;
- puts passenger-side spots first for passenger-side seats;
- has no notion of lanes or traffic, so the driver's side, which faces the traffic lane, wins for the driver.

**Proposal** (for you to accept or change; it touches movement and collision, so I have not made it):
1. Make the check lane-aware. Among the spots that pass today's checks, prefer one where `isDrivable(x, z)` is false.
   Fall back to today's order only if none passes.
2. When the only spots are on the carriageway and AI traffic is active, prefer the spot with the longest gap to the
   nearest approaching traffic car in that lane.
3. Keep the existing messages ("Driver's side blocked: you got out on the …") and the existing tests. Add a test
   that a car parked at the kerb lets its driver out on the kerb side.

## 5. What I did not do

I did not implement rentals or ownership changes, change roadside parking, change the database or server, change
movement or collision, or touch any licence record.
