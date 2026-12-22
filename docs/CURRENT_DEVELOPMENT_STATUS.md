# Current development status

Written 22 December 2026 for the owner, Sulex and Crusher. Taken from the code at `fb22d94` on
`feat/gost-and-restaurant-kitchen`, plus 52 uncommitted changes, and from recorded evidence.

**No tests were run for this document.** Every result below is quoted from an earlier record, with its date. Detail for
each feature is in `docs/NAIJA_LIFE_MASTER_FEATURE_REGISTER.md`.

---

## 1. In one paragraph

Naija Life 3D is a playable single-player game on Android and in the browser:

- New Dawn, the estate inside Wuse II, and the full Wuse II road network;
- character creation, shops, a restaurant, jobs and missions, a phone with 18 apps;
- driving, and ride-hailing in the W201 with a visible driver;
- day and night with weather, and the owner's approved graphics standard.

The owner accepted the S7 build on 21 Dec ("everything is good").

What it does not have yet:

- a server that owns money and progress (the game state is held on the device);
- multiplayer;
- human needs, education, salaried careers or businesses;
- a dialogue and story engine.

The 22 Dec master design adds most of the life-simulation systems as new proposals.

## 2. Where development stands

| Track | Current stage | Next gate |
|---|---|---|
| Sulex (Frontend Roadmap) | Phase 02, starter home. Wake-up, sleep, origins, hints and UI sounds built on 22 Dec in the browser | S7 recording: launch to the front door in under 3 minutes |
| Phase 01 gate | Open. Licence sources and the low-end driving measurement are still missing | Every shipped asset under the licence gate |
| Crusher (server) | Step 2, the account cutover, is built and tested, not switched. Steps 3–8 not started. DB-05C.3–C.5 pending | Owner switch decision; save v2 |
| New milestone scheme | **M0 Foundation** (most of it done; reconciliation and the anchor export open) moving into **M1 First day** | M0 acceptance, `docs/MILESTONE_ACCEPTANCE_CHECKLIST.md` |

## 3. Verified (with evidence)

These 45 register rows are VERIFIED (recounted 22 Dec evening; TRN-13 Auto Drive added, desktop only). The main ones:

- **Guest play and device save (FND-01).** Android APK on the S7 (FND-09). Licence gate blocks unresolved models
  (FND-10). OSM credit (FND-14). Age gate and family version (FND-08).
- **Estate inside Wuse II (WLD-01).** Estate Link both ways (WLD-02), Wuse II roads (WLD-03), City Gate (WLD-06), core
  interiors (WLD-07), day, night and weather (WLD-10), roadside lights and trees (WLD-11), nationwide map as **map
  only** (WLD-16).
- **Characters.** Male and female creation (CHR-01), religious and cultural looks (CHR-07), adult and child looks kept
  apart (CHR-15). Walking (ANM-01).
- **Money.** Wallet, receipts, charge once and refund once (ECO-01 to ECO-03). Shop and restaurant purchases (ECO-05).
- **Transport.** Ride-hailing in the W201 with a seated driver (TRN-10, NPC-04). Touch driving (TRN-01). All 15 city
  vehicle rigs (TRN-02). Lamps, engine and horn.
- **Careers.** Five career pillars (CAR-01), faction missions (CAR-03), convoy (CAR-07).
- **Graphics standard GFX-01/02 (PRF-01).** The floor for all further work.

## 4. In progress and uncommitted

### Uncommitted in the main folder (22 Dec)

Changes made in this session and the MVP session. These are **not committed and not in an APK**:

