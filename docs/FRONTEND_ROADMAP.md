# Naija Life 3D: Frontend Roadmap (Sulex)

Owner: Sulex (frontend, visuals, UX). Backend, engine, economy and physics belong to Crusher and the project owner.
Created: 14 December 2026, from an audit of commit `3768a7c` plus the working tree.
Window: **two weeks, 15 to 28 December 2026.**

---

## Progress checklist

Tick a box (`- [x]`) only when the item is verified: it works in the real game, it was checked on a phone where that
applies, and the evidence (screenshot, recording or test count) is linked in the report. A phase is done when its gate
box is ticked. Details for every item are in §4.

**Where we are:** Phase 01, asset audit and integration. Pre-work and the asset inventory were done on 14 Dec (§9). Several items were built early at the owner's request:

- the Phase 02 character-creation layout (§10.1);
- on 15–16 Dec, the owner's Estate buildings (Phase 03);
- on 16 Dec, the design system (§10.5, from Phase 08).

On 16 Dec the owner decided to finish the design system and then follow the phase order. The next work is the Phase 01 gate, then Phase 02.

On 18 Dec the owner confirmed it again, after vehicle work (Phases 04 and 08) and road work (Phase 05) had run ahead: once F08.2-B.2
(`police_one`, `sport_gt`, `city_car`) is finished, work returns to the Phase 01 gate, then Phase 02. F08.2-B.2 was finished the same day and the Phase 01 gate is the current work.

On 22 Dec the owner said to continue with the plan: the work is Phase 02, wake up at home. A new game now wakes the player on the mattress in Room 7 (their rented room in New Dawn), with first-run hints, and "Sleep till morning" works at night. It is tested in the browser; the real-phone check is still open, so the boxes below stay unticked.

On 22 Dec the owner's integration brief added milestones M0–M6 from the Master Life Simulation Design, the Sulex Development Roadmap and the Crusher Development Roadmap. They are mapped onto these phases in §0 below; nothing in this checklist was removed or renumbered. In the new scheme the current work is the end of **M0 (Foundation)** and the start of **M1 (First day)**, which is the same Phase 02 work. Every feature, with its status checked against the code, is in `docs/NAIJA_LIFE_MASTER_FEATURE_REGISTER.md`; status summary in `docs/CURRENT_DEVELOPMENT_STATUS.md`.

### Player journey: definition of complete (§4.1)

- [ ] 01 Create a character: character models, outfits, customisation *(phase 02)*
- [ ] 02 Wake up at home: house interior, furniture, animations *(phase 02)*
- [ ] 03 Walk into the city: roads, buildings, pedestrians, traffic *(phases 03, 05)*
- [ ] 04 Find employment: workplace, employer, dialogue interface *(phase 03)*
- [ ] 05 Perform career activities: equipment, animations, mission HUD *(phase 03 first shift; phase 06 careers)*
- [ ] 06 Earn and spend money: wallet, shops, products, checkout UI *(phase 03)*
- [ ] 07 Purchase assets: vehicles, properties, ownership UI *(phase 04 vehicles; properties: `docs/property-development-roadmap.md`)*
- [ ] 08 Build a legacy: companies, luxury assets, career progression *(phases 06–07, after the window)*

### Pre-work (14 Dec)

- [x] Storyline, task roadmap and Visual Asset Master Checklist analysed; two-week scope decided (§1, §3)
- [x] Type-check run: pass, no errors
- [x] Production build run: pass; `dist/` is 866 MB (§8)
- [x] Geo tests run: 225 pass, 3 fail (2 need missing raw data, 1 Auto Drive lane deviation) (§8)
- [x] Licence gate run: blocks Century and Supra; found that it does not check `cityFleet.json`
- [x] Boundary audit of commit `3768a7c`; handoff written: `docs/CRUSHER_HANDOFF_3768a7c.md`
- [x] Checked GitHub for Crusher's changes: none pushed to this repository yet
- [x] Asset inventory against the checklist's first-playable targets: done, verified (§9)

### Phase 01: Asset audit and integration (Days 1–2)

- [x] Full baseline recorded: build, geo, mobile (Playwright, Chrome and WebKit), account-service tests (§8, 19 Dec 2026). Recorded, not all green: 3 geo tests and the title's Play wait still fail
- [x] `npm run geo:fetch` done; geo tests re-run: 232/234 pass (§8)
- [ ] Auto Drive lane-deviation failure sent to Crusher
- [ ] `docs/CRUSHER_HANDOFF_3768a7c.md` sent to Crusher
- [ ] Contracts agreed with Crusher: save, `originId`, story state, salary payout (§5)
- [x] Asset inventory complete: characters, buildings, clothes, vehicles, animations, textures (§9; second count 18 Dec, `docs/assets/inventory-2026-12-18.md`)
- [x] Every character's supported animation clips documented (`docs/assets/character-capabilities.md`)
- [x] Every vehicle's dimensions, wheel positions and seat positions documented (`docs/assets/vehicle-metadata.md`)
- [x] Offensive model file names renamed and `characterAssets.ts` updated; the two duplicates deleted with the owner's approval
- [x] Two stale `.patch` files: no longer apply; moved out of the repo to `Documents/naija-life-archive/2026-12-14-stale-patches/` (owner approved)
- [ ] Characters compressed enough to run on a phone, rigs and clips intact. *15 Dec: at the owner's request Emerald Grace and Regal Ankara Grace were rebuilt at their original texture size (37.6→16.8 MB and 15.5→7.9 MB, verified). NPCs now load light copies of 20 models (`characters/npc/`: 1024 px textures and usually half the triangles, made and checked by `tools/asset-pipeline/make-npc-character.mjs`); the player, character creation and the wardrobe keep the full models. Player triangle counts still need lighter models from the owner (§11 R2).*
- [x] App icon and website favicon (owner's official icon, 18 Dec 2026). Implementation complete; Android's resource tools accept it. **Not yet seen on a physical phone**; it goes into the next APK
- [ ] Mobile performance on a phone, in the owner's order (18 Dec 2026): freezing, slow gameplay, unresponsive driving controls
- [ ] Debug APK on low-end and mid-range Android: FPS, memory, cold start and APK size recorded
- [x] Licence gate extended to `cityFleet.json` (blocks all 15); sources requested from the owner (§11 R1)
- [x] Meshy AI characters recorded in `docs/asset-register.md` (licence terms still to come from the owner)
- [x] Stop shipping unused raw files in the build: 907 MB → 216 MB (`Street guy.glb` 77 MB, source child models, `Bitch*.glb`, `white_mesh.glb`, `wuse_2_city.glb`)
- [ ] Licence records: Wuse II boutique GLB, MediaPipe face model, Meshy characters, garments, city vehicles; `asset-register.md` brought up to date
  - *16 Dec 2026: recorded from the owner's statements (Meshy AI Pro, owner's rights): the boutique kit, the clothing uploads and shop garments, the old outfit bodies, the props, the trees, the Abuja City Gate and the 15 city vehicles. Still open:*
    - *the MediaPipe face-model bundle: closed 18 Dec 2026. Apache-2.0, accepted by the owner; file identical to Google's download; licence text and notices ship in `licences/` and are linked from the Help panel;*
    - *Mixamo: official source recorded 18 Dec 2026; commercial game use confirmed by the owner. `sulex` and `kareem`: made by the owner with Meshy AI, confirmed 18 Dec 2026. Still open: `red_rider` was changed by a 3D designer, whose written agreement is needed;*
    - *renamed 16 Dec 2026 to "Zuma GT", "Sahel Trekker" and "Kestrel RS" (`cityFleet.json`); the Sahel Trekker is verified;*
    - *marks painted out on all four (City Hatch, Celebrity SUV, Kestrel RS, Zuma GT; 16–17 Dec 2026, checked in the game from both sides with `?fleetPreview`, views `side` and `other_side`). The in-game audit of the other 11 (17 Dec 2026) found real maker marks on six that the texture review had missed (Otokar on the bus, DEFENDER and the Land Rover badge on the Capital SUV, a DODGE plate and the LAPD motto on the Police Patrol, Mercedes stars on both Touring cars, the Jeep grille on the Sahel Trekker): they are unresolved again, so 5 of the 15 city vehicles pass the gate. The Touring cars' German plates were replaced with fictional game plates. The City Hatch, Celebrity SUV and Zuma GT still copy recognisable real car bodies (Cupra Leon, Land Rover Defender, and Porsche 911 GT3 RS twice: the Kestrel RS is one too): owner decision 17 Dec 2026: keep them and get a legal review of the body shapes before release (`docs/asset-register.md`);*
    - *F08.1 (17 Dec 2026): marks painted out of the six cars and the Police Patrol given original Naija Life markings (right-reading POLICE, own shield, CITY PATROL, plate NL 5512 PT); close and distant models and dealership previews rebuilt; ids, sizes, wheels, seats and physics unchanged (all 15 records compared with the backup in `.local/backups/F08.1-2026-12-17/`). Evidence: `test-results/ui-shots/png/f081/` (every view, close and distant, desktop and phone) and `png/f081/plain/`. Still open: the Touring grille star and bonnet ornament and the Sahel Trekker grille are modelled in the mesh (needs a geometry edit or replacement); a release build now keeps unverified cars out of traffic and motorcades (`gameplay/releaseFleet.ts`), but not yet out of the Estate bus, the dealership or parked cars. Statuses are unchanged: 5 of 15 pass the gate, and it still blocks 19 issues (`docs/asset-register.md`);*
    - *F08.2-A (17 Dec 2026), optimisation pilot on `police_two`, `bus_city`, `bike_sport`: four levels each, all inside the requested triangle ranges, chosen by screen size with hysteresis (`lodSelect.ts`, `FleetCar.tsx`). Measured (dev server, desktop GPU; the 390×844 runs are a phone viewport, not Android hardware; shared, loaded machine, medians of three runs): triangles drawn 7–10× lower, draw calls about half, estimated GPU memory 131–274 MB → 41–88 MB, GLB bytes per run 17.4 → 7.6 MB, median FPS higher in every case (30 vehicles: 24.4 → 42.8 desktop, 33.5 → 54.0 phone viewport). Meshopt kept over Draco; KTX2 textures recommended next. Report, visuals and defects: `docs/assets/vehicle-lod-pilot.md`. Not done: Android hardware test; release filtering of the Estate bus, dealership and parked cars (documented only); the other 12 vehicles;*
    - *F08.2-A.1 (18 Dec 2026), quality and stability corrections on the same three vehicles: baked normal maps on LOD 0–1, density-weighted and supersampled re-bake (bus lamps sharper), glass on the bus far levels, bike LOD 3 rebuilt as a solid shell; the "LOD 3 at 8 m" reading explained (probe error) and a real defect fixed (a loading placeholder could hide every vehicle for 0.2–0.4 s); per-frame probe after the fix: 0 blank frames, 0 frames two levels off. KTX2 evaluated with a local, offline encoder and transcoder (GPU memory per nearby car 33.6 → 4.9 MB on Android-class formats, download +30–50%): not adopted until an Android device test. Pipeline dependencies declared and a clean `npm ci` (scratch copy) verified. Cross-fade not implemented. Pilot `far` files still ship (re-pointing deferred: `rig-city-fleet.mjs` would overwrite LOD 1). Report: `docs/assets/vehicle-lod-pilot.md` (F08.2-A.1 section). Not done: Android hardware; release filtering of the Estate bus, dealership and parked cars; the other 12 vehicles.*
    - *F08.2-B.1 (18 Dec 2026), batch one, approved by the owner on 18 Dec 2026: `car_4k`, `bike_city` and `city_jeep` have four levels each, all inside the triangle ranges. Desktop GPU only, not Android hardware; 20 vehicles, old → new: desktop 56.8 → 73.7, 64.3 → 85.8 and 49.3 → 60.0 FPS; estimated GPU memory 87–90 → 46–47 MB. In-game spawn delay of the Trekker 309–655 ms → 0 on four viewports (the other two did not spawn in the recordings); no vehicle went blank with loading held back. A crushed LOD 1 that all tests had passed was found by eye, fixed, and is now covered by a shape test. Report: `docs/assets/vehicle-lod-pilot.md` (F08.2-B.1), tables `docs/assets/f08-2b1/benchmark.md`. Not done: Android hardware; nine city vehicles; release filtering of the Estate bus, dealership and parked cars.*
    - *F08.2-B.2 (18 Dec 2026), batch two, approved by the owner on 18 Dec 2026: `police_one`, `sport_gt` and `city_car` have four levels each, all inside the triangle ranges; nine of the fifteen city vehicles now have them. Desktop GPU only, not Android hardware; 20 vehicles, old → new: desktop 51.3 → 66.3, 65.5 → 85.3 and 61.2 → 87.3 FPS; estimated GPU memory 87–88 → 46–47 MB. In-game spawn delay of the Police Response 617–655 ms → 0 on four viewports (the other two did not spawn during the recordings); no vehicle went blank with loading held back. A crushed LOD 2 on the City Hatch was found by the shape check, fixed, and is now covered by a test. Report: `docs/assets/vehicle-lod-pilot.md` (F08.2-B.2), tables `docs/assets/f08-2b2/benchmark.md`. Not done: Android hardware; six city vehicles; release filtering of the Estate bus, dealership and parked cars.*
    - *source pages for the seven uploaded real-make cars;*
    - *before release, the coat of arms on the gate and the store's trade dress.*
