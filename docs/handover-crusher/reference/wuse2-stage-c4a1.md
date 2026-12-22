# Wuse II Stage C.4-A.1: highway infrastructure visual refinement

18 Dec 2026, Sulex track. Status: **approved 18 Dec 2026. Not in play.** Corrected by
[`wuse2-stage-c4a2.md`](wuse2-stage-c4a2.md), which is current where the two differ. The game's roads, physics, collision,
navigation and server are unchanged, and so is the map. Only the pilot was refined: Ahmadu Bello Way over Nnamdi Azikiwe
Expressway, section [−1,0]. The other seven sites were not built.

This stage follows [`wuse2-stage-c4a.md`](wuse2-stage-c4a.md) (audit, site, sources). Where the two differ, this file is
current. Its contract is **schema 2**; schema 1 is retired.

**Verified:** road alignments, names, bridge tags and ramp connections (© OpenStreetMap contributors, ODbL), unchanged.
**Approximate:** ground heights (30 m surface model). **Game design values, not survey data:** every height, member size,
lamp, drain and sign position.

## 1. Approved design values

| Value | Set to | Achieved |
|---|---|---|
| Minimum clearance | 5.5 m | 5.5 m, over 4,285 sample points under the full width of both decks, their merges and walkways |
| Maximum gradient | 6 % | 6.00 % at most, on every deck and ramp and through every merge |
| OSM alignments | unchanged | every station lies within 2 cm of its OSM line |
| Ramp 169622029 | its own structure | one pier, resting on the ramp it joins |
| Walkways on the arterial | protected | 1.8 m on the outer side of each deck |

## 2. Asset specification

Values are in `DESIGN`, `tools/geo/interchange-design.ts`.

| Part | Specification |
|---|---|
| Running surface | 2 × 3.5 m lanes, 0.75 m shoulders (8.5 m) |
| Deck width | 11.4 m: 0.4 m barrier, 8.5 m road, 0.4 m barrier, 1.8 m walkway, 0.3 m parapet |
| Deck depth | 1.0 m, sloping to a 0.35 m edge; ramps 0.8 m |
| Barriers | 0.9 m concrete, safety-shaped; steel guardrail where the road is less than 0.6 m above the ground |
| Walkway | raised 0.15 m, between the barrier and an outer parapet with a steel rail 0.35 m above it |
| Crossings | marked, 3.2 m wide where a ramp leaves, and across the two square ramp mouths |
| Piers | 2 round columns, 1.4 m, with a tapered 1.2 m crosshead, bearings, a 1 m protective plinth, a drain pipe and buried 4 × 4 × 1.5 m footings; ramps have one 1.3 m column |
| Spans | 30 m at most on the decks, 18 m on ramps |
| Retaining walls | precast-panel texture, weep holes, smooth top edge |
| Expansion joints | at both ends of each bridge and at its middle pier |
| Drainage | a channel along each barrier, a grated inlet every 20 m, down-pipes at the piers |
| Lighting | 8 m lamps every 30 m on the outer parapet; flush lights under the decks. Night glow is drawn, not real light |
| Signs | 11, with original faces and no brands: "Ahmadu Bello Way" and a 5.5 m height plate for each carriageway below, one "Nnamdi Azikiwe Expressway" direction sign, one merge warning, one no-entry sign |
| Textures | asphalt, concrete, wall panels and paving at 512 px, a sign sheet and a glow. All drawn in code; nothing downloaded |

Road names on signs are from OpenStreetMap. Sign positions are fictional. There are no speed signs, because OSM has no speed
limit on these roads.

### The finished structure

| | Northeast-bound (169545041) | Southwest-bound (169545010) |
|---|---|---|
| Raised length | 362 m (s 3702–4064) | 363 m (s 1340–1703) |
| On supports | 119 m | 114 m |
| Highest above ground | 6.71 m | 6.83 m |
| Steepest grade | 6.00 % | 5.75 % |
| Least clearance | 5.5 m | 5.5 m |
| Spans | 11, 21, 29, 17, 30, 11 m | 11.5, 23, 29.5, 16, 22.5, 11.5 m |
| Pier face to road edge, least | 1.13 m | 1.08 m |

