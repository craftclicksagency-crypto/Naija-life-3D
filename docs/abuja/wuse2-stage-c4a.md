# Wuse II Stage C.4-A: highway infrastructure pilot and technical design

18 Dec 2026, Sulex track. Status: **approved 18 Dec 2026.** The design values, geometry, kit, contract (schema 1) and limits
below are superseded by [`wuse2-stage-c4a1.md`](wuse2-stage-c4a1.md); the audit and the site study still stand. Nothing here is in play:
the game's roads, physics, collision, navigation and server are unchanged. The geographic map was not expanded. The 35
sections and the 184.8 km network from Stage C.3 are untouched.

**Read this first:** every height, clearance, gradient, span and member size below is a **design assumption**. OpenStreetMap
gives no deck height, clearance or gradient at this interchange. The ground model is a 30 m surface model. No survey,
drawing or engineering record of the structure was found. Only the road alignments, the bridge and layer tags and the
ramp connections are verified data.

## 1. Audit of the 39 road-over-road crossings

- Tool: `tools/geo/grade-crossings-audit.ts`. Data: `data/geo/grade-crossings-c4a.json`. Table: `wuse2-stage-c4a/crossings.md`.
- The 39 crossings are the ones from `data/geo/grade-separation.json` where both roads are drivable and in the game
  network. They group into 8 sites (crossings within 150 m that share a road name).

| Type | Sites | Crossings |
|---|---:|---:|
| Interchange flyover, arterial over expressway, with ramps | 3 | 16 |
| Interchange flyover, arterial over arterial, with ramps | 2 | 12 |
| Bridge over or carrying a ramp, plus an arterial-over-expressway flyover | 1 | 8 |
| Carriageway over carriageway of the same road | 1 | 2 |
| Underpass (the road below is layer −1) | 1 | 1 |

What OSM records on the ways involved (17 ways above, 19 below):

| Tag | Above | Below |
|---|---|---|
| `layer` | 16/17 | 1/19 |
| `bridge` | 16/17 | 0/19 |
| `lanes` | 5/17 | 7/19 |
| `bridge:structure`, `width`, `maxheight`, `embankment`, `incline`, `ele` | 0 | 0 |

**Missing elevation information:** every site. No way carries a height, clearance, incline or width. The terrain grid
(30 m, approximate) cannot separate a deck from the road below it. Heights must therefore be designed, as in §4.

## 2. The pilot site: Ahmadu Bello Way over Nnamdi Azikiwe Expressway

- Site 4 of the audit: section [−1,0], 8 crossings, 11 ramps. Two one-way Ahmadu Bello Way bridges each cross the
  expressway's four carriageways.

| Carriageway | OSM bridge way | Ways in the design |
|---|---|---|
| Northeast-bound | 169545041 | 169622019, 368774504, 169545041, 582886063 |
| Southwest-bound | 169545010 | 582886064, 169545010, 169545008, 368774503 |

