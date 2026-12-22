# Phase 02 handover: startup and world entry (P02-A and P02-B)

**For:** Crusher (backend and engine)
**From:** Sulex
**Date:** 19 December 2026
**Test device:** Samsung Galaxy S7 (SM-G930V, Adreno 530, 4 GB, Android 8.0), low graphics profile
**Status:** submitted for approval. P02-C has not started.

Each finding is marked **Verified** (measured or tested), **Hypothesis** (likely, not proven) or **Untested**.

## 1. Executive summary

- The startup freeze came from building the whole estate street in one uninterrupted step on the main thread. That work is now done in a
  worker or in small steps.
- The longest freeze while loading fell from **5.8 s to about 0.6 s**. The target is under 0.5 s, so it is **nearly met, not met**.
- The estate to Wuse II arrival also improved: total frozen time fell from 30 to 35 s to about 13 to 15 s. Three or four freezes over one second
  remain, and belong to P02-E.
- A full mission, buying a car, driving and an Auto Drive trip into Wuse II all worked on the phone, with no crash.
- Driving is below the 30 FPS target: 25.6 FPS in the estate and 10.6 FPS in Wuse II.
- **No backend, database, vehicle physics or save change is needed from you.** Three files in your road network code changed; please
  review section 5.
- Nothing is committed to the working branch, pushed, merged or deployed.

## 2. What needs your attention

1. Review the changes to `abujaNetwork.ts`, `networkStore.ts` and `LinkWatcher.tsx` (section 5).
2. Code that reads the road network must accept `null` until it is complete. This was already the rule, but the wait can now be slightly longer.
3. Comment on the proposed graphics memory fix (section 10) before P02-F.

## 3. Confirmed root causes

### Startup

| Cause | Evidence on the S7 (original code) | Type | Status |
|---|---|---|---|
| Estate street geometry built in one block | About 3.4 s | CPU, main thread | Verified |
| Street textures painted in the same block | About 2 s | CPU, main thread | Verified |
| Estate road strips built in the same block | About 0.3 s | CPU, main thread | Verified |
| Route network built in one block | 0.9 s | CPU, main thread | Verified |
| A 2.7 s gap while the GPU was busy | Gone once the painting was split into steps | Synchronisation | The gap is verified. That the painting caused it is a hypothesis |

**Ruled out as the main cause:**

- Sky reflections took about 0.2 s.
- Building each shader on first draw took 3 to 8 ms each, about 0.1 s before the title.
- The 7.9 s world-entry freeze in the Phase 01 report was a recording error. The real freeze happened earlier, behind the loading cover.

### Arriving in Wuse II

The original code froze 21 times in the first measured run, for 30.5 s in total, with a longest freeze of 4.7 s. Terrain, road layers, buildings and map
tiles were prepared in large blocks on the main thread as the player arrived. **Verified.**

## 4. Profiling evidence

Recorded with Chrome remote debugging (CPU profile and trace), WebGL call hooks and the built-in device recorder.

| Area | Finding during startup | Moved by this work? |
|---|---|---|
| Main thread, longest task (trace) | 10.4 s before, 0.67 s after | Yes |
| Garbage collection, main thread | About 1.2 s in many short pauses before and 0.8 s after; longest 80 ms before, 34 ms after | Slightly |
| Image decoding | 2.6 s before, 2.1 s after, on background threads | No |
| Shader building, GPU thread | About 1.6 s before, 1.1 s after | Now done one at a time |
| Texture uploads | Spread out, one picture per frame for trees | Yes |
| Network | Not a factor: all assets are inside the APK | No |

**Not measured separately:** decoding time of each 3D model, physics colliders, NPC spawning, traffic start and animation start. They were inside the
profiles, but none appeared as a large block. Duplicate asset loading was not audited. Server connections were not profiled.

## 5. Changes

### Before and after

| | Before | After |
|---|---|---|
| Estate street | Built in one block on the main thread | Built in a worker, added over several frames |
| Street textures | Painted in one block | Painted in steps |
| Shaders | Many built at first draw, some after Continue | Built one at a time behind the loading cover |
| Road network | One block | Small steps, published once when complete |
| Wuse II terrain, roads, tiles | Large blocks on arrival | Workers and small steps |
| Loading cover | Lifted before all work was finished | Waits for the street and its shaders |

The loading screen is not longer to hide the freeze. The title appeared after 12.7, 14.2 and 15.0 s, against 15.8, 20.6 and 17.4 s before.

