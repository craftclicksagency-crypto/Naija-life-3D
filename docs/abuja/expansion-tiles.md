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

**Not chosen: the south square**, because the fictional Estate Link runs there and real data would overlap it.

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

- **Coverage:** one tile, so the playable area is the window plus the east square (1.2 × 0.6 km). **Maitama, Wuse I, the CBD and Garki are mapped-only, not playable.** The north-east tile (Maitama) is the next step: the same commands with a new entry in `tiles.mjs`.
- **Cost:** with both areas drawn, standing near the seam renders about 460 k triangles instead of about 285 k. GPU time rises with it on the HD 620 (see performance.md). A tile's far buildings should get a cheaper far version before more tiles are added.
- **Places:** no places of the tile are interactive yet. That needs place records with verified positions first.
- **Registry:** the district registry still gives Wuse II's bounds as the benchmark window; the tile extends what is loaded, not the registry record.
