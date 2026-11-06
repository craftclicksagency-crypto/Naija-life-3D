# Wuse II district environment (dev viewer, complete scoped pass)

Dev viewer only: `?geoGreybox` → panel "District styling" → **Wuse II district environment**.
- **Toggles:** `District`, `Compounds`, `Commercial`, `Vehicles`. The `Street furniture` and `Vegetation` buttons switch those layers district-wide, Ajesa included. URL flags: `?district=0`, `?compounds=0`, `?commercial=0`, `?vehicles=0`.
- **Cameras:** overview, main road, residential ×2, commercial, gates ×2, parking, trees, furniture, junction, boutique. The hooks are `__geoDistrictLook(view)`, `__geoDistrict` (stats and cost) and `__geoDistrictFly(m)` (street-level flight).

**Code.** The rules are pure modules, tested under Node:
- `geo/district.ts` (orchestration);
- `geo/compounds.ts`;
- `geo/commercial.ts`;
- `geo/streetFurniture.ts` and `geo/vegetation.ts` (optional per-street `opts`; Ajesa uses none and is unchanged).

Geometry is built in `geo/districtMeshes.ts`, with `geo/treeMeshes.ts` and `geo/furnitureMeshes.ts` moved unchanged out of the GEO-3C components. Planning and mesh building run in `geo/district.worker.ts`, and `GeoDistrict.tsx` draws the result.

**Tests.**
- `tests/geo/district.test.ts`: coverage, Ajesa plans kept exactly, clearances, truth levels, determinism, and footprints and heights untouched.
- `tests/geo/locations.test.ts`.
- `tests/perf/geo-district-env.spec.ts`: evidence set, flight, interleaved timing.
- `tests/perf/geo-district-layers.spec.ts`: per-layer attribution.

## Preserved

- **Data:** all 193 footprints and the recorded heights. A hash check runs in the tests, and `geohash2` still gives `193 3153e0fd…c6cc`.
- **Buildings:** the 171 styled buildings, the 22 striped unknown-height placeholders (no compounds or planting at them) and the assembled boutique with its near/far LOD.
- **Earlier phases:** GEO-3A roads and kerbs, GEO-3B architecture, and GEO-3C.1/3C.2 on Ajesa Street. These are still drawn by their own components, and the district plans them first and keeps clear of them; a test checks they are identical.
- **Playable game:** unchanged.

## Coverage (deterministic plan)

| Layer | Count |
|---|---|
| Kerbed street runs furnished and planted | 20 (Ajesa + 19 surfaced runs of 13 named and 6 unnamed OSM ways; ≈ 4.5 km) |
| Solar streetlights / utility poles / wire segments | 117 / 65 / 126 |
| Street-name signs (OSM names, VERIFIED text) | 12, one per named junction pair |
| Drain grates / driveway crossing slabs | 521 / 30 |
| Trees | 201: neem 51, Indian almond 31, flamboyant 14, frangipani 73, palm 32 |
| Shrubs / topiaries / hedges / dry-season grass patches | 126 / 3 / 236 / 176 |
| Residential compounds / gates (sliding or double-leaf + pedestrian gate) / wall length | 83 / 54 / 4.3 km |
| Commercial forecourts / parking bays / entrance canopies / planters / benches / bins | 45 / 114 / 22 / 74 / 27 / 37 |
| Parked vehicles (sedan, SUV, compact, delivery van) | 95 (76 on forecourts, 19 in compound yards) |

**Truth levels.** Street-sign text is VERIFIED from OSM. Object types are TYPICAL of Abuja. Every position, wall, gate, parcel extent, forecourt, bay and vehicle is ARTISTIC; the Evidence view shows them in purple. Parcel boundaries are not surveyed: walls are a conservative rectangle around the house front, shrunk wherever they would meet anything.