- [x] Clip bindings checked: `Dance`, `GiveCash` (named `SprayCash` until 16 Dec), `Sit` are safe hooks that fall back to standing until the owner supplies the clips (§11 R4). `Idle_6` compared on screen and rejected (lopsided stance, hand lost in the sleeve); reason recorded in `characterAssets.ts`
- [ ] Real names (owner decision, 14 Dec: "we want to use Nigerian real locations and names"). A real place or business may appear only at its real position from OpenStreetMap, with ODbL credit (CLAUDE.md rules 5–6). "Club Cubana" is not in OSM in Wuse II and sits at an invented position: it needs OSM evidence of a real Abuja branch and its real position, or the business's permission, before release. Real brand names also need the trademark review already flagged in §2.
- [x] CBD tile with invented OSM IDs reported to the owner and Crusher. *16 Dec, owner approved option A: the `cbd` tile is deleted and the square rebuilt from real OSM as Wuse II tile `wuse2-s1` (136 buildings, 58 roads). The office and vault venues are now fictional names at real OSM buildings, and Eagle Square is map-only. Evidence: `tests/geo/tiles.test.ts` (every id in the raw OSM download, no 99xxxxx ids in `public/geo`), `docs/abuja/expansion-tiles.md` §5.*
- [x] Dead code removed with the owner's approval: `WuseStreetScene`, `DevelopmentTestScene`, `StreetProps`, `RoadAndSidewalk`, `EnvironmentLighting`, `ui/Header` (recoverable from git)
- [ ] **Gate:** inventory written, baselines recorded, game runs on both phones, every shipped vehicle under the licence gate

### Phase 02: Starter-home experience (Days 3–4). Journey 01–02

- [ ] **First (owner, 19 Dec 2026):** the slum, New Dawn Community, is where every new player starts. The community itself is built (H03); still open: the new-game start, a first job that can be finished there, and its houses in phone builds
- [ ] Origin selection screen (5 cards), sending `originId`; balance comes from the server
  - *22 Dec 2026: built on the creator's last step (Profile), not as an extra screen: five cards (Hustler, Graduate, Family Provider, Returning Citizen, Connected Citizen), Hustler chosen unless the player picks another. Starting money is the owner's "Spread" choice (₦15,000 / ₦25,000 / ₦20,000 / ₦60,000 / ₦100,000); each origin also sets starting clout and street heat, and its advantage and challenge lines state only those numbers (`packages/shared/src/origins.ts`). `originId` is on the character profile and in the save (`economy.origin`); the wallet history names it ("Starting money · Hustler"). Children and edited characters keep their start. Evidence: probe `.local/evidence/housing-2026-12-22/origin.spec.ts` 2 of 2 (desktop and phone: Connected Citizen gives ₦100,000, clout 100, heat 15, kept in the save); shots `origin-*.png`. **Still open: the server does not set the balance yet.** The in-game wallet is local, and the account server still credits its own ₦25,000 at sign-up; when Crusher's server takes over the wallet it should use the same table. Real-phone check open.*
- [ ] Character creation polish: lighting, rotate and inspect, phone framing, outfit choice
- [ ] Character creation in the §10.1 layout: model on the left, option swatches on the right, name field, Randomise, Continue. *Pulled forward by the owner on 14 Dec; built and screenshot-checked at 4 sizes; waiting on the full regression and a real-phone check.*
- [ ] Wardrobe presentation in the home (ownership stays Crusher's)
- [ ] Wardrobe in the §10.2 layout: model on the left, equipped-slot column, item grid with category tabs on the right. *Built 14 Dec (`wardrobe/WardrobeScreen.tsx`), opened from the phone's Wardrobe and Clothes Shop apps: tap previews on the real character, Wear / Buy / Put on confirm through the existing economy calls; Fila, Shades and Chain toggles are back. Flow and layout audit pass at 640×360, 812×375 and 390×844. Still open: real-phone check; accessory tiles use emoji until the capture script renders them; no "Space" footer until Crusher's inventory gives a capacity; Sprint 3 test still expects the removed "Senator suit".*
- [ ] Starter home No. 12: exterior, furniture, doors; no floating or misaligned objects
- [ ] Arrival-in-Abuja and wake-up-at-home opening, with no new loading screen
  - *22 Dec 2026: wake-up built. A new game travels straight to the rented room (Room 7, `world/community/slumRoomPlan.ts`) and lays the player on the mattress once the room is drawn (`App.tsx`, `wakeOnEntry`), with no new loading screen. "Get up" stands them on the floor. At night (19:00 to 05:00) "Sleep till morning" on a bed or the mattress moves the clock to 06:30 the next day (`gameplay/interactions.ts`, `sky.passTo`). Reset spawn still uses the street point. Evidence: `tests/perf/new-dawn-start.spec.ts` 3 of 3 (desktop, phone, landscape phone); sleep probe 2 of 2 (`.local/evidence/housing-2026-12-22/sleep.spec.ts`, shots `sleep-*.png`). Still open: the Arrival-in-Abuja part (camera move through the gate), and a real-phone check.*
  - *16 Dec 2026: the owner's Abuja City Gate model is ready for it (Meshy AI Pro, owner's rights; `models/landmarks/{hq/,}abuja-city-gate.glb`, 250k and 40k triangles). Later the same day the owner changed this: the gate now stands in the playable world, over the Estate Link Road in place of the plain arch (`world/link/LinkGate.tsx`; screenshots `test-results/ui-shots/png/gate-*.png`). The opening can still drive in through it. Its coat of arms needs a review before release (`docs/asset-register.md`).*
  - *19 Dec 2026 (owner): the gate moved to the road from New Dawn Community, at the edge of Wuse II (`docs/abuja/one-city-and-roadside.md`).*
- [ ] Onboarding hints (skippable, shown once)
  - *22 Dec 2026: built (`ui/FirstRunHints.tsx`): a "Welcome to New Dawn" card on the first wake-up, with Move, Do things and Phone lines, for keyboard or touch. It closes with "Got it" and is shown once per account. Checked in the browser on desktop and phone sizes; real-phone check open.*
- [ ] UI button and notification sounds, licences recorded
  - *22 Dec 2026: built (`engine/audio/uiSound.ts`), made in code, so original with nothing to license; recorded in `docs/asset-register.md`. A soft tap on every button (one page listener; pedals, steering arrows, wheel, horn and the walking stick stay silent), a "done" or "problem" cue with gameplay messages, and a chime for housing notices, the new-neighbour card and the welcome card. Uses the game's volume and mute. Evidence: probe `.local/evidence/housing-2026-12-22/uisound.spec.ts`, 4 of 4 (desktop and phone; it counts the notes started, since sound cannot be heard in a test). Still open: a listen on the real phone for level and feel.*
- [ ] Screenshots: desktop, portrait phone, landscape phone
- [x] Casual everyday "Hustler" look chosen for male and female (reuse `street_guy` / garments before new models). *15 Dec: the owner's Young Hustler models, male (`young_hustler`) and female (`woman_hustler`), as looks in character creation and as street NPCs (Kayode, and Nkechi, first named Ngozi until the audit found a Wuse II resident with that name). Evidence: `looks/young_hustler.webp`, `looks/woman_hustler.webp`, `ngozi-desktop-1600x720-2.png`.*
- [ ] Emerald Grace and Regal Ankara Grace optimised enough to be selectable on a phone
- [ ] Mirror or wardrobe spot in the bedroom for the character beat
- [ ] Front door: aligned "Go home"/exit point (doors are fixed open; no faked animation)
- [ ] **Gate:** phone recording, launch to the front door in under 3 minutes

### Phase 03: Abuja Estate (Days 5–6). Journey 03–06

