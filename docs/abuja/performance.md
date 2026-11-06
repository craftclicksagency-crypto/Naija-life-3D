# Performance report (Abuja open-world foundation)

**Machine:** Intel HD 620 laptop, Chrome with the GPU enabled, desktop project 1280 × 720 at a pixel ratio of 1; mobile project 390 × 844 at 3×, emulated on the same GPU.

Every run below had heavy background CPU load from other applications (Chrome, a Codex runtime, Adobe): 27–100 %, usually 80–100 %. **Every frame-rate comparison is therefore INCONCLUSIVE.** Load was never quiet enough for a controlled measurement. Resolution was never reduced.

## Driving optimisation stage (2026-10-26/27)

**New tool: `tests/perf/wuse2-motion-bench.spec.ts`.** It runs the same scenarios in the same order each time: cold and warm entry, standing, walking, sprinting, manual driving on the longest straight near the spawn, and Auto Drive on a ~250 m route, each for 10 s. Per scenario it records:
- frame times: fps, p50/p95/p99/max, frames over 33 and 50 ms;
- **GPU time per frame** (`EXT_disjoint_timer_query_webgl2`, supported on this HD 620 / ANGLE D3D11), split by whether the frame re-rendered the shadow map;
- **long animation frames** (LoAF API) with the scripts responsible;
- draw calls and triangles, shadow renders, shaders compiled, geometries and textures added, JS heap;
- CPU load before and after (above 50 % flags the run INCONCLUSIVE).

`PERF_TARGET=prod` measures the production build: entry, standing, walking and sprinting, keyboard only. A/B against another build: `PERF_PREVIEW_CWD=<its apps/client> PERF_PORT=<port>` (see `playwright.perf.config.ts`). CPU load was 55–100 % in **every** run (the Claude desktop app itself was the largest user), so all numbers below are **INCONCLUSIVE as absolute claims**. The comparisons interleave runs (A, B, A, B) to share the conditions.

### Where main-thread time went (dev build, attribution)

| 10 s scenario | Long-frame script time | of which React's scheduler | Frames > 50 ms |
|---|---:|---:|---:|
| Walking, before | 2.44 s | 1.91 s | 22 |
| Walking, after | 0.89–1.85 s | 0.12–0.43 s | 8–19 |
| Manual driving, before | 7.07 s | 5.22 s | 58 |
| Manual driving, after | 3.65–3.79 s | 0.06–2.23 s | 34–37 |

**Cause:** the app kept the player's position in React state (10 Hz). Every update re-rendered the whole app, and with it the 3D scene's React tree.

**Fix:**
1. `<WithPlayer>` (`engine/WithPlayer.tsx`): one shared 10 Hz snapshot read by each piece of UI that needs it (HUD, minimap, prompts, panels). A tick is one commit for those parts only. Counted with a React commit hook: App renders once in 5 s of walking instead of 10 times a second.
2. The minimap (`ui/GeoMap.tsx`) draws roads, the unmapped shade, the route and street names in map coordinates inside one group moved by the centre. Its road and label layers are memoised, and labels are placed again only after the centre has moved an eighth of the view. Measured minimap render time in the dev build: 596 → 312 ms per 5 s of driving.

**Production build A/B (three interleaved pairs, desktop):** no measurable change in fps. Standing ~56, walking 45–50, sprinting 42–46 fps for both builds, within run-to-run noise. Production React is several times faster than the dev build, so the HUD work it removed was small there.

### GPU: the limit on this machine

GPU time per frame (dev build, timer queries): standing at the spawn 15–16 ms, walking 17–21 ms, driving 22–24 ms. A 60 fps frame has 16.7 ms. **Walking and driving are GPU-bound on the HD 620**, which is why CPU savings did not raise fps.

Hiding one layer at a time at the spawn, without shadow updates (variance ±1.5 ms between runs):