`engine/timeSlice.ts` is the shared helper. A job is a generator that pauses between steps, with a budget of 10 ms per frame in play and 60 ms behind
a loading cover. `atOnce(job)` runs the same job in one go.

### Files in your area

All paths in this section are under `apps/client/src/`.

| File | Change | What stays the same |
|---|---|---|
| `world/link/abujaNetwork.ts` | Can be built in steps (`abujaNetworkJob`). Pauses every 2 roads while clipping. | `buildAbujaNetwork` keeps its signature. All 2,332 edges and three test routes were byte-identical after the main change. The later change only moved the pauses. |
| `world/link/networkStore.ts` | The first build is spread over frames. A build replaced by a newer one is thrown away. | `get()` is `null` until complete, then a new object is published once and never edited. |
| `world/link/LinkWatcher.tsx` | Prepares the estate street as the player nears the gate from Wuse II. | The crossing, and the position and vehicle carried over. |

### Change 1: Wuse II arrival (belongs to P02-E, approved earlier)

| File | Purpose |
|---|---|
| `engine/timeSlice.ts` (new) | Shared helper for work in small steps |
| `world/wuse2/geo/layerGrid.ts`, `ringIndex.ts`, `roadLayers.ts` (new) | Road layer and area lookups prepared ahead |
| `world/wuse2/tiles/tile.worker.ts`, `tileReader.ts` (new) | Tiles read and parsed in a worker |
| `world/wuse2/tiles/GeoTiles.tsx`, `tileData.ts` | Use the tile worker |
| `world/wuse2/GeoBuildings.tsx`, `TerrainMesh.tsx`, `GeoRoads.tsx`, `GeoDistrict.tsx`, `GeoVegetation.tsx`, `Wuse2World.tsx` | Build and add the district in steps |
| `world/wuse2/wuse2Data.ts`, `wuse2Npcs.ts`, `wuse2Places.ts`, `wuse2Physics.ts` | Prepare data in steps; rules unchanged |
| `world/wuse2/geo/siteFns.ts`, `streetFurniture.ts`, `district.worker.ts`, `districtMeshes.ts`, `nearDetail.worker.ts` | Move preparation into the workers |
| `ui/GeoMap.tsx` | Map work split up |
| `perf/DeviceRecorder.tsx` | Fixes the recording error described in section 3 |

### Change 2: startup (P02-B, first part)

| File | Purpose |
|---|---|
| `world/streetlife/streetBuild.ts`, `streetBuild.worker.ts`, `streetStore.ts` (new) | Build the estate street in a worker and hold the result |
| `world/streetlife/StreetContent.tsx`, `StreetLifeScene.tsx` | Add the finished street over several frames |
| `world/streetlife/batcher.ts`, `estateRoadFurniture.ts` | Work inside a worker |
| `world/streetlife/materials.ts` | Paint textures in steps |
| `world/link/EstateSurroundings.tsx`, `world/wuse2/GeoRoads.tsx`, `Wuse2World.tsx` | Build road strips in steps |
| `world/link/abujaNetwork.ts`, `networkStore.ts`, `LinkWatcher.tsx` | See "Files in your area" |
| `App.tsx` | The loading cover waits for the street |

### Change 3: startup (P02-B, second part)

| File | Purpose |
|---|---|
| `engine/scene/warmScene.ts` (new) | Build shaders and upload textures one at a time |
| `world/streetlife/StreetLifeScene.tsx` | Build shaders behind the loading cover |
| `world/UploadedTrees.tsx` | Show trees once their pictures are uploaded |
| `world/streetlife/materials.ts`, `world/link/abujaNetwork.ts` | Pause more often |
| `world/materials/EnvironmentMaterials.ts` | Six unused textured materials are now made only if needed |

New tests: `tests/geo/arrival-work.test.ts` and `tests/geo/startup-work.test.ts`.

## 6. Physical device results: startup and walking

### Startup

| Low graphics | Original | Now | Target |
|---|---|---|---|
| Longest freeze while loading | 5.8 s | 0.60 and 0.57 s | Below 0.5 s |
| Longest main-thread task (trace) | 10.4 s | 0.67 s | – |
| Longest freeze after Continue | 0.71 s | 0.58 and 0.43 s | Below 0.5 s |
| Title appears, three cold starts | 15.8, 20.6, 17.4 s | 12.7, 14.2, 15.0 s | – |
| Continue to world | 1.5, 2.1, 1.6 s | 1.6, 1.5, 1.7 s | – |

The separate cold starts still showed single frames of 0.62 to 0.70 s while loading and 0.68 to 0.78 s soon after entry. Battery temperature was 34 to 37 °C
for the original and 36 to 39 °C for the new version.

