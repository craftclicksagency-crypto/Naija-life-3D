# Adding an Abuja district

You add data and one loader; core gameplay is not rewritten. Wuse II is the template.

1. **Collect data.**
   - OSM footprints and roads (with names, classes, lanes, one-way).
   - Heights (Open Buildings 2.5D or better).
   - Terrain (Copernicus DEM).
   - Use the same NL-WUSE2-TM frame (`packages/shared/src/geo.ts`).
   - Run `tools/geo/build-benchmark.mjs` and `build-roads.mjs` for the new bounds.
   - Record licences and attribution (ODbL for OSM).
2. **Registry.**
   - Change the district's `planned` record in `worldRegistry.ts`: set `bounds` (data extent, VERIFIED), `coverage`, `mapData`, `roadGraph`, `landmarks`, at least one `spawn` (test that it lies on a sidewalk), `entry` and `status`.
   - Run `npm run test:geo`; `validateRegistry()` must pass.
3. **World module.** Create `apps/client/src/world/<district>/<District>World.tsx`, following `Wuse2World.tsx`:
   - render the environment;
   - register physics with `registerXBase()`;
   - add the district colliders when the plans arrive;
   - set `setDrivableArea`;
   - place drivable cars from `laneSpawns`;
   - register the places' interactables;
   - call `onReady`.
4. **Loader.** Add one line to `WORLD_LOADERS` in `world/worldLoaders.ts` (a lazy import).
5. **Places.**
   - Import OSM points of interest with `importOsmPlaces` (names and positions VERIFIED with element citations).
   - Add generic gameplay places only as `fictional: true` with generic names.
   - Choose the interaction level per place.
6. **Environment rules.** The district plan (`world/wuse2/geo/district.ts`) is data-driven (kerbed streets, compounds, commercial frontages), so new districts reuse it. Tune `streetProfile` per road class if needed.
7. **Tests.**
   - Copy `tests/geo/district.test.ts`, `road-graph.test.ts` and the world-registry checks for the new data.
   - Add the district to `tests/perf/wuse2-play.spec.ts` (spawn, walk, collide, drive, interact, travel, save).
8. **Connections (later).** When road and terrain data join two districts, list them in each other's `connectedTo`. Streaming can then load the neighbour's chunks near the border instead of a loading transition, since both share the same frame.

Do not invent coordinates, heights, names or opening hours. Unknown data stays `null` or NOT_COLLECTED.

## Expansion tiles: growing the Wuse II area square by square (2026-10-27)

A 600 m square next to the Wuse II window (or next to a built tile) is added with the same pipeline in tile mode; no new world module is needed. See [expansion-tiles.md](expansion-tiles.md) for the first one (east, `wuse2-e1`) and the audit behind the choice.

1. **Choose the square from evidence:** `node tools/geo/audit-districts.mjs` (OSM coverage per district and per neighbouring square, roads crossing the shared edge).
2. **Register it** in `tools/geo/tiles.mjs`: `id`, `name` (OSM street names only), `offset` in whole windows ([1, 0] east, [0, −1] north) and `districtId`.
3. **Fetch and build**, each step with `GEO_TILE=<id>`:
   ```
   node tools/geo/fetch-osm.mjs; node tools/geo/fetch-dem.mjs; node tools/geo/fetch-imagery.mjs
   node tools/geo/fetch-ms-footprints.mjs; node tools/geo/fetch-heights.mjs
   node tools/geo/align.mjs; node tools/geo/estimate-heights.mjs; node tools/geo/build-benchmark.mjs
   node tools/geo/build-roads.mjs; node tools/geo/build-district-plan.ts
   ```
   Then run `node tools/geo/build-tile-index.mjs` without `GEO_TILE`. In tile mode:
   - raw data and manifests go to `data/geo/tiles/<id>/` and the game data to `apps/client/public/geo/tiles/<id>/`;
   - heights use Wuse II's vertical reference;
   - buildings already in Wuse II's data are skipped;
   - the side facing Wuse II reaches 5 m into it, where Wuse II's road surface stops.
4. **The game streams it** (`world/wuse2/tiles/GeoTiles.tsx`): nothing else to register.
5. **Tests:** extend `tests/geo/tiles.test.ts` (adjacency, terrain edge, duplicates, seam surfaces, a route across the seam) and §15b of `tests/perf/wuse2-play.spec.ts`.

Seams are only built against the Wuse II window today. A tile next to another tile (for example north-east of the east tile) needs the same 5 m reach toward that tile: extend the `seam()` rule in `build-roads.mjs` and `deriveTile` to use the neighbour's data.