| Layer | GPU time saved | Draw calls | Triangles |
|---|---:|---:|---:|
| Road surfaces (`geo-roads`) | 2.0 ms | 10 | 92 k |
| Building trim (`kit-trim*`) | 1.7 ms | 39 | 29 k |
| District environment (walls, gates, hedges) | 1.3 ms | 7 | 73 k |
| Roofs, walls | 0.8, 0.6 ms | 1, 9 | 10 k, 2 k |
| Near-detail cells, the boutique, furniture, vegetation, parked cars, places, the player, terrain | ≤ 0.4 ms each | | |
| Re-rendering the shadow map in that frame | +1.0–1.5 ms | | |
| Everything named hidden (terrain, sky, the frame itself) | about 8 ms remain | 8 | 56 k |

The cost is spread over many layers, with no single offender. Shadow updates are cheap: frames with a shadow update cost 2–4 ms more GPU time at p50 than frames without. The game's own rate was 3–6 per second while moving, counted at the source. Bringing walking under 16.7 ms on this GPU would need fewer details or shorter detail distances, which this stage ruled out ("no visual defects", "do not reduce resolution"). The candidates are recorded under limitations: merge the 39 trim draws, and give the district walls a cheaper far version.

### Taxi dispatch cost

Finding a pickup and spawn for the visible taxi took up to 854 ms of main-thread time after the network was clipped, under load in the dev build. Bounded searches (cheap checks first), one pass for hidden-or-visible spawns, and one shortest-path tree per exit node in `routeBetween` (identical routes, 0.39 → 0.23 ms per heading-aware route in Node) brought it to **262 ms**.

### Entry

Production build, desktop: cold entry (empty HTTP cache) 21–24 s, warm 8–11 s, for the baseline and the new build alike. One cold run of 47.7 s overlapped another test and is discarded.

## Connected Abuja stage (2026-10-26, later)

`tests/perf/wuse2-play.spec.ts`, dev server, browser pane parked, CPU 51–79 % from other applications. **INCONCLUSIVE** as absolute figures.

| | Desktop | Mobile (3×) |
|---|---|---|
| Enter World → Wuse II ready (dev) | 12.1 s | 6.8 s |
| Minimap tap → full map | 156 ms | 223 ms |
| Map redraw median / max (national · states · Abuja · street) | 1.6/8.3 · 2.1/7.2 · 1.6/3.3 · 2.3/7.5 ms | 1.4/20.7 · 1.2/5.5 · 1.4/2.1 · 1.6/3.0 ms |
| Route calculation (Abuja network, walk/drive, across the link) | 0.74 ms | 1.37 ms |
| Walking, first person | 59.3 fps, p99 24.4 ms, 77 calls / 270k triangles | 60.0 fps, p99 23.6 ms, 54 calls / 242k |
| Walking, third person | 58.3 fps, p99 28.7 ms | 60.1 fps, p99 23.9 ms |
| Abuja Estate (with the link road) | 48.5 fps, p99 79.7 ms (two long frames) | 59.8 fps, p99 23.4 ms |
| Walk Wuse II → Abuja Estate along the link (incl. ≈ 6 s walking) | 11.2 s | 9.9 s |
| Walk Abuja Estate → Wuse II (incl. walking and the Wuse II load) | 8.9 s | 8.8 s |

- **The link road** costs 3 draw calls plus 2 sign meshes in each world.
- **Collision:** with the link's corridor polygons, collision stays at about 0.031 ms per frame.
- **The places registry** is 2.0 MB in 39 files. The map loads the landmark layer and the player's state first, and other states only when needed.
- **Measurement note:** the in-app browser pane must be parked during measurements. While it rendered the game, the game suite took 2.6 h instead of about 27 min, and touch-steered tests failed.

## National map and transport stage (2026-10-26)

### Wuse II loading: what was slow, and what changed

Measured with `tests/perf/wuse2-load-probe.spec.ts` (resource timings, long tasks) and `tests/perf/wuse2-load-profile.spec.ts` (CPU profile). CPU was at 82–100 % throughout, so every figure here is INCONCLUSIVE in absolute terms.

