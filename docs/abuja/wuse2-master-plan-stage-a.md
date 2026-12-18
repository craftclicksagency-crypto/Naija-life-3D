# Wuse II district: Stage A audit and master plan (16 Dec 2026)

Brief: "Complete Wuse II district development" (Sulex track). It merges the fictional Abuja Estate into Wuse II and builds
the whole district from OpenStreetMap. The Gwarinpa relocation is cancelled. **Stage A only: nothing in the game was
changed.** Production world geometry waits for approval.

Maps and data (all in `docs/abuja/wuse2-stage-a/`):

- `overlay-district.png` / `.svg`: the whole district. It shows the real road network, the current playable squares, the
  Estate at its current placement, the proposed 600 m sections, the five estate connections and the verified landmarks.
- `overlay-estate.png` / `.svg`: a close-up of the Estate over the real streets beneath it.
- `wuse2-audit-2026-12-16.json`: every number in this document, plus the named-road and landmark lists.

Source: an Overpass API download of the Wuse II boundary box plus about 330 m on each side. It holds roads, buildings, land
use, leisure, amenity, natural, waterways and named or tagged nodes. The OSM base is 2026-12-16 20:12 UTC; there are 11,075
elements. The raw file is `data/geo/raw/osm-wuse2-full.json`, which is git-ignored like the other raw downloads; a `.meta.json`
beside it holds the query, sha256 and licence. The boundary is OSM relation 12200353 (admin level 7). © OpenStreetMap
contributors, ODbL.

## 1. What Wuse II is, in the data

| Item | Value |
|---|---|
| Area inside the boundary | 6.46 km² (box 4.1 × 3.0 km, NL-WUSE2-TM x −3019…1128, z −1839…1131) |
| Building footprints | 3,724. Only 53 carry levels or height. 3,588 are tagged just `building=yes`; 49 are commercial, 55 house, 3 hotel, 1 mosque |
| Road ways inside | 884. 70 named roads |
| Drivable road length | primary 7.5 km, secondary 18.7, tertiary 7.8, trunk 2.7, motorway 6.6 (+ links 4.3), residential 40.3, unclassified 3.2, service 38.0 |
| Footways and paths | 0.9 km only: OSM maps almost no separate pedestrian paths here |
| Land use (mapped) | residential 118 ha, commercial 2.5, retail 0.4, grass 1.1, pitches 1.2, parking 1.1. Most of the district has **no land-use polygon** |
| Rivers and streams | Wupa River, Lobito Creek and unnamed streams cross the district in green valleys |
| Arterial exits | Nnamdi Azikiwe Expressway, Sani Abacha Way (North/South), Ahmadu Bello Way, Ibrahim Babangida Way, Kashim Ibrahim Way, Aguiyi Ironsi Street, plus unnamed motorway and secondary links |

**Main named roads by length:** Nnamdi Azikiwe Expressway, Adetokunbo Ademola Crescent, Aminu Kano Crescent, Ahmadu Bello
Way, Sani Abacha Way, Kashim Ibrahim Way and Ibrahim Babangida Way. These are followed by about 60 residential crescents and
streets: Ladi Kwali, Takwa, Lobito, Blantyre, Parakou, Kumasi, Agadez, Monrovia, Freetown, Cairo and others. The full list
is in the JSON.

**Playable now:** three 600 m squares: the benchmark window [0,0], `wuse2-e1` [1,0] and `wuse2-s1` [0,1]. They hold
**535 of the 3,724 buildings (14 %)**. Maitama, Wuse I, the CBD and Garki remain mapped-only.

## 2. Where the Estate is, and the main conflict

The Estate is a separate world. It has its own street frame and is reached over the fictional Estate Link from the end of
Dokolo Close. The swap at the link gate is already seamless (`LinkWatcher.tsx`): the other world is preloaded, there is no
loading screen, and position, height and heading are kept.

For the map and routing, the Estate also has a fixed place in the shared Abuja frame (`abujaLink.ts` `estateToAbuja`). It is
centred at (−1982, −695), its grounds cover 4.9 ha, and it lies entirely inside the Wuse II boundary. It straddles squares
[−1,1] and [0,1] (`wuse2-s1`). **That spot is real, built-up Wuse II** (`overlay-estate.png`):

- Six real streets run under it: Parakou Crescent, Casablanca Street, Nairobi Street, Dakala Street, Misratah Street and
  Kikuyu Close, plus five unnamed service roads.
- One real building stands inside it: the **Masters Energy Building** (OSM way 669933769).
- Its eastern part lies inside `wuse2-s1`, which already draws those real streets in the Wuse II world.

