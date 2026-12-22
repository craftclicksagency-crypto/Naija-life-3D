# Abuja expansion: the audit, the east tile, and streaming (2026-10-27)

## 1. District audit (`tools/geo/audit-districts.mjs` → `data/geo/district-audit.json`)

The audit reads the local Geofabrik extract (`data/geo/raw/extract/nigeria-latest.osm.pbf`, ODbL; 55 s with the shared reader `tools/geo/pbf.mjs`) and the FCT district boundaries (OSM admin level 7). It measures **OSM data coverage, not the real world**.

### Districts within 3 km of the playable window

| District | Driving distance from the window | Drivable roads | Named | Footprints | Height or levels tags |
|---|---:|---:|---:|---:|---:|
| Wuse II | 0 m | 130 km | 52 % | 3,724 | 53 |
| Mabushi | 0 m (roads touch the window) | 70 km | 23 % | 2,024 | 1 |
| Katampe | 66 m | 122 km | 19 % | 1,164 | 0 |
| Maitama | 367 m (Aminu Kano Crescent → Aguiyi Ironsi Street) | 168 km | 54 % | 7,301 | 181 |
| Utako | 1.5 km | 88 km | 39 % | 1,351 | 3 |
| Wuse (Wuse I) | 1.6 km | 133 km | 49 % | 2,518 | 21 |

The Central Business District, Garki I and II, and Asokoro are not reachable within 3 km of driving from the window, because the network beyond it is not connected that way in the extract.

### The eight 600 m squares around the window

| Square | Footprints (height tags) | Drivable roads | Roads crossing into the window | Districts (by footprint) |
|---|---|---:|---|---|
| **East [1, 0]** | **248 (15)** | 9.4 km | **6: Aminu Kano Crescent, Banjul Street and 4 unnamed** | Wuse II 239, Maitama 9 |
| North-east [1, −1] | 233 (0) | 6.3 km | 0 (corner) | Maitama 215 |
| South [0, 1] | 122 (2) | 7.8 km | 8: Ahmadu Bello Way, Dokolo Close, Monrovia Street… | Wuse II |
| West [−1, 0] | 85 (0) | 9.9 km | 9: Nnamdi Azikiwe Expressway, Ahmadu Bello Way… | Wuse II 51, Mabushi 34 |
| North [0, −1] | 106 (0) | 5.7 km | 3 | Katampe 76, Wuse II 30 |

The other three squares (north-west, south-west, south-east) have no roads crossing into the window.

**Chosen: the east square** (`wuse2-e1`):
- It has the most footprints and the most height data.
- It has the strongest road continuity: Aminu Kano Crescent, the benchmark's own street, runs straight on into it.
- It leads toward Maitama: the north-east square, 93 % Maitama by footprint, is the natural next tile.

**Not chosen first: the south square**, because the fictional Estate Link runs there and real data would overlap it. It was built second, on 16 Dec 2026 (`wuse2-s1`, §5), with the link corridor kept clear.

## 2. The east tile: data

Built by the same pipeline as Wuse II with `GEO_TILE=wuse2-e1` (`tools/geo/tiles.mjs`, and tile mode in `lib.mjs`). Raw downloads go to `data/geo/tiles/wuse2-e1/raw` with their own manifest; outputs go to `apps/client/public/geo/tiles/wuse2-e1/`. The default pipeline still builds Wuse II unchanged: the roads rebuild identically, and the benchmark differs only in its dataset list (the manifest has gained entries since 20 October).

