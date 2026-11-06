# GEO-3C — street-level environment roadmap (plan only, awaiting approval)

Scope: the Wuse II geographic benchmark in the dev viewer (`?geoGreybox`). The playable game is not touched.
Nothing in GEO-3C may move or change:
- the 193 footprints;
- the 171 styled buildings and the 22 UNKNOWN placeholders;
- the restored boutique;
- the GEO-3A roads and sidewalks.

Every new object gets a truth level, in the same scheme as GEO-3B:

| Truth level | Meaning |
|---|---|
| **VERIFIED** | The position or attribute comes from OSM or another cited source. |
| **TYPICAL** | The type comes from the Wuse 2 reference photograph or the style kit; the placement is rule-based. |
| **ARTISTIC** | A plausible addition. Never presented as surveyed. |

## 0. Entry condition: the GEO-3B performance regression

GEO-3B is **not performance-approved**. In capped (vsync) frame pacing, these views still regress against the approved GEO-3B.2 look:

| View | Approved look | District styling | Change |
|---|---|---|---|
| Plaza street | 59.4 fps | 41 fps | median 16.7 → 24 ms |
| Retail three-quarter | 59 fps | 45 fps | |
| District top view | p95 19.6 ms | p95 33 ms | |
| Boutique three-quarter | 60 fps | 51 fps | |

The same views measured uncapped differ by only ±0.6 ms, and no single new part shows a consistent saving. The cause is not yet found.

GEO-3C adds load, so **GEO-3C.1 should begin only after this is resolved or explicitly accepted.** Plan: a GEO-3B.3 performance task first, which:
- profiles CPU frame time in the capped mode;
- checks per-frame work and the GPU→CPU synchronisation;
- tests front-to-back draw order for the family pieces.

## 1. Audit — what exists today

| Feature | GEO-3A / GEO-3B (dev viewer) | Evidence available |
|---|---|---|
| Carriageways, lane markings | ✔ asphalt and markings (estimated widths) | OSM centrelines (VERIFIED), widths ESTIMATED |
| Kerbs, gutter, drain channel, stone kerb | ✔ continuous profile from the reference photograph | profile TYPICAL |
| Sidewalks with 0.6 × 0.5 m slabs | ✔ | TYPICAL |
| **Drain covers, grates, culvert slabs at driveways** | ✘ the drain is a continuous channel only | none in OSM; covers and slabs are TYPICAL |
| **Streetlights** | ✘ | none in OSM. The photograph shows tall solar streetlights (TYPICAL). The playable game has a procedural solar light (`world/streetlife/props.ts`, 8.2 m) to reuse as a design reference. |
| **Electricity poles, overhead wires** | ✘ | none in OSM; ARTISTIC/TYPICAL |
| **Road signs** | ✘ (the floating name labels are a dev overlay, not signs) | street names VERIFIED in OSM for 12 streets; traffic signs none |
| **Pedestrian crossings** | ✘ | 1 OSM crossing and 1 signal, both on the expressway outside the styled area |
| **Trees, landscaping** | ✘ | none in OSM. 1 park (leisure=park) and 1 scrub area are mapped. The photograph shows street trees 1 m inside the kerb and topiary. |
| **Compound fences, gates** | ✘ | 3 OSM `barrier=wall` ways and 1 `barrier=gate` (VERIFIED). No parcel boundaries. |
| **Parking** | ✘ | 3 OSM `service=parking_aisle` ways (VERIFIED). The photograph shows nose-in parking aprons by shops (TYPICAL). |
| **Shopfront signs** | ✔ generic blank sign bands on tagged buildings | 13 OSM shop/amenity points; **not used**, so no real business identities appear |
| **Roadside structures (kiosks, generators, water tanks)** | ✘ | none; ARTISTIC |

## 2. Phases

Budget principles for HD 530 / HD 620:
- one shared material per prop family;
- instancing (`InstancedMesh`), or merging into the existing 60 m cells;
- low-poly geometry, and no `discard` in the near-camera path;
- per-phase limits: **≤ +6 draw calls and ≤ +60k visible triangles**, and p95 within 1 ms of the entry state on fixed cameras.

Props stream with the existing cells, with distances from the camera:

