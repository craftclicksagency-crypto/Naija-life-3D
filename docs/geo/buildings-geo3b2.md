# GEO-3B.2: building massing and medium-distance facades (representative sample)

This work is in the dev viewer only (`?geoGreybox`); the playable street is unchanged, and the production build contains none of
this code or its textures (checked). The style system is applied to a sample of five
footprints near the Alexandria Crescent junction. The other 188 stay grey-box until the sample is
approved.

| OSM id | Archetype (ESTIMATED) | Why |
|---|---|---|
| 1274785907 | H, house | Untagged, Open Buildings height 5.5 m |
| 176919880 | P, plaza | Untagged, Open Buildings height 9 m. No storefronts, because it is untagged |
| 1280251504 | C, low commercial | `building=commercial`, 2 OSM levels; concave L-shape (tests the roof builder) |
| 1199776974 | R, modern retail | `building=retail`, 2 OSM levels |
| 1279904793 | U, unknown height | No height source. Striped 6 m PLACEHOLDER volume |

Code: `apps/client/src/dev/geo/buildingKit.ts` (pure rules and geometry, tested in Node) and
`apps/client/src/dev/GeoBuildings.tsx` (shaders, textures, camera presets).

## Rules (from the approved style kit and the approval notes)

- **Footprints (VERIFIED)** are never moved or simplified. Walls stand on every footprint vertex
  (tested for all 193).
- **Archetype (ESTIMATED)** comes from the building's own height, area and OSM `building=*` tag,
  and is labelled as an estimate in the Evidence view. It is not a verified building use.
- **Storefronts** appear only where OSM tags the building `commercial` or `retail` (tested).
  They go on walls facing a road centreline within 30 m. Signs are blank generic panels.
- **UNKNOWN height**: the 22 buildings without a height keep that status. Their placeholder volume
  is striped red and white and is never styled as a real building (tested).
- **Heights.** An Open Buildings height is the top of the building, so the ridge never exceeds it
  (tested). For heights from OSM `building:levels` × 3.2 m, the levels set the storeys and the
  roof or parapet is added above them. This is ARTISTIC and recorded in the building's notes.
- **Storeys (ESTIMATED)**: round((height − roof rise − 0.45 m plinth) / 3.0 m for houses or 3.3 m
  otherwise), or the OSM level count. Floor lines are spaced evenly between the plinth and the eave.
- **Roofs (ARTISTIC form and colour)**: hipped at 18°, clamped to 12–26° to fit the height. For a
  wide footprint the rise is capped at 3 m, so the roof is a hip around a flat deck (truncated
  hip). Convex footprints get an exact hipped roof. Right-angled concave footprints (60 of the 63
  non-quad footprints) get overlapping hipped blocks that meet in valleys, like cross-hipped Abuja
  roofs. Other concave shapes fall back to a flat roof behind a parapet (none in the current data).
  The overhang is 0.7 m, with a 0.22 m fascia. No roof vertex lies more than 1.03 m outside a wall
  (tested).
- **Variation (ARTISTIC)** uses the style-kit proportions and is seeded by OSM id, so it is
  deterministic (tested).

## How it is drawn (performance)

- All styled walls are one merged mesh, and all roofs another. The five sample buildings add 2
  draw calls and 208 triangles. All 193 footprints would be about 8,000 triangles (budget test:
  under 12,000).