| Item | Source | Status |
|---|---|---|
| Roads (97 ways: centrelines, names, classes, lanes, one-way) | OpenStreetMap API, 2026-10-27 | Names and topology as in OSM. Widths are **estimates** (as in Wuse II) |
| Footprints | OSM: 247 in the tile (262 touch the square; the 15 on the seam stay in Wuse II's data only) | Positions as in OSM; 195 confirmed by an independent source (Microsoft ML footprints or the height raster), the rest **approximate** |
| Heights | OSM building:levels × 3.2 m (15), else Open Buildings 2.5D Temporal 2023 (189; raster shifted E −3 m, N −0.5 m by the alignment analysis) | 204 of 247 with a height (**approximate**); 43 unknown, drawn as the UNKNOWN placeholder |
| Terrain | Copernicus DEM GLO-30, same tile as Wuse II, **same vertical reference** (Wuse II's 494.94 m) | Approximate (30 m surface model) |
| Road surfaces, kerbs, sidewalks, markings | Derived from the centrelines (`build-roads.mjs`) | Estimated profile. The side facing Wuse II reaches 5 m into it, where Wuse II's surface stops |
| Street furniture, trees, compounds, frontages | District plan (`build-district-plan.ts`, the same rules as Wuse II) | **ARTISTIC** positions; sign names from OSM |

There are no real business names and no invented landmarks. The tile holds no places yet: the places registry's Wuse II places stay where they are, and no new place records were added for this square.

## 3. Streaming (`apps/client/src/world/wuse2/tiles/`)

| Step | What happens |
|---|---|
| Index | `public/geo/tiles/index.json` (`tools/geo/build-tile-index.mjs`): id, name, district, bounds, files |
| Load (player within **150 m** of a tile) | Fetch `tile.json` and `roads.json` (the district plan is fetched by its worker). Then register the building prisms and district colliders (ids `tile_<id>_…`) and the walkable square (`physicsWorld.boundsExtensions`), and add the tile to `tileStore` |
| While loaded | **Ground** (`physicsWorld.groundSampler`) and **camera floor**: the tile's inside it and on its surfaces in the 5 m seam strip, Wuse II's elsewhere. In the strip the terrain is Wuse II's, so the surfaces meet without a step. **Drivable area**: `setExtraDrivable`. **Road network** (`networkStore`): Wuse II's streets plus the tile's OSM ways not already in them, clipped to both surfaces with no inset at the shared edge (`surfacesOf`). **Map**: bounds and roads extended. **Drawn** by the same components as Wuse II (`TerrainMesh`, `GeoRoads`, `StyledBuildings`, `GeoDistrict`) |
| Unload (player beyond **320 m**) | Remove the colliders by prefix, the walkable square and the tile from the store (network and map revert). The meshes unmount and their GPU resources are freed (`DisposeOnLeave`). The gap between 150 and 320 m stops it loading and unloading at one spot |
| Arrival | When the player arrives with a known position (a saved game, a road arrival), Wuse II loads the tiles near it before placing the player, so nobody stands on ground that is not there yet |
| District | The HUD names the district from the OSM boundary at the player's position (`world/districtAt.ts`) |

**Positions are never reset or moved.** Everything stays in one frame (NL-WUSE2-TM), so the player and any car keep their coordinates as tiles come and go. A car parked on a tile is set on the tile's ground when it loads.

**Tests:**
- `tests/geo/tiles.test.ts`: adjacency, the shared terrain edge, no duplicate buildings, attribution, surfaces meeting at the seam, ground continuity, and a route from the spawn into the tile.
- `tests/perf/wuse2-play.spec.ts` §15b:
  - the tile streams in before the player reaches it;
  - ground and road continue across the seam;
  - network and map include the tile;
  - standing in it with the right district and no edge notice;
  - a taxi pickup inside the tile;
  - the tile streams out with no colliders or meshes left.

## 4. Limits and next steps

- **Coverage:** two tiles, so the playable area is the window plus the east and south squares (three 600 m squares). **Maitama, Wuse I, the CBD and Garki are mapped-only, not playable.** The north-east tile (Maitama) is the next step: the same commands with a new entry in `tiles.mjs`.
- **Cost:** with both areas drawn, standing near the seam renders about 460 k triangles instead of about 285 k. GPU time rises with it on the HD 620 (see performance.md). A tile's far buildings should get a cheaper far version before more tiles are added.
- **Places:** no places of the tile are interactive yet. That needs place records with verified positions first.
- **Registry:** the district registry still gives Wuse II's bounds as the benchmark window; the tile extends what is loaded, not the registry record.

## 5. The south tile `wuse2-s1` (16 Dec 2026)

Offset [0, 1], the 600 m square south of the window (x −1949…−1349, z −1005…−405). It replaces the `cbd` square that stood there until 16 Dec: 5 hand-drawn roads, an invented "Eagle Square Boulevard" and 7 game-design buildings with made-up OSM ids (99000xx, 99100xx). The district audit (§1) shows this square is Wuse II, not the Central Business District. The `cbd` tile, its feature file and `tools/geo/build-cbd-tile.mjs` are deleted (git keeps the history). **The real Central Business District stays mapped-only.**

Built with `GEO_TILE=wuse2-s1` by the same commands as the east tile (fetch-osm, fetch-dem, fetch-imagery, fetch-ms-footprints, fetch-heights, align, estimate-heights, build-benchmark, build-roads, build-district-plan, build-street-features, build-tile-index). Manifest, validation and alignment: `data/geo/tiles/wuse2-s1/`.

| Item | Source | Status |
|---|---|---|
| Roads (58 ways, 14 named) | OpenStreetMap API `map.json` for the tile's bbox, retrieved 2026-12-16 07:08 UTC (1,241 nodes, 212 ways, 4 relations) | Ahmadu Bello Way (dual carriageway), Kashim Ibrahim Way, Dar es Salaam Street, Monrovia Street, Dokolo Close, Parakou Crescent, Nairobi Street, Dakala Street, Misratah Street, Oda Crescent, Embu Street, 44 unnamed. Widths are **estimates** |
| Footprints (136) | OSM: 117 Microsoft imports, 18 hand-traced, 1 traced from Bing | Positions as in OSM; checked against Microsoft ML footprints (release 2026-02-03) |
| Heights | Open Buildings 2.5D Temporal 2023 (123; raster shifted E −2.5 m, N −0.5 m by the alignment analysis), OSM building:levels × 3.2 m (2) | 125 of 136 with a height (**approximate**); 11 unknown |
| Terrain | Copernicus DEM GLO-30, same vertical reference as Wuse II (494.94 m) | Approximate. The ground falls south of the window: up to 4.6 m below the Estate Link road next to it |
| Imagery | Sentinel-2 L2A S2B_32PLR_20251127 | 10 m true colour |
| Street features | OSM nodes in the square | None found (0) |

**The Estate Link corridor** (the fictional road from Dokolo Close to the Abuja Estate gate, `world/link/abujaLink.ts`) lies inside this square. Nothing moved: not the Estate, not the link road.
- No OSM building stands in the corridor; the nearest, way 891293852, is about 12 m from it.
- Real Ahmadu Bello Way (ways 582886063 and 582886064) crosses the fictional link at about (−1840, −952). The link walls cut it, so it has two dead ends at the corridor. The network test checks that no route edge passes through the corridor.
- `build-roads.mjs` (tile mode) draws no tile road surface inside the corridor (`corridorPolygons('wuse')`), and it adds the Wuse II roads within 30 m of the tile to the surfaces, so a Wuse II street at the seam (Ajesa Street) has no gap.
- In game, `onWuseLink` (the corridor as drawn in Wuse II) decides where the link's level ground wins over the tile terrain. `LinkRoad.tsx` and `linkPhysics.ts` draw and collide retaining walls `RETAINING_DEPTH` (6 m) deep under the side walls, the stub end and a short closure at the gate bend. The link's flat open-ground plane is hidden while a tile covers the gate (`Wuse2World.tsx`).
- `LinkWatcher` changes world only on the corridor itself, so walking on the tile's ground beside the corridor's estate side does not send the player to the Estate.
- The Estate side of the link (in the Estate world) is unchanged.

**Venues.** The flagship office and vault venues are now fictional names at real OSM buildings (`world/wuse2/flagshipVenues.ts`, `osmBuilding`):
- **Harmattan Towers**: OSM way 891293871 (about 1,350 m², 15 m high), centre (−1446.86, −884.26).
- **Irongate Bullion Vault**: OSM way 1274879768 (Microsoft import, about 1,550 m², 11 m), centre (−1628.24, −890.66).

Their ids are `w2-towers` and `w2-vault` (were `cbd-skyscrapers` and `cbd-vault`). Old save text is migrated by exact phrase (`gameplay/retiredText.ts`). The Bullion Escort and the boardroom deal keep their rewards. Eagle Square is no longer a venue: the places registry lists it as not collected, with no position, so it is not on the map either.

**Tests:** `tests/geo/tiles.test.ts` covers the south tile:
- adjacency;
- every building and road id is in the raw OSM download (sha256 checked against the manifest);
- no 99xxxxx ids or game-design footprints anywhere in `public/geo`;
- the south seam;
- the corridor is clear;
- routes.

`tests/geo/abuja-cbd-landmarks.test.ts` covers the venues.

**Limits:**
- In OSM, most of the square's streets (Ahmadu Bello Way, Kashim Ibrahim Way, Parakou and Oda Crescents) do not join the window's network inside the window. From the spawn, the route finder reaches Monrovia Street and a few service roads in the tile, about 1.7 km of 8.5 km of route-network length.
- The tile starts 15 m south of the Wuse II spawn, so it loads at the spawn. A free-camera view there measured 634 k triangles and 145 draw calls (16 Dec, dev server, with other work in progress). `tests/perf/wuse2-play.spec.ts` §15b still assumes no tile is loaded at the spawn; it was not run here.
- The native app copies (`apps/client/android`, `ios`, git-ignored) keep the old `cbd` files until the next build and `cap sync`.

## 6. Wuse II Stage C.1: the 17 sections (17 Dec 2026)

The 14 core squares of the Stage A plan are built as **road-only** tiles `wuse2-sq<x>_<z>`. Each has OSM roads, terrain,
imagery and street features; its buildings are deferred.

- With the window, `wuse2-e1` and `wuse2-s1`, all 17 planned sections are built.
- The route network and the map now cover every section, loaded or not: the street-map file holds all 17 sections' OSM ways.
- Surfaces between two tiles meet on the shared edge; `wuse2-e1` and `wuse2-s1` were rebuilt for that.
- Connectivity, tests, performance and limits: `docs/abuja/wuse2-stage-c1.md`.
- Report tool: `node tools/geo/road-connectivity.ts <label>`.

**The road-only squares have no buildings yet and are not finished districts.**

## 7. Wuse II Stage C.2: the five connector squares (17 Dec 2026)

The connector squares [1,3], [-1,0], [4,1], [2,-1] and [-1,3] are built as road corridors only (`connector: true`). They
hold only the roads that join Wuse II to Nnamdi Azikiwe Expressway, Sani Abacha Way, Ahmadu Bello Way, Memorial Drive
and Aguiyi Ironsi Street. The rule is in `build-benchmark.mjs`; the connection ways come from
`node tools/geo/connector-ways.ts --write`.

- Other OSM roads there stay mapped only. The full map draws them dashed, from `streets/wuse-2-mapped.json`.
- No buildings: neighbouring districts are not populated.
- Bridges and flyovers are audited (`node tools/geo/grade-separation.ts`), but are still flat in the game.
- Report: `docs/abuja/wuse2-stage-c2.md`. Inventory: `docs/abuja/wuse2-stage-c2/road-inventory.md`
  (`node tools/geo/road-inventory.ts`).

**Connector squares are road corridors, not playable districts.**

## 8. Wuse II Stage C.3: final road connectivity (17 Dec 2026)

Thirteen more connector squares, built by the same rule as C.2 (road corridors only, `connector: true`):

- the seven listed in the C.2 report: [5,1], [3,4], [4,4], [5,3], [5,4], [1,-1], [0,-1];
- [3,0] and [4,0], for the rest of Aguiyi Ironsi Street and the way out of Red Sea Close;
- [0,3], [5,2], [3,-1], [2,4], the unbuilt squares enclosed by built ones. Each cuts a one-way carriageway pair:
  Sani Abacha Way and Herbert Macaulay Way, IBB Way, Shehu Shagari Way, and Ladi Kwali Street.

Pipeline changes:

- In a road-only square, a way belongs to the square if any of its segments crosses it (not only a vertex).
- The square also merges the road ways of its built neighbours' raw downloads, because the OSM API returns only ways with
  a node inside the box.
- The section-road rule now counts every other built tile, connectors included. Rebuild the connectors until no tile
  changes: one pass sufficed.
- `tools/geo/connector-ways.ts` also closes one-way gaps inside the built area, by the legal OSM entry or exit (one-way
  tags obeyed).

The street map `streets/wuse-2.json` no longer stores `pts`. The client derives lon/lat from `xz`
(`streetRoadPts`), which keeps the file under its 360 KB budget: 245 KB for 1,060 roads.

35 sections, 184.8 km, one network but for a 52 m stub on the outer edge. Report: `docs/abuja/wuse2-stage-c3.md`.

**Connector squares are road corridors, not playable districts.** Their OSM buildings stay counted and deferred.

## 9. H02: the two sections toward New Dawn Community (18 Dec 2026)

Connector squares [2,5] and [3,5], built by the C.3 rule; [2,4], [3,4] and [4,4] were rebuilt so their roads meet them. 37 sections, 20 of them connectors. The street map holds 1,120 roads (257 KB of its 360 KB budget).

The fictional access lane is not in these tiles. `tools/geo/build-access-lane.mjs` writes it to `public/geo/fictional/new-dawn-lane.json`, and the game lays it over section [2,4] when that loads. Run the tool again whenever [2,4] is rebuilt; a test fails if the patch no longer fits. Report: `docs/abuja/h01/h02-report.md`.

## 10. Section [4,5]: Constitution Avenue joined (19 Dec 2026)

Connector square [4,5], built by the same rule from an OpenStreetMap download of 19 Dec 2026; [3,5] and [4,4] were rebuilt so their roads meet it. It joins the 1.5 km of Constitution Avenue in [2,5] and [3,5] to the network, and carries Sani Abacha Way and Tafawa Balewa Way to the new outer edge. 38 sections, 21 of them connectors; 198.0 km in one network but for the 52 m stub of Stage C.3. The street map holds 1131 roads (259 KB of its 360 KB budget). The flyovers here are still flat in the game, and the one-way stretches at the outer edge (the west end of Constitution Avenue, the south end of Sani Abacha Way) lead out of the built area.
