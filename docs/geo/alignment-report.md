# GEO-2: Geographic alignment report — Wuse II benchmark

Benchmark: Aminu Kano Crescent at Alexandria Crescent / Monrovia Street (600 m × 600 m window).
Reproduce: `npm run geo:fetch` then `npm run geo:build`. Machine-readable results:
`data/geo/alignment.json` and `data/geo/validation.json`. Generated 20 Oct 2026.

## Question

The first alignment check (17 Oct) found that OpenStreetMap (OSM) building footprints overlap
the Google Open Buildings 2.5D 2023 building raster best when OSM is moved about **4 m west and
1 m south**. Is that offset in OSM, in the satellite-derived evidence, in image
georeferencing, or in our projection code?

## Short answer

The offset belongs to the **Open Buildings 2.5D raster**, not to OSM:

- Two independent high-resolution-derived sources, hand-traced OSM footprints and Microsoft's
  2026 machine-extracted footprints, agree with each other to about **1 m**.
- **Both** are offset from the 2.5D raster by about the same amount (3.5–4 m west, 0–1 m south).
- The 2.5D raster is derived from 10 m Sentinel-2 imagery, whose published absolute
  geolocation accuracy is about 6–8 m at 95 % confidence (12 m specification). A 4 m offset is
  well inside that.
- Projection code is ruled out: every comparison here runs in UTM 32N, the rasters' own grid,
  and the local-grid conversion matches PROJ to under 1 mm (tests/geo).

**OSM roads and buildings were not moved.** Instead, the 2.5D raster is shift-corrected
(−3.5 m east, −0.5 m north) when building heights are sampled from it.

**Limit of this conclusion:** the agreement between OSM and Microsoft shows *relative* consistency
of high-resolution sources. Both may ultimately rest on the same commercial imagery, so a
shared absolute error of a few metres cannot be excluded remotely. Absolute accuracy needs
surveyed ground control points or an authoritative orthophoto (AGIS), which are not available
yet.

## Evidence

### Sources compared

| Source | What it is | Resolution | Licence | Role |
|---|---|---|---|---|
| OSM footprints (194) | 70 hand-traced, 124 imported from an earlier Microsoft release | Traced on high-resolution imagery | ODbL | Geometry used by the grey-box |
| Microsoft Global ML Building Footprints, release 2026-02-03 (364 in window) | Machine-extracted from high-resolution Bing imagery | High-resolution imagery | ODbL | Evidence only |
| Google Open Buildings 2.5D Temporal 2023 | Building presence and height raster | 0.5 m pixels, ~4 m effective, from 10 m Sentinel-2 | CC BY 4.0 / ODbL | Heights (shift-corrected) |
| Sentinel-2 L2A, 2025-11-27 | True-colour image | 10 m | Copernicus open data | Context only; **not** metre-level evidence |

The Microsoft-imported OSM footprints are **not independent** of Microsoft's data (they agree to
3 cm, as expected), so independence claims below use the 70 hand-traced OSM footprints.

Google Open Buildings v3 polygons (derived from 50 cm imagery) would be a further independent
source, but the tile covering Abuja is a 2.55 GB download. It was not fetched pending approval of the data
cost, and was later skipped by owner decision (20 Oct 2026).

### Method 1: whole-area raster shift search

Both sources are rasterised on the 0.5 m grid of the 2.5D window; IoU is computed for shifts up
to ±12 m (1 m grid), refined at 0.5 m. Shift = how far to move "from" to best match "to".

| From → to | Best shift east | Best shift north | IoU at 0 | IoU at best |
|---|---:|---:|---:|---:|
| OSM (all) → 2.5D raster | −3.5 m | −0.5 m | 0.464 | 0.553 |
| Hand-traced OSM → 2.5D raster | −3.5 m | +0.5 m | 0.229 | 0.261 |
| Microsoft 2026 → 2.5D raster | −4.0 m | −1.0 m | 0.567 | 0.691 |
| OSM (all) → Microsoft 2026 | 0 m | 0 m | 0.655 | 0.655 |
| Hand-traced OSM → Microsoft 2026 | 0 m | +1.0 m | 0.255 | 0.261 |

Low absolute IoU for hand-traced OSM reflects coverage (Microsoft maps many more buildings), not
misalignment. The hand-traced peak is flat (IoU changes by 0.002 within ±1 m), so method 2 is the
better measure for that group.

### Method 2: building-by-building matches (OSM ↔ Microsoft)