- [ ] Visual pass: Estate roads, kerbs, drainage, houses, streetlights, street props
  - *16 Dec (revised the same day on the owner's instructions): the owner's 12 uploaded buildings stand as made, without cut-outs or added gates, on an extension of the Estate street past the original frontage (s 154–291). The original Estate houses, shop blocks and fence are restored, and the street now ends at a low wall at s ≈ 297. Each building shows its full-detail copy up close (about 250k triangles, 2048 px) and a light copy further away and on Low. Its own front door offers Enter, which leads to a furnished room inside; Exit returns you to the door. The supermarket has five of the uploaded counters with products, and the market and mini mart one each. Their counters sell food and drinks, and the clinic and hospital sell medicine, through the existing service panel. The four uploaded trees replace every earlier tree. The fence railings now run to s 150 (they were a black panel past s 80). Evidence: `test-results/ui-shots/estate-buildings.spec.ts` (Enter, buy and Exit in the supermarket, clinic and villa: desktop and portrait); `png/estate-sheet-fronts.png`, `estate-sheet-inside2.png`, `estate-sheet-restored*.png`; `tests/geo/estate-extension.test.ts`. Copies of six of them (supermarket, market, clinic, villa, apartments, hearth) also stand in Wuse II on real OSM footprints chosen to match each model's size and recorded height (`world/wuse2/wuse2CopyPlan.ts`); the supermarket, market and clinic sell at their doors (`test-results/ui-shots/wuse2-copies.spec.ts`, `png/w2copy-aerial-sheet.png`). Still to do: a health stat (medicine does nothing yet); proper furniture models; the store's sign and stripes resemble a real chain (see `docs/asset-register.md`).*
- [ ] Mama Chidi's shop and Iya Bisi's restaurant exteriors
- [ ] Natural tone mapping and colour grading (no heavy bloom); before/after screenshots
- [ ] Pedestrian and basic traffic presentation (no behaviour changes)
- [ ] Estate ambience and footsteps, licences recorded
- [ ] `DialoguePanel`, driven by data; Mama Chidi as employer
- [ ] First shift: chapter card, objective HUD, success and failure notifications
- [ ] First salary in wallet and transaction history (server transaction, display only)
- [ ] Spending at the shop checkout
- [ ] Estate entrance: gatehouse, gateman NPC look and estate name sign for the arrival shot
- [ ] Estate life props: water tanks, generators, AC units, plastic chairs, bench and bin
- [x] Mama Chidi shopkeeper NPC at the counter *(15 Dec: the owner's Mama Chidi model behind her counter, facing customers; `staff-desktop-1600x720-shop-0.png`. Presentation only: her dialogue is the `DialoguePanel` item above.)*
- [ ] Shop staff side: stockroom or back store, cartons, price tags, POS at the till, staff apron
- [ ] Readable shelf products and a 2D item icon set replacing emoji (shop, Bag, checkout)
- [ ] Talk/greet and carry-box clips (retarget existing Mixamo-style clips where licences allow)
- [ ] Till, item pickup and notification sounds
- [ ] **Gate:** journey steps 03–06 playable on a phone without a desktop

### Phase 04: Transportation (Days 7–8). Journey 07 (vehicles)

- [x] **VR01, vehicle rigging pilot (17 Dec 2026): City Hatch rigged and driven in development; accepted by the owner on 18 Dec 2026 (rig status `accepted`).** Report: `docs/assets/vehicle-rigging-vr01.md`.
  - **Why the 15 city vehicles could not be driven:** the world never offers one as an enterable car. They appear only as:
    - AI traffic;
    - traffic stopped at a route's end (an unenterable "parked" car, `traffic.ts:319`);
    - motorcades;
    - the dealership.

    Bought, they already drove. All 15 are closed single-material shells: no door, glass, seat or steering-wheel meshes. Seats were generic estimates.
  - **City Hatch rig** (`world/vehicles/vehicleRigs.ts`, used by the existing `fleetSpec` → adapter → occupancy / driving / `FleetCar` chain; no new driving system):
    - measured cabin centre (−0.045 m: the body is off the wheel track);
    - seats about it;
    - a steering pose target for the driver's hands (no wheel mesh exists);
    - doors fused (cannot open: aligned boarding);
    - closed cabin (no first person).

    Wheel pivots and tyre contact verified. Unrigged cars unchanged (tested).
  - **Development pilot:** `?vehiclePilot=city_car` in `npm run dev` parks one City Hatch by the Estate spawn. It is not owned, saved or charged, and is compiled out of production and release builds.
  - **Preview:** `?fleetPreview&rig&xray` draws the rig anchors and an x-ray of the seated figures.
  - **Tests:**
    - `tests/geo/vehicle-rig.test.ts`: 4/4 pass (re-measures the GLB);
    - geo regression: 304/306 pass (both failures were there before VR01 and import none of its code. The Auto Drive lane check fails by 0.855 m against a limit under 0.85 m, from the junction-speed change in df4be7c; handed to Crusher, C.3 report §11. The places "nothing invented" check fails because the git-ignored raw files `data/geo/raw/osm-places-*.json` are missing on this machine);
    - type-check pass;
    - production build pass (the pilot compiles to `return null`; no `vehiclePilot` string in `dist`);
    - licence gate still blocks (19 issues, `city_car` unresolved);
    - gameplay spec passes on desktop, portrait 390×844 and landscape 812×375 (3/3; numbers in report §7).
  - **Gameplay** (`test-results/ui-shots/vr01-pilot.spec.ts`; screenshots `test-results/ui-shots/png/vr01/`): board, forward, brake, reverse, steer, park, exit and passenger seat, on desktop (keyboard) and on portrait and landscape phones (touch joystick). Per-viewport numbers are in `pilot-*.json`.
  - **Still open:**
    - occupants invisible behind painted windows;
    - no first person;
    - +X tyres stand slightly proud;
    - the other 14 vehicles unrigged;
    - Crusher's server-side vehicle definitions and driving authorisation (report §9).
  - **Not started, as instructed:** rentals and the parked-car changes.
- [x] **VR02, full-fleet functional rigging (18 Dec 2026): the other 14 city vehicles rigged from their own measurements and driven in development; accepted by the owner on 18 Dec 2026 (rig status `accepted`).** Report: `docs/assets/vehicle-rigging-vr02.md`. Crusher handoff: `docs/assets/vehicle-rigging-vr02-crusher-handoff.md`.
  - **Rigs** (`world/vehicles/vehicleRigs.ts`): each vehicle has its own category and measured occupants: seats, footwell floor, roof skin, steering pose target, boarding points and exits (grips and pegs for the two motorcycles). The categories are hatchback, saloon, SUV, sports, police, bus and motorcycle.
    - Inspected cabins: the bus, Kestrel RS and Interceptor are modelled; the Sahel Trekker is partial; the rest are closed shells.
    - Integration goes through the existing `fleetSpec` → `seatGeometry` → `SeatedFigure` chain; there is no new driving system.
    - Ids, wheels, collision, handling, prices, roles, capacity and licences are unchanged (spec comparison).
  - **Gameplay:** 32/32 trials pass, covering board, forward, brake, reverse, steer, park, exit, passenger and unchanged records.
    - Desktop keyboard: 14/14. Portrait touch: 14/14. Landscape touch: 4/4.
    - Numbers per vehicle are in report §7; screenshots are in `docs/recordings/vr02/` (git-ignored).
  - **Tests:**
    - `vehicle-rig.test.ts`: 7/7, and a mutation check fails it as it should;
    - vehicle regression: 54/54 after F08.2-A.1's LOD rebuild (53/54 before it, the 1 failure being its pending normal-map test);
    - geo: 312/315 (the 2 pre-existing failures plus that one);
    - type-check pass;
    - build pass, pilot compiled out;
    - licence gate still blocks (19 issues).
  - **Still open** (report §9):
    - exits land on the carriageway (lane-aware exit proposed to Crusher);
    - painted or opaque windows hide the occupants in game;
    - no opening doors or first person;
    - the Interceptor wheel is unconfirmed;
    - the Sahel Trekker has no interior;
    - bus capacity is 4;
    - motorcycle hands do not follow the bars;
    - 10 licences are unresolved;
    - police and bus ownership are owner decisions;
    - server authorisation is Crusher's.
  - **Not started, as instructed:** rentals, roadside parking, database and server changes.
- [ ] 6 approved cars plus slice vehicles: seats, wheel rotation, headlights, brake lights
- [ ] Door-access positions documented; aligned boarding (no faked door rig)
- [ ] Vehicle metadata document (dimensions, wheels, seats, doors, LODs, licence)
- [ ] Driving HUD for touch
- [ ] Dealership presentation (purchases stay Crusher's)
- [ ] Dealership in the §10.3 layout: car on a turntable, stats panel, colour swatches, price button, model carousel along the bottom
- [ ] W201 ride-hailing re-verified: visible driver, boarding before departure, drop-off onto the pavement
- [ ] Vehicle sounds, licences recorded
- [ ] W201 near LOD within budget, or a documented mobile exception
- [ ] Ride-hailing driver look (everyday shirt, not the suit body)
- [ ] Pickup and drop-off kerb markers in the Estate and at the Wuse II destination
- [ ] **Gate:** recording of driving, ride-hailing pickup with boarding, and drop-off

### Phase 05: Wuse II commercial district (Day 9)

- [ ] Commercial buildings and shopfronts on the arrival route (existing OSM geometry only)
- [ ] Road materials, intersections, street furniture
- [ ] Vegetation, lighting, distant skyline
  - *19 Dec 2026: street lights, trees and more traffic lights along the roads of Wuse II, placed by rule (`docs/abuja/one-city-and-roadside.md`). Not yet measured on a phone.*
- [ ] Estate Link transition visually continuous
  - *19 Dec 2026: built; the estate and Wuse II are drawn as one city. The crossing still has to be checked on a phone.*
- [ ] Red placeholder buildings visible on the ride route resolved or hidden (no invented heights shown as real)
- [ ] Defined drop-off frontage at the end of the ride
- [ ] Matching fog and sky between the Estate and Wuse II at the Link transition
- [x] Wuse II road network complete (Stages C.1–C.3, 17 Dec 2026; C.3 approved 18 Dec).
  - 35 sections: the window and 34 tiles, 18 of them road-only connector squares.
  - 184.8 km of OSM roads and 97 named roads; 99.97 % of the length in one network.
  - Every one-way gap is at the outer edge of the built area.
  - The minimap and the full map draw mapped-only roads (dashed) apart from drivable ones.
  - Connector squares are road corridors, not playable districts. Bridges and flyovers are still flat.
  - Report: `docs/abuja/wuse2-stage-c3.md`.
- [ ] Bridges and flyovers (Stage C.4). C.4-A pilot approved 18 Dec 2026. C.4-A.1 visual refinement approved 18 Dec 2026.
  C.4-A.2 final corrections and engine handoff done 18 Dec 2026, approved 19 Dec 2026. Not in play: waits for Crusher's
  multi-level road engine. Seven sites not started.
  - Audit: 39 crossings at 8 sites, with no elevation data in OSM at any of them.
  - Pilot: Ahmadu Bello Way over Nnamdi Azikiwe Expressway. Elevation design, a reusable bridge kit with ramps on either
    side (budgets: 20,000 / 6,000 / 1,500 triangles, 8 draw calls by day) and a dev preview (`?bridgePilot`).
  - Heights, clearances and grades are design assumptions, not survey data.
  - Next: approval, then Crusher's level-aware ground, collision and navigation before it goes into play; then the
    other 7 sites.
  - Reports: `docs/abuja/wuse2-stage-c4a.md`, `wuse2-stage-c4a1.md`, `wuse2-stage-c4a2.md`.
- [ ] **Gate:** the Estate-to-Wuse II ride looks continuous and finished on a phone

### Phase 08: Mobile optimisation and release (Days 10–12)

- [ ] All slice assets within the §19 triangle budgets
- [ ] 1K textures, KTX2/WebP compression
- [ ] `flagshipVenues` chunk code-split
- [ ] `dist/` under 150 MB (or overflow moved to Play Asset Delivery)
- [ ] Graphics presets tuned: low preset at 30 FPS on the low-end phone
- [ ] Visual glitches from the journey playthrough fixed
- [ ] Full regression run with exact counts; Playwright specs updated for new screens
- [ ] Release-candidate APK; icon and launch screen checked
- [ ] Milestone report: files, tests, screenshots, known defects
- [ ] NPC crowd LODs (female bases 28k–93k tris down to the background-NPC budget)
- [ ] Medium and high presets visibly different (for example post-processing or draw distance on high only)
- [ ] **Gate:** joint acceptance by Crusher and the owner (no commit or push without approval)

### H01–H07: Estate relocation and starter community (owner's brief, 18 Dec 2026)

Plan: `docs/abuja/h01/master-plan.md`. Crusher: `docs/abuja/h01/crusher-handoff.md`. Housing: `docs/property-development-roadmap.md`.

- [ ] **H01, master plan** (planning only, nothing moved). *Written 18 Dec 2026; waiting for the owner's approval.*
- [ ] H02: map sections [2,5] and [3,5] and the access lane, driven both ways
- [ ] H03: shanty model split and optimised; starter community built (its licence must be recorded first)
- [ ] H04: estate buildings placed on their Wuse II plots
- [ ] H05: save migration, new spawn, missions, taxi, traffic and convoy (with Crusher)
- [ ] H06: estate retired from the map, files kept (the owner changed project rule 3 on 19 December 2026)
- [ ] H07: property purchase

### After the window

- [ ] Phase 06: Business Mogul package
- [ ] Phase 06: Fashion package (Regal Ankara Grace)
- [ ] Phase 06: Security package
- [ ] Phase 06: Politician package
- [ ] Phase 06: Musician package
- [ ] Phase 06: Underworld package (fictional drama and redemption)
  - Started 16 Dec 2026 (owner: "Street Runner and Mask Man go in Underworld scenes"). The Underworld career suggests Street Runner for men. A shakedown or ambush now has a street scene (`world/ThreatScene.tsx`): Street Runner and Mask Man follow the player's footsteps, stand in front of them, and run off and fade once it is resolved. Checked on screen at 390×844 and 1600×720 (`test-results/ui-shots/png/threat-*.png`). The career suggests Young Hustler (`woman_hustler`) for women (owner decision, 16 Dec). Still open: a dialogue or HUD prompt in the world instead of the phone only, and the redemption chapters.
- [ ] Phase 06: 8 faction missions reworked into chapters
- [ ] Phase 07: NPC appearance variations (modular)
- [ ] Phase 07: Employment, shopping and dining animations; daily activities
- [ ] Phase 08 repeated for the next release

---

## 0. Integrated milestones M0–M6 (added 22 Dec 2026)

This section maps the owner's 22 Dec milestones onto the existing plan. It adds to the plan and changes nothing in it:
the phase numbers, ticks, evidence and defects above stay as they were.

Companion documents:

| Document | What it holds |
|---|---|
| `docs/NAIJA_LIFE_MASTER_FEATURE_REGISTER.md` | 263 features with IDs, status, owner, milestone, assets, acceptance and evidence |
| `docs/HISTORICAL_FEATURE_RECONCILIATION.md` | Where each older item went |
| `docs/SULEX_CRUSHER_INTEGRATION_PLAN.md` | Interfaces I-01 to I-16; conflicts K1–K16; Crusher's tasks (§3a) |
| `docs/ASSET_PRODUCTION_CHECKLIST.md` | Assets per milestone (A0.x to A6.x) |
| `docs/MILESTONE_ACCEPTANCE_CHECKLIST.md` | Review checks per milestone (MAC) |
| `docs/CURRENT_DEVELOPMENT_STATUS.md` | Where things stand, S7 baseline, blockers |

**PROPOSED** items in the 22 Dec documents need the owner's approval before work starts (register decision D1).

### 0.1 How the schemes line up

| Milestone | Existing stages it covers | Crusher's matching work |
|---|---|---|
| **M0 Foundation** | Phase 01; H01, H04, H06; property P0; account and save work | Steps 1–2 (schema, auth cutover); Crusher M0 |
| **M1 First day** | Phase 02; Phase 03 first shift and money; H03, H05; property P1; journey 01–06 | Step 3 (save v2), action lifecycle, needs, one wallet writer; Crusher M1 |
| **M2 Education** | New (master design); the hostel was VT 03 | Crusher M2 (education records) |
| **M3 City life and transport** | Phase 04 ride-hailing and traffic; Phase 05; Phase 07 residents; Abuja A1–A2 | DB-05C.3–C.5; NPC scheduler; multi-level roads; Crusher M3 |
| **M4 Ownership** | Phase 04 dealership and garage; H07; property P2–P6; journey 07 | Property and fleet records; rentals and parking (owner decision); Crusher M4 |
| **M5 Expansion** | Phase 06 career packages; Phase 07 daily life; Abuja A3–A7; journey 08 | Work, social, family, business, shared events; Crusher M5 |
| **M6 Quality and release** | Phase 08 (each release); F08.x | Load and stability tests; joint S7 session; Crusher M6 |

### 0.2 Order of work

Work runs M0 → M1, then M3 and M4 alongside each other. M2 starts only once the owner approves education. M5 comes next.
M6 runs before every release.

The existing rule still applies: finish the current phase gate before starting new systems.

### 0.3 Stage by stage

Each milestone below lists:

- **Objective**
- **Progress:** from the register, 22 Dec
- **Remaining tasks:** Sulex
- **Assets:** rows in `ASSET_PRODUCTION_CHECKLIST.md`
- **Main files**
- **Needs from Crusher:** interface IDs
- **Tests**
- **Done when**

#### M0 Foundation

- **Objective:** know exactly what exists and is cleared. Keep every save and asset. Hand Crusher stable IDs.
- **Progress:** 22 rows: 12 verified, 5 built but unverified, 2 partial, 1 planned, 1 blocked, 1 awaiting approval (recounted
  22 Dec evening). Pre-work, inventory, licence gate, APK and age gate done. Phase 01 gate still open.
- **Remaining tasks:**
  1. Per-ID scene inventory (FND-12): first version generated 22 Dec (`docs/assets/scene-inventory.md`); owner per file
     and triangles open.
  2. Export interaction IDs, entrances, seat anchors and safe spawns (FND-13): v1 exported 22 Dec
     (`docs/handover-crusher/anchors/`); check in play.
  3. Dec18 interiors and Estate app: merged into the main folder 22 Dec (FND-19); build and in-game check open.
  4. Re-run the old-save test (FND-07).
  5. Send the Auto Drive fault and handoff to Crusher (Phase 01 items).
- **Assets:** A0.1–A0.7 (sources for restricted models; replacements where not cleared).
- **Main files:** `world/vehicles/vehicleRigs.ts`, `gameplay/interactions.ts`, `engine/playerPlacement.ts`,
  `assets/licences/vehicles.json`, `docs/asset-register.md`.
- **Needs from Crusher:**
  - I-01 account and save contract;
  - reconciliation of the three histories (K13);
  - the switch decision on step 2.
- **Tests:** `release:check-licences`, `moved-city.test.ts`, build, type-check, mobile 01.
- **Done when:** the MAC M0 boxes are ticked and the Phase 01 gate is ticked.

#### M1 First day

- **Objective:** a new player wakes in New Dawn, works, eats, earns, spends, gets home and sleeps. It must survive a
  reload, on a phone, with touch controls.
- **Progress:** 59 rows: 15 verified, 13 built but unverified, 11 partial, 9 planned, 10 proposed, 1 blocked (recounted 22 Dec evening,
  after Crusher's M1 server work).
  - Wake-up, sleep, origins, hints, UI sounds and housing built 22 Dec (uncommitted).
  - Shops and wallet verified.
- **Remaining tasks:**
  1. S7 run of the current Phase 02 build (gate: launch to front door under 3 minutes).
  2. Arrival-through-the-gate camera.
  3. First job finishable in New Dawn (CAR-02).
  4. `DialoguePanel` and chapter card (CAR-16, UIX-07).
  5. Needs cues, if approved (NED-10, UIX-08).
  6. Pending, rejected and done states on paid actions (UIX-10).
  7. Fix the S7 emote "seen from outside" failures (ANM-03).
- **Assets:** A1.1–A1.14 (New Dawn job point, washing point, everyday clips, portraits).
- **Main files:** `App.tsx`, `ui/FirstRunHints.tsx`, `gameplay/housing.ts`, `gameplay/interactions.ts`,
  `world/community/*`, `ui/GameplayHUD.tsx`, `ui/phone/nextStep.ts`.
- **Needs from Crusher:**
  - I-05 needs;
  - I-06 action lifecycle;
  - I-07 story state;
  - salary payout;
  - save v2.
- **Tests:**
  - `tests/perf/new-dawn-start.spec.ts`: the landscape rerun is open;
  - mobile specs 01–05;
  - the S7 evidence pack.
- **Done when:**
  - the MAC M1 boxes are ticked;
  - journey steps 01–06 are ticked above;
  - the Phase 02 and Phase 03 gates are ticked.

#### M2 Education (all PROPOSED; start only after approval)

- **Objective:** three equal openings (study, work or apprenticeship, never enrol), plus leaving and returning to study,
  without penalty.
- **Progress:** 16 rows: 14 proposed, 2 planned. No code.
- **Remaining tasks:**
  1. Opening-choice screen.
  2. Fictional campus pilot (one hall, one lecture room).
  3. Timetable and results screens.
  4. Apprenticeship workshop (tailor).
  5. "I left university" start.
- **Assets:** A2.1–A2.13.
- **Main files:** new `ui/education/*`; `screens/CharacterCreationScreen.tsx` (opening choice).
- **Needs from Crusher:** I-08 education records. Conflict K12 (the "Graduate" origin) must be settled first.
- **Tests:** MAC M2. Both starts are recorded on a small screen.
- **Done when:** the MAC M2 boxes are ticked.

#### M3 City life and transport

- **Objective:** residents with daily lives, buses and taxis from the server, traffic that behaves, and roads that join
  without gaps.
- **Progress:** 40 rows: 14 verified, 6 built but unverified, 5 partial, 1 in progress, 8 planned, 4 proposed, 2 blocked.
  Wuse II roads, the Estate Link and ride-hailing verified.
- **Remaining tasks:**
  1. Phase 04 kerb markers and driver look.
  2. Phase 05 frontages and placeholder buildings.
  3. Test FCT tap-to-go and billboards in play (WLD-12, WLD-13).
  4. Role idles and service points (NPC-14).
  5. Bridges once Crusher's multi-level engine exists (WLD-15).
- **Assets:** A3.1–A3.12.
- **Main files:** `gameplay/taxiDriver.ts`, `ui/map/*`, `world/wuse2/*`, `world/effects/*`, `world/link/*`.
- **Needs from Crusher:**
  - I-09 NPC scheduler;
  - I-10 ride snapshots (DB-05C.3–C.5);
  - I-15 multi-level roads;
  - the lane-aware exit.
- **Tests:**
  - taxi specs;
  - geo tests (the Auto Drive 0.855 m fault is open);
  - S7 ride recording.
- **Done when:**
  - the MAC M3 boxes are ticked;
  - the Phase 04 and Phase 05 gates are ticked;
  - the Market Square scenario only once it is in the road graph (K14).

#### M4 Ownership

- **Objective:** rent, buy, move into and furnish a home; buy, park and drive your own car. Every receipt is right after
  a restart.
- **Progress:** 29 rows: 2 verified, 6 built but unverified, 5 partial, 8 planned, 4 proposed, 1 blocked, 3 awaiting
  approval. Rent and buy rules built on the client.
- **Remaining tasks:**
  1. Fix "get into a bought W201" and the bike stop on the S7 (TRN-05, TRN-07).
  2. Dealership in the §10.3 layout.
  3. Estate app and furnished flats into the main tree (HSG-04, HSG-05).
  4. Furniture placement UI (HSG-07).
  5. Garage states.
- **Assets:** A4.1–A4.9.
- **Main files:** `ui/phone/DealershipApp.tsx`, `GarageApp.tsx`, `HomeApp.tsx`, `gameplay/housing.ts`,
  `gameplay/vehicleDriving.ts`, `world/buildings/starterHome.ts`.
- **Needs from Crusher:**
  - I-11 fleet and ownership;
  - I-12 property and lease;
  - decisions K15 (rentals) and K16 (housing exclusivity).
- **Tests:** MAC M4, including the two-player checks.
- **Done when:** the MAC M4 boxes are ticked and journey step 07 is ticked.

#### M5 Expansion

- **Objective:**
  - careers as chapters;
  - social life, family, businesses (tailor first) and legacy;
  - more of Abuja, built on real OSM data.
- **Progress:** 71 rows (including one M5+): 2 verified, 6 built but unverified, 15 partial, 22 planned, 26 proposed.
- **Remaining tasks:**
  1. The Phase 06 packages above.
  2. Phase 07 NPC variety and daily-activity clips.
  3. Social and business screens, once approved.
  4. Abuja stages A3–A7, **map coverage first; playable 3D only where built**.
- **Assets:** A5.1–A5.7.
- **Main files:** `ui/phone/*`, `gameplay/romanceCore.ts`, `gameplay/missionsCore.ts`, new business and social modules.
- **Needs from Crusher:**
  - I-13 social;
  - I-14 business;
  - I-16 shared events.
- **Tests:** MAC M5.
- **Done when:** the MAC M5 boxes are ticked and journey step 08 is ticked.

#### M6 Quality and release (before every release)

- **Objective:** a repeatable S7 baseline, a 30-minute session with no crash, a build under 150 MB, and the graphics
  standard kept.
- **Progress:** 25 rows: 1 built but unverified, 12 partial, 1 in progress, 11 planned. The 18–21 Dec S7 figures are in
  `CURRENT_DEVELOPMENT_STATUS.md` §6. Do not measure against the PDF's 7.9 s (K5).
- **Remaining tasks:**
  1. Phase 08 list above.
  2. LODs for the last 6 city vehicles.
  3. KTX2 after a device test.
  4. GPU memory growth per trip.
  5. Driving measured on the low profile.
- **Assets:** A6.1–A6.6.
- **Main files:** `engine/*`, `world/vehicles/*`, `tools/asset-pipeline/*`, `capacitor.config.*`.
- **Needs from Crusher:** load tests with 1, 5, 10 and 20 clients, and the joint S7 session.
- **Tests:**
  - full regression with exact counts;
  - the S7 evidence pack;
  - `build:release`.
- **Done when:** the MAC M6 boxes are ticked, the Phase 08 gate is ticked, and the owner and Crusher accept.

### 0.4 Performance rule for every new feature

Every feature in the register's M1–M5 rows must show three things before it is accepted:

- its S7 cost;
- its loading plan (on demand, not at start);
- its fallback on the low profile.

Never remove gameplay or lower the 21 Dec graphics standard to gain speed. Offer any trade-off to the owner as an option.

---

## 1. The decision

The two task lists contain 735 checklist items (447 in the master list and 288 in the execution list).
At that scope this is a multi-year programme for a full studio. **We will not attempt it in two weeks.**

In two weeks we ship a **vertical slice**: the first hour of *The Nigerian Dream*, finished to release quality on Android.

> A new player opens the app, signs in, chooses an origin and a character, arrives in Abuja, meets Mama Chidi,
> does a first shift, earns a first salary, takes a first ride into Wuse II, and saves. Every screen in that path
> looks finished, runs smoothly on a mid-range Android phone, and has sound.

Professional studios work this way. A slice that is finished proves the art direction, the performance budget and the
story format. Every later career reuses the same pieces: the dialogue UI, chapter cards, objective HUD and asset budgets.
Fifty half-finished features would prove nothing.

The storyline document asks for the same thing (§17, "What we should build first"): start small, with one citizen path.
The Hustler (Mama Chidi's shop) is the right first chapter because its shop, wallet, delivery job and Estate already exist.

All work follows the eight-phase production order and the player-journey definition of complete in §4.

---

## 2. Audit: what is already done

Status words: **Done** = implemented and present in code. **Partial** = exists but needs fixing or verifying.
**Missing** = not in the repository.

| Area (task ref) | Status | Evidence / note |
|---|---|---|
| Game launcher, mobile opening, Android/iOS launch config (F01) | Done, needs device check | `GameLauncher.tsx`, `screens/WelcomeScreen.tsx`, `opening.css`, Capacitor config |
| Account sign-up/sign-in (F01) | Partial | Real server: `apps/server/accounts.mjs` (SQLite, scrypt, sessions). Save data is uploaded as a client blob (`PUT /api/accounts/save`), so the server **stores** progress but does not **authorise** it. Rule 5 of the task: Crusher must own that. |
| Save and continue (F01) | Partial | `saveGame.ts`, `saveStorage.ts`. Both untracked patches (`Naija_Life_3D_MVP_Save_Recovery.patch`, `Naija_Life_3D_Mobile_HUD.patch`) **no longer apply** to current code. Decide whether to drop them or port them by hand (Day 1). |
| Character creation, male/female, Christian/Muslim variants (F02/F03) | Done, needs polish | `CharacterCreationScreen.tsx`, `CharacterAppearance.tsx`; 20 adult models (13 men, 7 women), 8 child models |
| Face-photo customisation with consent (F03) | Partial | `FacePhotoStep.tsx`, MediaPipe face landmarker. Consent flow exists. Privacy contract with backend not written. |
| Wardrobe and separate tops/bottoms (F05) | Partial | `wardrobe/catalogue.ts`, garment GLBs in `public/models/outfits`. Ownership is local, not server-authorised. |
| Vehicles: 6 approved private cars (F10) | Done | Licence gate works: `npm run release:check-licences` blocks on Century and Supra (expected). |
| Vehicles: 15 new city-fleet models (bus, police, bikes, SUVs, sports) (F10) | **Release risk** | `cityFleet.json` gives the licence as "user-supplied" for all 15. That is not a licence. **The release gate does not check this file.** Names such as "Porsche GT", "Puch RS" and "Jeep Overland" are real trademarks. |
| Vehicle LODs (F10) | Partial, too heavy | City-fleet near models: **94k to 183k triangles and 2.4 to 4.9 MB each, 51 MB in total**. Far too heavy for low-end Android. |
| Street NPCs, traffic, motorcade, bus (F06/F08) | Done, needs device performance check | `streetNpcs*`, `traffic*`, `motorcade.ts`, `EstateBus.tsx` |
| Child NPCs kept out of adult content (rule 26) | Done | Children only appear as family (`StreetNpcLayer.tsx:72`). Romance companions are a fixed adult list (`romanceCore.ts`). |
| Graphics presets low/medium/high (F02/F11) | Done (UI) | `SettingsModal.tsx`. Visual quality per preset not yet tuned on a device. |
| Smartphone (F09) | Done (17 apps) | `ui/phone/*`: Wallet, Jobs, Rides, Wardrobe, Garage, Home, Gist, Events and others |
| Missions (storyline §2) | Done (8 faction missions) | `missionsCore.ts`. These match the storyline document. They are standalone missions, not yet a story. |
| **Story engine: origins, dialogue, chapters, decisions** (F02/F07) | **Missing** | No origin selection, dialogue UI, chapter cards or decision UI anywhere in `src/`. This is the biggest gap against the storyline. |
| **Audio assets** (F10 audio) | **Missing** | There are **no** audio files in `public/`. Horn and music are synthesised (`engine/audio/*`). |
| **Build size: the biggest mobile blocker** (F11) | **Critical** | `npm run build` output is **866 MB**. Character GLBs ship unoptimised at **40 to 77 MB each** (for example `Street guy.glb` 77 MB, child models 44 to 54 MB, `Meshy_AI_Ankara_Elegance` 49 MB). One JS chunk, `flagshipVenues`, is 2.9 MB (723 kB gzipped). A Play Store base APK is limited to 150 MB, and phones will run out of memory. |
| Asset hygiene | Fix now | `Meshy_AI_Bitch_20261211_animate.glb` (used as "Zara") and `Bitch.glb`/`Bitch 2.glb` have offensive file names. AI-generated (Meshy) models have no licence record in `docs/asset-register.md`. |
| Real-business check (handoff rule 5) | Verify | The mission location label "Club Cubana · Wuse II VIP Stage" (`missionsCore.ts:65`) may name a real business. Confirm that it is fictional or rename it. **16 Dec:** renamed "Wuse II VIP Lounge Stage" (owner-approved story fixes). |
| Build health | See §8 | Type-check passes (`tsc --noEmit`, no errors). Build and geo results are recorded in §8. |

**Summary:** the December 13 update gives you a strong base: launcher, accounts, characters, cars, a city, a phone and
missions. What is missing is the layer that makes it *The Nigerian Dream*: story presentation, sound, mobile-weight
assets and polish. The plan targets that gap.

---

## 3. Where to stop: cut list for this window

These items are **deferred, not deleted**. Each one goes back on the board after the slice ships.

| Deferred | Why |
|---|---|
| F08 Nigerian building collection (≈60 building types) | No gameplay uses them yet. Each one needs collision and service work from Crusher. |
| F09 interiors beyond starter home, Mama Chidi's and Iya Bisi's | They are outside the slice. |
| F10 new vehicle categories (ambulance, fire, tricycle, trucks) | The fleet we already have is not yet licensed or optimised. |
| Vehicle door animations | The models have no door rig. CLAUDE.md forbids faking one. |
| F07 dashboards for politics, music, security, underworld and fashion | One career first. These reuse the slice's UI kit later. |
| F09 net worth, liabilities, payroll and business dashboards | They need Crusher's economy engine first. Building them now would mean fake data (task rule 6). |
| ~~Weather and rain (F02)~~ | Built on 19 December 2026 at the owner's request (`docs/DAY_NIGHT_WEATHER.md`) |
| F12 store screenshots, trailer, cosmetics, purchases | These come after the slice is accepted. |
| F13 multiplayer | Waits on Crusher's network layer |
| ~~New districts or tiles~~ | Task F07: "Do not expand the city before completing the playable areas." **Waived by the owner on 22 December 2026** (answer: "Yes, waive F07") to build the whole of Abuja: see `docs/abuja/abuja-build-plan.md`. Each area still passes its own gate there. |

---

## 4. The plan, in the approved production order

**Standing rule (14 Dec 2026):** every task follows the eight phases below, in order. Do not start producing every asset
at once. Finish a playable environment, then expand it. A phase starts only when the previous phase's gate passes, or the
owner waives the gate in writing.

### 4.1 Definition of a complete playable visual experience

The game is visually complete when a player can make this journey and every step looks and feels finished:

| # | Player journey | Visual requirements | Built in phase | Two-week window |
|---|---|---|---|---|
| 01 | Create a character | Character models, outfits, customisation | 02 | Yes |
| 02 | Wake up at home | House interior, furniture, animations | 02 | Yes |
| 03 | Walk into the city | Roads, buildings, pedestrians, traffic | 03, 05 | Yes (Estate, then Wuse II) |
| 04 | Find employment | Workplace, employer, dialogue interface | 03 | Yes (Mama Chidi's shop) |
| 05 | Perform career activities | Equipment, animations, mission HUD | 03, then 06 | First shift only |
| 06 | Earn and spend money | Wallet, shops, products, checkout UI | 03 | Yes (display only; Crusher owns money) |
| 07 | Purchase assets | Vehicles, properties, ownership UI | 04 | Vehicle dealership presentation |
| 08 | Build a legacy | Companies, luxury assets, career progression | 06, 07 | No, after the window |

Each phase's gate below includes "the journey steps it covers can be played on an Android phone".

### 4.2 The eight phases

| Phase | Deliverable | Window days |
|---|---|---|
| 01 Asset audit and integration | Verify existing characters, buildings, clothes, vehicles, animations, textures and model capabilities | Days 1–2 |
| 02 Starter-home experience | Home exterior, interior furniture, doors, wardrobe, character creation, onboarding | Days 3–4 |
| 03 Abuja Estate | Roads, houses, shops, restaurant, street props, pedestrians, basic traffic presentation | Days 5–6 |
| 04 Transportation | Essential vehicles, seats, door handling, vehicle metadata, driving interfaces | Days 7–8 |
| 05 Wuse II commercial district | Essential commercial buildings, roads, intersections, shops, environmental quality | Day 9 |
| 06 First career experiences | Politician, business mogul, musician, security, underworld and fashion visual packages | After the window |
| 07 Living society | NPC appearance variations, employment animations, shopping, dining, daily activities | After the window |
| 08 Mobile optimisation and release | Optimise assets, test graphics settings, fix visual glitches, prepare Android release presentation | Days 10–12 |

Phases 06 and 07 are skipped inside the window, not reordered. The window ends with phase 08 for the slice built in
phases 01–05. Phases 06 and 07 then run, and phase 08 repeats for each later release.

---

### Phase 01: Asset audit and integration (Days 1–2, Mon 15 – Tue 16 Dec)

**Day 1: baseline and verification**
- Run the full baseline: `npm run build`, `npm run test:geo`, `npm run test:mobile`, `node --test tests/account-service.test.mjs`. Record exact pass/fail/skip in §8.
- Run `npm run geo:fetch` so the two geo tests that need `data/geo/raw/` can run. Send the Auto Drive lane-deviation failure (0.85 m) to Crusher.
- Send `docs/CRUSHER_HANDOFF_3768a7c.md` to Crusher and agree the contracts in §5.
- Verify every existing asset against the Visual Asset Master Checklist categories. Record what exists, where, its form (model or generated in code), triangle count, licence and whether the game uses it (§9, asset inventory).
- For each character, record its supported animation clips. For each vehicle, record dimensions, wheel positions and seat positions (task F01).
- Rename the offensive model files (`Bitch.glb`, `Bitch 2.glb`, `Meshy_AI_Bitch_…`) and update `characterAssets.ts`.
- Decide what to do with the two stale `.patch` files: port them or delete them, with the owner's approval.

**Day 2: integration on Android**
- Adopt the budgets in the Visual Asset Master Checklist §19:

  | Asset | Triangle budget |
  |---|---|
  | Vehicle | 8k–20k |
  | Main playable character | 10k–25k |
  | Background NPC | 1k–5k |
  | Building exterior | 2k–10k |
  | Furniture | 500–3k |
  | Small prop | 100–1k |

- **Integration exception, done in this phase rather than phase 08:** the 866 MB build cannot be installed and verified on a phone, so the existing assets can't be "verified" at all. Compress only enough to run on a device: put the character GLBs through `npm run optimize:character` and `npm run verify:character`, keeping rigs and clips (task rule 8). The full budget pass stays in phase 08.
- Install a debug APK on one low-end and one mid-range Android phone. Record FPS (Estate, Wuse II, driving), memory, cold-start time and APK size.
- Extend `tools/release/check-licences.mjs` to cover `cityFleet.json`, so the "user-supplied" records **block** release. Ask the owner for the source and licence of every model. Add licence records for the Meshy AI characters to `docs/asset-register.md`.
- **Gate:** the inventory is written; baseline and device numbers are recorded; the game runs on both phones; every shipped vehicle is under the licence gate.

### Phase 02: Starter-home experience (Days 3–4, Wed 17 – Thu 18 Dec). Journey steps 01–02.

**Day 3: create a character**
- Origin selection with five cards: Hustler, Graduate, Connected Citizen, Returning Citizen, Family Provider. Each shows its story, advantage, challenge and starting balance. The frontend displays and sends the choice. **Crusher sets the balance on the server** (contract: `originId` on the profile).
- Character creation polish: preview lighting, rotate and inspect, camera framing on a phone, outfit choice from the existing garments.
- Wardrobe presentation inside the home. Ownership and purchases stay Crusher's.

**Day 4: wake up at home**
- Starter home No. 12: exterior, interior furniture and doors. Check scale, ground alignment and floating objects, and fill obvious furniture gaps from the checklist's living room, bedroom, kitchen and bathroom lists.
- "Arrival in Abuja", then a wake-up-at-home opening. Use a short camera move over the existing Estate, with no new loading screen (task rule 19).
- First-run onboarding hints (move, phone, interact). They can be skipped and are shown only once. Add UI sounds for buttons and notifications here.
- **Gate:** a recording of a new account going from launch to walking out of the front door in under 3 minutes, on a phone.

### Phase 03: Abuja Estate (Days 5–6, Fri 19 – Mon 22 Dec). Journey steps 03–06.

**Day 5: walk into the city**
- Visual pass on Estate roads, kerbs, drainage, houses, Mama Chidi's shop exterior, Iya Bisi's restaurant, street props and streetlights. Tone mapping and colour grading: natural, with no heavy bloom.
- Pedestrian and basic traffic **presentation** (models, outfits, walk cycles). Do not change NPC or traffic behaviour; that is Crusher's.
- Estate ambience and footsteps (original or CC0 only, each recorded in the register).

**Day 6: find work, do it, get paid, spend**
- A reusable `DialoguePanel`: speaker portrait, name, lines, 2 to 4 choices. It is touch-friendly, safe-area aware and driven by data (`story/chapters/*.json`). Mama Chidi is the employer. Crusher owns the decision engine and saves the story state.
- First shift at Mama Chidi's: chapter card, objective HUD, success and failure notifications.
- First salary shown in the wallet and transaction history, then spent at the shop checkout. **Display only:** the payout is a server transaction.
- **Gate:** steps 03–06 can be played on a phone without a desktop.

### Phase 04: Transportation (Days 7–8, Tue 23 – Wed 24 Dec). Journey step 07, partly.

- Essential vehicles only: the 6 approved private cars plus the vehicles the slice uses. Check seats, wheel rotation, headlights and brake lights.
- **Doors:** the models have no door rig, and CLAUDE.md forbids faking one. Document door-access positions and use aligned boarding transitions.
- Vehicle metadata document: dimensions, wheel positions, seat positions, door access, LODs and licence for each vehicle.
- Driving HUD for touch; dealership presentation. Purchases are Crusher's.
- Re-verify ride-hailing on the W201: visible driver, boarding finished before the car departs, drop-off onto the pavement.
- Vehicle sounds within the audio licence rules.
- **Gate:** gameplay recording of driving, a ride-hailing pickup with boarding, and the drop-off.

### Phase 05: Wuse II commercial district (Day 9, Thu 25 Dec, or the next working day)

- Visual pass on essential commercial buildings, road materials, intersections, shopfronts and street furniture along the slice's arrival route. Use existing OSM geometry only (no invented landmarks, no coordinate changes).
- Environmental quality: vegetation, lighting, distant skyline, a smooth Estate Link transition.
- **Gate:** the ride from the Estate into Wuse II looks continuous and finished on a phone.

### Phase 08: Mobile optimisation and release (Days 10–12, Fri 26 – Sun 28 Dec)

**Day 10: optimise**
- Bring all slice assets within the §19 budgets: characters, the 15 city-fleet vehicles, buildings and props. Use 1K textures and KTX2/WebP. Code-split the 2.9 MB `flagshipVenues` chunk. Target **`dist/` under 150 MB**; anything still above that moves to Play Asset Delivery packs.
- Tune the low, medium and high presets so that low reaches 30 FPS on the low-end phone.

**Day 11: glitches and regression**
- Fix visual glitches found while playing the eight journey steps.
- Run the full test suites and update the Playwright specs for the new screens. Do not weaken existing tests. Record exact counts.

**Day 12: release presentation and report**
- Release-candidate APK, check the icon and launch screen, milestone report (files, tests, screenshots, known defects).
- Joint acceptance with Crusher and the owner. Nothing is committed or pushed without the owner's approval.

**If a day slips:** drop polish inside the current phase, never a later phase's gate. Cut the restaurant interior polish
first, then the Wuse II skyline. Do not cut device testing, the licence gate or regression.

---

## 5. Contracts needed from Crusher (ask on Day 1)

| Contract | Needed by |
|---|---|
| `originId` on the profile; starting balance set by the server for each origin | Phase 02 (Day 3) |
| Story state: current chapter, completed beats, choices made, persisted on the server | Phase 03 (Day 6) |
| Salary payout as a server-issued transaction the wallet can display | Phase 03 (Day 6) |
| Save contract: whether the client keeps sending a blob or the server owns the fields | Phase 01 (Day 1) |

**Boundary audit (14 Dec):** commit `3768a7c` went into Crusher's area (account server and database, save authority,
vehicle and garment prices, bus, motorcade, traffic, physics, pedestrian simulation). The full list, with four urgent items,
is in `docs/CRUSHER_HANDOFF_3768a7c.md`. Send it to Crusher on Day 1, and make no further changes to those files.

If a contract is late, build the UI against a clearly marked local stub. Never present it as working production functionality (task rule 6).

**Story and character audit (15 Dec 2026): for Crusher, and for the owner where marked.** Presentation fixes were made
on the frontend (fictional cabinet names, Mama Chidi as the first employer, no "(demo)" labels, the "Test" threat buttons
limited to development builds, foreign brand names removed, NPC name clashes). These need Crusher's systems or the owner:

| Item | Where | Owner of the fix |
|---|---|---|
| A guest has `age: null`, and `App.tsx` treats that as an adult, so the default (guest) build opens crime, romance, nightclub and payment content with no age check. Needs an age or 18+ confirmation for guests. **Fixed 16 Dec (owner approved):** guests are asked their age once before the title (`GuestAgeGate`, `setGuestAge`); under 18 gets the family city and child looks. Checked on screen (`test-results/ui-shots/png/age-gate-*.png`); the age is stored on the device only. | `accountClient.ts:125`, `App.tsx:176` | Crusher (accounts), owner (age rating) |
| Crime pays more than lawful work and repeats without limit: Street Hold-Up (₦4,500–9,000 a tap, no cooldown; Fire also robs), Vault Heist (+₦30,000), kidnap mission (₦35,000), cartel drop (₦25,000), player-set heist rewards, Fight Off Ambush (+₦5,000). The roadmap says Underworld is "fictional drama and redemption only". **Fixed 16 Dec (owner approved):** no robbery or heist pays; the hold-up button and the Vault Heist are removed. The rescue missions pay ₦16,000 and ₦20,000 with Heat going down. Custom-mission pay is fixed per type (₦12,000–15,000), and fighting off an ambush gives Clout, not cash. Covered by `tests/geo/armory-romance.test.ts`, `government-missions.test.ts` and `abuja-cbd-landmarks.test.ts`. | `armoryCore.ts`, `landmarkActionsCore.ts`, `missionsCore.ts`, `underworldCore.ts` | Crusher (rewards), owner |
| Extortion and threats earn clout ("Chairman" +10, "Respect earned" +25). **Fixed 16 Dec:** paying and intimidating give no Clout; only fighting off an ambush does (+30). | `underworldCore.ts` | Crusher |
| An adult save can switch to a child look and keep weapons, spouse, crew and heat. **Fixed 16 Dec:** Manage character offers only looks on the saved side, and the confirm handler refuses a switch. Test: `tests/mobile/01-entry-layout.spec.ts` "an adult save cannot switch to a child look". | `App.tsx` (`manageCharacter`) | Crusher (save state), owner |
| The CBD tile uses invented OSM ids (99000xx, 9910001+) and an invented "Eagle Square Boulevard" (CLAUDE.md rules 4–6). **Fixed 16 Dec (owner approved option A):** the tile and `build-cbd-tile.mjs` are deleted. The square (offset [0,1]) is rebuilt from real OSM (retrieved 2026-12-16) as Wuse II tile `wuse2-s1`. The office and vault venues are now "Harmattan Towers" (OSM way 891293871) and "Irongate Bullion Vault" (OSM way 1274879768). Eagle Square is not a venue, and it has no map position. Covered by `tests/geo/tiles.test.ts` and `abuja-cbd-landmarks.test.ts`; see `docs/abuja/expansion-tiles.md` §5. | `public/geo/tiles/cbd/tile.json` (deleted) | Crusher (world data) |
| Real Nigerian agencies in crime and pardon storylines (EFCC, DSS, Police, Central Bank); Club Cubana at an invented Wuse II position; invented venues on real streets (Skyview Lounge on Adetokunbo Ademola). **Partly fixed 16 Dec:** agencies became the fictional "Capital Integrity Taskforce" (first "Anti-Graft Bureau", a name the owner rejected the same day) and "Abuja Safety Reward Fund"; Club Cubana became "Wuse II VIP Lounge"; old saves are migrated (`retiredText.ts`, guarded by `tests/geo/story-text.test.ts`). Still open: Skyview Lounge (`EventsApp.tsx`, `MessagesApp.tsx`) and the mission targets that sit on real streets. | missions, armoury, presidency and events text | Owner decision |
| Naira spraying: a "Spray ₦1k" HUD button with flying banknotes, a "Spray Naira on Dancefloor" nightclub action, and "Naira Rain" gist and wedding text. Throwing or scattering naira notes is an offence under the CBN Act s.21. **Fixed 16 Dec (owner decision):** replaced by a cash tip, handed over: HUD "🤝 Tip ₦1k" (key G, same ₦1,000 cost and +15 Clout, to a street vendor) and "🤝 Tip the DJ" at the VIP Lounge (same ₦1,000, +20 Clout). The flying-notes effect is deleted; the `spray_cash` animation state is now `give_cash` (clip hook `GiveCash`, standing until a clip exists). Old saves are migrated by exact phrase (`retiredText.ts`); `tests/geo/story-text.test.ts` fails if spraying text returns. | `demoEconomy.ts` (`tipCash`), `gameplay/cashTip.ts`, `InGameHUD.tsx`, `landmarkActionsCore.ts`, gist and romance text | Crusher (economy), owner |

---

## 6. Definition of done (every item)

1. Works in the real game, not only in a test hook.
2. Checked on desktop, portrait phone and landscape phone, plus at least one real Android device for the slice.
3. Has screenshots or a recording.
4. Breaks no existing test, and adds new tests where the behaviour is testable.
5. Assets have licence records, are within budget and use stable IDs.
6. The report lists exact files changed and test counts.
7. It belongs to the current phase (§4.2) and moves the player journey (§4.1) forward. Work for a later phase waits.

---

## 7. After the window: phases 06 and 07, then 08 again

1. **Phase 06, first career experiences:** one visual package at a time, each with its locations, characters, clothing,
   props, animations and interfaces (checklist §11). Order: Business Mogul (it extends the Hustler slice), Fashion (Regal
   Ankara Grace, "Threads of Success"), Security (reuses VIP Protection), Politician, Musician, Underworld (fictional drama
   and redemption only). Rework the existing 8 faction missions into the chapter format. Crusher owns execution and rewards.
2. **Phase 07, living society:** NPC appearance variations built from modular clothing (not 50 separate models), employment
   animations, shopping, dining and daily activities, all driven by Crusher's society simulation.
3. **Phase 08 again** for each release. Then journey step 08 (build a legacy) and the deferred list in §3.

---

## 8. Baseline results (14 Dec 2026)

| Check | Result |
|---|---|
| `tsc -p apps/client --noEmit` | Pass (no errors) |
| `npm run release:check-licences` | Blocked: century_1997 and supra_1987 unresolved (expected). Does not cover `cityFleet.json`. |
| `npm run build` | Pass (built in 23 s). `dist/` = **866 MB, 283 files**. Warning: chunks over 500 kB (`flagshipVenues` 2.9 MB, `three-vendor` 973 kB). |
| `npm run test:geo` | **225 passed, 3 failed, 0 skipped** (228 tests). Two failures are setup, not code: `street-features.test.ts` and `places-registry.test.ts` need `data/geo/raw/`, which is git-ignored and absent on this machine (`npm run geo:fetch` downloads it). One failure is real: `auto-drive.test.ts` reports **lane deviation on straights of 0.85 m**, which fails its assertion. Auto Drive is Crusher's navigation area; report it to him. |
| `npm run test:mobile` | Not run in this audit |
| Android device FPS / memory / APK size | Not measured yet (Day 1) |

---

- **Mobile regression, Chromium, 4 phone sizes (14 Dec, after the creation-screen rebuild):** 68 tests: 53 pass, 11 fail, 4 skipped.
  The run was disturbed: downloads ran during the 390×844 part. Restaurant, home and phone-rotate at 390×844 were rerun on a quiet machine and pass (3 of 3).
  That leaves 8 failures in 2 tests, at all 4 sizes, and both also failed before the rebuild:
  W201 "Pause → Reset spawn and Leave World while seated" (it waits for a "▶ Play" title button that no longer exists after 3768a7c)
  and "Sprint 3 … Wardrobe Drip" (no "Shades" button in the phone Wardrobe). Entry and creation tests pass at all 4 sizes (12 of 12).
- **18 Dec 2026, Phase 01 baseline, shared folder:** type check pass; production build pass, 569.6 MB in 576 files (characters 269 MB, city
  vehicles 120 MB, near buildings 42 MB; the raw uploads are left out as intended); geo tests 360: 357 pass, 3 fail, 0 skipped; account
  service 1 pass, 0 fail; licence gate blocks with 24 issues, as intended. The 3 failures: Auto Drive lane deviation 0.85 m (Crusher), place
  record n5906529685, and a new one, 1,508 m of Constitution Avenue (`wuse2-sq2_5`, `wuse2-sq3_5`) joined to no other road. Mobile tests:
  see the next entry.
- **Mobile regression, Chrome, 4 phone sizes (18–19 Dec 2026, with the wheel and pedals):** 76 tests: 66 pass, 6 fail, 4 skipped. Four failures are one
  open fault: the title shows Play only after the whole Estate has loaded (14–20 s on this PC; 22–39 s on a Galaxy S7). The other two passed when
  rerun. This run was made before the road session's last traffic fixes. Emulated screens, not an Android test.
- **Mobile regression, WebKit, 4 phone sizes (19 Dec 2026, with the traffic fixes):** 76 tests: 67 pass, 1 fail, 8 skipped. The failure is the same slow
  title, in the first test after the server start; it passed 3 of 3 when rerun. Skipped: the old-car performance diagnostic (4) and the wheel-and-pedals
  multi-touch test (4), which only Chrome can run. Emulated screens, not an iPhone or Android test.
- **19 Dec 2026, Phase 01 final check, shared folder (commit 00b9bd4 plus uncommitted work):** production build pass, with its type check; 796.2 MB in 763
  files, of which the new low-end model set is 238.2 MB. The 12 unused car models are not in the build and all 12 source files are still in the
  project; the licence notices, the Help credit and the new icons are in the build. Geo and vehicle tests 387: 384 pass, 3 fail, 0 skipped (the same three as on
  18 Dec). Account service 1 pass, 0 fail. Licence gate blocks with 24 issues, including all 12 uploaded cars, as intended.
- **Geo tests with raw data (`npm run geo:fetch`, 14 Dec):** 234 tests: 232 pass, 2 fail, 0 skipped. Failures: auto-drive lane deviation (Crusher)
  and place-registry node n5906529685, which is no longer in today's OSM download (the registry needs a rebuild from the new data). The tracked
  `data/geo/manifest.json` was restored to its 17 Oct record.

## 9. Asset inventory against the first-playable targets (14 Dec 2026)

Ten agents counted the assets: five inventoried, and five checked the counts by trying to find missed or inflated items.
**Verified** counts distinct asset types that the game actually uses; copies, unused files and dead code are excluded.
"Generated" means the asset is built in code from primitives rather than loaded from a model file. Much of the world is
built that way.

| Category | First-playable target | Verified in game | Status |
|---|---|---|---|
| Landmark environments | 3 | 2 | Abuja Estate and Wuse II are playable. **Abuja City Gate does not exist.** |
| Building exterior assets | 18 | 13 | Mostly generated. **65 buildings render as red striped placeholders** (unknown OSM height). |
| Interior scene kits | 8 | 6 rooms in 3 interiors | Starter home (4 rooms), Mama Chidi's shop, Iya Bisi's Kitchen. Venues have no interiors. |
| Road and street modules | 25 | 21 | No road signs, bollards, speed bumps or bus shelters. The Estate has no benches or bins. |
| Environmental props | 30 | 20 | No water tanks, generators, AC units, plastic chairs or construction props. |
| Playable character bases | 8 | 10 | No casual everyday "Hustler" base. Female bases are 28k–93k tris (Emerald Grace file 37.6 MB). |
| NPC appearance presets | 15 | 18 uses / **2 NPC-only** | NPCs reuse player meshes. No shopkeeper, police, vendor, elderly or driver looks. |
| Character customisation | 20 | 8 | 5 skin swatches, face scan, 2 body types. No hairstyles, facial hair or face presets. |
| Clothing and accessories | 35 | 37 | Enough garments, but no work uniform or footwear. Accessories have no UI. |
| Animation clips | 25 | **9** | Walk, run, derived idle and a few stand-ins. **No sit, talk, wave, carry, phone or jump clips.** |
| Furniture assets | 35 | 28 | All generated boxes with flat colours. No office furniture. Sofa and bed can't be used (no sit or lie clip). |
| Vehicle models | 10 | 20 | Count met, but **none meets the 8k–20k budget** (35k–183k). 15 have no licence. |
| Career-specific props | 25 | 7 | No POS, microphones, radios, posters or cartons. Weapons have no models. |
| Food and consumables | 20 | 13 | Catalogue items with emoji icons. No food models. |
| Interactive objects | 15 | 14 | Doors are fixed open. No ATM, fuel pump or vending machine. |
| UI screens and layouts | 20 | 44 | Count met. **No dialogue/conversation UI and no onboarding.** Phone icons are emoji. |
| Audio assets | 25 | 8 (all synthesised) | **No audio files at all.** No ambience, footsteps, vehicle, UI or notification sounds. |
| Graphics effect presets | 10 | 10 | No post-processing (no colour grading). Time of day and weather added 19 December 2026. Medium and high barely differ. |

**Summary:** the counts look healthy for vehicles, clothing, characters and UI screens. The game is thin where a player
*feels* it: animation (9 of 25), audio (no files at all), NPC variety (2 NPC-only looks), props and lighting polish.
The two-week slice targets those gaps on the Hustler path only.

### Problems found (added to the checklist)

| Problem | Rule | Owner |
|---|---|---|
| **The CBD tile has invented building IDs labelled as OSM ODbL data**, and it can stream as 3D. CLAUDE.md says CBD is mapped-only. **Fixed 16 Dec:** the tile is deleted and its square rebuilt from real OSM as Wuse II (`wuse2-s1`); see §4 and `docs/abuja/expansion-tiles.md` §5. | 4, 5, 6 | Owner and Crusher (geo data). Report it; do not edit coordinates. |
| "Club Cubana" names what appears to be a real Abuja business, at an invented position (`flagshipVenues.ts`, `missionsCore.ts:65`). **Renamed 16 Dec** to the fictional "Wuse II VIP Lounge". | 5 | Sulex renames the label; Crusher owns the mission text. |
| `niger-life-building-001.glb` (Wuse II boutique) is in game with no author or licence, and outside the release gate. | Licence | Sulex |
| The MediaPipe face-scan model and the Meshy, user-supplied and garment models have no licence records. `docs/asset-register.md` is out of date. | Licence | Sulex |
| Character configs bind clips that don't exist (`Dance`, `GiveCash`, `Sit`). A real idle clip (`Idle_6`) is embedded but unused. | Quality | Sulex |
| **Unused files are still shipped in the build:** raw uploads such as `Street guy.glb` (77 MB), the source child models, `Bitch.glb`/`Bitch 2.glb`, `white_mesh.glb` and `wuse_2_city.glb`. Removing them from the build output is the cheapest size win. | Size | Sulex |
| Dead code: `WuseStreetScene.tsx`, `DevelopmentTestScene.tsx`, `components/StreetProps.tsx`, `RoadAndSidewalk.tsx`, `EnvironmentLighting.tsx`, `ui/Header.tsx`. | Hygiene | Sulex (remove only with the owner's approval, rule 15) |
| The gunshot sound ignores distance (it bypasses the spatial panner). The cash-tip chime is the player's own UI sound, so it is not positional. | Audio | Sulex |

**Second count, 18 Dec 2026:** `docs/assets/inventory-2026-12-18.md`. Character plan: `docs/assets/character-optimisation-plan.md`.
What to supply: `docs/assets/missing-animations-and-audio.md`.

## 10. Interface layout direction (owner's references, 14 Dec 2026)

The owner supplied three reference screenshots from other games. We take their **layout pattern only**: no art,
icons, logos, fonts, colours or text from those games. Our styling stays our own, in the existing Naija Life look.
Each screen is built in its own phase, not ahead of it.

Rules shared by all three screens:

- Landscape phone first. The 3D model fills the left ~45% of the screen; controls sit in a panel on the right.
- Touch targets at least 44 px, main buttons in the thumb zones, nothing under the notch.
- Money and status bar along the top; back button at top left.
- The model is the real in-game GLB and rotates with a drag. Thumbnails are rendered from the real models by a capture script, never hand-drawn stand-ins.

### 10.1 Character creation (Phase 02, journey step 01)

- Left: large character preview over a soft Abuja backdrop; body choice (male/female) as two square toggles.
- Right, stacked sections: faith variant (Christian/Muslim, already built), outfit, skin-tone swatch row, name field with a dice button.
- Bottom left **Randomise**; bottom right a large green **Continue**.
- The name rule under the field comes from Crusher's account validation.
- Face and hairstyle rows appear only when the owner supplies those model variants. No empty or fake rows until then.

### 10.2 Wardrobe and bag (Phase 02; the bag reuses it)

- Left: the character in the current outfit, with a vertical column of round slots beside it: head, top, bottom, shoes, bag.
- Right: an item grid (4 columns on a phone) in a rounded panel, count badge per tile, vertical category tabs on its right edge: All, New, Tops, Bottoms, Shoes, Accessories.
- Footer: storage used ("Space 77/80" style). Capacity comes from Crusher's inventory, not the client.
- Tapping a tile previews it on the model; Equip confirms. Ownership and purchases stay Crusher's.

### 10.3 Dealership (Phase 04)

- Centre: the car on a lit turntable in a showroom, slowly rotating, draggable.
- Left: a 2×3 stats panel (top speed, power, acceleration, handling, braking, seats) read from `fleetSpecs` and `docs/assets/vehicle-metadata.md`, never invented.
- Right: paint swatches and a large price button. The price comes from Crusher's economy.
- Bottom: a carousel of model cards with left and right arrows.
- Only licence-cleared vehicles appear. Century, Supra and the 15 unrecorded city-fleet vehicles stay out until cleared.

### 10.4 The rest of the UI (Phase 08)

Once the three screens exist, their panel, tab, tile and button styles become shared components for the phone apps, shops and HUD in the Phase 08 consistency pass.

### 10.5 Design system (owner's second reference set, 16 Dec 2026)

The owner supplied about 40 screenshots of another life-simulation game's phone and menus, and asked us to adopt
its design system "so it goes with our storyline". The owner decided on 16 Dec:

- Design system first. New life systems come later.
- Keep the Naija Life dark glass look and Nigerian green. Take only the layout and organisation.
- Use our own Naija app names. No real brands or celebrities.

This pulls part of the §10.4 consistency pass forward.

Built. The shared pieces are in `apps/client/src/index.css` under "Design system" (`ds-*` classes): kicker, card,
pill list rows, empty state, buttons, segmented control, switch, tab chips, sheet head and close button.

- **Phone home** (`ui/phone/PhoneHome.tsx`, `ui/phone/nextStep.ts`). The first page is **Today**:
  - the real time and date, and the place;
  - a story card with the player's next step: Mama Chidi's parcel run, then the first salary, then the first ride into Wuse II;
  - app search.

  Swipe for app pages of 12, with page dots. The apps are ordered by the story: Jobs, Wallet, Bag, Messages,
  Locations, Rides first.
- **HUD top bar** (`ui/InGameHUD.tsx`). One status pill holds the brand, place, clout and heat, with the wallet chip
  nested inside. Round buttons sit on the right. Tapping the name opens the player sheet.
- **Player sheet** (`ui/PlayerSheet.tsx`). Tab chips **Profile**, **Bag** and **Settings** sit over the existing
  Citizen ID, Bag and Settings screens. It is a bottom sheet on portrait phones and a side panel elsewhere. The pause
  menu's Citizen card opens it.
- **Settings** (`ui/SettingsBody.tsx`). A segmented graphics preset, rows that show what the preset sets, a mute
  switch and a volume row.

Not built, on purpose: the reference's Needs, Goals, Skills and People tabs, and its privacy, security and help
pages. Each waits until the game has the system behind it, because a tab with nothing real behind it would be fake
functionality.

Checked on 16 Dec 2026:

- Scratch specs in `test-results/ui-shots/` (`phone-home`, `hud-pill`, `player-sheet`) at 390×844, 640×360 and 1600×720. The layout audits are clean.
- Screenshots: `png/phone-*`, `png/hud-pill-*`, `png/sheet-*` and `png/settings-*`.
- The mobile regression was run, with exact counts in the 16 Dec milestone report.
- The story card's "Open Jobs" button made `/Jobs/i` ambiguous in three specs. Those specs now tap the Jobs app by its own name.

Still open: a check on a real phone, and the shops and other phone apps, which have not yet been moved to the `ds-*` pieces.

## 11. Model requests: what the owner supplies, in the order the phases need it

The owner supplies every model. Claude integrates, optimises, documents and checks them, and never makes stand-ins.
Budgets are the checklist's §19 mobile targets. "Rig" means the Mixamo-compatible humanoid skeleton the current characters use.
With every file, please send: where it came from (tool, marketplace or artist), the licence or account terms, and any credit required.

| # | For phase | Model | Specification | Why |
|---|---|---|---|---|
| R1 | 01 (now) | **Licence details** for the 20 characters and 15 city-fleet vehicles | Source, licence and credit for each, as listed in `docs/asset-register.md` | All 15 city vehicles block release until recorded; characters have no record at all |
| R2 | 02 | **Lighter playable characters** | Same look, 10k–25k triangles, same rig and clips. Most needed: Amara (93k), Zara (92k), Ankara Elegance (79k), the six children (37k–59k) | All but three playable characters are over the phone budget (`docs/assets/character-capabilities.md`) |
| R3 | 02 | **Face and hairstyle variants** (optional) | Separate head or hair meshes on the same rig, 3–5 of each, or full characters that differ only in face and hair | Enables the FACE and HAIRSTYLE rows of the §10.1 creation layout |
| R4 | 02–03 | **Everyday animations** on the rig | Sit down, seated idle, stand up, wave, eat or drink, lie down and sleep, get up; in place, 30 fps, named as listed | The game already has hooks for these and falls back to standing; `Sit` is needed for the home and the restaurant |
| R5 | 03 | **Story NPCs** | Mama Chidi (shopkeeper), estate gateman, two neighbours; 1k–5k triangles each, same rig, walk and idle | Hustler chapter 1 cast; today NPCs reuse playable models. *15 Dec: Mama Chidi's model arrived (87k triangles, far above this budget; needs a reduced NPC version).* |
| R6 | 03 | **Estate gatehouse and small props** | Gatehouse 2k–10k; props 100–1k (gas cylinder, generator, kiosk sign, plastic chairs, water tank) | Abuja Estate dressing; current buildings are made in code |
| R7 | 04 | **W201 near model within budget** | Same car, 8k–20k triangles (now 95k), unmodified exterior | The only ride-hailing car; heaviest asset on screen |
| R8 | 04 | **Ride-hailing driver** | Seated driver, 1k–5k triangles, rig with a sitting pose, hands able to reach the wheel | CLAUDE.md requires a visible, correctly seated driver |
| R9 | 04 | **Lighter city vehicles** | 8k–20k triangles each (now 94k–183k) | Every city vehicle is 5–9× over budget |
| R10 | 05 | **Wuse II building set** | Modular facades 2k–10k, for the 65 red placeholder buildings | Placeholders are visible in the district |