| Work | Files | Status |
|---|---|---|
| Wake up in Room 7, sleep till morning | `App.tsx`, `interactions.ts`, `sky.ts` | Browser tests pass (`new-dawn-start.spec.ts` 3/3 at 08:49). Clean run at 14:00 (no files saved during it): desktop and mobile pass, including the default Hustler start (₦15,000, clout 150). Landscape failed twice at "Continue after reload": once the tap never completed, once the page showed "The game could not load." (the game module failed to load). A separate landscape probe got Continue (1/1). The fault is intermittent and its cause is not yet found (`.local/evidence/housing-2026-12-22/clean-new-dawn*.log`, `reload.log`) |
| Origins (five cards, "Spread" money) | `packages/shared/src/origins.ts`, `CharacterCreationScreen.tsx` | Probe 2/2 |
| First-run hints | `ui/FirstRunHints.tsx` | Browser only |
| UI sounds | `engine/audio/uiSound.ts` | Probe 4/4 |
| Housing: rent or buy, neighbours | `housing.ts`, `HousingNotices.tsx`, `HomeApp.tsx` | Browser only |
| FCT tap-to-go, roads only | `public/geo/fct/`, `fctTiles.ts`, `FullMap.tsx`, `tools/geo/*-fct.mjs` | Untested in play |
| Road billboards | `RoadBillboards.tsx`, `billboardAds.ts` | Untested in play |
| Taxi "Skip ride" | `TaxiPanel.tsx`, `taxiDriver.ts` | Untested |
| Test fixes | `tests/perf/h03-*`, `tests/mobile/08-*`, `tests/mobile/11-*` | MVP session |
| Planning documents | `docs/*` (this set) | Documentation only |

### Side-copy work brought into the main folder (22 Dec, owner's request; decision D3 done)

The Wuse II work that existed only in `.local/verify/dec18` is now in the main folder. That covers the Estate app, the
furnished flats and interiors, the real places and model sites, the club interiors, property ownership, and buildings
for 14 Wuse II squares. Nothing is committed.

**How it was merged:** each file was checked against git to see which side had changed it.
- **Main-folder versions kept (side copy older):** 11 files where the side copy only held an older committed version,
  plus `abujaNetwork.ts`, `networkStore.ts` and `data/geo/manifest.json`.
- **Side-copy versions taken (main unchanged):** 10 source files and 39 map files (tile, roads and validation files
  for the 14 squares).
- **Three-way merged (both sides changed):** 10 files: `App.tsx`, `LocalPlayer.tsx`, `testHooks.ts`,
  `interactions.ts`, `saveStorage.ts`, `index.css`, `Wuse2World.tsx`, `tileData.ts`, `asset-register.md` and
  `vite.config.ts`. Two had conflicts (`tileData.ts`, `vite.config.ts`). In both, each side had added different lines in
  the same place, so both were kept.
- **New files copied:** 140, none overwritten: 8 source files and folders, tests, build scripts, map data, furniture
  and textures, and the local-only `models/dev-only` building and club models, which git ignores.
- **Left in the side copy:** the `zz-*` scratch files. The side copy was not changed or deleted.

**Backups** of every main-folder file the merge changed: `.local/backups/dec18-merge-2026-12-22/` (59 files).

**Checks run:**
- client type-check: pass;
- geo tests: real-places, site-interiors, property, club-interiors, moved-city, wuse2-network, glb-boutique and
  housing, 39/39 pass.

**Not yet run:** the production build, the mobile specs, and a check in the game on desktop, phone and the S7.

**Run disturbed:** the merge landed during the MVP session's `new-dawn-start` run (about 15:10). That run must be
repeated.

### Crusher

- **Step 1, schema reconciliation:** rehearsed on PGlite. A rerun on PostgreSQL 16 is pending.
- **Step 2, auth cutover:**
  - committed as `fb22d94`;
  - pushed to `integration/dec22` as `8ed4a99`;
  - not switched on.
- **DB-05C.3 to C.5:** pending. Crusher's server code exists only as `.snapshot` files in `recovery/`.

## 5. Remaining work, by milestone

Counts come from the register (table A rows, 22 Dec):

| M | Theme | Rows | Verified | Not yet verified |
|---|---|---|---|---|
| M0 | Foundation | 22 | 12 | 10 |
| M1 | First day | 59 | 15 | 44 |
| M2 | Education | 16 | 0 | 16 |
| M3 | City life and transport | 40 | 14 | 26 |
| M4 | Ownership | 29 | 2 | 27 |
| M5 | Expansion | 71 | 2 | 69 |
| M6 | Quality and release | 25 | 0 | 25 |
| none | Adzope Crescent (local only) | 1 | 0 | 1 |
| | **Total** | **263** | **45** | **218** |