### Walking from the estate into Wuse II

| | Original, 2 runs | Changes 1 and 2 | All three changes |
|---|---|---|---|
| Frozen time after arrival | 30.5 and 34.9 s | 15.3 s | 13.2 s |
| Longest freeze | 4.7 and 6.2 s | 2.1 s | 1.9 s |
| Freezes over 1 s in the run | 12 (one is the recorder error) and 13 | 4 | 3 |
| Walking in the estate | 34.5 and 30.8 FPS | 36.5 FPS | 27.4 FPS |
| Walking in Wuse II on arrival | 1.3 and 1.0 FPS | 8.1 FPS | 7.7 FPS |
| Standing in Wuse II | 24.9 and 20.2 FPS | 34.5 FPS | 37.6 FPS |

A run with only change 1 had no freeze over 1 s, but later runs did, so that result should not be relied on. Estate walking speed varies a lot
between runs. The 27.4 FPS of the latest version has not been explained or repeated, so **a small slowdown there is not ruled out**.

## 7. Physical device results: play test

Played by a test script on the latest version, using real Android touches for walking and taps. Two-finger driving input and some menu presses went through the browser debugger.
The player was placed beside the car and given test money.

| Check | Result |
|---|---|
| Buy a car | Pass: ₦60,000 charged once, car delivered by the road |
| Enter the car, gas, brake, reverse | Pass: 57 km/h to stopped in about 1.3 s |
| Cancelled touch, gas with steering | Pass |
| Auto Drive from the estate to Spar in Wuse II | Pass: arrived in 3.5 minutes, driver stayed in the car across the link |
| Get out | Pass: standing beside the car |
| Supply run mission, all three steps | Pass: ₦16,000 paid once |
| Phone and map | Pass: 10 apps and the map opened |
| Crashes | None |

| Activity | Average FPS | 95th percentile frame | Longest freeze |
|---|---|---|---|
| Driving, estate, Auto Drive (136 s) | 25.6 | 62 ms | 0.8 s |
| Driving, Wuse II, Auto Drive (76 s) | 10.6 | 193 ms | 1.4 s, four over 1 s |
| Driving, estate, by hand (two runs) | 21.9 and 8.8 | 79 and 286 ms | 1.3 s |
| Mission (4 minutes) | 14.4 | 174 ms | 1.8 s, two over 1 s |
| Exploring (2 minutes) | 14.7 | 153 ms | 0.7 s |

In Phase 01, the original graphics gave 5.9 FPS driving in the estate and 3.6 FPS in Wuse II. That was a separate test, so the comparison is rough.

**Limits of these figures:** the battery was at about 41 °C for most of this test, and the script itself added work while driving by hand, in the mission and while
exploring. How much of the low FPS comes from the game is not yet known. The lowest free phone memory while driving was 822 MB.

### Against the Phase 02 targets

| Target | Status |
|---|---|
| World-entry freeze below 0.5 s | Not met: about 0.6 s |
| Average, walking and driving at 30 FPS | Not met |
| 95th percentile frame at most 40 ms | Not met |
| No freeze over 1 s | Not met on arrival in Wuse II |
| Touch latency below 100 ms | 57 ms in the walking test. Higher in the play test, when the phone was hot |
| 30 minutes of active play | Untested on this version |
| No new test failures | See section 8 |

## 8. Test results

Run on 20 December on mains power. This code has all three changes, plus later work by other sessions, so it is newer than the APK in section 12.

| Test | Result |
|---|---|
| Type check | 0 errors |
| Both builds, web and Android | Passed |
| `npm run test:geo` | 449 of 451 passed, 2 failed, 0 skipped |
| PC journey, estate to Wuse II and back | 2 passed, 0 failed |
| Taxi second ride, taxi over the link, convoy, estate after travel, Wuse II play | 1 passed each, 0 failed |
| Mobile layouts, tests 03 and 10 | 36 passed, 0 failed, 4 skipped |
| Mobile layouts, all, Chromium | 72 passed, 0 failed, 4 skipped (slightly earlier code) |
| Mobile layouts, all, WebKit | 68 passed, 0 failed, 8 skipped (slightly earlier code) |

The WebKit and journey failures reported on 19 December came while the PC was on battery. Both now pass.

The two `test:geo` failures existed before this work:

- Auto drive lane
- Places registry ("nothing invented")

They have not been fixed, and their tests have not been changed. Please agree an owner for them before P02-F.

### S7 check of the newer build

