# Stage report: driving optimisation, intelligent transport and Abuja expansion (2026-10-26/27)

Nothing was committed, pushed, merged or deployed. All changes are in the working tree.

## Baseline (before any change, this machine, this session)

| Check | Reported | Measured at the start |
|---|---|---|
| TypeScript, build | OK | OK |
| Geo tests | 125/125 | 125/125 |
| QA, desktop | 75/75 | **73/75**: manual driving and auto drive failed (the car stuck nose-in at a kerb; auto drive could not move it) |
| QA, phone portrait | 75/75 | **74/75**: auto drive |
| QA, phone landscape | 75/75 | **74/75**: a loading-banner timing check |
| Full suite | 36 passed, 12 skipped | **INCONCLUSIVE**: stopped at test 26 of 48 under 100 % CPU load (my own concurrent tests added to it); several tests timed out at 4–6 min each |

CPU load was 55–100 % in every run; the Claude desktop app itself was the largest user. Every frame-rate figure below is therefore **INCONCLUSIVE as an absolute claim**.

## What changed

See the detailed documents:
- [driving-and-transport.md](driving-and-transport.md): manual driving, cameras, Auto Drive, the taxi, and the defects the journey test found.
- [expansion-tiles.md](expansion-tiles.md): the district audit, the east tile, streaming.
- [performance.md](performance.md) (top section): measurements.
- [vehicle-collection.md](vehicle-collection.md#licence-verification-2026-10-26): licences.

### Phase 1: performance
- **Measured with a new motion benchmark** (`tests/perf/wuse2-motion-bench.spec.ts`): GPU timer queries, long animation frames with the script responsible, renderer counters and CPU load per scenario, plus production-build A/B.
- **The app re-rendered 10 times a second while the player moved** (position in React state). Fix: `<WithPlayer>`, one shared snapshot for the pieces of UI that need it. In the dev build, React scheduler time fell from 1.91 s to 0.12–0.43 s per 10 s of walking, and from 5.22 s to 0.06–2.23 s per 10 s of driving.
- **The minimap** now moves one memoised group: 596 → 312 ms of render time per 5 s of driving (dev).
- **Production build A/B** (three interleaved pairs): no measurable fps change. Walking and driving on the HD 620 are **GPU-bound**: 17–24 ms GPU per frame against 16.7 ms. The GPU cost is spread over many layers, with no single offender. Shadows are cheap: about 1–1.5 ms per re-render, at 3–6 re-renders per second. Going faster needs fewer details, which this stage ruled out.
- **Taxi dispatch** main-thread time: 854 → 262 ms (bounded search; one shortest-path tree per exit node, with identical routes).

### Phase 2: manual driving
- Frame-rate-stable physics (sub-steps).
- Eased pedals and progressive acceleration.
- Per-car steering rate.
- Collision loss by impact angle.
- Sliding along kerbs; a car is never stuck off the road.
- Stuck detection, with an explicit "Move car back onto the road" action.
- Chase camera behind the car (ahead when reversing).

### Phase 3: Auto Drive
- **Turnaround order:**
  1. a legal route that leaves the way the car faces (no U-turns);
  2. a simulated multi-point turn, accepted only within width and obstacle limits;
  3. the long way round;
  4. an instruction.
- **On the way:** it waits behind obstacles, passes them where the whole manoeuvre is clear, and resumes by itself.
- **Recovery:** it re-plans after losing the route.
- **Arrival:** it pulls over toward the kerb.
- **Routing is clipped to the mapped road surface.** The OSM ways ran for kilometres past it, and routes could be planned there.

### Phase 4: taxi
- Pickup chosen so the ride leaves the way the taxi faces. Through roads are preferred (up to 90 m) over car-park aisles.
- Spawns out of the player's sight when possible.
- One fresh route when held up. Drops off within 40 m of the destination when blocked there.
- Drives off and is removed out of sight, instead of vanishing.
- The payment rules are unchanged: charged once at boarding, refunded on failure. The journey test checks that a blocked ride is refunded.

### Phase 5: expansion
- **Audit** of the FCT districts and of the eight squares around the window.
- **The east tile** (`wuse2-e1`), from OSM, Open Buildings, Copernicus and Microsoft footprints, by the same pipeline:
  - 247 buildings and 97 roads;
  - 204 heights (approximate); 4 OSM traffic signals and 1 bus stop.
- **Streamed in and out** as the player moves:
  - continuous ground and roads across the seam;
  - the road network, routes, taxi, map and HUD (with the district from OSM boundaries) include it;
  - unloads with no colliders left.
- Maitama, Wuse I, the CBD and Garki stay **mapped-only** (not playable).

### Phase 6: city realism
- Traffic signals and bus stops drawn **only where OSM has them**: 4 signals at Aminu Kano Crescent / Kashim Ibrahim Way, and one bus stop in each area.
- Signal heads are unlit, because timing is not in the data.
- No crossings or traffic calming lie inside the two squares, so none are drawn.
- No invented names or landmarks.

### Phase 7: licensing
- **Verified against the source pages:** W201, GR Corolla, Firebird, E36.
- **Unresolved:**
  - Century: "from 3D Warehouse" by another author; has a `vehiclelights128` material;
  - Supra: `jester` materials, a likely game conversion.
- **Release gate:** `assets/licences/vehicles.json` plus `tools/release/check-licences.mjs` block `npm run build:release` (tested). Dev is unaffected; no car was removed.
- **Credits** now say the models were modified.
- **Trademarks** are flagged for legal review.
- The Buick, `corolla.glb`, Hiace and Silver Lightning are not shipped (tested).

## Final regression

Final run, 2026-10-27 04:30, after the last physics and Auto Drive fixes. CPU was still under heavy load from other processes, so the pass/fail results hold but timings are INCONCLUSIVE.

| Check | Result |
|---|---|
| TypeScript, build | OK |
| Geo tests | **154/154** (125 before) |
| Release licence gate | Exits 1: blocks `build:release` while Century and Supra are unresolved (intended) |
| QA, desktop / phone portrait / phone landscape | **82/82, 82/82, 82/82** (75 checks before, 73–74 passing) |
| Journey (`abuja-journey.spec.ts`), both directions: Auto Drive from the Estate across the link into Wuse II and back, taxi | **20/20** |
| Full suite (`chromium-*`) | 35 passed, 1 failed, 12 skipped. This was run at 03:46, **before** the last fixes, and not rerun since. The failure (01-entry-layout at 812×375, a blank first frame) passed on rerun and does not touch driving code |

An earlier run (03:11–03:46) failed Auto Drive to Wema Bank on desktop, and 4 of 20 journey checks (a car held with one corner over the road edge). That led to the back-up recovery, the end of pulling over in lanes under 6 m, and the kerb slide rate fix. The 04:30 run is after those changes.

## Limitations

- **One expansion tile only** (`wuse2-e1`). Maitama, Wuse I, the CBD and Garki are mapped-only and not playable. Seams between two tiles are not supported yet: one tile joins the Wuse II window.
- **The tile has no places** (no shops or destinations), only buildings, roads, 4 signals and a bus stop.
- **GPU-bound on the HD 620** (17–24 ms per frame). With the tile loaded, about 600k triangles and a heap of about 710 MB, against 352 MB without it. A level-of-detail pass for tiles is the next performance task.
- **Placing the player** into a tile that is not loaded yet is clamped to the loaded area (teleport only; walking and driving stream it in).
- **Licences:** Century and Supra are unresolved; release packaging is blocked until they are cleared or replaced.
- **Signal heads are unlit** (no timing data), and pole positions at the kerb are approximate.
- The DEV-only global `__autoPlan` (last Auto Drive plan, for tests) stays in place; it is not in production builds.
