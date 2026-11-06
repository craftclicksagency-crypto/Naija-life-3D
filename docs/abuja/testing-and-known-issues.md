# Testing and known issues

## Results (2026-10-26: mobile UI and gameplay stability)

**Interface fixes:**

| Problem | Cause | Fix |
|---|---|---|
| Welcome screen, online-account form: "INPUT 30 px" | The age-confirmation checkbox inside the form: its one-line label (the touch target) was 30 px tall | Label `min-height: 44px`, centred, with a 22 px checkbox like the main age gate (`WelcomeScreen.tsx`) |
| Landscape HUD: Phone, Chat, Pause 40 × 40 px; Wallet 38 px | Short-screen rule (`max-height: 480px`) shrank the header to 42 px and the buttons to 40 px | Header 48 px; HUD buttons and wallet 44 px. Route-guidance buttons and wardrobe tabs raised from 40 to 44 px too (`index.css`) |
| Shop and restaurant quantity buttons 43 × 43 px | Flex rows could shrink the 44 px buttons by a pixel | `.qty-btn { flex-shrink: 0 }` |
| Character creation: outfit / appearance cards under Back and Continue at 390 × 844 and 640 × 360 | The action bar was `position: sticky` inside the scrolling form, so it floated over the cards | The form is now a scrolling body (`.creator-scroll`) above a separate action bar. Every choice stays reachable by scrolling, and the buttons never cover a control |
| Restaurant menu rows "overlapping" Review order / Close | No product defect: the rows were scrolled out of view inside the menu's own scrolling list. The audit compared full boxes, ignoring the list's clipping | Audit corrected (below). The menu itself is unchanged |

**Test corrections** (`tests/mobile`). Each one reflects how the product actually behaves; no assertion was removed:
- **Layout audit, overlap:** compares only the part of each control visible inside its scrolling ancestors. Content scrolled out of its list cannot be tapped, so it cannot overlap anything. A sticky bar covering visible content is still reported.
- **Layout audit, size:** a control in its press animation (`:active` `scale(0.96)`, 0.14 s) is measured by its layout box. Measured at rest, the shop "More" button is exactly 44 × 44 drawn and in layout, so the 43 px readings right after a tap were the press feedback, not the button. Any lasting transform is still measured as drawn.
- **02-movement:** the two-finger drag starts on a free spot of the camera area. In landscape, the old fixed point landed on the minimap, which is a control (it opens the map). The camera is not supposed to turn when the drag starts there.
- **QA:** new `mobile-landscape` project (844 × 390, touch) in `playwright.perf.config.ts`.

**Results:**

| Check | Result |
|---|---|
| TypeScript | Clean |
| Production build | Succeeds |
| Geographic tests | 118 / 118 |
| QA desktop / mobile portrait / mobile landscape | All checks pass on each, 0 console errors |
| Game suite (48 tests) | **36 passed, 0 failed, 12 skipped** (18.3 min). Before this pass: 16 passed, 21 failed, 11 skipped |

**The 12 skips:**
- 8 × 03-vehicle Mercedes `p11` enter/exit: the old models are withdrawn by product decision.
- 4 × 90-perf-diagnostics: 1 has no car models to measure; 3 run on one viewport only by design.

**The 21 earlier failures:**
- Welcome / HUD / shop / restaurant / character creation (16): fixed by the interface fixes, or proven to be audit artefacts (scrolled-out rows, press animation) and corrected in the audit.
- 02-movement in landscape (2): test geometry, the drag started on the minimap.
- New no-car test in landscape (2): failed only on the HUD size, now fixed.
- One load-related timeout.

## Results (2026-10-26: national landmarks and places data)

| Check | Result |
|---|---|
| Geographic tests (`npm run test:geo`) | **118 / 118 pass**. New: the search index never misses a state that can match (whole name, inner fragment, subcategory) and averages under 8 states per name search; category filters return only their category; major landmarks are found by name, map-only, with their OSM subcategory. Registry integrity (37 files, in-state, nothing invented, duplicates merged) covers the new extract groups |
| TypeScript | Clean |
| Production build | Succeeds. 40 place files in `dist/geo/places`; no dev hooks in `dist/assets` |
| Desktop / mobile QA (`wuse2-play.spec.ts`) | **All checks pass on both**, 0 console errors. New checks: a "dangote" search finds industrial places map-only and loads only the matching states; "national mosque" finds the Abuja landmark, map-only (no playable model). Map redraw median ≤ 3.6 ms at every zoom, including the new landmark (ppd 200) and city (ppd 7000) levels |
| Game suite (`--project="chromium-*"`, 48 tests, browser pane parked) | 16 passed, 21 failed, 11 skipped (50.6 min). Re-run of `03-vehicle`: the 8 old-car tests skip, and the new "no car to enter" test passes at 375/390 |

