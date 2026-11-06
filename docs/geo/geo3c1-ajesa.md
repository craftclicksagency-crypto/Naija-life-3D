# GEO-3C.1 — Ajesa Street street furniture (sample, awaiting approval)

Dev viewer only: `?geoGreybox`, panel "District styling" → "GEO-3C.1 sample · Ajesa Street only". The furniture switches ON/OFF there (`?furniture=0`, or `__geoSet({ furniture })`).
- **Code:** `apps/client/src/dev/geo/streetFurniture.ts` (placement rules, pure) and `apps/client/src/dev/GeoStreetFurniture.tsx` (models and rendering).
- **Tests:** `tests/geo/street-furniture.test.ts` and `tests/perf/geo-ajesa.spec.ts`.
- **Limits:** limited to Ajesa Street (OSM 169170294, 383 m). Nothing else in the district changes.

## What is placed, and its truth level

| Item | Count | Truth level | Rule |
|---|---|---|---|
| Solar streetlights (8.2 m column on a concrete footing, 1.7 m arm, slim LED head tilted 5°, 1.2 × 0.6 m panel at 10°, battery box under the panel) | 8 | type TYPICAL, position **ARTISTIC** | every ~32 m; left side, or the right where the left has no sidewalk; 0.6 m behind the stone kerb |
| Concrete utility poles (9 m, cross-arm, 3 insulators) | 10 | type TYPICAL, position **ARTISTIC** | every ~36 m on the right side, 0.55 m behind the stone kerb |
| Overhead wire segments (3 thin dark-grey conductors per span, slight sag) | 27 (9 spans) | **ARTISTIC** | spans ≤ 45 m only (usual for low-voltage residential lines) |
| Street-name signs (galvanised post; two 1.25 × 0.25 m blades mounted on top, white border, bold lettering; second blade along the cross street) | 5 | names **VERIFIED** (OSM `name` of both roads at a mapped junction node); position **ARTISTIC**; green blade style ARTISTIC | one per named junction: Aminu Kano Crescent, Malabo Street (×2), Dokolo Close, Monrovia Street |
| Drain grates (cast-iron frame, recessed bars, seated 2 mm proud of the channel) | 46 | **ARTISTIC** | every 12 m on the GEO-3A drain channel, both sides; not at junctions or under slabs |
| Driveway crossing slabs (three precast pieces in the drain concrete, flush with the sidewalk) | 2 | **ARTISTIC** | where a building's front faces Ajesa Street; from the gutter's road edge to the sidewalk edge |

OSM has none of these features in the benchmark, so no position is surveyed. The Evidence view shows the furniture in purple (ARTISTIC) and the sign blades in green (VERIFIED names).

**Skipped sites, recorded in `__geoStreet.skipped`:**
- 4 light sites and 1 pole site (at the street end), where neither side had a clear sidewalk: junction asphalt, or sidewalk trimmed by buildings.
- (the shorter pole spacing removed the earlier 75 m gap).

## Clearances (tested)

- **Sidewalk:** every column stands on the GEO-3A sidewalk, never on asphalt, with a 0.3 m ring of sidewalk around it and at least 1.2 m of walking width behind it.
- **Footprints:** columns stay at least 1.0 m from every footprint.
- **Junctions:** lights and poles stay at least 10 m from junction nodes (measured along the street); signs stand 8–14 m from their junction on the corner sidewalk.
- **Spacing:** columns stand at least 3.5 m apart.
- **Entrances:** columns keep at least 2.5 m from building entrances and driveway slabs on their side.
- **Wires:** spans at most 45 m; at least 5.5 m above the ground, and at least 1.0 m from any building footprint unless at least 1.0 m above that building's top.
- **Drain:** grates and slabs lie on the drain channel.

## Cost

| Part | Draw calls | Triangles |
|---|---|---|
| Streetlights (instanced) | 1 | 1,216 |
| Poles (instanced) | 1 | 1,120 |
| Wires (merged, unlit; hidden beyond 150 m) | 1 | 864 |
| Grates and slabs (merged; hidden beyond 120 m) | 1 | 5,040 |
| Signs (merged, one canvas atlas texture) | 1 | 240 |
| **Total** | **+5** | **+8,480** (after the visual polish; 7,016 before) |

The renderer counters at two cameras confirm the cost:

| Camera | Furniture off | Furniture on |
|---|---|---|
| Street | 27 calls / 141k tris | 32 / 149k |
| Overhead | 49 calls / 169k tris | 54 / 176k |

A frame-rate impact could not be measured reliably. The interleaved ON/OFF run had CPU load at 87–100 % from other applications, so the result is flagged **INCONCLUSIVE**: 54.3 vs 54.9 fps at street level, and 35.7 vs 36.8 fps overhead (off vs on).

## Trim shader experiment (GEO-3B)

The lightweight trim shader (`TRIM_FRAG`, one texture sample, no facade logic) is kept as an **experimental option** (`?trimShader=lite`, or `__geoTrimShader('lite')`). The approved facade shader stays the default.

- **Visual check:** identical cameras, mean pixel difference 0.05–0.95 grey levels, under 1 % of pixels visibly different. No colour, cornice, pilaster or balcony change was seen.
- **Performance:** **inconclusive**. Interleaved A/B runs had 82–100 % CPU load, and full and lite stayed within about 1 fps.

Keep both shaders until a measurement on a quiet machine decides.
