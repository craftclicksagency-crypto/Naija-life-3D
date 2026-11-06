# GEO-3C.2 — Ajesa Street trees and landscaping (sample, awaiting approval)

Dev viewer only: `?geoGreybox`, panel "District styling" → "GEO-3C.2 sample · Ajesa Street only". Vegetation switches ON/OFF there (`?vegetation=0`, or `__geoSet({ vegetation })`). The panel also has camera buttons for the residential frontage, the commercial frontage and close-ups of four tree designs. A fifth close-up, `tree-frangipani`, is a hook only (`__geoVegLook`).
- **Code:** `apps/client/src/dev/geo/vegetation.ts` (placement rules, pure) and `apps/client/src/dev/GeoVegetation.tsx` (models and rendering). The Ajesa furniture plan is shared from `GeoStreetFurniture.tsx` (`ajesaFurniturePlan`), so the vegetation avoids the same lights, poles, wires, signs and slabs.
- **Tests:** `tests/geo/vegetation.test.ts` (6 tests) and `tests/perf/geo-vegetation.spec.ts`.
- **Limits:** limited to Ajesa Street. Nothing else in the district changes. The geometry hash is unchanged: `193 3153e0fd…c6cc`.

## Truth level

OSM maps no trees, hedges or planting beds on this street, so **every placement is ARTISTIC**. The Evidence view shows all vegetation in purple. The species are types commonly planted on Abuja streets, not identified trees.

| Design | Count | Look |
|---|---|---|
| Neem (*Azadirachta indica*) | 7 | 7.5–11 m; trunk forks at about 30 % of the height into 3–4 limbs; dense, broad, rounded crown |
| Indian almond (*Terminalia catappa*) | 3 | 7–10 m; straight leader; 3–4 flat tiers of horizontal branches with gaps between them |
| Flamboyant (*Delonix regia*) | 2 | 5.5–7.5 m; low split into 4–5 spreading limbs; wide, flat umbrella crown (not in bloom) |
| Frangipani (*Plumeria*) | 11 | 3–4.4 m; stubby grey candelabra branches; sparse leaf rosettes; a few white flowers |
| Palm | 3 | 6–8.5 m; slightly leaning ringed trunk, crownshaft; 11–16 arching fronds (opaque folded ribbons) |
| Low clipped hedges | 15 | 0.6–0.78 m tall, 0.5 m wide, on house boundaries behind the sidewalk |
| Shrubs | 6 | 0.6–1.1 m, behind the hedges |
| Topiaries in precast planters | 3 | either side of commercial entrances |
| Grass patches (dry-season colour) | 13 | where the house strip is at least 3 m deep |

Frangipani is the most common tree because it is the small tree used where a large one does not fit: under the wires on the pole side, or near walls.

## Placement rules (tested)

- **Trunks:** never on the asphalt, edge kerb, gutter, drain or stone kerb. All 26 trees stand in the frontage strip behind the sidewalk. Sidewalk tree pits are allowed only where 1.2 m of walking width remains, and the 2–2.5 m Ajesa sidewalks never qualified.
- **Walls and roofs:** crowns stay at least crown radius + 0.5 m from every footprint. Shrubs and hedges are clear of footprints too, so no foliage passes through walls or roofs.
- **Furniture:** trees stand at least 3 m from streetlights, poles and signs. Crowns stay clear of the streetlight heads.
- **Wires:** no large species (neem, almond, flamboyant) near the wires, and other trees stay at least 2 m below the conductors.
- **Junctions:** nothing taller than 0.8 m within 15 m of a junction node. Hedges (≤ 0.78 m) may continue to 6 m from the node.
- **Entrances:** trees keep at least 3 m from building entrances and driveway slabs. Hedges have gaps there.
- **Placeholders:** the 22 unknown-height placeholders get no planting.

Skipped sites are recorded in `__geoVegetation.skipped`. One tree was skipped because it was too close to a pole. The frontage strip on side +1 is 180 m, 161 m of it clear; on side −1 it is 211 m, 182 m clear.