These are feature counts, not effort. **They are not a percentage of the game.**

### MVP compared with the full vision

- **First public release (MVP).** The 62 P0 rows: 24 VERIFIED, 12 built but not yet checked, 26 partial, planned, proposed,
  blocked or awaiting approval. The largest open P0 items:
  - server authority and save v2 (FND-06, ONL-07);
  - transaction states (UIX-10);
  - needs cues (NED);
  - the dialogue panel and story engine (CAR-16, UIX-07);
  - the 30-minute S7 run (PRF-10);
  - asset rights (FND-11).
- **Full vision.** 263 rows, 45 VERIFIED. 58 rows are new proposals awaiting the owner's approval.

## 6. Galaxy S7 performance: what has actually been measured

The S7 is the low-end test phone. All figures carry their dates. **None was measured for this document.**

| Date | Measurement | Result | Source |
|---|---|---|---|
| 18 Dec | Valid run, low profile vs the original | **26.3 FPS vs 14.8 FPS** | `PHASE02_AB_HANDOVER` §3; `CRUSHER_HANDOFF` §13 |
| 18 Dec | "8 s entry freeze" | **A recorder fault** (paused title screen), not a game freeze | same |
| 19 Dec | Load freeze on world entry | 0.57–0.60 s | `.local/evidence/` |
| 20–21 Dec | Standing | 53–59 FPS | `.local/evidence/s7-21dec/cool/facts-road-estate.json` |
| 20–21 Dec | Walking out of the estate | 33–37 FPS; spikes up to 1.07–1.37 s | same |
| 20–21 Dec | Walking back into the estate | 18.5–23.6 FPS | same |
| 20–21 Dec | Taxi ride | 28 FPS | `final-s7/facts-gate-estate-taxi-bike-car-roadwalk-newgame.json` |
| 20–21 Dec | Memory | 363–541 MB | same |
| 20 Dec | Get into a bought W201 | **Failed**: test-script fault (stood at the edge of the 1.25 m door reach); later tours got in. Script fixed 22 Dec, S7 not rerun | same |
| 20 Dec | Bike stopped | **Timed out**: test-script fault (test save not applied, ₦24,400 balance, Buy disabled); tour4 bought and rode it | same |
| 22 Dec | Emotes | Sit and lie pass. Wave, thumbs-up and point "seen from outside" failed the check, but the screenshots show them from outside: the check read the camera button, which in that build still said "3RD". Browser 22 Dec: all three switch to third person and back, portrait and landscape | `s7-22dec-emotes/facts-room.json`, `.local/evidence/m1-22dec/probe*.log` |
| — | Driving on the low profile | **Never measured** | — |

**Conflict K5.** The Sulex and Crusher roadmaps (22 Dec) quote 25.7 / 14.3 FPS, 21.4 walking FPS and a 7.9 s entry
stall. Those match neither the valid 18 Dec run nor the later records.

Recommendation:
- treat the PDF numbers as historical;
- do not measure progress against "7.9 s";
- record one fresh, repeatable S7 baseline (same build, route and settings) before any performance claim (MAC M6).

## 7. Blockers

| Blocker | Rows | Who can clear it |
|---|---|---|
| Asset sources missing: 12 uploaded cars, Century, Supra, 10 city vehicles, red_rider, slum kit, gate arms | FND-11, TRN-03, TRN-04 | Owner |
| Hairstyles and facial-hair models | CHR-05 | Owner (models) |
| Bridges wait for the multi-level road engine | WLD-15 | Crusher |
| Wuse Market model blocked for release | WLD-21 | Owner |
| Adzope Crescent (Synty pack, local only) | WLD-19 | Owner |
| Server authority not started (steps 3–8) | FND-06, ONL-07, ECO-08 | Crusher, after the switch decision |
| Everyday animation clips (eat, wash, sit at a table, carry) | ANM-05 | Owner (clips) |
| 58 PROPOSED rows need approval | NED, EDU, SOC, BIZ, LEG | Owner |