| Category | Visible to |
|---|---|
| Silhouettes (poles, light columns, tree crowns) | 250 m |
| Fine pieces (wires, sign faces, grates) | 60–120 m |

### GEO-3C.1 — streetlights, utility poles, road signs, drainage details

- **Build**
  - **Solar streetlights:** column, arm, panel and luminaire, about 250 triangles.
  - **Concrete utility poles:** cross-arm and insulators, with catenary overhead wires between them.
  - **Street-name signs** at junctions, using the OSM names (VERIFIED text).
  - **A few generic regulatory signs** (ARTISTIC; standard symbols, no text invented).
  - **Drain grates:** about every 12 m.
  - **Culvert slabs:** where a driveway crosses the drain.
- **Placement rules**
  - Lights stand on the sidewalk 0.5–0.7 m behind the stone kerb, every 30–35 m: one side on residential streets, both sides on Aminu Kano Crescent.
  - Poles run on the opposite side from the lights, every 40–45 m.
  - Nothing within 8 m of a junction corner (sight lines).
  - At least 1.2 m of clear walking width is kept.
  - Wires keep at least 1 m from every building and stay at least 5.5 m above the road.
  - Name signs go only at junctions of two named OSM roads.
- **Evidence:** types from the reference photograph (TYPICAL); every position is rule-based (ARTISTIC). The Evidence view shows them as such.
- **Cost**
  - Lights: 1 `InstancedMesh`, about 20 per km → 5k triangles on the sample street.
  - Poles: 1 instanced mesh.
  - Wires: merged per cell in 1 mesh.
  - Signs: 1 instanced mesh.
  - Grates: 1 instanced mesh, near only.
  - Total: **+4–5 draw calls, about 15k triangles.**
- **LOD:** at 120 m wires drop to a single segment; beyond 250 m they are hidden. Grates are near-only (≤ 40 m). Sign faces show within 80 m, posts to 150 m.
- **Acceptance tests**
  - Node tests: nothing on asphalt; walking width kept; no prop inside a footprint or within 8 m of a junction; wire clearances; deterministic positions; counts within budget; every name sign matches an OSM road name.
  - Performance: the fixed-camera pacing views and the flight.
- **Visual checkpoints:** street level on the sample street (day); a junction with a name sign; the Evidence view.

### GEO-3C.2 — trees, landscaping, roadside vegetation

- **Build**
  - **Street trees:** shade trees (neem and almond types), umbrella trees and palms; the playable game's procedural designs are the reference.
  - **Topiary and planter shrubs** at commercial frontages.
  - **Grass verges.**
  - **The mapped park and scrub area:** planted to match their OSM tags.
- **Placement rules**
  - Street trees go 1 m inside the kerb (reference photograph), every 12–18 m, deterministic by road segment.
  - Gaps at driveways, gates, junctions (10 m) and under streetlights.
  - Crowns at least 1.5 m from walls and at least 1 m from wires.
  - No trees on carriageways.
- **Evidence:** no tree positions exist in OSM, so all street trees are ARTISTIC; the park and scrub areas are VERIFIED. Sentinel-2 (10 m) may only guide density, never individual positions.
- **Cost**
  - **Near version:** about 3 species × 1 `InstancedMesh` each for trunk and crown. Crowns are low-poly opaque meshes (about 400 triangles each) with a wind-free vertex tint.
  - **Far version:** crowns replaced by single opaque impostor cards beyond 120 m.
  - **No alpha-tested leaf cards beyond 40 m.** On Intel, alpha testing breaks early-z, which is a known risk.
  - Total: **+4–6 draw calls, about 25k triangles** on the sample street.
- **Acceptance tests:** clearances, spacing, gaps and determinism; the overdraw check (p95 at a street view looking through 10 trees); shadow-map render count unchanged.
- **Visual checkpoints:** a sidewalk with trees and shadows; the park edge; overhead density.

### GEO-3C.3 — residential compounds, gates, fences, driveways

- **Build**
  - **Compound walls:** block walls with pillars and caps.
  - **Steel gates:** sliding or double-leaf.
  - **Pedestrian gates.**
  - **Paved driveways** with a culvert slab over the drain.