| Finding | Evidence | Change |
|---|---|---|
| The district colliders (walls, gates, posts, trees, frontages) waited for the worker's **mesh build**, although they only need the precomputed plan | Worker build 42–59 s; colliders 73–82 s after choosing Wuse II | The worker posts the plan first: colliders now arrive **33 ms (desktop) / 14 ms (mobile)** after entering. The meshes follow in the background |
| The mesh build also built parked-car meshes that are masked out while vehicle models are withheld | `districtMeshes.ts` vehicles loop | Skipped while `VEHICLE_MODELS_ACTIVE` is false |
| three.js synchronous shader error checks stalled on the GPU driver | 4.0 s in `getProgramInfoLog` in the profile | `renderer.debug.checkShaderErrors` only in development |
| The road-distance query built string grid keys at every step | 0.9 s in `siteFns.ts` | Numeric keys (identical results; geo tests unchanged) |
| The dev server inflates load times (module waterfall: 18.6 s idle in the profile) | Dev cold 38–44 s vs production 7.2 s | Production is the reference |

**Production build** (`PERF_TARGET=prod`, desktop, CPU 87–100 %):
- choose Wuse II → "Enter World" ready: **7.2 s cold, 4.7 s warm**;
- colliders 1.0 s / 0.3 s later.

**Remaining:**
- about 6.5 s of main-thread long tasks on a cold load (building and street geometry);
- the background mesh build, which takes tens of seconds under this load. The district far mesh and the near detail appear when it finishes; colliders do not depend on it.

### Map and gameplay (`tests/perf/wuse2-play.spec.ts`)

| | Desktop | Mobile (3×) |
|---|---|---|
| Minimap tap → full map drawn | 0.48–0.91 s | 0.46 s |
| Map redraw per frame, median / max (national · states · Abuja · street) | 2.2/4.3 · 1.2/3.1 · 1.4/4.4 · 1.8/4.4 ms | 1.4/8.8 · 0.8/1.7 · 0.9/2.3 · 1.8/8.4 ms |
| Walking, first person (same spot) | 60.0 fps, p99 21.7 ms, 76 calls / 268k triangles | 60.1 fps, p99 25.2 ms, 53 calls / 240k |
| Same spot, third person | 50.6 fps, p99 73.1 ms (CPU 100 %) | 58.7 fps |
| Abuja Estate | 59.8 fps | 59.9 fps |

- **The national map is lightweight:**
  - 66 KB at first open; detail layers (368 + 42 + 23 KB) load only when the view needs them.
  - Nothing is added to the 3D scene, and the 3D view is paused while the map is open.
- **No nationwide road geometry is loaded.** Streets exist only for the playable area.

## Camera, vehicle, map and travel redesign (2026-10-25)

All measurements below were taken at the same street spot (the taxi rank), first person, in `tests/perf/wuse2-play.spec.ts`.

| | Desktop | Mobile (3×) |
|---|---|---|
| Choose Wuse II → "Enter World" enabled | 10.1 s | 6.6 s |
| Walking, first person | 58.1 fps, p99 35.2 ms, 1 frame > 50 ms, 76 calls / 271k triangles (CPU 74 %) | 60.2 fps, p99 26.9 ms, 0 > 50 ms, 53 calls / 243k (CPU 70 %) |
| Same spot, third person (A/B) | later run at 100 % CPU: first person 35.4 fps, 75 calls / 271k; third person 29.5 fps, 78 calls / 321k | 59.7 fps, p99 30.8 ms, 56 calls / 293k (CPU 100 %) |
| District plan ready (worker) | 137 s at 100 % CPU in that later run. Two earlier runs exceeded 120 s and timed out, so the test now waits up to 300 s | — |
| Abuja Estate after the move | 59.8 fps, p99 26.3 ms (CPU 91 %) | 60.2 fps, p99 22.5 ms (CPU 94 %) |