- The roads below are 169454097, 169454127, 169454090 and 172233418, all `layer=0`, all left at grade and unchanged.
- **References studied:**
  - `wuse2-stage-c4a/reference-sentinel2-osm.png` (`tools/geo/c4a-reference-image.mjs`): Sentinel-2 at 10 m per pixel
    with the OSM ways drawn over it. It shows a partial cloverleaf, with two bridges across four carriageways and loop
    ramps. It cannot show deck height.
  - A web search found no engineering data for this interchange. Press reports describe the Wuye–Wuse flyover works on
    Ring Road 1 ([Leadership](https://leadership.ng/fcda-closes-nnamdi-azikiwe-expressway-to-enable-work-on-wuye-wuse-flyover-bridge/),
    [Vanguard](https://www.vanguardngr.com/2024/03/wuye-wuse-flyover-85-completed-ready-in-may-wike/amp/)), but they do
    not confirm that it is this structure, and they give no dimensions. None of those figures is used.
- **Surrounding buildings:** section [−1,0] is a road connector square with 0 buildings in the game. A test checks the
  structure against every building footprint in the built area: there is no conflict.

## 3. What is verified, approximate and assumed

| Item | Status | Source |
|---|---|---|
| Road alignments, junction points, ramp connections | verified | OpenStreetMap (© OpenStreetMap contributors, ODbL), positions unchanged |
| Which ways are bridges, and their extent | verified | OSM `bridge=yes`, `layer=1` |
| Lane counts | verified where tagged (169545010: 2); otherwise assumed 2 | OSM |
| Ground heights | approximate | the tiles' 30 m surface model (3×3 minimum filter) |
| Road widths | estimates | the game's `roads.json` (Ahmadu Bello Way 7 m, expressway carriageways 10.95 m, ramps 4.5 m) |
| Deck height, clearance, grades, spans, member sizes, wall heights | **design assumptions** | §4 |

## 4. Design values (assumptions, awaiting approval)

From `DESIGN` in `tools/geo/interchange-pilot.ts`:

| Value | Assumed | Note |
|---|---|---|
| Minimum vertical clearance | 5.5 m | the C.2 §6 proposal; checked across the full width of each road below |
| Deck structural depth | 1.0 m | surface to soffit |
| Maximum grade | 6 % | deck approaches and elevated ramps |
| Vertical curve smoothing | 40 m | rounds the grade changes |
| Longest span | 30 m | |
| Deck cross-section | 2 × 3.5 m lanes, 0.75 m shoulders, 0.5 m parapets: 9.5 m | |
| Pier clearance from a road edge | 1.5 m | |
| Column / crosshead | 1.6 m diameter / 1.4 m deep | two columns where the skewed pier line is longer than 8 m |
| Footing | 4 × 4 × 1.5 m, top 0.3 m below ground | no ground survey |
| Abutment wall | 1.2 m thick | |
| Retaining walls | where the fill is at least 0.4 m high | |
| Parapet, handrail | 0.9 m concrete parapet, steel rail 0.35 m above it | |
| Clearance plateau | 3 m past the edge of each road below | |

## 5. Pilot geometry (data/geo/interchange-pilot-ab-nae.json)

Generated by `node tools/geo/interchange-pilot.ts`. A copy for the preview is in
`apps/client/src/dev/bridgePilot/ab-nae-pilot.json`.

| | Northeast-bound (169545041) | Southwest-bound (169545010) |
|---|---|---|
| Deck width | 9.5 m | 9.5 m |
| Raised length (tie-in to tie-in) | 388 m (s 3674.7–4062.7) | 342 m (s 1346.1–1688.1) |
| On supports (the OSM bridge extent) | 119 m | 115 m |
| Retained-fill approaches | 183 m and 43 m, up to 6.08 m high | 48 m and 163 m, up to 6.03 m high |
| Highest deck above ground | 6.75 m | 6.82 m |
| Steepest designed grade (off the ground) | 6.00 % | 6.00 % |
| Clearance at each carriageway's centre line | 5.57, 5.70, 5.70, 5.59 m | 5.67, 5.80, 5.71, 5.60 m |
| Crossing angles | 68.8–70.8° | 69.5–71.6° |
| Supports | abutment, 5 piers, abutment | abutment, 5 piers, abutment |
| Spans | 16.5, 16.3, 22.5, 23.3, 17.0, 23.5 m | 18.5, 17.0, 23.3, 22.8, 16.0, 17.5 m |

- **Clearance:** checked across the full width of each road below, at least 5.5 m everywhere.
- **Piers:** each pier stands in a median or on open ground, at least 1.5 m from every road and ramp surface below
  (checked against the game's own road data). Each one is skewed to run parallel to the road beneath, as real viaduct
  piers do. Its line is about 10.1 m long across the 9.5 m deck at about 70°.
- **Where the tie-ins meet the terrain:** the road follows the surface model there, and its steepest grade is 6.3 %
  (northeast-bound) and 6.9 % (southwest-bound). That is the terrain model's own slope, not a designed grade.
- **Ramps:** all 11 ramps are within 6 % on average (largest 5.24 %). Three meet the raised deck above the ground and
  are given their own elevated profiles, coming down at 6 % on retained fill:

| Ramp (OSM) | Joins at | Height at the join | Raised length |
|---|---|---|---|
| 169622029 (+169622038) | southwest-bound, s 1529.4 | 5.56 m | 63 m |
| 368774505 (+169622029) | southwest-bound, s 1609.9 | 2.09 m | 23 m |
| 169621999 (+368774506) | northeast-bound, s 3717.5 | 0.56 m | 13 m |

  The 5.56 m merge is a consequence of the assumed profile. In reality the deck may come down sooner, or the ramp may
  run on its own structure. This needs a decision (§10).

## 6. The bridge kit (apps/client/src/world/infrastructure/bridgeKit.ts)

- **Pure geometry:** plain arrays, no Three.js, so it runs in node tests and workers. It is driven only by an elevation
  contract, so it can be reused for any site whose contract follows the same schema.
- **Parts:**
  - running surface and deck markings (edge lines, dashed lane lines);
  - concrete parapets with a steel handrail;
  - deck slab edges and soffit on the viaduct, retaining walls on the fill;
  - piers (columns on a skewed line, crosshead), abutments, foundations (footings);
  - elevated ramps, with the parapet left open where they merge.
- **Merged by material:** asphalt, concrete, wall, paint, steel, foundation. That is at most 6 draw calls for the whole
  interchange, 5 without the buried foundations.

| Level of detail | Stations | Columns | Markings | Handrail | Foundations | Triangles (both structures and ramps) |
|---|---|---|---|---|---|---:|
| LOD0 (near) | every 2 m | 16-sided | edge and dashed lane lines | rail and posts every 4 m | yes | 15,590 |
| LOD1 (mid) | every 6 m | 8-sided | edge lines | rail | no | 4,572 |
| LOD2 (far) | every 15 m | square | none | none | no | 1,266 |

- **Android budgets (tested):** LOD0 ≤ 20,000, LOD1 ≤ 6,000, LOD2 ≤ 1,500 triangles. The test also checks valid
  indices and finite positions.
- **No textures:** the materials are flat colours, which keeps the memory cost close to nothing.
- **No GLBs:** none were exported. The geometry is generated at load from the contract: the kit source is 15.9 kB, and
  the contract JSON is 142 kB unminified (a profile point every metre; it could be thinned for the game). GLB export can be added if Crusher's pipeline prefers baked assets.

## 7. Isolated preview and measurements

- **Preview:** `?bridgePilot` (dev builds only; `apps/client/src/dev/BridgePilotScreen.tsx`, wired in `main.tsx` behind
  `import.meta.env.DEV`).
  - **Flat** is section [−1,0] exactly as the game draws it today: the game's own tile loader, terrain mesh and road
    renderer.
  - **Elevated** adds the kit and removes the flat surfaces of the raised roads beneath it.
  - Toggles: LOD0/1/2, foundations (shown in orange), and five cameras (overview, under, deck, side, ramp).
  - Stats are read from the renderer each second.
- **Screenshots** are in `docs/recordings/wuse2-stage-c4a/` (git-ignored, on this machine):
  - desktop 1280×720, flat and elevated, from all five cameras: `desktop-<camera>-flat.png` and
    `desktop-<camera>-elevated.png`;
  - `desktop-side-foundations.png`;
  - `desktop-overview-lod1.png` and `desktop-overview-lod2.png`;
  - phone 412×915, with the panel collapsed: `phone-overview-flat.png`, `phone-overview-elevated.png`,
    `phone-under-flat.png`, `phone-under-elevated.png`.
- **Measurements** (desktop Chrome, 1280×720, frame-rate limit off; the median of five 1-second windows, after 4 s to
  settle; `measurements-desktop-uncapped.txt`):

| Camera, view | Median frame time | Draw calls | Triangles drawn (whole frame, shadow pass included) |
|---|---:|---:|---:|
| overview, flat | 5.12 ms | 11 | 74,468 |
| overview, elevated LOD0 | 5.06 ms | 16 | 98,431 |
| overview, elevated LOD1 | 4.70 ms | 16 | 87,701 |
| overview, elevated LOD2 | 4.51 ms | 14 | 84,395 |
| under, flat | 3.45 ms | 11 | 74,468 |
| under, elevated LOD0 | 4.79 ms | 16 | 98,431 |
| under, elevated LOD1 | 4.44 ms | 16 | 87,701 |
| under, elevated LOD2 | 4.40 ms | 14 | 84,395 |

  How to read these numbers:
  - **Disturbed run.** Other sessions were working during the run: CPU load read 100 % before it and 66 % after. Samples
    within one setting vary by up to 1.9× (for example 178–336 fps). Read them as an indication only.
  - **First run discarded.** An earlier run with vsync on was capped at 60 fps and taken during another session's LOD
    build, so it was not used.
  - **No real phone tested.** Phone screenshots used a phone-sized viewport on this PC; no Android device was measured.
  - **Draw calls.** The kit adds 5 (LOD0, LOD1) or 3 (LOD2) draw calls.
  - **Triangle counts include extras.** They count the shadow pass as well, and the preview redraws the kerb edges it
    cuts as two-sided pairs. Both inflate the elevated totals beyond the kit's own triangles.

## 8. Elevation and collision contract (for Crusher)

The data is `data/geo/interchange-pilot-ab-nae.json`. Per deck it gives:

- `profile[]`: every metre, `s, x, z, groundM, deckM, kind` (`viaduct` | `fill` | `grade`). `deckM` is the road surface
  height in the game frame.
- `crossings[]`: road below, station, angle, width, ground, deck, clearance.
- `supports[]`: kind, position, skew line `lineDir` and half-length `lineHalfM`, ground, deck, height. These are the
  pier collision volumes.
- `retainingWalls[]`: station ranges, on both sides.
- `tieInM` and `viaductM`, `spansM`, `maxGrade`, `joins[]` (other roads meeting the carriageway, with their height above
  ground).
- `ramps[]`: `elevatedProfile[]` (`d, x, z, groundM, deckM, kind`), width, join station and height.

**Required engine changes (Crusher's; nothing was changed):**

1. **Level-aware ground.** Today there is one ground height per (x, z). Under the deck, the expressway and the deck must
   both exist. The ground query needs the previous height (or a level hint): return the surface nearest below the
   wheel or foot, within a step height of about 0.5 m.
2. **Vehicle ground detection.**
   - Wheels must follow `deckM` on the structure. A car on the expressway must never snap up to the deck: the 5.5 m
     separation is far larger than any step height.
   - Enter the deck only along its tie-in, where `kind` changes from `grade` to `fill`.
3. **Collision.**
   - Parapets and retaining walls are solid both sides along the raised length, except at the merge openings.
   - Piers and abutments are solid boxes or cylinders from the contract's skew lines.
   - The soffit is a ceiling at `deckM − 1.0` for anything below.
4. **Navigation.**
   - No graph junction at any elevated crossing. This is already true and tested in `wuse2-network.test.ts`.
   - Edges need a level, or the deck height, so traffic, auto drive and the minimap draw the right car on the right
     road.
   - Auto drive must not take a "shortcut" between levels.
5. **Camera floor.** Under the deck, the camera must stay below the soffit. On the deck, its floor is the deck, not the
   terrain.
6. **Pedestrians.** They walk only at grade beneath the structure. The deck has no footway in this design (an
   assumption): pedestrian access to it needs a decision.
7. **Server validation.** Position checks that use ground height must accept the deck height on the structure, and
   reject a car jumping between levels.
8. **Terrain.** Leave the terrain unchanged. The fill is drawn on top, and the ground under the fill is hidden.

**Acceptance tests proposed for the integration:**
- a car on the expressway drives under at full speed without touching the deck;
- a car on Ahmadu Bello Way drives over and stays on the deck;
- neither can change level except at the tie-ins and ramps;
- traffic on both levels;
- the camera never shows the inside of the fill.

## 9. Tests

`tests/geo/bridge-pilot.test.ts` (6 tests) checks:
- the pilot is the audited site and lies inside section [−1,0];
- clearance over the full width of every road below;
- grades on the deck and the elevated ramps;
- spans, and that piers and abutments are clear of every road and ramp surface in the game's data;
- no building in the footprint;
- the kit's geometry is valid and within its triangle budgets.

The clearance test found a real defect in the first design: 5.40 m at one edge of carriageway 169454090. The tool had
checked the ground at the centre line only, and the ground rises across the road. The tool now checks the ground under
every station.

## 10. Decisions needed

1. Approve or change the design values in §4, above all the 5.5 m clearance and the 6 % maximum grade.
2. The ramp 169622029 merges onto the southwest-bound approach where this design puts it 5.56 m above the ground. Choose
   one:
   - keep the ramp on retained fill (as in this pilot);
   - lower the deck profile sooner, at a steeper grade or with less clearance;
   - or give the ramp its own structure.
3. Whether the deck has a footway.
4. Whether Crusher wants the kit's geometry exported as GLB assets, or generated at load as here.
5. The order for the other 7 sites after integration.

## 11. Known limits and defects

- **Not playable.** Physics, collision, navigation and server validation are not changed (§8).
- **All heights are assumptions** (§4). The ground model is 30 m and approximate.
- **Preview cuts.** The flat surfaces under the raised roads are removed by distance, so their cut edges are jagged.
  Some sidewalk pieces of the parallel carriageway are cut.
- **Ramp merges.** Where a ramp merges, the two running surfaces overlap without a blended junction.
- **Uncertain measurements.** They were taken under load, on desktop only. No Android device was measured.
- **Visual quality.** Flat colours, no textures. There is no lighting or signage on the structure, and no drainage or
  expansion-joint detail.
- **Fixed pier type.** Piers are always round columns with a crosshead. The real structure's pier type is unknown.