Each OSM footprint (≥ 30 m²) is matched to the nearest Microsoft footprint within 10 m with an
area ratio of 0.5–2. Offsets are Microsoft centroid minus OSM centroid. Confidence intervals are
2,000-sample bootstrap intervals of the median.

| Group | Pairs | Median east | 95 % CI east | Median north | 95 % CI north | Median abs. deviation |
|---|---:|---:|---|---:|---|---:|
| Hand-traced OSM ↔ Microsoft | 54 | +0.25 m | −0.43 … +0.90 m | +0.88 m | +0.57 … +1.18 m | 1.47 m |
| Microsoft-imported OSM ↔ Microsoft | 119 | 0.00 m | 0.00 … +0.01 m | +0.01 m | 0.00 … +0.01 m | 0.03 m |

The hand-traced footprints sit about 0.9 m south of Microsoft's on average, with about 1.5 m of
building-to-building scatter. That is the expected size of manual tracing and imagery
differences, and far smaller than the 2.5D offset.

### Effect of the correction on heights

Sampling the 2.5D raster with the measured shift:

| | Without shift | With shift (−3.5 m E, −0.5 m N) |
|---|---:|---:|
| Footprints with a height estimate | 170 / 194 | 171 / 194 |
| Mean detected fraction inside footprints | 0.656 | 0.711 |

The higher detected fraction independently confirms the direction and size of the shift.

### Roads

No open, independent, high-resolution road dataset was found for this area, so road geometry
stays **approximate** (OSM only). Consistency checks that do hold:

- Junctions with Alexandria Crescent and Monrovia Street exist in OSM.
- 52 of 52 Aminu Kano Crescent segments are consistent with right-hand traffic.
- The Aminu Kano Crescent centreline crosses **0 %** of the Microsoft building footprints over
  1,464 one-metre samples; the nearest building vertex is 12.7 m from the centreline.

### Footprint verification after GEO-2

A footprint is "verified" when an independent source confirms it: a Microsoft footprint within
3 m with a similar area (hand-traced OSM only) or ≥ 50 % detection in the shift-corrected 2.5D
raster. Result: **165 of 193** footprints in the grey-box verified (21 by Microsoft, 164 by the
raster; some by both). The remaining 28 stay "approximate".

### Coverage gaps (reported, not filled)

Microsoft maps 100,320 m² of buildings in the window against 74,610 m² in OSM; 30,562 m² of
Microsoft's buildings have no OSM footprint. These are probably unmapped buildings in OSM. They
are **not** added to the grey-box; they are a candidate for verified OSM contributions later.

## Uncertainty summary

| Quantity | Value | Basis |
|---|---|---|
| Projection error (local grid vs PROJ) | < 1 mm | tests/geo |
| Relative agreement, hand-traced OSM vs Microsoft | ~1 m (median), ~1.5 m scatter | Method 2 |
| Offset of the 2.5D raster | 3.5–4 m west, 0–1 m south | Method 1, three sources |
| Sentinel-2 absolute geolocation (published) | ~6–8 m CE95 refined; < 12 m spec | ESA / Copernicus |
| Absolute accuracy of OSM footprints and roads | **Not established** | Needs ground control |

## Conclusions

1. OSM footprints are consistent with independent high-resolution evidence to about 1 m and are
   kept unchanged.
2. The 4 m offset is in the Sentinel-2-derived height raster; heights are now sampled with a
   measured shift correction.
3. Sentinel-2 imagery (10 m) is used for context only, never as proof of metre-level accuracy.
4. Road geometry is consistent (junctions, traffic direction, building-free corridor) but not
   independently verified; it stays "approximate".
5. Absolute (real-world) accuracy remains open until surveyed control points or authoritative
   imagery are available.

## Next steps (not started)

- Google Open Buildings v3 (2.55 GB) as a further independent footprint source: skipped for now (owner decision, 20 Oct 2026); the documented uncertainty about absolute accuracy stands.
- Request AGIS orthophoto or control points (see the AGIS proposal, when approved).
- During the deferred physical survey: GNSS points at the two junction kerbs for absolute checks.

Sources: Sentinel-2 geolocation figures from the
[Collection 1 L1C product page](https://sentinels.copernicus.eu/sentinel-data-access/sentinel-products/sentinel-2-data-products/collection-1-level-1c),
[ESA Living Planet Symposium 2022 presentation](https://earth.esa.int/living-planet-symposium-2022-presentations/23.05.Monday/Santiago_del_Chile/1330-1510/05_Enache.pdf),
[Copernicus geometric refinement announcement](https://colhub.copernicus.eu/news/News00600) and
[ESA GRI page](https://sentinel.esa.int/web/sentinel/global-reference-image).