**The game-suite failures, by cause:**

| Cause | Tests | Status |
|---|---|---|
| **Touch targets under 44 px or overlapping controls** (pre-existing, also fail on clean HEAD 9309eba): welcome-screen name input 30 px tall; landscape HUD buttons (Phone, Chat, Pause) 40 × 40 px; shop quantity buttons 43 × 43 px; restaurant menu buttons overlapping in landscape; character creation outfit card overlapping the footer at 390 × 844 (the screen is unchanged since HEAD, and the test used to stop earlier at the welcome screen) | 01-entry-layout (390/640/812), 04-shop (all), 05-restaurant (all), 07-phone-rotate (all), and the HUD audit inside the new 03-vehicle test at 640/812 | Real UI defects, not caused by this work; not fixed in this stage |
| **02-movement "camera turned while walking"** (pre-existing at 640/812 in the baseline) | 02-movement at 640/812 | Unchanged |
| **Old vehicles withdrawn by product decision** | 03-vehicle enter/exit (8), 90-perf-diagnostics near cars | **Skipped**, with the reason in the report: the flag is read from `vehicleAvailability.ts`. A new test checks the current requirement instead: walking by touch to the old p11 spot, there is no car to enter, no vehicle prompt, and the player stays on foot |
| **Machine load** | 06-home (3 sizes) and the 375 vehicle walk in the previous run | Passed when re-run with the in-app browser pane parked |
| **Gameplay regressions** | none found | — |

## Results (2026-10-26: connected Abuja, national places, journeys)

| Check | Result |
|---|---|
| Geographic and world tests (`npm run test:geo`) | **116 / 116 pass**. New: `estate-link` (link geometry, no real feature touched, estate unchanged), `abuja-network` (one network; walk and drive routes both ways; auto drive and scripted manual driving across the link both ways), `places-registry` (valid, in-state, nothing invented, deduplicated), `vehicle-adapter` |
| TypeScript (`tsc -p apps/client`) | Clean |
| Production build | Succeeds; no dev hooks in `dist/assets` |
| Wuse II QA (`tests/perf/wuse2-play.spec.ts`) | **63 / 63 desktop, 63 / 63 mobile size**, 0 console errors. The first run had 62 / 63: the return-banner check looked only after the location had switched (a race in the test). It now polls during the walk like the forward check |
| Game suite | 13 passed, 28 failed, 3 skipped (2.6 h). Against the previous stage, the only new failures were 06-home at 375/640/812. **They passed when re-run with the browser pane parked**: the pane was rendering the game during the suite, and the touch walk overshot at a few frames per second |

**New QA checks (road walkthrough):**
- walking from Wuse II along the Estate Link crosses into Abuja Estate on the road, with no fee, grounded at s ≈ −144, still facing along the road;
- walking on toward the estate street; the estate minimap, walking, interiors and "no car" are unchanged;
- the map opened in the estate says "Abuja Estate (fictional)" and lists Wema Bank in Wuse II as reachable ("480 m by road · 6 min on foot · 1 min by taxi");
- the walking route across the link is drawn on the estate minimap;
- route calculation takes 0.7–1.4 ms;
- walking back through the gate returns to Wuse II on the link, 1.4 m past the gate, on the ground;
- a taxi from Wuse II to Iya Bisi's Kitchen charges ₦600 once and arrives at the restaurant in Abuja Estate, on the ground.

## Results (2026-10-26: national map, local transport, production wording)

