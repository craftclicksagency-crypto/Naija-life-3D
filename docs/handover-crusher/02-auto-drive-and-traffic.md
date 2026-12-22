# 2. Auto drive, traffic and closed roads

**Status:** roads, the route network and the maps are finished for the built part of Wuse II. These faults are in driving and traffic code, so
we have not changed them.

## What we need

### 1. Auto drive drifts out of its lane (a failing test)

- **Fault:** 0.855 m off the lane line; the limit is under 0.85 m. One trip of eight fails: (−1393, −1421) to (−1767, −1430), worst at
  (−1588.7, −1314.2).
- **Cause:** commit df4be7c raised `junction` in `AUTO_DRIVE_DEFAULTS` (`gameplay/autoDrive.ts`) from 3 to 5.5 m/s. With 3, all eight trips pass
  and the worst is 0.60 m.
- **Choose:** a lower junction speed, or better steering at this speed. Please do not relax the test.

### 2. Take ramp 169622029 out of driving routes (decided by the owner)

- **Why:** OpenStreetMap marks it closed (`access=no`) since 26 August 2025. Our build drops that tag, so the game treats the ramp as open.
- **Keep** the ramp and its no-entry sign. Leave it out of traffic, taxi and auto-drive routes.
- **Where:** `routeBetween` (`world/wuse2/geo/routing.ts`) when driving, and `isThrough` (`gameplay/traffic.ts`), which also spawns cars on it.
- **How:** carry the `access` tag through `tools/geo/build-street-map.ts` and the tiles' `tile.json` into the graph, and skip `access === 'no'`
  when driving. Keep the edge, so the map still draws the road.
- **Effect:** no junction becomes unreachable. Figures: [closed-roads.json](reference/bridge/closed-roads.json).
- **Do not** apply the rule to `access=private`: estates and compounds use it.
- Two more ways are closed, 79854041 and 620846780 (disused motorway links). They wait for the owner's decision.

### 3. Auto drive touches obstacles while overtaking

In 3 of 7 trips the contact flag was set for about 0.5 s while passing, at 0.4 to 2.4 m/s. Places: (927, 682), (−1508, −748) and (1217, 1124).
It depends on where traffic happens to stop. Suggestion: check the passing offset against the stopped car's footprint plus `PASS_MARGIN`.

### 4. A taxi can wait for ever behind the bus

At the estate's Market Square stop, two traffic cars stood still, apparently behind the bus, and a booked taxi queued behind them. It stays in
"driving" at 0 km/h, so it never looks for another way. Any one of these would do: count a standing queue as blocked after a few seconds, do not
hold the bus for a player who has booked a taxi, or let traffic pass a standing bus.

### 5. Traffic behaviour that does not exist yet

- AI traffic ignores the traffic signals.
- The junction of the Estate Link and Ahmadu Bello Way has no stop lines, signals or priority.
- Traffic does not use the estate's new roads. Whether it should is your decision.
- `NavigationWatcher` re-routes to a waypoint without its district, so near the estate it can pick the wrong road.

## Done when

- `auto-drive.test.ts` passes unchanged.
- No traffic, taxi or auto-drive route uses ramp 169622029, and the map still shows it.
- Repeated trips past stopped cars show no contact.
- A booked taxi always arrives or finds another way.

**More detail:** [full handoff](reference/CRUSHER_HANDOFF_3768a7c.md), sections 8 to 11 and 12.4, and the [road connectivity report](reference/wuse2-stage-c3.md), §11.