| Ramp (OSM ways) | Join | Highest | Steepest | Piers |
|---|---|---:|---:|---:|
| 169621999 + 368774506 | taper, northeast-bound s 3717.5 | 4.02 m | 6.00 % | 0 (fill) |
| 368774505 + 169622038 | taper, southwest-bound s 1609.9 | 4.17 m | 6.00 % | 3 |
| 169622029 | square, southwest-bound s 1529.4 | 5.27 m | 5.90 % | 1; ends on the ramp above |
| 585654962 + 1219677377 | square, southwest-bound s 1343.2 | 0.28 m | 5.65 % | 0 |

The southwest-bound deck is designed to 5.75 % because ramp 368774505 merges on the inside of its bend: it covers the same
climb in less length and would exceed 6 % otherwise.

## 3. What was wrong and how it was fixed

| Defect | Cause | Fix |
|---|---|---|
| Jagged road edges, missing pavement | C.4-A removed triangles by distance | the game's own road builder now builds the section without the raised stretches, cut square |
| 17.6 % step at the western end of the northeast-bound deck | a gentler grade on both decks pushed this one past the built ground | the gentler grade is used only on the southwest-bound deck |
| 0.35 m step where ramp 169622029 meets the other ramp | it was designed to the height of the shared OSM node, not of the road edge where it arrives | its profile now ends on the other ramp's surface, with the junction raised to keep it under 6 % |
| 7.5 m spike in a deck edge | the widening was read one station past the join | corrected |
| Folded surface where the two ramps meet | square sections crossed the skewed end | sections that would fold are left out |
| Hairline kerbs across the road at the tie-ins | 1 cm rounding in the cut | removed from the preview's copy; the shared builder is untouched |

## 4. Reusable modules

| File | Role |
|---|---|
| `tools/geo/interchange-design.ts` | the design of any site: give it a `Site` (bridges, roads below, ramps with their own structure) |
| `tools/geo/interchange-pilot.ts` | the pilot's site, signs, audit and outputs |
| `tools/geo/pilot-ground-roads.mjs` | the ground roads without the raised stretches |
| `apps/client/src/world/infrastructure/contract.ts` | contract types, sections and their reduction by level of detail |
| `…/meshData.ts`, `roadway.ts`, `supports.ts`, `furniture.ts` | mesh parts: basics; road, barriers, walkway, walls; piers; markings, joints, drains, rails, lamps, signs |
| `…/bridgeKit.ts` | builds a whole interchange from a contract |
| `…/bridgeMaterials.ts` | the Three.js materials |

A test builds a made-up second site with other dimensions, with no change to the kit. The **design** library has only been run on
the pilot. It stops with an error if a ramp merges on a deck's left side: that case is not supported yet, and one of the
other seven sites may need it. Two-level crossings only.

## 5. Levels of detail

| Level | Used from | Triangles | Budget | Draw calls by day |
|---|---|---:|---:|---:|
| LOD0, near | 0 m | 12,112 | 20,000 | 8 |
| LOD1, medium | 140 m | 4,834 | 6,000 | 8 |
| LOD2, far | 380 m | 1,476 | 1,500 | 5 |

C.4-A had 15,590 / 4,572 / 1,266 triangles and 5 / 5 / 3 draw calls. The three extra materials are paving, sign faces and
lamps. Night adds one draw call. The level is chosen by hand in the preview; the distances are proposals. Levels 1 and 2
leave out the lane lines, and level 2 all road markings.

The contract is 112 kB, the kit's source 43 kB.

## 6. Measurements

Desktop Chrome, 1280 × 720, frame-rate limit off, 18 Dec 2026, 10:40 to 10:42. Each figure is the median of five one-second
samples, in milliseconds per frame. "Flat" is the same section with today's ground-level roads.

| Camera | Flat | LOD0 | LOD1 | LOD2 | LOD0, night |
|---|---:|---:|---:|---:|---:|
| Overview | 9.12 | 3.98 | 6.03 | 5.86 | 3.66 |
| Under the deck | 3.46 | 3.23 | 4.02 | 3.85 | 3.10 |
| On the deck | 4.30 | 3.60 | 4.64 | 4.45 | 5.21 |
| Draw calls, whole scene | 11 | 19 | 19 | 16 | 20 |
| Triangles, whole scene | 74,468 | 72,696 | 65,418 | 62,060 | 73,008 |