- **Placement rules**
  - The 3 OSM walls and the OSM gate are built exactly where mapped (VERIFIED).
  - Elsewhere, compound lines are derived: the footprint is offset 3–6 m, clipped 0.3 m behind the sidewalk edge, and split halfway to neighbouring buildings (ARTISTIC; there is no parcel data).
  - Gates go on the front edge facing the road.
  - Walls are 1.8–2.4 m tall.
  - Never across a road or sidewalk, and never through a footprint.
  - Never around the UNKNOWN placeholders' own outline, so they stay legible.
- **Evidence:** walls and the gate are VERIFIED only where in OSM; everything else is labelled ARTISTIC in the Evidence view.
- **Cost**
  - Walls go into the existing cell meshes, using the kit wall material, so there is **no new program**.
  - Gates go into the near metal mesh.
  - Total: **+0–2 draw calls, about 20k triangles** on the sample street.
- **Acceptance tests:** no wall crosses a road, sidewalk or footprint; gates align with an OSM gate or the front edge; driveways connect the gate to the road edge; walking width kept; determinism.

### GEO-3C.4 — parking, parked vehicles, commercial street furniture

- **Build**
  - **Parking:** bays along the 3 OSM parking aisles (VERIFIED aisles; bay layout ESTIMATED), and nose-in aprons in front of OSM-tagged commercial and retail frontages where space allows (TYPICAL, reference photograph).
  - **Parked cars:** procedural low-poly cars, about 1.2k triangles each, as an instanced body with instance colours from a muted palette.
  - **Street furniture:** kiosks, benches, bins, generator sets beside shops, and water tanks (ARTISTIC).
  - **Shop signs:** generic sign boards only. **Proposal for your decision:** label the 13 OSM-mapped shops with their OSM names (VERIFIED names, no logos), or keep everything generic. The default is generic.
- **Placement rules**
  - Nothing on carriageways, except kerbside parking where a lane allows it (to be decided).
  - Aprons only between a storefront and the sidewalk.
  - Cars at least 0.5 m from walls.
  - Furniture keeps 1.2 m of walking width.
- **Cost**
  - Cars: 1 `InstancedMesh` body, 1 glass, about 24k triangles for 20 cars; impostors beyond 150 m.
  - Furniture: 1–2 instanced meshes.
  - Total: **+4–5 draw calls.**
  - The licensed game vehicle GLBs are **not** reused: several are CC-BY, one is non-commercial, and they are too heavy.
- **Acceptance tests:** bays inside aprons or aisles, no overlap with footprints or the carriageway, sign text only from approved sources, determinism, budget.

### GEO-3C.5 — streetscape integration and performance review

- Cell streaming for all prop families, shared with the building cells.
- An eviction budget.
- Shadow casting limited to large props (poles, trees, walls). Small props receive shadows only.
- A full-district flight benchmark at 100% and 75% resolution.
- An HD 530 checklist update.
- Evidence view coverage for every family.
- The final visual review.
- **Acceptance:** total GEO-3C cost ≤ +25 draw calls; p95 within 2 ms of the GEO-3B entry state on all fixed cameras; no frames over 50 ms in steady views; flight frames over 50 ms ≤ the entry state.

## 3. Recommended sample street: Ajesa Street

| Candidate | Length | Buildings | Mix | Notes |
|---|---|---|---|---|
| **Ajesa Street (recommended)** | 383 m | 10 | 4 commercial, 3 plaza, 2 houses, 1 UNKNOWN | Short. Mixed commercial and residential, so lights, poles, drains, shop furniture and parking can all be tested on one street. GEO-3A already used it as the residential-street basis from the reference photograph (centre dashes). |
| Alexandria Crescent | 715 m | 22 | 12 houses | Best for GEO-3C.3 compounds, which is why it is suggested as the second sample. It runs through the house neighbourhood used for the district review. |
| Malabo Street | 243 m | 12 | 7 commercial | Commercial-heavy; an OSM gate stands on the service road beside it. |
| Aminu Kano Crescent | 2,005 m | 21 | dual carriageway | Too long for a first sample; the target for the final expansion. |

**Proposal:** build GEO-3C.1 on Ajesa Street only, review it, then add GEO-3C.2 on the same street. Phase 3 compounds would be tried on a 200 m stretch of Alexandria Crescent before any district-wide expansion.