## 8. Known tooling faults

- The `lint` script is broken.
- No npm script runs `tests/*.test.mjs` (the account and auth tests have to be run by hand).
- `main` is at `ca46454`; the current branch is 13 commits ahead and not merged.
- The Auto Drive lane check fails by 0.855 m against a limit under 0.85 m (since `df4be7c`).
- **Intermittent landscape "Continue after reload" failure (22 Dec).** `new-dawn-start.spec.ts` failed twice in landscape:
  once the tap never completed, and once the page showed "The game could not load." A separate probe passed 1/1.
  Cause not found. It blocks the M1 reload check. Reported by the MVP session; evidence is in §4.
  *Update 22 Dec, afternoon (MVP session):* fixed and uncommitted. Landscape reload ×10 passed 10/10 (7.2 min);
  portrait reload ×10 passed 10/10 (13.7 min, overlapping another run). A "Get up" tap made while lying down was being
  dropped (CharacterStateMachine.ts). The 1,472 m Continue-position fault on portrait was seen once and has not recurred.
- **React warning in play: "two children with the same key 0"** (22 Dec, reported by the MVP session). Source not found.
- **Slow Continue after reload (22 Dec, road session):** "Preparing Wuse II" took 17.3–17.8 s before Continue
  appeared, against the journey spec's 15 s wait. Unresolved.
- **Auto Drive stopped on a zebra crossing** at Iya Bisi's Kitchen (22 Dec, road session). A fix was saved 16:39 and is uncommitted (`gameplay/crossingStops.ts`): the car stops 1 m clear of a crossing. Unit test 4/4 per the road session; not yet checked in play by this document's author.
- **Build size:** `npm run build` after the dec18 merge passed (22 Dec), output 854 MB against 796 MB recorded earlier
  and the 150 MB target (PRF-06).
- **Opening slower than the mobile tests' 20 s tap limit under load (22 Dec, roadmap session).** With CPU at 70–91% (several
  sessions' browsers and builds), the title took 17.0–29.6 s to offer Play. Three probe attempts stayed on "Preparing New
  Dawn Community" for 90–240 s. In `tests/mobile/03-vehicle.spec.ts` the first test after a cold server start failed at
  that step, and the 7 others passed. The MVP session found the shared Vite cache re-optimising behind earlier hangs; each
  run now uses its own cache.
- **`tests/geo/places-registry.test.ts` needs raw downloads that are not on this machine.** It reads
  `data/geo/raw/osm-places-*.json` (git-ignored). None are present, so "nothing invented" fails at the first record
  (n5906529685). Not caused by today's changes; the raw files must be fetched again for the test to mean anything.
- **Test teleports to far places are undone.** `setup.placePlayerWorld` to a place far from the player (Room 7 from the
  estate, a Wuse II main road) ends in "Returned to your last safe position". Probes that jump across the map are
  therefore not valid there; walk, or start a save at the place.
- **Travel to a point outside the first Wuse II window stops at the window's edge (22 Dec, found by the Android
  performance session).** A map pin or "Go there now" trip to a point in a section outside the window (for example the
  farmhouse property in section wuse2-e1, -864.91, -1072.54) ends about 2 m outside the window's east edge, 486 m short.
  The player is placed before that section's bounds extension counts, and the bounds clamp holds them at the edge.
  It also explains test trips to the New Dawn doors ending 660–690 m short. Not a wall. Fix taken by the Android
  performance session (travel and arrival path: GeoTiles' held arrival and the placement order). Unresolved.
- **The page reloaded itself after about 25 minutes of room visits (22 Dec, roadmap session).** In a browser test that
  entered and left 36 Wuse II rooms in turn, the page went back to "Preparing Wuse II" by itself. No game file was saved
  during the run, so it was not a hot reload. Cause unknown: memory build-up from entering and leaving rooms is one
  candidate (the baseline run earlier showed the page's JavaScript memory going from 337 to 817 MB). Needs a memory check.