Only 35 % of the Estate's footprint there is free of mapped roads and buildings. It does not show in the game today only
because the two worlds never render together. **A single continuous world cannot keep the Estate at this spot without
erasing real roads and a real building**, which the project rules forbid (CLAUDE.md rules 5 and 6).

I looked for a free site that would take the Estate unchanged:

- About 124 ha of the district is free of mapped buildings (6 m clearance) and roads (9 m).
- The large free areas are the **Wupa River and Lobito Creek valleys** (6–10 ha each, real green corridors and flood ground),
  and land around the **Silverbird Cinemas & Shopping Centre and Shoprite**, which is built up but whose footprints OSM lacks.
- The best rigid fits put 91–93 % of the Estate on "free" ground, but only on those sites.

**Conclusion: Wuse II has no genuinely empty, buildable site the size and shape of the Estate.** A merge therefore needs an
owner decision (§6).

## 3. Connections (C1–C5 on the maps)

| | Estate end | Nearest real drivable road | Gap |
|---|---|---|---:|
| C1 | North Gate Road (closed gate) | Kikuyu Close (service, way 995186807) | 29 m |
| C2 | East Gate Road (closed gate) | Pietersburg Street (residential, 168978870) | 14 m |
| C3 | Estate Link at Dokolo Close | Dokolo Close (995454713): **connected today** | 0 m |
| C4 | Service Road turning circle | Misratah Street (168978886) | 23 m |
| C5 | Back Lane at J1 | Parakou Crescent (168978861) | 5 m |

These gaps are short only because the Estate sits on top of those streets. They are real connections only under option A
in §6 (Estate kept where it is).

## 4. Proposed sections (600 m squares on the existing tile grid)

The grid is the one the tiles already use (origin at the benchmark window). 31 squares touch Wuse II:

- **3 live:** [0,0] window, [1,0] `wuse2-e1`, [0,1] `wuse2-s1`.
- **14 core** (≥ 50 % Wuse II, not built yet): [−1,1], [−1,2], [0,2], [1,1], [1,2], [2,0], [2,1], [2,2], [2,3], [3,1],
  [3,2], [3,3], [4,2], [4,3]. They hold 120–290 OSM buildings and 4.8–8.6 km of road each.
- **14 edge** (< 50 % Wuse II): built only as far as needed to close the district's roads, or left as backdrop.

Every core square is built by the existing pipeline (`GEO_TILE=<id>`: fetch-osm … build-tile-index), the same way as
`wuse2-e1` and `wuse2-s1`. Tiles already stream in at 150 m and out at 320 m, so at most about four are loaded at once,
whatever the district's size.

Proposed order: grow outward from the live area, following road continuity.

1. [1,1], [0,2], [−1,1] (Ahmadu Bello Way, Aminu Kano Crescent, Kashim Ibrahim Way)
2. [2,1], [1,2], [−1,2], [2,0]
3. [2,2], [3,1], [3,2]
4. [2,3], [3,3], [4,2], [4,3] (the Sani Abacha Way and Memorial Drive side)

## 5. Other conflicts and risks

| # | Conflict or risk | Proposed handling |
|---|---|---|
| 1 | The Estate overlaps real streets and one real building (§2) | Owner decision (§6) |
| 2 | The Estate Link corridor cuts real **Ahmadu Bello Way** (two dead ends at the corridor walls, since 16 Dec) | Resolve with §6. Under options A or B the link becomes a real junction with Ahmadu Bello Way, or is rerouted |
| 3 | Heights: only 53 of 3,724 buildings have OSM levels or height | Same as the live tiles: Open Buildings 2.5D heights (approximate), with an UNKNOWN placeholder where none exists |
| 4 | Land use: most buildings are `building=yes` with no land-use polygon | Randomisation (Stage E) uses OSM tags where present, else the existing district-plan rules. Generated buildings are labelled ARTISTIC and never presented as replicas |
| 5 | Pedestrian network: OSM has only 0.9 km of paths | Pavements come from the road profile (as now); crossings at junctions. Marked ESTIMATED |
| 6 | Real business names (Shoprite, Silverbird, KFC, banks, embassies) | Treated as landmarks only at their OSM position with credit (real-names rule). **Brand logos and trademark styling are not reproduced**; embassies and banks are drawn as generic buildings with their name only, pending your approval |
| 7 | Performance: three live squares already reach 460–640 k triangles near a seam (`expansion-tiles.md`) | Far-LOD building meshes and per-tile shared materials (Stage G) before more than two or three new tiles, not at the end |
| 8 | Terrain: the ground falls toward the river valleys, up to 4.6 m below the link in `wuse2-s1` | Copernicus DEM per tile as now. Estate options A and B need a terrain blend at their edges |
| 9 | District identifiers | `abuja-estate` and `wuse-2` stay as they are until Crusher approves a migration (proposal in Stage H) |
| 10 | Raw downloads by another session: `data/geo/raw/osm-gwarinpa-*.json` (16 Dec, 21:06–21:11) | Not used, not deleted. They belong to the cancelled Gwarinpa plan; whether to keep them is yours to decide |