**Adaptation by road class (not Ajesa's spacing everywhere):**

| Class | Lights | Poles | Street trees |
|---|---|---|---|
| Major (secondary/primary) | every 30 m | none | 11–18 m apart, neem and almond-led mix |
| Residential | every 33 m | 38 m | 9–16 m |
| Short closes | every 27 m | 34 m | 12–19 m |

The expressway, unkerbed service lanes and road parts outside the surfaced benchmark get no street furniture.

## Clearance rules (tested district-wide)

- **Columns:** on the sidewalk, ≥ 1 m from footprints, ≥ 3.5 m apart across streets, and signs ≥ 4 m from lights and poles.
- **Wires:** ≥ 5.5 m high.
- **Grates and slabs:** on the drain channel.
- **Signs:** each name pair appears once per junction.
- **Trees:** off every road layer; crowns ≥ 0.5 m from footprints; no large species under wires; outside paving; ≥ 0.8 m from walls.
- **Walls:** never on roads or sidewalks, ≥ 1.2 m behind the sidewalk (the hedge strip), and ≥ 0.45 m from other buildings.
- **Aprons:** reach the road or sidewalk; hedges gap at gates.
- **Vehicles:** off roads and sidewalks, ≥ 0.3 m from buildings and walls, ≥ 1.2 m from trunks, ≥ 1.5 m from columns, and never overlapping. Forecourts are off the asphalt and outside other buildings.

## Rendering budget (HD 530/620)

- **Cells:** 60 m cells. A cell within 75 m (3D distance to its box) draws its full-detail meshes: props plus ground, 2 draw calls, frustum-culled per cell.
- **Far mesh:** all other cells come from one district-wide far mesh per material, with per-vertex cell tags collapsed by a uniform mask.
  - Far trees are 2–3-lobe versions.
  - Walls and vehicles are boxes.
  - There are no small props.
- **Material:** one shared MeshStandardMaterial program, with vertex colour, per-vertex roughness and metalness, and the opaque leaf pattern.
- **Layer toggles and evidence:** uniforms only, with no rebuild. Shadows come from near cells only, through the static shadow-dirty system.
- **Totals:** 501k full-detail triangles spread over 90 cells (≈ 30–110k drawn at street level), 42k far triangles and 1 sign mesh.
- **Production:** the planning worker is excluded from production builds, as is all of the viewer.

## Performance (desktop project, 1280 × 720, pixel ratio 1, Intel HD 620)

Interleaved district OFF/ON, 3 rounds of 4 s per camera. Ajesa furniture and vegetation stayed on in both.

| Camera | OFF fps / p99 ms | ON fps / p99 ms | Draw calls | Triangles | CPU load |
|---|---|---|---|---|---|
| Main road (Aminu Kano Crescent) | 60.2 / 21.2 | 60.1 / 22.4 | 30 → 40 | 144k → 222k | 76–100 % |
| Residential (Monrovia Street) | 60.1 / 21.9 | 60.1 / 21.5 | 42 → 55 | 190k → 280k | 82–94 % |
| Commercial frontage | 53.3 / 24.3 | 50.7 / 25.3 | 44 → 51 | 212k → 273k | 62–87 % |
| Compound gates (close) | 57.9 / 21.2 | 47.4 / 26.7 | 52 → 64 | 219k → 329k | 82–100 % |
| District overview | 60.0 / 22.5 | 60.0 / 22.6 | 36 → 39 | 163k → 205k | 81–96 % |
| Street-level flight, 900 m at 9 m/s | — | 60.0 fps, median 16.7 ms, p99 22.5 ms, 1 frame > 50 ms in 157 s | | | 82 % |

All the comparisons are **INCONCLUSIVE**: median CPU load from other applications was 84–93 %.

The per-layer attribution run, under partly valid load, put most of the gates-camera cost on the district as a whole (46.6 → 55.4 fps with it off), with compounds about 3 fps of that. A later system-level 30 fps cap invalidated the rest of that run.

The first district version cost more (commercial 53.4 → 48.6 fps, 310k triangles), with 100 m cells and a 110 m near distance. It was reduced to the current 60 m / 75 m cells with mid-LOD trees.

**Open bottleneck:** close-range views over many compounds, about −10 fps under heavy load. Next steps if a quiet-machine measurement confirms it:
- merge the ground layer into the props mesh per cell (−1 draw call per cell);
- a mid LOD for compound walls (railing bars, gate stiffeners) at 30–75 m;
- or a 60 m near distance.

## Known limitations

- Wall rectangles follow the house front; irregular plots get shorter or open sides. 29 houses have no gate site with a clear approach (the reasons are listed in `__geoDistrict.skipped`).
- Planning takes 4–15 s in the worker, depending on load; the district appears when it is ready.
- Gates are solid steel sheets with stiffeners (no perforated patterns), and vehicles are generic low-poly with no badges.
- There is no traffic and nothing is interactive. This is environment only; see `two-city-architecture.md`.