The build of 20 December (SHA-256 starts `fd4c78f3`) was measured on the S7 with low graphics. Full table: `GRAPHICS_RESTORATION.md`.

- Walking out of the estate: 37.0 FPS, with two freezes over 1 s (1,190 and 1,374 ms). The target is still not met.
- Walking back in: 18.5 FPS, longest freeze 938 ms.
- Taxi ride: 28.1 FPS, longest freeze 469 ms.
- Auto Drive speed in this build is **untested**: the phone was touched during the only full trip.

## 9. Known problems

| Problem | Planned for |
|---|---|
| Three or four freezes over 1 s on arrival in Wuse II | P02-E |
| About 0.6 s block when the world is first created: React, graphics context and sky lighting. Moving it risks changing the lighting order. | Small follow-up to P02-B |
| Driving in Wuse II at 10.6 FPS | P02-C and P02-D |
| Near-detail tiles are built even on low graphics | P02-C |
| Graphics memory is not freed after trips (section 10) | P02-F |
| Blank estate seen once on PC, cause unknown | P02-F |
| "You've reached the edge of the area open to…" appears on Estate Link Road just after the car enters Wuse II | To be assigned |
| Passenger seat button is too narrow for its text in portrait | Sulex |
| Roof and dashboard cover much of the portrait screen in first person | Sulex |
| Player once appeared as a see-through grey shape shortly after entry. Cause not checked | Sulex |

No functional regression was found. The estate walking speed in section 6 is the one open question.

## 10. Graphics memory is not freed after trips

This is older than Phase 02 and has not been changed. Over six round trips on desktop, textures went from 73 to 205 with the old code and from 76 to 189
with changes 1 and 2.

| Left behind on each trip | Cause | Proposed fix |
|---|---|---|
| One 4096 x 4096 shadow map, about 67 MB | `Sun` in `world/wuse2/Wuse2World.tsx` makes a light that is never disposed | Dispose it when `Sun` unmounts |
| Two 1536 x 2048 sky reflections, about 25 MB each | `StreetLifeLighting.tsx` disposes the texture, but three.js needs the render target disposed. The second copy is probably from React StrictMode (hypothesis) | Keep and dispose the render target |
| About 7 to 15 small textures | Probably character skeletons (hypothesis) | Dispose them with the character |

Sizes are calculated from texture dimensions. The S7 should lose less, because low graphics turns shadows off; this is untested. The leak is a possible
cause of the blank estate on PC, not a proven one.

## 11. Backend integration

None required. The server, database, accounts, saves, missions, vehicle physics and traffic rules were not changed by this work.

The test APK also contains separate, uncommitted traffic and road changes from the same working folder. They are not part of this handover.

## 12. Git, undo and APK

| Item | Value |
|---|---|
| Working branch | `feat/gost-and-restaurant-kitchen` at `00b9bd4`, changes uncommitted |
| Safety checkpoint | Local branch `perf/phase-02`, tag `phase-02-start`, commit `0765cc9` |
| Patches | `.local/evidence/phase02/patches/`: `1-arrival`, `2-p02b`, `3-p02b-second` |
| Undo | `git apply -R --ignore-whitespace <patch>`, in the order 3, 2, 1 |
| APK | `.local/arrival/apps/client/android/app/build/outputs/apk/debug/app-debug.apk` |
| APK size | 764,888,217 bytes |
| APK SHA-256 | `4059215f9b620d751f33b0ba97fbe775873c03a329c6bd34d8993544dd6de0a8` |

**Do not push the checkpoint, and do not share the APK outside the team.** Both contain car models without cleared rights.

The checkpoint, patches, APK and evidence are only on Sulex's PC. You will not see the code until the owner approves a commit and push, or sends you the patches.

## 13. Evidence

All paths are under `.local/evidence/` on Sulex's PC.

| Evidence | Path |
|---|---|
| Original startup profiles | `phase02/a/` |
| New startup profiles | `phase02/b/` |
| Walks between districts | `phase01/s7/cross/` |
| Mission and exploring | `phase02/play-2/` |
| Driving | `phase02/play-3/` |
| Play test pictures on one sheet | `phase02/play-sheet.png` |
| Old and new Wuse II pictures, side by side | `phase02/ab/side-by-side.png` |
| Test logs | `phase02/tests/` |

## 14. Recommended next milestone

P02-C, rendering, after the owner's approval. Start with driving in Wuse II, the slowest activity measured, and with near-detail tiles on low graphics.
First repeat the driving and estate walking tests on a cool phone with a lighter script, so that P02-C has a fair baseline.
