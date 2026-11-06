# Driving, Auto Drive and the taxi (2026-10-26)

This covers how cars drive, how Auto Drive plans and recovers, and how the visible taxi behaves. Every module named here is pure and covered by `npm run test:geo` unless marked otherwise. Play-tested by `tests/perf/wuse2-play.spec.ts` on desktop, phone portrait and phone landscape.

## Manual driving: `gameplay/carPhysics.ts`

| Topic | Behaviour |
|---|---|
| Frame rate | A frame is simulated in fixed sub-steps of at most 1/60 s, covering up to 0.25 s of real time. The car covers the same ground at 15 fps as at 60 fps, and a long frame cannot carry it through a thin wall. Before, a frame was one step capped at 0.1 s, so at low frame rates the car fell behind real time and tunnelled. |
| Pedals | Throttle and brake ease in over about 0.2 s and release faster. Keys are on/off, so a tap creeps (for parking) and holding pulls hard. |
| Acceleration | Strongest from rest (×1.25), tapering to ×0.5 near top speed. Reverse is gentler. |
| Braking | Never flips direction. Pressing on after a stop reverses. |
| Steering | Eases toward the input at the car's own rate (`steerRate`, default 8/s), with less lock and a slower response at speed. Each car of the collection has its own `maxSteer` and wheelbase (`fleetSpecs.ts`). |
| Collisions | Speed loss depends on how square the hit is: a glancing scrape keeps most of it, a head-on hit stops the car, and a hard one bounces it back a little. Contact adds scraping friction. Before, any contact multiplied speed by 0.35 on every frame. |
| Road edge | The car slides along a kerb it meets at a shallow angle (headings tried 15° and 30° along it; the kerb turns the body along it at most 0.8 rad/s and scrubs speed). Otherwise it stops there and can still reverse away. A car already off the road (for example placed on a forecourt's edge) may crawl at up to 2.5 m/s, so it is never stuck. |
| Stuck recovery | Pressing on for 1.5 s while the car cannot move shows a hint (reverse out). The HUD offers **Move car back onto the road** (`gameplay/carRecovery.ts`). It moves the car to the nearest lane spot within 15 m where the whole car fits on the road, clear of obstacles, facing along the road, with nothing solid in between. It acts only when the player asks, and says so when there is no such spot. |
| Wheels, steering wheel | Animated from the simulation (`carMotion`): spin from speed and wheel radius, front wheels and steering wheel from steer. |

## Cameras: `engine/camera/ThirdPersonCamera.tsx`

- **Chase view (new).** While driving in the exterior view, the camera eases round behind the car, more firmly the faster it goes. When reversing it swings ahead of the car to show where it is going. Looking around (drag or mouse) pauses this for 1.5 s.
- **Unchanged:** first person from the measured driver's eye, smoothing, pulling in in front of walls, entering (starts behind the car) and leaving (back to the walking distance).

## Auto Drive

### Getting onto the route (`gameplay/autoDrivePlan.ts`, `gameplay/turnManeuver.ts`)

A car is never rotated on the spot or moved through anything. It is never U-turned across the road either. Options, in order:

1. **Facing the route:** it drives off, steering onto its lane.
2. **Facing away, legal turnaround:** a route that leaves the way the car faces and turns at a junction or round a block, when that adds at most 60 % + 500 m. This uses the router's start-heading option (`routing.ts` `routeBetween(..., heading)`): the route leaves along the street in the direction the car faces and never turns back along that first street.
3. **Multi-point turn:** forward and reverse legs at full lock. Each leg ends before any point of the car's outline (corners and mid-sides, 0.25 m margin) would leave the road or touch an obstacle. The whole turn is simulated with the real physics first and accepted only if it finishes within 7 legs. A 7 m street needs 5 legs and an 8–10 m street 3. Narrower streets, and cars not fully on the road, are refused. Live, the same checks run every frame, and if something moves into the way the turn stops and hands back control.
4. **The legal way round, however long.**
5. **Otherwise an instruction:** "Drive forward to a junction or turn the car yourself, then choose Auto drive again."

### On the way (`gameplay/autoDrive.ts`)

- Right-hand lane, pure pursuit, slowing for bends and junctions from the lane's curvature (unchanged).
- **Obstacles:** it waits further back (6 m) behind something that has stopped in its lane. After 2.5 s it passes on the left, but only when the whole manoeuvre (out, alongside and back in) keeps the car's front and rear circles on the road and clear, with 0.4 m to spare either side, on a straight stretch (never on a bend or through a junction turn), and not near the destination. It passes at 3 m/s. It resumes by itself as soon as the way clears, and hands back control only after 20 s blocked.
- **Deviation:** pushed off the route, or stalled with nothing in the way, it plans a fresh route from where it is (twice at most), shown as "Back on course".
- **Held at the road's edge** (a corner over it, after stopping at an angle): it backs up for up to 1.8 s with the opposite lock, so the nose swings toward the lane, then drives on (three times at most). Reversing is the same physics: it stops at obstacles and at the edge behind.
- **Arrival:** it pulls over toward the kerb over the last 16 m, by the largest offset that keeps the stopped car on the road and clear of parked cars, then stops and says so. In a lane narrower than 6 m (a car-park aisle) it stays on its line instead, so it can drive away again.
- **Cancel and takeover:** Cancel on the HUD, or any steering or throttle, hands back the wheel at once (including during a turn).
- The HUD shows what it is doing: turning round, waiting, passing, and how it set off.

### Routes only where there are roads (`world/wuse2/geo/clipRoads.ts`)

The OpenStreetMap ways of Wuse II run on for kilometres past the 600 m data window (centrelines from x −3557 to −334). The road surface, sidewalks and physics exist only inside the window, 5 m in from its edge. Routes were planned along the rest too, so a journey, Auto Drive or the taxi could be sent off the mapped area.

The network (`abujaNetwork.ts`) and Wuse II's own road graph (`wuse2Data.ts`) are now clipped to the surface. Vertices are kept exactly, so junctions still join. Dokolo Close keeps its last metres to its OSM end (D0), where the fictional Estate Link joins it. The minimap still draws the OSM roads beyond the window as map data.

## The visible taxi: `gameplay/taxiDriver.ts`

- **Pickup:** a clear kerbside spot near the player from which the ride can leave the way the taxi faces (legal turnaround allowed). Several are tried (cheap checks first) instead of only the first.
- **Spawn:** a kerbside spot 35–170 m away whose route leaves the way it faces and arrives facing the pickup's heading. Spots **out of the player's sight** (no line of sight within 90 m) are preferred, so the taxi is not seen to appear. The search is bounded (about 0.26 s at most measured under load in the dev build, from 0.85 s before bounding).
- **Held up:** blocked, or pushed off its route on the way or during the ride, it tries a fresh route once before giving up. A failed ride is refunded by the trip rules (`taxiTrip.ts`, unchanged: charged once, at boarding).
- **Leaving:** after the ride, or when cancelled, a taxi in view drives off along the road and is removed only out of sight, more than 120 m away, or after a minute. One out of sight is removed at once. Before, it vanished on the spot.

## Tests

| File | Covers |
|---|---|
| `car-physics.test.ts` | +4: frame-rate stable (15 vs 60 fps), no tunnelling on a long frame, pedals and progressive acceleration, glancing vs head-on collisions, sliding along a kerb, crawling back onto the road, reversing away from an edge |
| `turn-maneuver.test.ts` (new) | Turns on 14/10/8 m streets, refusal on a street narrower than the car is long, parked cars, a car not clear of the kerb, determinism |
| `auto-drive-plan.test.ts` (new) | Synthetic streets: each step of the order above, pulling over. Real Wuse II network: heading routes leave the way the car faces with no U-turn (no route only where the way ahead is a true dead end), and planned trips (turns included) driven to arrival on the road, clear of buildings |
| `auto-drive.test.ts` | The obstacle test now expects the car to wait, pass with ≥ 0.25 m body clearance and arrive. A road blocked kerb to kerb is still handed back, with no collision |
| `clip-roads.test.ts` (new), `abuja-network.test.ts` (+1) | Clipping, and routes that stay on the surface, the link and the estate street |

## Found by the journey test (`tests/perf/abuja-journey.spec.ts`) and fixed

| Problem | Cause | Fix |
|---|---|---|
| Auto Drive could not be started from the map while sitting in your car | The car was "in use", so My Car refused it | A car in use **by the player** counts as theirs (`vehicleOwnershipCore` `occupiedByPlayer`); someone else's use still refuses |
| Auto Drive stopped at once with "left the route" | The route started on another road 10.7 m away (the other carriageway or lane), as the cheapest start overall | With a heading, a route starts on the road the car is on (the nearest, or one within 3 m at a junction). The planner only accepts a lane that starts within 6 m of the car |
| A car driven to Spar ended in a narrow dead-end service lane, then could not be driven out by Auto Drive | The route ended on the lane nearest the place | A drive does not end in a dead-end lane too narrow to turn in (< 7 m) when a lane that leads on is close (150 m cost). Spar now ends on a through lane of its car park |
| A taxi ride to a place where a car was parked at the kerb failed and was refunded | The taxi stopped behind the parked car, never passed, gave up | The taxi passes a stopped obstacle where the road is clear (as Auto Drive does). Held up within 40 m of the destination, it lets the passenger out there |
| A taxi booked in a car park was refunded: a car parked in a 4 m aisle blocked its way | Taxi pickups, spawns and dealer deliveries used any lane, including car park aisles | Kerbside spots on through roads (not service lanes, ≥ 5 m) are tried first; a service lane is used only when there is none near (`carDelivery.ts` `kerbsideSpot`) |