**How to read it.** The PC was not idle: load was 31 % at the start, and another session started a browser test at 10:41:42,
during the run. The differences between columns are smaller than the variation between runs, so they do not rank the levels.
What the run supports is that no elevated view took more than 6.03 ms (median) on this PC. An earlier run on a busier PC
(load 51 to 82 %) gave 3.94 to 7.93 ms. Both are in the evidence folder.

**Switching stalls the preview.** Longest single frame, from one separate run: 3.2 s from flat to elevated the first time,
2.1 s the second, 1.2 s from elevated to flat, 1.2 s from day to night. Changing level took 55 to 142 ms and moving the
camera 20 ms. Building the kit's geometry took 72, 27 and 16 ms for LOD0, 1 and 2, so it is not the main cause. The cause was
not found.

No Android device was measured.

## 7. Preview and evidence

`?bridgePilot`, in dev builds only: flat or elevated, three levels, night, foundations, 14 cameras. The production build does
not contain it (checked).

Screenshots are in `docs/recordings/wuse2-stage-c4a1/` (git-ignored, on this machine). "Before" images are in
`docs/recordings/wuse2-stage-c4a/`.

| Before (C.4-A) | After (C.4-A.1) | Shows |
|---|---|---|
| `desktop-overview-elevated.png` | `day-overview.png` | the whole crossing; clean road cuts |
| `desktop-under-elevated.png` | `day-under.png`, `day-piers.png`, `day-sign.png` | piers, crossheads, signs |
| `desktop-deck-elevated.png` | `day-deck.png`, `day-walkway.png` | barriers, markings, walkway |
| `desktop-side-elevated.png` | `day-side.png`, `day-side-foundations.png` | elevation, walls, footings |
| `desktop-ramp-elevated.png` | `day-ramp.png`, `day-merge.png`, `day-nose.png`, `day-join.png` | ramp 169622029, merges, crossings |
| none | `day-tiein.png`, `day-guide.png`, `day-top.png` | the ground tie-in, direction sign, plan |
| none | `night-overview.png`, `night-under.png`, `night-deck.png`, `night-walkway.png` | night lighting |
| `desktop-overview-lod1.png`, `-lod2.png` | `day-overview-lod1.png`, `-lod2.png` | levels of detail |
| `phone-overview-elevated.png`, `phone-under-elevated.png` | `phone-overview.png`, `phone-under.png`, `phone-deck.png`, `phone-merge.png`, `phone-panel.png` | 412 × 915 |

## 8. Tests

`tests/geo/bridge-pilot.test.ts`, 16 tests. They check:

- **Design:** clearance and grades, no steps along or across any road, tie-ins on built ground, merges without overlap, ramps
  that meet at one height.
- **Map:** OSM lines and connections kept, pavements kept, no building in the footprint, piers clear of the roads.
- **Walkways and signs:** protected and connected walkways; approved sign texts only.
- **Kit:** valid geometry facing the right way, budgets, nothing hanging into the clearance, a second made-up site.

The design limits and triangle budgets were not changed. The draw-call limit in the test went from 6 to 8 by day, for the new
materials. The pavement check ignores slivers thinner than 5 cm, which the game's own road data contains.

## 9. Known limits

- **Not playable.** It waits for Crusher's multi-level engine: CRUSHER_HANDOFF §12.
- **Ramp 169622029 is closed in OSM** (`access=no`), but the game's route network still uses it. The pilot shows a no-entry sign.
  Crusher and the owner need to decide.
- **Night light is drawn on the decks only.** Nothing lights the expressway below; in play that is the game's lighting.
- **Deck undersides are dark** in daylight: the preview has no bounced light.
- **A dark sliver of road, about 0.3 m,** shows outside one barrier corner where the two ramps meet, seen from directly above.
- **Pavement colours differ** at the tie-ins: the deck's paving is greyer than the ground's.
- **Kerb steps at the crossings.** The walkways have no dropped kerb at the ramp noses.
- **Levels switch by hand** in the preview, and no Android device was measured.
- **The preview stalls for up to 3.2 s** when switched from flat to elevated (section 6). The cause is not known. Check it before the
  kit is loaded during play.
- **Pier type and all heights are design choices.** The real structure's are unknown.
