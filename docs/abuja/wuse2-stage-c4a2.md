# Wuse II Stage C.4-A.2: infrastructure final corrections and engine handoff

18 Dec 2026, Sulex track. Status: **approved by the owner on 19 Dec 2026. Not in play.** The game's roads, physics, collision,
navigation and server are unchanged, and so is the map. The pilot is still Ahmadu Bello Way over Nnamdi Azikiwe Expressway,
section [−1,0]; the other seven sites were not built.

This stage corrects what [`wuse2-stage-c4a1.md`](wuse2-stage-c4a1.md) listed as open. Sizes and design values are in that file
and have not changed. The engine's requirements are in `docs/CRUSHER_HANDOFF_3768a7c.md` §12.

**Verified:** road alignments, names, bridge and access tags, ramp connections (© OpenStreetMap contributors, ODbL).
**Approximate:** ground heights (30 m surface model). **Game design values, not survey data:** every height and size.

## 1. Approved limits, checked again

| Limit | Approved | Now |
|---|---|---|
| Clearance | at least 5.5 m | 5.5 m, over 4,285 sample points |
| Gradient | at most 6 % | 6.00 % at most, along the centre line of every deck, ramp and merge (outer edges: section 9) |
| Road alignments | unchanged | every station within 2 cm of its OSM line |
| Triangles, near / medium / far | 20,000 / 6,000 / 1,500 | 12,610 / 5,252 / 1,476; draw calls by day 8 / 8 / 5 |

## 2. Corrections

| Item | What was wrong | What was done |
|---|---|---|
| Ramp 169622029 | closed in OSM, open in the game's routes | confirmed on the live map; exclusion specified for Crusher (handoff §12.4). Ramp and no-entry sign kept |
| Dark sliver at the ramp junction | the road bends inside the opening, so its cut ends missed the other ramp's corners by up to 0.3 m | the cut is placed where the corners are; a post closes each corner between the barriers |
| Pavement at the tie-ins | other colours, and a pattern that followed the deck | the walkway and the road use the game's own paving and asphalt, laid out on the map, so the pattern runs on |
| Step at a ramp mouth (found in this stage) | ramp 585654962 leaves the deck where it dips to the ground. The ramp began as a straight line across that 9.5 m, up to 12.6 cm above the deck | a cross-section can follow a dip; the step is now under 3 cm, and a test checks the whole width of every mouth |
| Crossings | a 0.15 m kerb on each side, and no marking over the last metres | the walkway comes down to the road over 2.4 m (1 in 16), with warning bars; the marked crossing reaches the walkway |
| Daylight under the decks | the scene's lights leave undersides almost black | light thrown back by the ground is added in the material, by how far a face looks down. No extra light or draw call |
| Night light below | only the decks were lit | 16 lamps flush under the decks, two over each carriageway, each with a pool of light that follows the ground |
| Freeze in the preview | see section 3 | see section 3 |
| Left-side merges | the design library stopped with an error | supported, see section 4 |

**A defect found on the way:** at a bend the design library allowed a ramp up to 6.13 %, because it counted the length along the
bend instead of the shorter line that is built. The pilot was not affected. It is corrected for every future site.

## 3. The freeze

Profiled before any change, on the first switch from flat to elevated (longest frame with the profiler running: 5.3 s; without it, 3.2 s):

| Cause | Time in the switch |
|---|---:|
| **Shader programs:** six, linked one after the other on the main thread | 3,823 ms |
| Textures of the kit, drawn on the main thread (406 ms of it looking up the sign font) | 683 ms |
| Geometry of the kit | 351 ms |
| The preview building the section's ground roads again | 291 ms |
| Sending textures and meshes to the GPU | 14 ms |

The programs were thrown away at every switch, so the second one cost 3,210 ms again. Night needed two more (1,638 ms).

**What changed:**

- Four programs instead of eight: the parts share one, and night changes only numbers.
- The driver links them in the background; the kit appears when they are ready.
- A worker builds the meshes and draws the textures. They go to the GPU one per frame.
- Three.js asks for each program's status the first time it is drawn, which waits for the GPU. The loader does this too, one program per frame.
- The preview keeps both views and all levels, and only shows or hides them.

| Longest frame | Before | After |
|---|---:|---:|
| Flat to elevated, first time | 3,187 ms | 65 to 100 ms |
| Elevated to flat | 1,189 ms | 18 to 21 ms |
| Flat to elevated, again | 2,136 ms | 18 to 26 ms |
| Day to night | 1,155 ms | 19 to 31 ms |

"After" is three runs on 18 Dec 2026, on a quiet machine, 1280 × 720; "before" is one run of the same script. An earlier "after" run
overlapped with another program's browser and is not used.

The kit is ready 3.0 to 3.6 s after the page starts to load, most of it the worker building meshes. One frame of 1.4 to 1.5 s remains while
the page itself starts. It is not the bridge: with the bridge's loader switched off, the page still had one of 1.0 to 2.1 s, mostly the
browser starting its graphics.

## 4. Ramps on either side

`interchange-design.ts` takes ramps on the left and on the right, as tapers or square mouths, leaving or joining, with no setting:
the side follows from the map. The walkway stays on the right, so left-side ramps do not cross it. The contract marks each
opening and nose with its `side`.

The pilot has right-side ramps only. Left-side ramps were tested on two sites that are not in the game:

- **a made-up interchange** on flat ground, with a twin of each ramp on the other side (`tools/geo/interchange-fixture.ts`; preview: `?bridgePilot&site=sides`);
- **the pilot in a mirror,** which puts every merge on the left on real alignments and ground (in the test only).

Both keep the approved limits. For a new site: write a `Site` as in `interchange-pilot.ts` and call `buildContract`
(`tools/geo/interchange-contract.ts`), which returns the contract, the audit, the signs and the list of raised stretches.

