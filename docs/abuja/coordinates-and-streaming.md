# Geographic coordinates and streaming

## Coordinate frames

- **Abuja Estate:** a fictional street frame. `s` runs along the curved street and `u` across it (`world/streetlife/layout.ts`), and the physics uses it as its local frame. It is not geographic and needs no transform to the real world.
- **Abuja Geographic World:** one transverse Mercator grid for every real district, `NL-WUSE2-TM`.
  - Origin: lat 9.0720, lon 7.4840; k0 = 1.
  - Projection: Krüger series, tested against proj4 (`packages/shared/src/geo.ts`).
  - World axes: x east, y up (elevation minus the reference elevation), z south.
  - Scale error is about 30 ppm at 50 km from the origin (≈ 1.5 m over 50 km), which is negligible for a game. Every district is therefore placed in the same frame, and adjacent districts line up exactly once their data exists.
  - Conversions: `geoToWorld`, `worldToGeo`, `districtGeoBounds`.

## Data per district

District data follows the Wuse II benchmark layout (`world/wuse2/geo/`):
- `<district>-benchmark.json`: footprints (OSM), heights (Open Buildings 2.5D) with evidence fields, roads (OSM centrelines with name, class, lanes, one-way), junctions and the terrain grid (Copernicus DEM).
- `<district>-roads.json`: GEO-3A road surfaces (asphalt, kerbs, gutter, drain, sidewalk). Widths and profile are ESTIMATED.
- `tools/geo/build-benchmark.mjs` and `build-roads.mjs` build them.

## Streaming inside a district (Wuse II)

| Content | Strategy |
|---|---|
| Buildings | Shader facades for every building; near-detail geometry built in a worker, per cell, near the camera (GEO-3B) |
| Roads | Merged GEO-3A layers (static) |
| Ajesa sample furniture and vegetation | Own chunks with near/far LOD (GEO-3C) |
| District environment (furniture, vegetation, compounds, commercial, parked cars) | Planned and meshed in a worker. 60 m cells: full detail within 75 m; one masked far mesh beyond |
| Shadows | Static map over ±80 m around the player; redrawn when the area moves or the scene changes, and at ≤ 6 Hz while the player or a car moves |
| Collision | 8 m spatial grid; only nearby colliders are tested |

## Streaming between districts (future)

- A connected-district world will keep the same frame.
- Each district is a chunk set, loaded as the player approaches its bounds (`districtAt`).
- Physics registration becomes additive per district instead of the current clear-and-register per location.
- `connectedTo` in the registry marks pairs that may stream seamlessly. It is empty today: there is no data between districts.