- **First person costs nothing extra.** At the same spot it drew slightly fewer calls and triangles than third person: the character is hidden, and the view is lower.
- **Draw calls vary with the view.** Desktop (76) and mobile (53) differ because the 16:9 landscape view takes in more of the district than the portrait one. The previous stage's 36 was a third-person view in a different direction, so it is not comparable.
- **The minimap and phone map are SVG.** They add no WebGL draw calls.
- **Vehicles withheld.** No car models are loaded or drawn, and the GeoDistrict parked-car layer is masked (same draw calls, fewer visible vertices).
- **Frame rates are INCONCLUSIVE** (background CPU 70–100 %). Resolution was not reduced.

## Wuse II in play (`tests/perf/wuse2-play.spec.ts`, previous stage)

| | Desktop | Mobile (3×) |
|---|---|---|
| Choose Wuse II → "Enter World" enabled | 8.6 s | 9.1 s |
| Standing / walking at street level | 45.4 fps, p99 29.9 ms, 0 frames > 50 ms | 45.5 fps, p99 34.7 ms |
| Driving | 45.9 fps, p99 33.3 ms, 0 frames > 50 ms | 49.0 fps, p99 35.4 ms |
| Draw calls / triangles (street level) | 36 / 260k | 33 / 260k |
| CPU load during the run | 78–100 % | 27–100 % |

An earlier desktop run measured 60.1 fps both walking (39 calls, 260k triangles) and driving, with the CPU at 100 %. A third run, the worst, measured 43.1 fps walking and 35.4 fps driving, with an 89 s load time. The spread is the background load.

## What was profiled and optimised

| Item | Finding | Action |
|---|---|---|
| District planning in the worker | 4–40 s per load, and sometimes stalled for minutes under load | **Precomputed** (`tools/geo/build-district-plan.ts`, 560 KB JSON, 187 KB gzipped, with a staleness test). The worker now only builds meshes (2–16 s) |
| District draw calls | 2 per near cell (props + ground details) | **Merged** with a shader depth bias for ground details: 1 per near cell. Close-range gates view: 84 → 80 calls (viewer) |
| GPU memory after travel | +80 geometries and +18 textures per round trip: Wuse II, and Abuja Estate on remount, never freed their resources | **Fixed** (`world/DisposeOnLeave.tsx`). After Abuja Estate → Wuse II → Abuja Estate, live geometries are back to 95 (fresh: 95) |
| Collision and ground queries | 1,658 grid colliders: player resolve 4.9 µs, car circle 2.4 µs, free-space 4.2 µs, camera ray 4.5 µs, ground sample 23.8 µs | No change needed. About **0.05 ms per frame** in total (`tools/geo/bench-physics.ts`) |
| Shadows | The district is heavy, so redrawing the shadow map every frame is costly | Static map over ±80 m around the player; redrawn when the area moves or the scene changes, and at ≤ 6 Hz while the player or a car moves |
| Vehicles | The Mercedes near model is 97.6k triangles | Wuse II uses the 4k far model (seen from outside only) |
| Close-range compound views (dev viewer) | Gates camera 45 fps with the district on, 49.7 off; commercial 23.7 / 24.3 (CPU 87–100 %). Compounds ≈ 2–3 fps; no other layer measurably above noise | Already reduced last stage (60 m cells, 75 m near distance, mid-LOD trees). Still the main open item; needs a quiet-machine A/B |

## Abuja Estate

- **Travel leaves nothing behind** (`tests/perf/estate-after-travel.spec.ts`): fresh 21.1 fps, after one round trip 19.6, after two 20.4, at 99–100 % CPU. Draw calls (88) and triangles (319k) are identical before and after.
- Its absolute frame rate under this load (20–36 fps) is the existing scene's. Nothing in it was changed; the game suite's perf diagnostics are the reference for it.