## Deterministic variation

The seed is the street and the site index. Per tree, it sets:
- species by context (commercial or residential frontage);
- height and crown width within the species range, foliage density (number of clumps) and trunk thickness;
- branching angles, leaf tone and yaw.

Spacing along the street is irregular (9–16 m plus jitter) on both sides. The tests check that the spacing varies and that the plan is identical on every run.

## Rendering and cost (HD 530/620 budget)

- **No alpha leaf cards.** Crowns are opaque clumps of displaced icosahedra with baked vertex-colour shading: darker underside and interior, lighter top. A cheap procedural leaf pattern is applied in the shader and fades out beyond 25–70 m. There is no transparency sorting and no card overdraw.
- **One shared material** (MeshStandardMaterial, rough and non-metallic, so the trees get the same sky light as the buildings). A second instance of the same program is used for the ground planting, with polygon offset.
- **Unique trees, merged per chunk.** Each tree is built from its own seed. Instancing would force identical trees, so trees are merged into 4 street chunks of about 100 m instead. Each chunk has a near version and a far version (6 % of the triangles), chosen by 3D distance (130 m). The chunks also give frustum culling.
- **Shadows:** only near chunks and the ground planting cast shadows. Far chunks do not.

| Part | Draw calls | Triangles |
|---|---|---|
| Trees, near (4 chunks) | ≤ 4 | 35,492 (34,752 before the neem/flamboyant refinement) |
| Trees, far (4 chunks; replaces near beyond 130 m) | (≤ 4) | 2,108 |
| Ground planting (hedges, shrubs, topiaries, grass; hidden beyond 110 m) | 1 | 3,416 |
| **Maximum** | **+5** | **+39k** |

**Controlled comparison.** The interleaved run alternated vegetation OFF and ON, 4 rounds of 4 s each at each camera. The street furniture stayed ON, so the cost measured is the vegetation's alone. Desktop project (1280 × 720) on an Intel HD 620:

| Camera | OFF fps / p95 / p99 (ms) | ON fps / p95 / p99 (ms) | Draw calls | Triangles | CPU load (%) |
|---|---|---|---|---|---|
| Street east | 60.1 / 21.0 / 22.8 | 60.0 / 21.3 / 23.0 | 31 → 34 | 149k → 171k | 33–74 |
| Residential frontage | 55.9 / 21.9 / 23.1 | 55.0 / 23.4 / 24.7 | 76 → 79 | 217k → 234k | 61–83 |
| Overhead | 60.2 / 20.9 / 22.0 | 60.1 / 21.1 / 22.0 | 53 → 57 | 164k → 187k | 60–81 |

No frame over 50 ms in any round. Median CPU load from other applications was 67–71 %, above the 50 % limit, so the verdict is **INCONCLUSIVE** by the rule. ON and OFF were within 1 fps at all three cameras. The render resolution stayed at 100 % throughout.

## Neem and flamboyant refinement

Approved direction; the crowns were refined. Placement, clearances, the chunk LOD and the draw calls are unchanged.
- **Branch-led canopy:** the trunk forks into 3–6 primary limbs at irregular bearings, each with 2–3 secondaries. Foliage pads sit on the branch ends and part-way along them, with a few on the crown top. The outline follows the branches and leaves gaps between branch groups.
- **Pads:** each pad is shaped by smooth lobes, so it is irregular and not spherical. Pads are flattened underneath, stretched and rotated, with their own tone (subtle green and yellow shifts).
- **Neem:** thicker overlapping pads in several height layers give a broad, irregular shade canopy.
- **Flamboyant:** thin pads in a wide two-layer umbrella that droops slightly at the rim, with a finer ragged edge and speckle for the feathery leaves.
- **Crown radius:** foliage now stays inside the planned crown radius. The 0.5 m wall clearance is computed from it.
- **Cost:** near-tree triangles rose from 34,752 to 35,492 (+2 %).
- **Other species:** almond, frangipani and palm are unchanged.
