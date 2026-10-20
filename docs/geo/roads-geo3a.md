# GEO-3A: road environment for the Wuse II benchmark

Dev viewer only (`?geoGreybox`); the playable street is unchanged. Built by
`tools/geo/build-roads.mjs` (part of `npm run geo:build`) into
`apps/client/src/dev/geo/wuse2-roads.json`; rendered by `apps/client/src/dev/GeoRoads.tsx`.

## What is real and what is estimated

| Item | Status | Basis |
|---|---|---|
| Road centrelines, junctions, one-way directions | From OSM, unchanged (approximate, see alignment report) | © OpenStreetMap contributors |
| Carriageway widths | **Estimate** | OSM class and lane count: 2-lane one-way 2 × 3.5 m = 7.0 m (Aminu Kano Crescent); residential 7.0 m (measured between kerbs on the Wuse 2 reference photograph); service 4.0 m; unclassified 6.0 m; motorway/trunk lanes × 3.65 m (3 lanes assumed if untagged); slip roads 4.5 m |
| Kerb profile | **Estimate** | Measured on the Wuse 2 reference photograph (docs/street-life-reconstruction.md): cream edge kerb 0.16 m with black-and-white faces, dark gutter 0.28 m, slab drain channel 0.45 m, dark stone kerb 0.20 m. Not surveyed on this street |
| Sidewalks | **Estimate** | 2.5 m beside major roads, 2.0 m beside residential streets; paving slabs ~0.6 × 0.5 m as on the reference photograph |
| Lane markings | **Estimate** | Dual carriageway: solid edge lines 0.3 m inside the edge, lane divider dashed 3 m / 9 m. Residential: centre dashes 2 m / 4 m (the reference photograph shows centre dashes). Kept out of junctions |
| Medians | Derived | The space between the two Aminu Kano Crescent carriageways (centrelines 9.4–14.4 m apart) is filled by the kerb and sidewalk bands of both carriageways |

Every road in the data file carries `widthStatus: "estimate"` and its `widthBasis`; the viewer
legend says the same. No width is presented as surveyed.

## How the geometry is built

- Each centreline is buffered to its estimated half-width (round joins and ends); the union of
  all buffers is the carriageway, so junctions join without overlaps or gaps.
- Kerb, gutter, drain, stone kerb and sidewalk are successive buffers minus the inner ones.
- Building footprints are never moved. Where an estimated surface would overlap a footprint,
  the surface is trimmed (61.3 m² of carriageway, mostly 4 m service driveways; 72 m² of sidewalk).
- Lane markings are clipped to the carriageway and removed within 1.5 m of junction areas.
- Every layer is sliced into a 4 m grid before triangulation, so the draped surface follows the
  terrain: worst deviation 0.10 m, longest triangle edge 5.7 m. (Without slicing, triangles up
  to 261 m long strayed up to 3.2 m from the ground.)
- The terrain is meshed from the same bilinear surface at 5 m steps.

## Checks

`npm run test:geo` (tests/geo/roads.test.ts): widths are estimates; Aminu Kano Crescent
centreline points lie on the asphalt; no building interior point (1 m grid) lies on the asphalt
or sidewalk; markings stay on the carriageway and out of junctions; consistent triangle winding;
layer heights in profile order.

Browser: tests/perf/geo-roads.spec.ts (screenshots of street, junction, overhead, top and a
centreline overlay; frame rate and draw calls with road surfaces on and off).