| Check | Result |
|---|---|
| Geographic and world tests (`npm run test:geo`) | **101 / 101 pass**. New: national map data and locator, destinations, routing, auto drive (8 real Wuse II trips), taxi fares and payment rules, vehicle ownership gating |
| TypeScript (`tsc -p apps/client`) | Clean |
| Production build | Succeeds. Map data ships as `dist/geo/*.json` (fetched on demand). No dev hooks in `dist/assets` (`__naijaTest`, `__naijaLocation`, `__geoDistrict`, `__wuse2Places`, `__taxi`, `__ownership`, `__map` checked) |
| Wuse II QA (`tests/perf/wuse2-play.spec.ts`) | **55 / 55 desktop**, **55 / 55 mobile size**, 0 console errors |
| Game suite (`npx playwright test --project="chromium-*"`) | 16 passed, 25 failed, 3 skipped (26.9 min) |

**New QA checks:**
- **Full map:**
  - opens from the minimap, from the phone (with a search) and from the taxi rank;
  - the player is located on their road, in their district (Abuja zoom) and in their state (national zoom);
  - redraws stay ≤ 33 ms median at every zoom.
- **Search and destinations:**
  - search finds reachable OSM places first, and lists places in other states as map-only;
  - the category filter works;
  - a city elsewhere can't start a journey;
  - journey options: walk (route), taxi (fare), My Car ("You don't own a car yet").
- **Walking:** the route is drawn on the minimap; arriving clears it with a notice.
- **Taxi:**
  - cancelling before boarding is free; requesting charges nothing;
  - boarding charges the shown fare exactly once, even with a double tap;
  - the ride screen follows the route;
  - arrival is at the roadside, on the ground.
- **My Cars:**
  - empty state;
  - an owned car with no installed model is listed as not available, and My Car offers no Drive myself / Auto drive.
- **Interstate vs local:**
  - Travel is interstate only (no Abuja districts);
  - moving to Abuja Estate is free;
  - on the map, Abuja Estate claims no position, and Wuse II places show as elsewhere.

**Game suite against the baseline** ([test-baseline.md](test-baseline.md)): no new failures.
- **Pre-existing:**
  - 01-entry-layout at 390/640/812;
  - 02-movement at 640/812;
  - 05-restaurant and 07-phone-rotate on all four viewports;
  - 04-shop, flaky (375/390/812 this run).
- **By design while vehicle models are withheld:**
  - 03-vehicle on all four viewports;
  - 90-perf-diagnostics (near detailed cars) at 390.
- **The two failures investigated last stage passed this run:** 02-movement and 06-home at 375×812.
- **Test changes:** the welcome button is now "▶ Play". The selectors in `tests/mobile` and `tests/perf` were updated from `/Play Demo/`; nothing else in the game tests changed.

## Results (2026-10-25: camera, vehicle, map and travel redesign)