## 6. Decision needed: how the Estate joins Wuse II

**A. Keep the Estate where it is and make it real ground there.** This means removing the real streets and the Masters
Energy Building under it from the game. **Not recommended:** it breaks the rule against altering real roads and buildings.

**B. Move the Estate as one unit, unchanged inside, to a different site in Wuse II.** Its houses, shops, interiors, spawns,
missions and anchors keep their street-frame positions; only the Estate-to-Abuja transform changes. The only sites big
enough are the river valleys or land around the Silverbird centre, and each would replace real green corridor or real
buildings. **Not recommended** unless you choose a site.

**C. Keep the Estate as a fictional enclave behind its walls, joined to Wuse II by road, and remove the remaining seams
(recommended).**

- The Estate keeps its own frame and everything in it.
- The swap stays at the link gate. It already has no loading screen, and both worlds stay preloaded near it.
- What C adds:
  - Wuse II scenery is visible from the Estate past its walls, and the Estate's wall line and gate are visible from Wuse II.
  - The HUD and map treat the Estate as a neighbourhood of Wuse II ("Wuse II · Abuja Estate").
  - The link joins real Ahmadu Bello Way instead of cutting it.
  - On the map, the Estate's footprint is drawn as a fictional inset, not over the real streets.
- Nothing real is erased, and no Estate building moves.

**D. Rebuild the Estate's look on real Wuse II blocks.** Its uploaded buildings would go onto real OSM plots, as six already
stand in Wuse II as copies. This counts as relocating buildings, so it needs your approval, and it leaves the original Estate
world untouched beside it. It could be combined with C.

## 7. Next stage (after approval)

Stage B then merges the Estate with the surrounding network under the chosen option. For C:

- the link meets Ahmadu Bello Way at a real junction;
- Wuse II scenery beyond the walls, and the HUD and map changes;
- the five connection points stay closed gates (C1, C2, C4, C5 lead under real streets).

Stages C–H follow the brief, in the section order of §4. No commit or push without approval.

## 8. Progress after Stage A (updated 18 Dec 2026, Stage C.4-A.2)

| Stage | Status | What it did | Report |
|---|---|---|---|
| A | done | this audit and plan | this file |
| B | done | Estate Link joins Ahmadu Bello Way; estate integration | `wuse2-stage-b.md` |
| C.1 | accepted | the 17 planned sections (window, `wuse2-e1`, `wuse2-s1`, 14 road-only squares) | `wuse2-stage-c1.md` |
| C.2 | done | 5 connector squares; links to the expressways; grade-separation audit; mapped-only roads on the map | `wuse2-stage-c2.md` |
| C.3 | approved | 13 more connector squares; one network; every one-way gap at the outer edge; minimap shows mapped-only roads | `wuse2-stage-c3.md` |
| C.4-A | approved 18 Dec 2026 | audit of the 39 crossings (8 sites); elevation design, bridge kit and dev preview of Ahmadu Bello Way over Nnamdi Azikiwe Expressway; contract for Crusher. Not in play | `wuse2-stage-c4a.md` |
| C.4-A.1 | approved 18 Dec 2026 | visual refinement of the same pilot: seamless ramp merges, textures, piers, walls, walkways, signs, lighting, drainage; reusable design library and kit. Not in play | `wuse2-stage-c4a1.md` |
| C.4-A.2 | finished, awaiting approval | corrections to the same pilot: ramp junction, tie-ins, dropped kerbs, light below, no freeze on loading; ramps on either side; closed ramp and engine requirements handed to Crusher. Not in play | `wuse2-stage-c4a2.md` |

After C.3:

- 35 sections: the window, 34 tiles, 18 of them connector squares;
- 184.8 km of route network and 97 named roads;
- 99.97 % of the length is in one network.

Bridges and flyovers are still flat in play (39 road-over-road crossings at 8 sites). C.4-A designed the first
(Ahmadu Bello Way over Nnamdi Azikiwe Expressway) as a dev preview only; its heights are design assumptions, and its
integration waits for Crusher's level-aware ground, collision and navigation (CRUSHER_HANDOFF §12). Buildings
remain deferred in every road-only square. **Connector squares are road corridors, not playable districts:** Maitama, Garki, the CBD and the
other neighbouring districts are still mapped only.