## 5. Automatic level of detail

`lod.ts` has the rule: medium from 140 m, far from 380 m, measured to the nearest part of the bridge, with a 10 % band and at
least 0.5 s between changes. The preview has an "Auto" button. The game does not call it; what the engine has to do is in the
handoff, §12.7. No movement code was touched.

## 6. Measurements

| | Near | Medium | Far |
|---|---:|---:|---:|
| Triangles of the kit | 12,610 | 5,252 | 1,476 |
| Draw calls of the kit by day | 8 | 8 | 5 |
| Whole preview: draw calls, day | 19 | 19 | 16 |

At night the whole preview takes 20 draw calls. All three levels together are 1,539 KB of meshes. On this computer the preview ran at 47 to
61 frames per second, with the display's limit of 60 on and other programs running; two phone-sized views dropped to 20 and 22 for a moment,
and one of them read 48 right after. This says nothing about a phone: none was measured.

## 7. Tests

| File | Tests | Covers |
|---|---:|---|
| `bridge-pilot.test.ts` | 16 | design limits, map, walkways, signs, geometry, budgets |
| `bridge-levels.test.ts` | 9 | **new:** walking and driving through the reference reader, dropped kerbs, junction corners, lights, level of detail, the closed ramp |
| `bridge-sides.test.ts` | 2 | **new:** the two left-side sites, against the same limits |

**Results, 18 Dec 2026:**

- Bridge tests: 27 of 27 pass.
- All map tests (`npm run test:geo`): 360 tests, 357 pass, 3 fail, none skipped. None of the three is a bridge test:
  - *auto drive*, 0.85 m off the lane on straights: known since Stage C.3, handed to Crusher.
  - *nothing invented*, a raw download is missing on this machine: known since Stage C.3.
  - *one main network*, 99.2 % instead of 99.9 %: new since the relocation work (H02). 1,508 m of Constitution Avenue in sections [2,5] and
    [3,5] touches no other road of the network. Open; not changed here.
- Type check: no errors. Production build: passes, and the preview and the kit are not in it.

### Tolerances

The approved limits and the triangle budgets have never been changed. Every tolerance that differs from C.4-A, or is new:

| Check | Tolerance | Why |
|---|---|---|
| Draw calls by day (changed in C.4-A.1) | 8, was 6 | paving, sign faces and lamps became materials of their own |
| Pavement beside the bridge (changed in C.4-A.1) | 0.25 m² may be missing; slivers under 5 cm are ignored | the game's own roads contain 1 cm slivers |
| Distance between stations (changed in C.4-A.1) | under 4 m, was 3.1 m | one flat piece of 3.24 m where a ramp meets another |
| Marked stations (changed now) | the far level may drop those of the dropped kerbs | a 0.15 m kerb cannot be seen from 380 m |
| Gradient, measured between stations | 6 % plus 0.1 of a percentage point | heights are stored to the millimetre; the tool's own audit allows 6.02 % |
| Clearance, measured again | 5.5 m less 1 cm; drawn parts 3 cm | rounding |
| Walking (new) | a change of height of at most 2.5 cm in a 10 cm step | a kerb would be 15 cm |
| Ramp mouths (new) | 3 cm between ramp and deck, at 31 points across the width | the C.4-A.1 test looked at three points and at the stated centre height, and missed a step of 12.6 cm |
| Gradient at the edges (unchanged since C.4-A.1) | 10 % along the outer edges, between stations | an edge has to turn with the crossfall of the road it joins |
| Corners of the ramp junction (new) | 5 cm in plan, 3 cm in height | the two surfaces lap by 3 cm on purpose |

One check is stricter: every surface to walk or drive on must face up. The first version of the dropped kerb failed on that in the
pictures, and no test had caught it.

## 8. Evidence

Screenshots are in `docs/recordings/wuse2-stage-c4a2/` (git-ignored, on this machine); "before" is the same camera in
`docs/recordings/wuse2-stage-c4a1/`, where there is one.

| After | Before | Shows |
|---|---|---|
| `day-corner.png`, `day-join.png` | `day-join.png` | the ramp junction without the sliver |
| `day-tiein.png` | `day-tiein.png` | paving and asphalt running on |
| `day-kerb.png`, `day-mouth.png`, `day-nose.png` | `day-nose.png` | dropped kerbs, warning bars, crossings |
| `day-under.png`, `day-below.png`, `day-soffit.png` | `day-under.png` | daylight under the decks |
| `night-under.png`, `night-below.png`, `night-soffit.png` | `night-under.png` | lit road below |
| `sides-*.png` | none | ramps on both sides (made-up site) |
| `day-overview-lod1.png`, `-lod2.png` | the same names | levels of detail |
| `phone-*.png` | the same names | 412 × 915 |

## 9. Remaining defects and limits

- **Not playable.** It waits for the multi-level engine: handoff §12.
- **Ramp 169622029 is still in the game's routes** until Crusher leaves it out.
- **Outer edges of merges are steeper than 6 %:** up to 9.5 % over a few metres (ramp 585654962), 9.3 % (ramp 169622029) and 8.6 % on the
  decks, where the surface turns to meet another road or the ground. The centre lines keep the limit.
- **No Android device was measured.** The level-of-detail distances are proposals.
- **The light is drawn, not real.** Pools and the light under the decks do not fall on cars or people.
- **The pattern of the kit's paving and asphalt is a copy** of the one in `GeoRoads.tsx`. If that changes, `kitTextures.ts` has to follow.
- **The kerb bands of the ground road stop at the tie-in,** where the deck's barrier begins.
- **Left-side ramps have not been used on a real site.** Crossings on more than two levels are not supported.
- **Pier type and all heights are design choices.** The real structure's are unknown.