| Check | Result |
|---|---|
| Geographic and world tests (`npm run test:geo`) | **87 / 87 pass**. New: streaming and boundary queries, road exits, interstate states registry, the vehicle switch is off |
| TypeScript (`tsc -p apps/client`) | Clean |
| Production build | Succeeds. Wuse II is a lazy chunk (3.1 MB) plus the district worker |
| No dev code in production | Checked: no `GeoGreyboxScreen`, `GlbInspector`, `__naijaTest`, `__naijaLocation`, `__geoDistrict` or `__wuse2Places` in `dist/assets` |
| Wuse II and travel QA (`tests/perf/wuse2-play.spec.ts`) | **38 / 38 desktop** and **38 / 38 mobile size**, 0 console errors |
| Game suite (`npx playwright test --project="chromium-*"`) | See [Game suite](#game-suite-against-the-baseline) |

**QA checks (each run on desktop with the keyboard and mouse, and at mobile size with touch):**

- **Spawn:** on the Wuse II sidewalk, grounded.
- **First person:**
  - default view, eye at 1.4–1.75 m over the player, level on spawn;
  - drag to look around;
  - C key / camera button → third person (camera behind) → first person;
  - the button is a ≥ 44 px target.
- **Movement and collision:**
  - walking in first person stays on the ground;
  - building collision pushes the player out, and the eye is never inside the building, even walking into the wall;
  - compound-wall collision.
- **No vehicles:**
  - Wuse II has no car models, no car colliders, no drivable car, and no "Enter car" prompt;
  - Abuja Estate has no car to enter.
- **Places and services:**
  - the places are placed;
  - the kiosk panel opens; buying water costs ₦200 and puts water in the bag;
  - the taxi rank says local transport is coming soon, charges nothing and doesn't move the player.
- **Wuse II minimap:**
  - shown in Wuse II, labelled with the street the player is on (OSM name);
  - zooms out;
  - tapping it opens Locations.
- **Locations app:**
  - district, street and coordinates;
  - district list (here / fictional / coming soon);
  - marking a destination draws the pin on the minimap;
  - arriving clears it with a notice.
- **Travel app:**
  - FCT current; Lagos, Kano, Rivers… coming soon;
  - no travel buttons, nothing charged.
- **Pause menu:** no Travel shortcut.
- **Mapped-area edge:** the notice is shown and the player is held inside.
- **Moving to Abuja Estate (Locations → Go):**
  - free, with the estate physics and spawn;
  - the estate's own minimap shows and the Wuse II one is gone;
  - walking works;
  - indoors, the first-person eye stays under the ceiling.
- **Saves:**
  - save → reload → Continue restores the location, position, wallet and bag;
  - a corrupt save is set aside.

## Game suite against the baseline

See [test-baseline.md](test-baseline.md). **Result:** 13 passed, 28 failed, 3 skipped, in 1.3 h. The machine was at 70–100 % CPU from other applications (the baseline run took about 25 min).

**Failing by design while vehicle models are withheld:**
- `03-vehicle` (both tests) on all four viewports. They enter the Abuja Estate car `p11`, which is no longer drawn or enterable. Previously they failed only at 640/812.
- `90-perf-diagnostics` at 390×844. It measures the Estate's near car models, and none are drawn.

All of these come back with the replacement vehicles ([vehicle-import-pipeline.md](vehicle-import-pipeline.md)).

**Pre-existing (same as the baseline):**
- 01-entry-layout at 390/640/812;
- 02-movement at 640/812;
- 05-restaurant and 07-phone-rotate on all viewports;
- 04-shop: flaky; all four viewports failed in this run.

**New in this run, investigated:**
- **02-movement at 375×812** ("opening a menu clears held joystick input"): moved 0.062 m against the 0.05 m threshold. It **passed when re-run alone.** Flaky under load.
- **06-home at 375×812** ("walk into the home, lights"): the lights prompt didn't appear.
  - Re-run alone, it first failed with a page frozen at the welcome screen (load). An A/B then failed **identically in first and third person**: the scripted walk is blocked inside the home at u ≈ −13. So the camera mode is not the cause.
  - It passed at 390/640/812 in the same suite run.
  - **Unresolved.** It needs a quiet-machine run, and a clean-HEAD run at 375×812 to rule out another change.

## Known issues and limitations

- **Coverage:** only the 600 × 600 m Wuse II benchmark is modelled.
  - The other districts are registry records with no bounds. The "connected Abuja" streaming queries exist, but there is nothing to stream yet, so the player is held at the mapped-area edge.
  - **Places:** 18,133 named OSM places are on the map, map-only outside Wuse II and Abuja Estate. OSM's own coverage is uneven, and neighbourhoods are mapped for the FCT only; see [places-coverage.md](places-coverage.md).
- **Vehicles:** none in play until replacement models are approved. The driving system is intact but untested in play this stage; its unit tests (`car-physics`) still pass.
- **Camera:**
  - **First person:** no head bob and no visible body or hands. Seated (bench) first person uses a fixed 1.15 m eye height.
  - **Third person:** keeps its earlier behaviour (camera floor and pull-in).
- **Map:**
  - The minimap shows at most two street names, and up to six on the phone map. Labels avoid each other, so a short street can go unlabelled at some zooms.
  - Abuja Estate is fictional: the map shows it in a separate dashed style, joined to Wuse II by the fictional Estate Link Road.
- **Travel:**
  - Abuja Estate and Wuse II are joined by road ([connected-abuja-and-places.md](connected-abuja-and-places.md)), but the two worlds are not rendered together: crossing the gate is a short road-aligned loading swap (≈ 3 s), not seamless streaming.
  - The taxi has no vehicle; the ride is a journey screen along the route.
  - Interstate travel has no playable state.
- **Performance:** frame-rate figures are INCONCLUSIVE under the machine's constant 70–100 % background CPU load (see [performance.md](performance.md)).
- **Saves:** local to this device (localStorage), demo money only, and not server-validated.