- Windows, sills, floor slab edges, plinths, doors, storefronts, roller shutters, sign bands and
  burglar bars are drawn in the wall shader, with no extra geometry. Fine detail (burglar bars,
  the roof's box-profile ribs) fades out when it gets smaller than a few pixels, so distant
  buildings cost no more geometry and do not shimmer. This is the medium-distance level of detail; meshes for near
  detail belong to GEO-3B.3.
- The textures are the 12 CC0 style-kit sets in three texture arrays (colour 512 px, normal
  512 px, roughness 256 px): one sampler per map for every building, which serves the same purpose as an atlas
  but without seams.
- Lighting (ARTISTIC):
  - The sun is set to late November, about 10:00 (south-east, 50° high).
  - Shadows use a 2048 px map over 300 m around the sample.
  - The sky environment map is generated procedurally from a gradient, with no HDRI download.
  - All three changes apply to the whole dev viewer.
- Measured on this PC (Intel HD 620, Chrome, 60 Hz display), `tests/perf/geo-buildings.spec.ts`:
  60 fps, p95 frame time 17 ms, 19 draw calls at 1280 × 720 and on the mobile emulation at 780 × 1688.
  One run measured 30–36 fps in the overview, with the styled sample both on and off. Repeat runs in the same
  configuration measured 60 fps, so that dip came from the machine state, not from the buildings. The HD 530
  has not been tested (GEO-3B.5).

## Evidence view

| Colour | Truth level | Shows |
|---|---|---|
| Green | VERIFIED | Footprint outline at the ground |
| Amber | ESTIMATED | Walls, plus the eave outline: height, storeys and floor lines |
| Blue | TYPICAL | Windows, doors and storefronts |
| Purple | ARTISTIC | Roof form and colour |
| Red and white stripes | UNKNOWN | Height placeholder |

A label above each building gives the archetype (ESTIMATED), the storey count or UNKNOWN, and
whether its shops come from the OSM tag.

## Checks

- `npm run test:geo`, `tests/geo/buildings.test.ts`, eight checks over all 193 footprints:
  - storefronts only where tagged;
  - UNKNOWN heights kept;
  - archetype counts H 101, C 18, P 45, R 4, O 3, U 22;
  - walls on every footprint vertex, with footprints unmodified;
  - ridge within Open Buildings heights;
  - roofs within the overhang;
  - consistent triangle winding;
  - geometry budget and deterministic variation.
- `tests/perf/geo-buildings.spec.ts`: street-level and overhead screenshots of each sample
  building, an overview, the Evidence view and a top view. It also measures frame rate with the sample styled and as grey-box.
  Screenshots are saved in `test-results/visual/geo-buildings/`.

## Known limits (for review)

- The gable-front pediments of the C archetype in the style kit are not modelled yet. C uses a
  hipped roof.
- There is no ridge capping, gutter or downpipe geometry yet; those are near detail (GEO-3B.3).
- Compound walls and gates are not part of this step.

## Near-camera geometry (GEO-3B.2, second step)

On the four sample buildings that have a height, real geometry replaces the painted facade near the camera (`apps/client/src/dev/geo/buildingDetail.ts`):
- **Windows:** openings cut into the walls, with reveals, aluminium frames, sliding sashes, glass panes with gaskets, dim interiors, some curtains, precast sills, and ground-floor burglar bars on the house.
- **Doors:** steel doors with raised panels and handles.
- **Shopfronts (tagged buildings only):** mullions, transoms, roller shutters, columns between the bays, and blank sign bands.
- **Entrances:** recessed glazed entrances.
- **Retail glazing:** ribbon and curtain glazing with mullion caps.
- **Masses and roof edges:** floor bands, plinth ledges, parapet coping, entrance steps (only where the road is well clear), soffits and ridge caps.

The UNKNOWN-height placeholder gets no near detail.

- **Truth levels:** all these elements are TYPICAL or ARTISTIC.
- **Footprints:** unchanged, and walls stand exactly on them.
- **Height limits:** ridge caps and coping stay within the recorded height or the massing top.
- **Roads:** nothing reaches roads or sidewalks (`tests/geo/building-detail.test.ts`).

**Level of detail.** The near geometry and the shader facade share one set of opening rules, so they agree, including the shutter and sign choices. Between 80 and 100 m they are cross-faded with a per-pixel dither; architectural masses are drawn at every distance. Measured image difference between the near-on and near-off versions is a mean of 0.15–0.82 grey levels (out of 255) from 60 to 120 m (`tests/perf/geo-lod-transition.spec.ts`).

**Glass.** The glass body is transparent while its reflection keeps full strength (premultiplied output, no extra render pass). Reflections come from the procedural sky environment, which now includes a generic, ARTISTIC low skyline and tree line rendered once at start-up.

**Cost (HD 620, under heavy background CPU load).**
- Near triangles: house 4.4k, plaza 14.7k, commercial 7.1k, retail 16.9k.
- Draw calls: 4 more per building whose near set is active.
- Frame time: the uncapped median difference at the street views was within measurement noise (under 1 ms). Single samples varied from 3 to 13 ms in the same configuration.
- Texture memory: unchanged at 36 MB.
- HD 530: not yet tested.

## Full benchmark (all 193 footprints)

The style system now covers every footprint. 171 buildings with a height get the facade and
near-detail system, and the 22 UNKNOWN-height buildings remain striped placeholders with no
invented detail. The playable game is unchanged: the production build contains none of this code,
textures or worker.

**How it stays light**
- **Far version (every building):** the shader facade.
  - Walls in 240 m chunks, plus one merged mesh each for roofs (with soffits and ridge caps) and for the
    always-visible masses (shop columns, sign bands, parapet coping): about 23,000 triangles.
  - Distant pixels (over 150 m) skip texture reads and fine weathering.
  - Normal and roughness maps are read only within 60 m.
- **Near detail:**
  - Built per 60 m cell (83 cells) by a Web Worker when the camera comes within range, with no
    main-thread hitch.
  - Each built cell is 4 draw calls; at most 18 cells are kept in memory.
  - A cell switches to near detail within 45 m and back beyond 52 m. The gap prevents flicker.
  - The far facade of a near cell is removed in the vertex shader, so no material uses
    `discard` and the GPU's early depth test is never disabled.
  - At the switch the image changes by a mean of 1.2–1.4 grey levels, with 1.3–2.1% of pixels
    visibly different (`tests/perf/geo-lod-transition.spec.ts`).
  - All near detail together would be 0.92 M triangles, but only nearby cells are ever resident
    (typically 15k–90k triangles).
- **Sun shadows:** the shadow map is re-rendered only when something changes. The 300 m shadow
  area follows the camera target, and filtering is PCF.
- **Road and sidewalk clearance:** nothing within 0.5 m of the ground stands on a GEO-3A road surface
  or sidewalk. Steps, plinth ledges and shop columns are left out where a sidewalk meets the wall.
  Sills may project 5 cm, and eaves, soffits and signs above 2.4 m may overhang (tested on all 193).
- **Low buildings:** door heads scale down for very low buildings (kiosks), so they never reach the eave.
- **Load:** the near-geometry generation code is about 0.3–0.6 s at load in the viewer, then on demand.

**Measured on this PC.** Intel HD 620 at 1280 × 720 with vsync, while other apps kept the CPU at
62–97% (`tests/perf/geo-buildings-full.spec.ts`):

| View | fps | p95 ms | Draw calls | Triangles | Near detail |
|---|---|---|---|---|---|
| street | 40.5 | 50.0 | 35 | 170k | 2 buildings |
| junction | 47.6 | 37.5 | 33 | 148k | 2 |
| overhead | 35.3 | 51.5 | 30 | 158k | 6 |
| top | 37.7 | 51.0 | 57 | 198k | 5 |
| plaza street | 33.3 | 51.2 | 44 | 183k | 12 |
| retail three-quarter | 31.3 | 50.7 | 30 | 185k | 5 |

- **Texture memory:** 36 MB (unchanged).
- **75% resolution:** in the cost probe, about +40% frame rate on dense views.
- **Mobile emulation** (780 × 1688 at 2×): 26–48 fps.
- **GEO-3A road spec:** its p95 < 50 ms check now fails by a hair, at 50.0 ms (desktop street)
  and 50.2 ms (mobile overhead).

## Frame-pacing stabilisation

The investigation used `tests/perf/geo-frame-pacing.spec.ts`, which records per-frame timings with
renderer counters, subsystem events, long tasks, render-call CPU time and heap size, plus Chrome
traces.

**Causes found and fixed.** None of these fixes changes the appearance: the mean pixel difference
from the approved screenshots is at most 0.16 grey levels.
1. **Dynamically indexed uniform arrays in the facade shader.** These were per-pixel layer data
   and a 128-entry near-cell flag array read per vertex. ANGLE/Direct3D 11 expands them into
   branch chains, which:
   - made dense views GPU-bound (plaza street 33 fps, retail three-quarter 31 fps);
   - made the shaders take seconds to compile.

   They are now read with `texelFetch` from small data textures, and one wall program serves
   every wall mesh.
2. **Shader compilation on the main thread.** A trace showed `GetProgramiv` waits totalling
   13 s at startup, and the near-detail materials compiled on first approach (a 591 ms stall).
   All building programs are now compiled with `KHR_parallel_shader_compile` (`compileAsync`).
   Buildings appear once their programs are ready (about 3–9 s after load), with no frozen frames.
3. **Shadow-map re-renders during movement.** There were 1,866 in a 268 s street flight. The
   shadow area now moves on a 32 m grid, and cell changes are coalesced to at most one render
   per second, bringing it to 223–227.
4. **Texture decoding.** The 36 images were decoded sequentially on the main thread (about 11 s).
   They are now decoded in parallel with `createImageBitmap` (about 2–4 s), and the upload is
   explicit (about 0.1–0.2 s).
5. **Display.** p95 was computed over 0.5 s windows of about 30 frames, so one hitch read as
   p95 > 50 ms even at 60+ fps. The display now uses a rolling 5 s window with median, p95, p99,
   maximum and a count of frames over 50 ms. It matches the recorder to within about 1 ms.

**Measured on this PC.** HD 620, 1280 × 720, vsync, frame-pacing spec; static views have 2–6 s of
warm-up, then 8 s of recording:

| View | Before: fps / p95 / max | After 100 %: fps / median / p95 / p99 / max | After 75 %: fps / p95 / max |
|---|---|---|---|
| street | 52.9 / 27.8 / 91 | 60 / 16.7 / 18.7 / 21.5 / 26 | 60 / 18.1 / 22 |
| junction | 49.1 / 35.1 / 178 | 60 / 16.7 / 18.4 / 20.7 / 25 | 60 / 19.0 / 25 |
| plaza street | 33.1 / 50.8 / 219 | 59.9 / 16.7 / 19.3 / 20.5 / 29 | 60 / 18.3 / 23 |
| retail three-quarter | 31.4 / 50.6 / 256 | 60 / 16.7 / 18.2 / 20.7 / 23 | 60 / 19.4 / 23 |
| overhead | 37.5 / 44.4 / 128 | 60 / 16.7 / 18.3 / 20.7 / 25 | 60 / 17.9 / 22 |
| top | 34.9 / 45.3 / 202 | 60 / 16.7 / 18.6 / 21.5 / 28 | 60 / 18.0 / 28 |
| street flight, 268 s | 50.4 / 36.3 / 290 | 49.8–51.1 / 17.3 / 35.6–37.3 / 51–52 / 284–505 | 60 / 18.2 / 30 |

**Remaining.**
- **Flight at 100 %.** The flight still has 145–162 frames over 50 ms in 268 s. 118 of 145 coincide
  with no event of ours. They cluster in the heaviest stretches of the route (down to 29 fps
  locally), which means GPU throughput on this HD 620. At 75 % the flight has none.
- **Startup.** There are about 1–2 s of main-thread work: building geometry (run twice in
  development by React StrictMode) plus the GEO-3A terrain and roads.
