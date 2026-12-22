# Naija Life 3D: master feature register

Written 22 December 2026 for the owner, Sulex and Crusher. Every feature the project has planned, built or been offered
appears here once, with its status checked against the code.

Companion documents:
- `docs/HISTORICAL_FEATURE_RECONCILIATION.md`: where each old roadmap item went;
- `docs/CURRENT_DEVELOPMENT_STATUS.md`: summary and counts;
- `docs/SULEX_CRUSHER_INTEGRATION_PLAN.md`: shared interfaces I-01 to I-16;
- `docs/MILESTONE_ACCEPTANCE_CHECKLIST.md`: acceptance per milestone;
- `docs/ASSET_PRODUCTION_CHECKLIST.md`: asset rows A0.x to A6.x.

## How this register was made

The audit used three sources, read on 22 Dec 2026:

1. **The code.**
   - Working tree of `feat/gost-and-restaurant-kitchen` at `fb22d94`, plus its uncommitted changes.
   - Each feature was traced to its files and checked to be reachable from the game. Comments and docs were not trusted.
   - Separate copies (`.local/verify/dec18`) are noted where work exists only there.
2. **The documents.**
   - `docs/HANDOFF.md`, `docs/roadmap.md`, `docs/FRONTEND_ROADMAP.md`, the property and Abuja build plans, and Crusher's
     tracker and handoffs.
   - Six historical PDFs: Storyline, Sulex Task Roadmap, Visual Production Tracker, Visual Asset Master Checklist, Game
     Proposal, Quick Brief.
   - The Crusher Handover PDF, and the 22 Dec Master Life Simulation Design and Sulex Development Roadmap.
   - The Crusher Development Roadmap PDF (22 Dec), supplied later the same day. Its tasks are mapped in the
     integration plan §3a.
3. **Recorded evidence.** Test results, S7 phone runs (`.local/evidence/`) and owner acceptances.

**No tests were run for this register.** "VERIFIED" rests on evidence recorded earlier, with its date. It must be
re-run before a release decision.

## Status words

| Status | Meaning in this register |
|---|---|
| **VERIFIED** | In the main project code, and recorded evidence exists for this feature: a passing test plus a gameplay or phone check, or the owner's explicit acceptance. Date given. |
| **IMPLEMENTED — UNVERIFIED** | Code exists and is reachable, but the required check (phone, gameplay or test) has not been recorded. This includes uncommitted work, and work that exists only in a side copy. |
| **IN PROGRESS** | Being built now by a session or by Crusher. |
| **PARTIAL** | Part of the feature exists. The rest is named under "Remaining". |
| **PLANNED** | In an earlier approved plan or document; not started. |
| **PROPOSED** | New in the 22 Dec master design, Sulex roadmap or owner brief. **Needs the owner's approval** before work starts. |
| **BLOCKED** | Cannot proceed: licence, missing asset, or a dependency not yet built. The blocker is named. |
| **AWAITING APPROVAL** | Built or designed, waiting for an owner decision (switch, accept or allow). |

## Priority words

| Priority | Meaning |
|---|---|
| **P0** | Critical foundation or launch blocker |
| **P1** | Essential gameplay |
| **P2** | Major expansion |
| **P3** | Future enhancement |

## Owner and milestone

- **Owner:** S = Sulex (visual and client), C = Crusher (server and simulation), J = joint, O = owner decision or
  owner-supplied asset.
- **Milestone (M):** M0–M6 as in `docs/FRONTEND_ROADMAP.md` §0.

## Source codes

| Code | Document |
|---|---|
| HO | `docs/HANDOFF.md` (6 Nov 2026) |
| RM | `docs/roadmap.md` (earliest milestone list) |
| FR | `docs/FRONTEND_ROADMAP.md` (from 14 Dec; phase and § given) |
| ST | Storyline PDF, "The Nigerian Dream" (Dec 2026) |
| TR | Sulex Task Roadmap PDF; A-Fxx = Part A, B-Fxx = Part B |
| VT | Visual Production Tracker PDF (workstream and item IDs) |
| VC | Visual Asset Master Checklist PDF (§) |
| CH | Crusher Handover PDF (18 Dec) and `docs/CRUSHER_HANDOFF_3768a7c.md` |
| DB | `docs/DATABASE_COMPLETION_TRACKER.md` and `docs/CRUSHER_SULEX_ALIGNMENT.md` |
| PR | `docs/property-development-roadmap.md` |
| AB | `docs/abuja/abuja-build-plan.md` |
| MD | Master Life Simulation Design PDF (22 Dec), LS-xx |
| SR | Sulex Development Roadmap PDF (22 Dec), Mx |
| GP / QB | Game Proposal / Quick Brief PDFs (22 Dec) |
| OB | Owner's integration brief (22 Dec) |
| OD | Owner decision, with its date |

## How to read the two tables per area

Each area has two tables:

- **Table A** is the identity and status of each feature.
- **Table B** is what each feature needs and how it is accepted.

"MAC Mx" points to a section of `docs/MILESTONE_ACCEPTANCE_CHECKLIST.md`, and "I-xx" to an interface in the
integration plan.

---

## 1. Foundation, accounts, saves and release (FND)

### FND, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| FND-01 | Guest play and device save | Play without an account; save in local storage | HO 4.1; FR §2 | VERIFIED (mobile specs; S7 APK accepted 21 Dec) | P0 | S | M0 |
| FND-02 | Account sign-up and sign-in | `/api/accounts/*`, SQLite store; off unless `VITE_ENABLE_ACCOUNTS=true` | FR §2; CH | IMPLEMENTED — UNVERIFIED (account-service test 1/1, 19 Dec; not in phone build) | P0 | C | M0 |
| FND-03 | PostgreSQL account store and guest conversion | Same API on Postgres, 7-day sessions, guest progress carried | DB step 2; OD 22 Dec | AWAITING APPROVAL (built, not switched. 22 Dec: `auth-cutover.test.mjs` 12/12 on PGlite and PostgreSQL 16.16; `guest-conversion.test.mjs` 1/1) | P0 | C | M0 |
| FND-04 | Schema and identity reconciliation | DB lane 001–012 as base; identity as 013 | DB step 1; OD 22 Dec | IMPLEMENTED — UNVERIFIED (22 Dec: `reconcile.test.mjs` 9/9 on PostgreSQL 16.16 and 9/9 on PGlite; migration rehearsed twice, then a `pg_dump` restore, identities unchanged; not run on a real account store) | P0 | C | M0 |
| FND-05 | Save and Continue | `SaveV1` blob, newest `savedAt` wins, Continue reloads place and state | HO; FR §2 | VERIFIED in browser (`new-dawn-start.spec.ts` 3/3, 22 Dec); landscape rerun pending | P0 | J | M0 |
| FND-06 | Server-authoritative save and state | Server owns wallet, ownership, progress; save v2; stale-save error | TR rule 5; CH U1; DB | IMPLEMENTED — UNVERIFIED (22 Dec: stale save answers 409 `stale_save` in both stores; save v2 refuses a wallet; server-owned wallet, needs and parcel job built, `game-authority.test.mjs` 13/13 on PostgreSQL 16; not switched, client not wired; ownership not yet) | P0 | C | M0 |
| FND-07 | Old saves open after the estate move | Estate saves marked `city: 2` open in the one-city world | Rule 3 (OD 19 Dec) | IMPLEMENTED — UNVERIFIED (`moved-city.test.ts` exists; not re-run) | P0 | J | M0 |
| FND-08 | Guest age gate and family version | Age asked once; under 18 gets a family city and child looks | FR §5 (OD 16 Dec) | VERIFIED (16 Dec screenshots; entry specs) | P0 | J | M0 |
| FND-09 | Android app (Capacitor) | APK built and installed on the Galaxy S7 | TR B-F01; FR Ph01 | VERIFIED (S7 20 Dec; owner "everything is good" 21 Dec) | P0 | S | M0 |
| FND-10 | Release licence gate | `release:check-licences`, `build:release` block unresolved vehicles | CLAUDE.md; FR Ph01 | VERIFIED (blocks as intended; 24 issues, 19 Dec) | P0 | S | M0 |
| FND-11 | Asset rights cleared for release | Sources and licences for every shipped model | VT 20; FR R1 | BLOCKED (owner to supply sources: 12 uploaded cars, Century, Supra, 10 city vehicles, red_rider, slum kit, gate arms) | P0 | O | M0 |
| FND-12 | Per-ID scene inventory | Each building, interior, character, outfit, vehicle, clip and sound, with ID, place, licence and owner | SR M0; VT 01 | PARTIAL (per-file inventory generated 22 Dec: 505 model and music files, 94 restricted, 46 kept out of the build, none missing, `docs/assets/scene-inventory.md`; owner per file, triangle counts and the dec18 interiors not yet included) | P0 | S | M0 |
| FND-13 | Anchor, entrance and spawn lists for Crusher | Versioned interaction IDs, seat anchors, safe spawns | SR M0; VC §23 | PARTIAL (v2 exported 22 Dec: 252 anchors (183 Wuse II model-site, room and venue points added; in play 50 of 52 doors and venues answer, 2 not reached; 28 generated rooms match exactly, 11 rooms not yet reached), 20 vehicles, `docs/handover-crusher/anchors/`, uncommitted. Checked in play in the browser: every New Dawn interaction answers at its point; state-gated ones need their state; the 44 estate copies answer only in the Abuja Estate location, now marked `answersIn`; New Dawn doors not reached by a long test jump. Wuse II shop copies and vehicle exits not yet included) | P0 | S | M0 |
| FND-14 | OSM attribution and ODbL notices | Credit in map and Help; notices in build | CLAUDE.md 7 | VERIFIED (`third-party-notices.test.ts`; Help panel) | P0 | S | M0 |
| FND-15 | Browser release | Web build served by `apps/server` | HO 2.3 | IMPLEMENTED — UNVERIFIED (deploy config exists; no deploy without approval) | P1 | J | M6 |
| FND-16 | iOS build | `apps/client/ios` project | TR B-F01 | PARTIAL (project only; never tested on a device) | P3 | S | M6 |
| FND-17 | Personal data and face-data review | Privacy contract for face measurements and SQLite data | CH §4; TR A-F03 | PLANNED | P0 | J | M0 |
| FND-18 | Monetisation (cosmetics, story expansions, membership) | Free to play, no pay-to-win | ST §12; TR B-F12 | PLANNED (Paystack song-upload gate exists, off without a key) | P3 | J | M6 |
| FND-19 | Main-folder integrity | All work lives in the main project folder, not side copies | OB Phase 8 | IMPLEMENTED — UNVERIFIED (22 Dec: dec18 work merged into the main folder, owner request; type-check pass, geo 39/39; build and in-game check pending; backups in `.local/backups/dec18-merge-2026-12-22/`) | P0 | S | M0 |

### FND, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| FND-01 | Guest flow, save writes | — | — | — | — | Save size on phone | Reload restores state | `tests/mobile/01-*`; S7 run 20 Dec | — |
| FND-02 | AccountScreen | `accounts.mjs` | — | — | FND-03/04 | Off in APK | MAC M0 | `tests/account-service.test.mjs` | Phone test; switch decision |
| FND-03 | `accountClient.ts`, guest conversion | `accountsPostgres.mjs`, 014 | — | — | Owner switch; `pg` dependency approval | — | I-01 tests | `tools/reconcile/auth-cutover.test.mjs` 12/12 (PGlite + PG 16, 22 Dec) | In-game test; switch |
| FND-04 | — | 013 migration, importer | — | — | Owner | — | Twice + restore, identities kept | `reconcile.test.mjs` 9/9 on PG 16.16 and PGlite (22 Dec) | Crusher's `transaction.test.mjs`; run on a copy of the real store |
| FND-05 | Saving indicator | Save projection | — | — | FND-06 | Write cost on S7 | MAC M1 reload | `new-dawn-start.spec.ts` | Landscape rerun; S7 |
| FND-06 | Render server state; pending states | `authoritativeGameClient`, save v2 | — | — | FND-03/04 | — | I-01 | `account-service.test.mjs` 2/2; `auth-cutover.test.mjs` stale-save tests (22 Dec) | Client conflict message; server-owned wallet, ownership, save v2 |
| FND-07 | Migration on load | Save v2 rules | — | — | FND-06 | — | Old save opens | `moved-city.test.ts` | Re-run; S7 |
| FND-08 | GuestAgeGate | Server age rule (open) | — | — | Owner age policy | — | Under 18 sees no adult content | `png/age-gate-*` | Server enforcement |
| FND-09 | Capacitor config, icons | — | Icons | — | — | APK size | Install, update with saves | `.local/evidence/final-2026-12-20` | Update with preserved saves |
| FND-10 | — | — | — | — | FND-11 | — | Gate blocks unresolved | gate output 19 Dec | Extend to non-vehicle assets |
| FND-11 | — | — | Replacement models if not cleared | — | Owner | — | Register complete | `docs/asset-register.md` | Sources |
| FND-12 | `tools/export/export-inventory.mjs` | — | All | All | — | — | SR M0 review check | `docs/assets/scene-inventory.md`; `inventory-2026-12-18.md` | Owner and place per file; triangles; record 19 files missing from the asset register |
| FND-13 | `tools/export/export-anchors.mjs` | Validation | — | — | — | — | I-03 tests | `anchors-v2.json` | Add missing groups; send to Crusher |
| FND-14 | Credit lines | — | — | — | — | — | Visible credit | test | — |
| FND-15 | Build | Server | — | — | Approval | — | — | Cloud Run history | Deploy needs approval |
| FND-16 | — | — | — | — | Apple account | — | — | — | Everything |
| FND-17 | Consent UI exists | Data rules | — | — | Owner, Crusher | — | Contract signed off | — | All |
| FND-18 | Store UI | Entitlements | Cosmetics | — | Release | — | No pay-to-win | — | All |
| FND-19 | Merged 22 Dec | — | Dev-only models stay local | — | — | — | One source of truth | merge notes in `CURRENT_DEVELOPMENT_STATUS.md` §4 | zz-* scratch files left in dec18 |

---

## 2. World and exploration (WLD)

### WLD, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| WLD-01 | Abuja Estate, now in Wuse II | Fictional estate, files kept, one city with Wuse II | HO 3.3; OD 19 Dec | VERIFIED (S7 walk in and out, 20–21 Dec; owner 21 Dec) | P0 | S | M0 |
| WLD-02 | Estate Link Road, both directions | Position, heading, height, movement, camera kept | HO 3.3; CLAUDE.md | VERIFIED (S7 20–21 Dec; `estate-link.test.ts`) | P0 | J | M3 |
| WLD-03 | Wuse II road network | 38 sections, 198 km, mapped-only roads dashed | FR Ph05 (C.1–C.3, approved 18 Dec) | VERIFIED (tests; owner approval) | P0 | J | M3 |
| WLD-04 | Wuse II buildings | OSM footprints with heights; core squares | FR Ph05; AB A2 | PARTIAL (window, e1, s1 drawn; 35 sections road-only; buildings for 14 squares in the main folder since 22 Dec merge) | P1 | S | M3 |
| WLD-05 | New Dawn Community | Fictional starter community outside Wuse II, road access | H01–H03; OD 19 Dec | PARTIAL (built; huts are the dev-only slum kit, so a release build shows bare ground; Room 7 ships) | P0 | S | M1 |
| WLD-06 | Abuja City Gate on the New Dawn road | Owner's Meshy model | FR Ph02 | VERIFIED (S7 walk-through 20 Dec) — coat of arms review open | P1 | S | M1 |
| WLD-07 | Core interiors | Mama Chidi's, Iya Bisi's (kitchen), No. 12, Room 7, 12 Estate-extension rooms | RM; FR Ph03; VT 12 | VERIFIED (mobile specs 04–06; `estate-buildings.spec.ts`; S7 Room 7, 22 Dec) | P0 | S | M1 |
| WLD-08 | Wuse II furnished interiors | 28–42 rooms, flats (2 bedrooms, parlour, kitchen, bathroom, doors), market hall, clinic layouts, club rooms | OD 21–22 Dec | IMPLEMENTED — UNVERIFIED (**main folder since 22 Dec merge**; desktop and phone checked there; not in main folder; not committed) | P1 | S | M4 |
| WLD-09 | Real named places at real OSM spots | Banks, hotels, Emab Plaza; real positions with credit | OD 14 and 22 Dec | IMPLEMENTED — UNVERIFIED (main folder since 22 Dec merge; `real-places.test.ts` pass); trademark review before release | P1 | S | M3 |
| WLD-10 | Day, night and weather | One game clock, rain and storm; lamps | TR A-F02; OD 19 Dec | VERIFIED (S7 day/night/rain frames 21 Dec; owner) — weather has no gameplay effect | P1 | S | M3 |
| WLD-11 | Roadside lights, trees, signals | Placed by rule, never called real | OD 19 Dec | VERIFIED (in accepted APK, 21 Dec) | P1 | S | M3 |
| WLD-12 | Road billboards | Game's own and owner's adverts | OD 22 Dec; AB §5 | IMPLEMENTED — UNVERIFIED (uncommitted; no test; S7 unmeasured) | P2 | S | M3 |
| WLD-13 | FCT tap-to-go, roads only | OSM roads and DEM ground for the whole FCT, labelled "roads only" | OD 22 Dec; AB A1 | IMPLEMENTED — UNVERIFIED (uncommitted; PC only; no test; 29 MB data) | P2 | S | M3 |
| WLD-14 | Whole of Abuja built (A2–A7) | Footpaths, facade-kit buildings, landmarks, district by district | OD 22 Dec (F07 waived); AB | PLANNED | P2 | J | M5 |
| WLD-15 | Bridges and flyovers | Ahmadu Bello Way pilot; 7 more sites | FR Ph05 C.4 | BLOCKED (Crusher's multi-level engine; preview dev-only) | P1 | J | M3 |
| WLD-16 | Nationwide map | 36 states and FCT, 18,133 places, search | HO 3.7 | VERIFIED as map only (`national-map.test.ts`) | P1 | S | M3 |
| WLD-17 | Other cities playable | Lagos, Kano, Port Harcourt, Kaduna | HO 3.6 | PLANNED | P3 | J | M5+ |
| WLD-18 | Landmarks | National Mosque, National Christian Centre, Aso Rock, Millennium Park, Jabi Lake, airport, railway | VT 02; AB §3 | PLANNED | P2 | S | M5 |
| WLD-19 | Adzope Crescent town | Owner's desert-town model at a real street | OD 19 Dec | BLOCKED (Synty pack; dev-only, off in release) | P3 | O | — |
| WLD-20 | Placeholder buildings replaced | 661 buildings without height (window and sections; not 76) are drawn by Facade kit 1 (Meshy, 22 Dec 2026) in `kit/KitBuildings.tsx`, heights estimated; homes get balconies and, where the yard is clear, solid compound walls with gates (seen in play 22 Dec); the furnished-site buildings stay striped for now; not yet seen on the S7 | FR R10; AB §7 | IN PROGRESS | P1 | S | M3 |
| WLD-21 | Wuse Market (Market El Naija) | Owner's market at the real Wuse Market site | OD 21 Dec | BLOCKED for release (Sketchfab export, local only in `models/dev-only`) | P2 | O | M3 |
| WLD-22 | Estate shops and clinics selling | Supermarket, markets, clinic, hospital through the wallet | FR Ph03 | VERIFIED (`estate-buildings.spec.ts`) | P1 | S | M1 |
| WLD-23 | Fictional university campus | Entrance, lecture room, library, canteen, noticeboard, stop | MD LS-16; SR M2; VT 03 (P2) | PROPOSED | P1 | S | M2 |
| WLD-24 | Walking routes on every street and footpath | So every map place has a route | AB §3 (OD 22 Dec) | PARTIAL (22 Dec, uncommitted: 48 OSM footpaths in streets/wuse-2.json; 21 join streets at shared OSM nodes and are routed, 27 drawn only; walk graph separate from drive graph; tests/geo/footpaths 4/4 and 13 related suites pass; desktop in-play walk of 540 m along OSM path 894917081. Open: no 3D path surface, map drawing not checked on screen, phone and S7 untested) | P1 | J | M3 |
| WLD-25 | Estate props (water tanks, generators, AC, plastic chairs) | Everyday dressing | FR Ph03; VT 05 | PLANNED | P2 | S | M3 |

### WLD, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| WLD-01 | Scene | Coordinates | Estate houses | — | — | Walk-in 18.5–23.6 FPS on S7 | Old saves; no loading | `.local/evidence/s7-21dec` | Estate-entry frame rate |
| WLD-02 | LinkWatcher (shared) | Transition rules | — | — | — | Spikes ~1 s | MAC M3 | S7 runs | Vehicle crossing on S7 |
| WLD-03 | Map and minimap | Network, navigation | — | — | — | — | Connectivity tests | `docs/abuja/wuse2-stage-c3.md` | Constitution Avenue join (done 19 Dec, test) |
| WLD-04 | Tiles, buildings | — | Facade kit | — | WLD-20 | Triangle budget | Graphics standard kept | `wuse2-*` tests | 35 sections |
| WLD-05 | Community scene | Spawn | Original or cleared huts (A1.6) | — | FND-11 | 52.9 FPS New Dawn (20 Dec) | Release build shows a complete street | `h03-new-dawn-community.spec.ts` | Huts; food stall; job point |
| WLD-06 | `LinkGate.tsx` | — | Gate (near and far) | — | Arms review | 48 FPS walking through | — | S7 20 Dec | Legal review |
| WLD-07 | Interiors | Service routes (DB-04) | Furniture | Sit, lie | — | — | Enter, buy, exit | mobile specs | Proper furniture models |
| WLD-08 | `roomLayout.ts`, `ModelRoom.tsx` | — | CC0 furniture, code fixtures | — | FND-19 | Not on S7 | Walkable, doors never trap | dec18 notes | S7 check |
| WLD-09 | Sites | — | Owner models | — | Trademark review | — | Real name at real OSM point | `real-places.test.ts` (2/2, 22 Dec) | Trademark check |
| WLD-10 | Sky, rain | Shared clock (multiplayer) | — | — | ONL-05 | Never change the light count | — | `sky.test.ts`; S7 21 Dec | Weather effects on play |
| WLD-11 | Roadside | — | Trees | — | — | Measured in APK | — | APK 20 Dec | — |
| WLD-12 | `RoadBillboards.tsx` | — | Billboard frames | — | — | Atlas size | No real brands | — | Test; S7 |
| WLD-13 | `fctTiles.ts` | Routes beyond loaded sections | — | — | — | Download size; S7 | "Roads only" label | `.local/evidence/fct-pin` | Join with built edges; tests |
| WLD-14 | Streaming | Downloads per area | Facade kits, landmarks | — | WLD-13; owner Meshy credits | S7 per stage | Per-stage gate | — | All stages |
| WLD-15 | Kit, preview | Level-aware ground, collision, navigation | Bridge kit | — | Crusher engine | 20k/6k/1.5k LOD | MAC M3 | `wuse2-stage-c4a2.md` | Engine; 7 sites |
| WLD-16 | Map | — | — | — | — | — | Never shows mapped-only as playable | test | — |
| WLD-17 | — | — | City data | — | WLD-14 | — | — | — | All |
| WLD-18 | — | — | Landmark models | — | Owner Meshy | 10k–30k | Shape only, no logos | — | All |
| WLD-19 | `AdzopeTown.tsx` | — | Replacement model | — | Licence | — | — | — | Replace or clear |
| WLD-20 | — | — | Facade kit 1 (~30 pieces) | — | Owner credits | 2k–10k | — | — | All |
| WLD-21 | Site | — | Cleared market model | — | Licence | 1.6M tris raw | — | dec18 | Clear or replace |
| WLD-22 | Service panels | DB-04 routes | Counters | — | — | — | Charge once | spec | Server prices |
| WLD-23 | Campus scene | Campus records | A2.1–A2.7 | A2.11 | Owner chooses site | Interior budget | MAC M2 | — | All |
| WLD-24 | Route display | Network | — | — | — | Network build ~123 ms | Every place reachable | — | All |
| WLD-25 | Props | — | Props (R6) | — | Owner | 100–1k | — | — | All |

---

## 3. Characters and customisation (CHR)

### CHR, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| CHR-01 | Male and female creation | Whole-model looks: about 16 adult male, 7 adult female, 6 child | HO 4.1; TR A-F03 | VERIFIED (`01-entry-layout.spec.ts`; in accepted APK) | P0 | S | M0 |
| CHR-02 | Creation in the §10.1 layout | Model left, options right, Randomise, Continue | FR §10.1 | IMPLEMENTED — UNVERIFIED (4 sizes checked; real phone open) | P0 | S | M1 |
| CHR-03 | Face shape from a photo | MediaPipe on device, consent, 6 measurements, photo not kept | RM; TR A-F03 | IMPLEMENTED — UNVERIFIED (Apache-2.0 accepted 18 Dec) | P1 | S | M1 |
| CHR-04 | Skin tone | Melanin swatches | HO 4.1; VT 06 (×8) | PARTIAL (5 swatches, some models only) | P1 | S | M1 |
| CHR-05 | Hairstyles and facial hair | Head and hair variants on the same rig | TR A-F03; VT 06; FR R3 | BLOCKED (owner to supply variants) | P1 | O | M1 |
| CHR-06 | Face presets, eyes, expressions | | VT 06 (P1) | PLANNED | P2 | S | M5 |
| CHR-07 | Religious and cultural looks | Christian and Muslim female variants (gele, hijab), agbada and fila | FR §2; TR A-F03 | VERIFIED for female variants (`verify-female-variants.spec.ts`); male variants via looks only | P1 | S | M1 |
| CHR-08 | Wardrobe, tops and bottoms, Clothes Shop | 36 garments, ₦3,000–₦14,500; fila, shades and chain toggles | FR §10.2; TR A-F05 | IMPLEMENTED — UNVERIFIED (layout audits pass; real phone open; Sprint 3 test expects a removed item) | P1 | S | M1 |
| CHR-09 | Traditional clothing for sale | Agbada, senator, kaftan, babban riga, iro and buba, wrappers, abaya | TR A-F05; VT 08 | PLANNED (only baked into looks) | P1 | O | M5 |
| CHR-10 | Accessories | Watches, jewellery, bags, caps, glasses | VT 08 | PARTIAL (3 toggles) | P2 | S | M5 |
| CHR-11 | Work uniforms and footwear | Security, medical, mechanic, chef, driver, student | TR A-F05; VT 08 | PLANNED | P1 | O | M2 |
| CHR-12 | Phone-weight playable characters | 10k–25k triangles, same rig | FR R2 | PARTIAL (low-end set exists; most full models over budget) | P0 | O | M6 |
| CHR-13 | Origins | Five cards: Hustler ₦15k, Graduate ₦25k, Family Provider ₦20k, Returning Citizen ₦60k, Connected Citizen ₦100k | ST §11; FR Ph02; OD 22 Dec "Spread" | IMPLEMENTED — UNVERIFIED (uncommitted; probe 2/2; server does not set the balance) | P0 | J | M1 |
| CHR-14 | Background and personal ambition | Ambition chosen at the start, with a preview of what it changes | MD LS-00 | PROPOSED | P1 | J | M1 |
| CHR-15 | Adult and child looks kept apart | Adult saves cannot switch to child looks | FR §5 | VERIFIED (test "an adult save cannot switch to a child look") | P0 | J | M0 |
| CHR-16 | Body presets | Body shape choice | VT 06 | PLANNED (2 body types only) | P2 | O | M5 |

### CHR, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| CHR-01 | Creation screen | Character manifest | Looks | Walk, run | — | Full models heavy | Choose and enter world | specs | — |
| CHR-02 | `CharacterCreationScreen.tsx` | Name rules | — | — | — | 4 sizes | MAC M1 | `test-results/ui-shots` | Real phone |
| CHR-03 | `FacePhotoStep.tsx` | Privacy contract (FND-17) | — | — | FND-17 | Model bundle 13 MB | Consent visible | notices | Contract |
| CHR-04 | Swatches | — | Skin-tone materials | — | — | — | — | — | All models; 8 tones |
| CHR-05 | Rows appear only when variants exist | — | Hair and head meshes | — | Owner | Budget | No empty rows | — | Supply |
| CHR-06 | Rows | — | Variants | Expressions | CHR-05 | — | — | — | All |
| CHR-07 | Looks | — | Looks | — | — | — | Respectful, non-stereotyped | spec | Male religious attire |
| CHR-08 | `WardrobeScreen.tsx` | Inventory capacity (C) | Garments | — | Crusher inventory | — | Server-authorised purchase (later) | audits | Phone check; capacity footer |
| CHR-09 | Shop rows | Prices | Garment models | — | Owner | 1024 px | — | — | Models |
| CHR-10 | Slot column | — | Accessory models | — | — | — | — | — | Models; icons |
| CHR-11 | — | — | Uniforms | — | Careers | — | — | — | All |
| CHR-12 | Model choice by profile | — | Lighter models | Same clips | Owner | 10k–25k | S7 frame rate | `character-optimisation-plan.md` | Amara, Zara, Ankara Elegance, children |
| CHR-13 | Origin cards | Credit once (I-02) | — | — | Crusher; conflict K1 | — | Each origin credits once | `.local/evidence/housing-2026-12-22/origin-*` | Server; S7; commit approval |
| CHR-14 | Ambition step | Store ambition | — | — | Owner approval | — | MAC M0 "opening twice" | — | All |
| CHR-15 | Manage character | Age category | — | — | — | — | test | `01-entry-layout` | Server enforcement |
| CHR-16 | — | — | Body variants | — | Owner | — | — | — | All |

---

## 4. Animation (ANM)

### ANM, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| ANM-01 | Walk and run | Clips on every character | TR A-F04 | VERIFIED | P0 | S | M0 |
| ANM-02 | Idle | Proper idle clip | FR R4 | PARTIAL (derived from the standing pose) | P1 | O | M1 |
| ANM-03 | Code-built poses | Sit, lie, wave, thumbs up, point | OD 21 Dec | PARTIAL (committed 1293626; S7 22 Dec: sit and lie pass; gestures not seen from outside in first person) | P0 | S | M1 |
| ANM-04 | Sleep until morning | Lie at night, clock to 06:30, rent falls due | FR Ph02; OD 21 Dec | IMPLEMENTED — UNVERIFIED (uncommitted; probe 2/2; no S7; no sleep clip) | P0 | S | M1 |
| ANM-05 | Everyday clips | Eat, drink, wash, dress, cook, carry, hand over, talk, phone | SR M1; VT 09; FR R4 | PLANNED (requested 18 Dec) | P0 | O | M1 |
| ANM-06 | Vehicle clips | Enter, exit, drive idle, passenger, ride motorbike | VT 09; TR A-F04 | PARTIAL (seated figures posed; no clips; bike hands off the bars) | P1 | O | M3 |
| ANM-07 | Education clips | Study, notes, type, demonstrate a repair, greet mentor, present | SR M2 | PROPOSED | P1 | O | M2 |
| ANM-08 | Career clips | Podium, patrol, sew, sing, stock shelves | VT 09, 13A–F | PLANNED | P2 | O | M5 |
| ANM-09 | Social and emotion clips | Greet, invite, celebrate, apologise, dance, emotions | SR M5; VT 09 | PLANNED | P2 | O | M5 |
| ANM-10 | Doors | Open and close | VT 09 | PARTIAL (building doors fixed open; flats' hinged doors in the main folder since 22 Dec merge; vehicle doors never faked) | P2 | S | M4 |

### ANM, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| ANM-01 | State machine | Movement speeds (C) | — | Walk, run | — | — | — | — | — |
| ANM-02 | — | — | — | Idle | Owner clips | Clip size | — | — | Clip |
| ANM-03 | `bodyPoses.ts` | — | — | Code poses | — | Measured 57 FPS resting | Pose seen in both camera modes | `.local/evidence/s7-22dec-emotes` | Gesture camera fix |
| ANM-04 | `interactions.ts`, `sky.passTo` | Private time vs shared clock (ONL-05) | — | Lie pose | I-05 | — | MAC M1 | `sleep-*.png` | S7; commit |
| ANM-05 | Hooks exist | Action durations (C) | — | 12 clips | Owner | — | MAC M1 | — | Clips |
| ANM-06 | `SeatedFigure.tsx` | — | — | Clips | — | — | No clipping | VR02 report | Clips |
| ANM-07 | — | — | — | 6 clips | EDU | — | Same anchors across outfits | — | All |
| ANM-08 | — | — | Props | Clips | Careers | — | — | — | All |
| ANM-09 | — | — | — | Clips | SOC | — | Family-safe | — | All |
| ANM-10 | Swing doors | — | Door models | Door clip | FND-19 | — | Never traps the player | — | S7 check |

---

## 5. Residents and NPC life (NPC)

### NPC, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| NPC-01 | Street residents | Named NPCs on waypoint loops; greet the player; yield to cars | FR §2 | VERIFIED (`street-npcs.test.ts`, playtest spec; APK) | P1 | J | M3 |
| NPC-02 | NPC diversity and light copies | About 20 models; names by ethnicity | VT 07; FR Ph07 | PARTIAL (23 light copies, many 14k–87k; dark pedestrians on S7) | P1 | S | M3 |
| NPC-03 | Counter staff | Mama Chidi and others behind counters | FR Ph03 | VERIFIED (15 Dec screenshot) | P1 | S | M1 |
| NPC-04 | Visible ride-hailing driver | Seated, facing forward, attached | HO 5.6 | VERIFIED (S7 20 Dec; owner 21 Dec) | P0 | S | M3 |
| NPC-05 | Daily schedules on the clock | Open, break, travel home; next-opening sign | MD LS-04; ST "Living Society"; SR M3 | PLANNED | P1 | C | M3 |
| NPC-06 | Personalities | Reliability, curiosity, sociability, kept apart from culture | MD LS-04 | PROPOSED | P2 | C | M3 |
| NPC-07 | Memory of player actions | Remembers outcomes; never awards the same job twice | MD LS-04; ST §14 | PLANNED (storyline "NPC memory") | P1 | C | M3 |
| NPC-08 | Relationships between NPCs | | OB | PROPOSED | P2 | C | M5 |
| NPC-09 | Reactions to player behaviour | Beyond greetings | OB | PROPOSED | P2 | J | M3 |
| NPC-10 | Simplified distant residents | Full near, simple far, off-screen updates | MD LS-05; SR M3 | PROPOSED | P1 | J | M3 |
| NPC-11 | Neighbours move in | 8 named neighbours, "Be friends?" | OD 22 Dec | IMPLEMENTED — UNVERIFIED (committed; `housing.test.ts`; huts dev-only) | P1 | J | M1 |
| NPC-12 | NPC jobs and purchasing | Living society economy | ST §16 | PLANNED | P2 | C | M5 |
| NPC-13 | Story NPCs at NPC budget | Mama Chidi, gateman, neighbours | FR R5 | PARTIAL (Mama Chidi 87k triangles) | P1 | O | M1 |
| NPC-14 | Role idles and service points | Queue, work, rest; alternative service point | SR M3 | PROPOSED | P1 | S | M3 |

### NPC, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| NPC-01 | `StreetNpcLayer.tsx` (frozen) | `streetNpcsCore.ts` | Looks | Walk | — | LOD exists | — | tests | Schedules |
| NPC-02 | — | — | Modular NPC looks | — | Owner | 1k–5k | — | `make-npc-character.mjs` | Budget; lighting |
| NPC-03 | `CounterStaff.tsx` | — | — | Talk | ANM-05 | — | — | screenshot | Talk clip |
| NPC-04 | `SeatedFigure` | DB-05C.3 | Driver look | Drive idle | — | — | MAC M3 | S7 run | Everyday-shirt look |
| NPC-05 | Signs, idles | Schedule engine | Signs | Role idles | — | Far simplified | MAC M3 | — | All |
| NPC-06 | — | Traits | — | — | Owner approval | — | — | — | All |
| NPC-07 | Dialogue shows memory | Memory store (I-09) | — | — | CAR-16 | — | Leave, return, remembered | — | All |
| NPC-08 | — | Graph | — | — | NPC-07 | — | — | — | All |
| NPC-09 | Reaction lines | Rules | — | Reactions | ANM-09 | — | — | — | All |
| NPC-10 | LOD | Simulation tiers | — | — | NPC-05 | Main mobile lever | Frame trace | — | All |
| NPC-11 | `HousingNotices.tsx` | Neighbour records | Huts (A1.6) | Wave | WLD-05 | — | Saved and survives reload | `housing.test.ts` | Server; huts |
| NPC-12 | — | Economy sim | — | Work, shop | ECO | — | — | — | All |
| NPC-13 | — | — | Light versions | — | Owner | 1k–5k | — | — | Models |
| NPC-14 | — | — | — | Idles | ANM | — | — | — | All |

---

## 6. Human needs (NED)

No player needs exist in code today. Food and medicine are sold and eaten, but they change no stat. Romance has its own
`stamina` and `confidence` (`romanceCore.ts`); these must be reconciled with energy and motivation, not duplicated.

### NED, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| NED-01 | Hunger | Falls over time; meals restore | VT 17 (HUD P0); MD LS-01 | PARTIAL (client side, `shared/needs.ts`, the server's numbers: −6 an hour on the real clock, catch-up capped at 8 h, floor 25; eating from the Bag or at a table restores it; saved with the game; not yet read from `/api/game` (I-05); 22 Dec 2026: `tests/geo/needs.test.ts` 4/4 (matches the server rules); `.local/evidence/housing-2026-12-22/needs.spec.ts` passed in landscape, portrait and desktop; S7 not checked) | P1 | C | M1 |
| NED-02 | Energy | Rest and sleep restore | VT 17 (HUD P0); MD | PARTIAL (client side: −4 an hour, sleeping at home gives +12 an hour slept, as the server; sitting does not restore it; 22 Dec 2026: `tests/geo/needs.test.ts` 4/4 (matches the server rules); `.local/evidence/housing-2026-12-22/needs.spec.ts` passed in landscape, portrait and desktop; S7 not checked) | P1 | C | M1 |
| NED-03 | Health | Medicine and clinics take effect | VT 17 (HUD P0); FR Ph03 ("medicine does nothing") | PLANNED | P1 | C | M1 |
| NED-04 | Hygiene | Washing point, private transition | MD LS-01; SR M1 | PROPOSED | P1 | J | M1 |
| NED-05 | Comfort | Better furniture and homes help | MD LS-01 | PROPOSED | P2 | J | M4 |
| NED-06 | Social connection | Friends and public spaces restore | MD LS-01 | PROPOSED | P2 | C | M5 |
| NED-07 | Stress | Noise, debt, deadlines raise it | MD LS-01 | PROPOSED | P2 | C | M1 |
| NED-08 | Motivation | Progress and rest raise it | MD LS-01 | PROPOSED | P2 | C | M1 |
| NED-09 | Happiness | Derived overall mood (owner's list) | OB | PROPOSED | P2 | C | M1 |
| NED-10 | Needs cues on the HUD | Only the most useful hints | MD LS-01; SR M1 | PARTIAL (HUD cue only when hunger < 40 or energy < 35, icon and words, not colour alone; no needs tab yet; 22 Dec 2026: `tests/geo/needs.test.ts` 4/4 (matches the server rules); `.local/evidence/housing-2026-12-22/needs.spec.ts` passed in landscape, portrait and desktop; S7 not checked) | P1 | S | M1 |
| NED-11 | Personal planner | Queue, cancel and remind; private time skip | MD LS-01 | PROPOSED | P2 | J | M1 |
| NED-12 | No unattended offline penalties | In the pilot | MD LS-01 | PROPOSED | P1 | C | M1 |

### NED, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| NED-01 | Cue | Decay (I-05) | Food stall, cooker | Eat | ECO-05 | Text only | Always an affordable meal | — | All |
| NED-02 | Cue | Decay | Bed | Sleep | ANM-04 | — | — | — | Stat |
| NED-03 | Cue | Effects | Clinic | — | — | — | Medicine works once | — | All |
| NED-04 | Fade transition | Decay | Washing point (A1.3) | Wash | Owner approval | — | Never shown bathing | — | All |
| NED-05 | — | Rule | Furniture | — | HSG | — | — | — | All |
| NED-06 | — | Rule | — | — | SOC | — | — | — | All |
| NED-07 | — | Rule | — | — | — | — | Not frustrating | — | All |
| NED-08 | — | Rule | — | — | — | — | — | — | All |
| NED-09 | — | Derived | — | — | NED-01–08 | — | — | — | All |
| NED-10 | Needs tab and HUD cue | — | Icons | — | NED-01–03 | Readable outdoors | Non-colour cue | — | All |
| NED-11 | Planner app | Queue | — | — | ONL-05 | — | Cancel before commit | — | All |
| NED-12 | — | Offline rule | — | — | — | — | — | — | All |

---

## 7. Economy and finance (ECO)

All money is fictional in-game naira. Today the wallet lives in the browser (`gameplay/demoEconomy.ts`; the file name is
internal and never shown to players). Crusher's ledger exists only as a snapshot.

### ECO, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| ECO-01 | Wallet and transaction history | Balance, history naming each source | HO 4.4 | VERIFIED (mobile specs; S7 taxi 20 Dec) | P0 | J | M1 |
| ECO-02 | Charge once, refund once | Keyed `chargeOnce` and `refundOnce` | HO 4.4; CLAUDE.md | VERIFIED (S7: fare taken once, 25,000 → 24,400) | P0 | J | M1 |
| ECO-03 | Receipts | Ride, order and outfit receipts | HO 4.4 | VERIFIED (taxi receipt on S7) | P0 | J | M1 |
| ECO-04 | Person-to-person transfer | `sendMoney` | HO 4.4 | IMPLEMENTED — UNVERIFIED | P2 | J | M5 |
| ECO-05 | Shops, restaurant, clinic purchases | Mama Chidi's, Iya Bisi's, Estate and Wuse II counters | RM; FR Ph03 | VERIFIED (specs 04, 05; estate-buildings spec) | P0 | J | M1 |
| ECO-06 | Salaries and server payouts | Recurring pay and a server-issued salary | FR §5; CH App B | PARTIAL (22 Dec: server pays the ₦3,500 parcel wage once per attempt, with a receipt; tests pass on PostgreSQL 16; recurring salary not built, awaits C1; not switched) | P0 | C | M1 |
| ECO-07 | Banking and savings | Accounts, savings, loans | OB; VT 17 | PARTIAL (ATM balance and mini statement only) | P2 | J | M5 |
| ECO-08 | Server ledger | `wallet_transactions`, idempotency, integer naira | DB-04 | IMPLEMENTED — UNVERIFIED (22 Dec: one wallet writer `apps/server/game/wallet.mjs` on the DB lane ledger, request keys, wallet revision; `game-authority.test.mjs` 13/13 on PostgreSQL 16; not switched) | P0 | C | M1 |
| ECO-09 | Household budget view | Rent, food, transport, airtime, tuition, electricity, repairs | MD LS-06 | PROPOSED | P1 | J | M4 |
| ECO-10 | Net worth and wealth levels | Assets, liabilities, five wealth levels | ST §12 | PLANNED | P2 | J | M5 |
| ECO-11 | Starting-funds fairness test | Rent, deposit, two meals, travel, contingency | MD LS-06 | PARTIAL (`tests/geo/starting-funds.test.ts`, 22 Dec 2026, 3/3: a first week costs ₦14,760 by its stated assumptions (one week's Room 7 rent, no deposit in the game, two ₦350 noodle meals a day, four 3 km taxi rides, +20%); every origin covers it, the Hustler with only ₦240 to spare. The meal rule, trips and contingency await the owner) | P0 | O | M1 |
| ECO-12 | Cash tip (replaces spraying) | Hand-over tip, ₦1,000 | FR §5 (OD 16 Dec) | VERIFIED (`story-text.test.ts`) | P2 | J | M3 |
| ECO-13 | Capped offline economy | Offline income capped | ST §14 | PLANNED | P3 | C | M5 |
| ECO-14 | Transaction interface states | Affordable, insufficient, changed quote, pending, completed | SR M4 | PROPOSED | P1 | S | M4 |

### ECO, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| ECO-01 | Wallet app | Ledger (ECO-08) | — | — | — | — | Matches receipts | specs | Server |
| ECO-02 | — | Idempotency | — | — | — | — | One charge after retry | S7 run 20 Dec | Server version |
| ECO-03 | Receipt cards | Receipts table | — | — | — | — | — | S7 | Receipt screen design |
| ECO-04 | Send screen | Transfer | — | Hand over | ONL | — | — | — | Test |
| ECO-05 | Panels | DB-04 routes | Counters, products | Pay, carry | — | — | — | specs | Item icons; server |
| ECO-06 | Wallet line | Payout | — | — | Crusher (C1) | — | Credited once | `game-authority.test.mjs` (wage once; two processes race; 22 Dec) | Recurring salary; client wiring; switch |
| ECO-07 | Bank app | Accounts | Bank interior (dec18) | — | ECO-08 | — | — | — | All |
| ECO-08 | — | Ledger | — | — | FND-04 | — | I-06 | `game-authority.test.mjs` 13/13 PG 16 (22 Dec); `docs/GAME_AUTHORITY_M1.md` | Client wiring; switch; shop basket and dine-in |
| ECO-09 | Budget screen | Obligations | — | — | HSG, EDU | — | Early warning | — | All |
| ECO-10 | Dashboard | Calculations | — | — | ECO-08 | — | Never fake data | — | All |
| ECO-11 | — | Prices | — | — | Owner prices | — | MAC M4 fairness test | — | Calculation |
| ECO-12 | HUD button | — | — | Hand over | — | — | — | test | Clip |
| ECO-13 | — | Rule | — | — | ECO-08 | — | — | — | All |
| ECO-14 | Shared components | Quote API | — | — | ECO-08 | — | MAC M4 | — | All |

---

## 8. Housing and property (HSG)

### HSG, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| HSG-01 | Starter room rented by every new player | Room 7, New Dawn; ₦3,000 a game week; built in code | OD 19 and 22 Dec; PR P1 | IMPLEMENTED — UNVERIFIED (committed; tests; S7 entered Room 7 22 Dec; full first-day S7 run open) | P0 | J | M1 |
| HSG-02 | Wake up at home | New game wakes on the Room 7 mattress | FR Ph02 | IMPLEMENTED — UNVERIFIED (uncommitted; `new-dawn-start.spec.ts` 3/3 at 08:49; landscape rerun pending) | P0 | S | M1 |
| HSG-03 | Rent or buy, several homes, missed rent | No. 12 ₦12,000/week or ₦750,000; slum buy ₦250,000; 3 game days' grace, then moved out | OD 22 Dec | IMPLEMENTED — UNVERIFIED (committed; `housing.test.ts`) | P1 | J | M4 |
| HSG-04 | Estate app: 16 listings on real unnamed plots | Buy, enter when owned; ₦300k–₦1M | OD 21–22 Dec | IMPLEMENTED — UNVERIFIED (main folder since 22 Dec merge) | P1 | S | M4 |
| HSG-05 | Furnished flats | 2 bedrooms, parlour, kitchen, bathroom, doors | OD 22 Dec | IMPLEMENTED — UNVERIFIED (main folder since 22 Dec merge; desktop only) | P1 | S | M4 |
| HSG-06 | Property records on the server | ID, OSM way, category, door, interior, status | PR P2 | PLANNED | P1 | C | M4 |
| HSG-07 | Furniture placement | Preview, rotate, invalid, undo, cancel | VT 17; SR M4; MD LS-07 | PLANNED | P2 | J | M4 |
| HSG-08 | Renovation, extensions, construction | Fictional plots only | MD LS-07; SR M5 | PROPOSED | P3 | J | M5 |
| HSG-09 | Household expenses beyond rent | Electricity, water, repairs | MD LS-06; TR B-F09 | PLANNED | P2 | C | M4 |
| HSG-10 | Shared compound, compare before paying | Housing step 2 | PR; MD LS-06 | PLANNED | P2 | J | M4 |
| HSG-11 | Move to a Wuse II home | Move possessions; keep vehicle access | MD LS-07; GP | PLANNED | P1 | J | M4 |
| HSG-12 | Luxury properties | Housing step 5 | PR; OB | PLANNED (penthouse listing in the Estate app) | P2 | J | M4 |
| HSG-13 | Property management | Letting to others, landlord play | OB | PROPOSED | P3 | C | M5 |
| HSG-14 | Missed-rent recovery option | Early warning and a way to recover | MD LS-06 | PROPOSED (conflicts with the 22 Dec eviction rule: see K11 in the reconciliation) | P1 | O | M4 |

### HSG, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| HSG-01 | `SlumRoom.tsx`, Homes app | I-12 | Room in code | Sit, lie | — | 57 FPS resting (S7) | MAC M1 | `.local/evidence/s7-22dec-emotes` | Server records |
| HSG-02 | `App.tsx` `WAKE_POINT` | I-04 | — | Lie | — | — | Reload at home | spec | S7; commit |
| HSG-03 | Homes app, notices | Rent cycle | No. 12 | — | Owner prices | — | MAC M4 | `housing.test.ts` | Server |
| HSG-04 | `EstateApp.tsx` | Records | Owner models | — | FND-19 | — | Visit only when usable | `property.test.ts` 6/6 | S7; cap ₦1M |
| HSG-05 | `roomLayout.ts` | — | CC0 and code fixtures | — | FND-19 | — | No trapping doors | `site-interiors.test.ts` | S7 |
| HSG-06 | — | Tables | — | — | FND-06 | — | — | — | All |
| HSG-07 | Placement UI (A4.4) | Validation | Placeable furniture (A4.3) | Use clips | HSG-06 | — | MAC M4 | — | All |
| HSG-08 | Preview | Quotes | Fences, extensions | — | Owner approval | — | No public terrain edits | — | All |
| HSG-09 | Budget view | Bills | — | — | ECO-09 | — | — | — | All |
| HSG-10 | Compare screen | — | Compound model | — | Owner | — | — | — | All |
| HSG-11 | Move flow | Records | — | — | HSG-06 | — | One home after restart | — | All |
| HSG-12 | Listings | — | Models | — | — | — | — | — | All |
| HSG-13 | — | Leases | — | — | HSG-06 | — | — | — | All |
| HSG-14 | Notice | Rule | — | — | Owner decision | — | — | — | Decide |

---

## 9. Education (EDU)

There is **no education code**. "Graduate" exists only as an origin label (CHR-13). University was in the historical
plans as P2 assets (Tracker: university, lecture room, student accommodation, student outfits). The systems are new in
the 22 Dec master design. **University is optional.** Every route without a degree must lead to success.

### EDU, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| EDU-01 | Equal opening choice | "Attend university", "I left university", work or apprenticeship side by side; preview; skip | MD LS-16; SR M2 | PROPOSED | P1 | J | M2 |
| EDU-02 | Campus pilot | Fictional entrance, lecture room, library corner, canteen, noticeboard, stop | MD; SR M2; VT 03 (University P2) | PROPOSED (assets were PLANNED P2) | P1 | S | M2 |
| EDU-03 | Admission and course selection | Fees and aid reviewed | MD LS-16; OB | PROPOSED | P1 | C | M2 |
| EDU-04 | Registration, timetable, attendance | Feedback for missing prerequisites and interrupted registration | SR M2 | PROPOSED | P1 | J | M2 |
| EDU-05 | Assignments, practicals, exams, results | Academic performance | SR M2; OB | PROPOSED | P1 | J | M2 |
| EDU-06 | Graduation and qualification | Only confirmed completion unlocks it | MD LS-16 | PROPOSED | P2 | C | M2 |
| EDU-07 | Internships and industrial training | | MD; OB | PROPOSED | P2 | J | M5 |
| EDU-08 | Student accommodation (hostel) | | VT 03 (P1); MD | PLANNED (asset) | P2 | S | M5 |
| EDU-09 | Campus life | Clubs, student relationships, elections | MD; OB | PROPOSED | P3 | J | M5 |
| EDU-10 | Part-time work while studying | Shifts fit the timetable | MD; OB | PROPOSED | P1 | J | M2 |
| EDU-11 | Leave, defer, switch, withdraw | Keep home and contacts | MD LS-19 | PROPOSED | P1 | C | M2 |
| EDU-12 | Return to study | Credit and fee preview | MD LS-19; SR M2 | PROPOSED | P1 | J | M2 |
| EDU-13 | Apprenticeship and vocational route | Mechanic, tailor, technician; mentor, supervised orders, portfolio | MD LS-18; ST (Regal Ankara Grace apprentice) | PROPOSED (tailoring path PLANNED in the Storyline) | P1 | J | M2 |
| EDU-14 | Former-student start | Prior subject, optional private reason, retained credits, day-one mentor | MD LS-17 | PROPOSED | P1 | J | M2 |
| EDU-15 | One assignment, two presentations | Practical for credit versus commission for a reference | SR M2; MD | PROPOSED | P2 | J | M2 |
| EDU-16 | Fictional service placements | Later option after graduation | MD | PROPOSED | P3 | J | M5 |

### EDU, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| EDU-01 | Opening screen (A2.12) | Path state | — | — | Conflict K12 with origins | Small screen | MAC M2 | — | All |
| EDU-02 | Scene | — | A2.1–A2.7 | — | Owner: campus site | Interior budget | — | — | All |
| EDU-03 | Course cards | Course records (I-08) | — | — | Owner: fees, length | — | — | — | All |
| EDU-04 | Timetable | Attendance | Noticeboard | Study | NED-11 | — | Resume at the correct step | — | All |
| EDU-05 | Results view | Grades | Lecture room | Notes, type | — | — | — | — | All |
| EDU-06 | Certificate | Completion | — | Present | EDU-05 | — | Confirmed only | — | All |
| EDU-07 | Placement screen | Contracts | Offices | — | CAR | — | — | — | All |
| EDU-08 | — | Housing | Hostel | — | HSG | — | — | — | All |
| EDU-09 | — | — | — | — | SOC | — | — | — | All |
| EDU-10 | Jobs filter | Schedule | — | — | CAR | — | — | — | All |
| EDU-11 | Change-path screen | State | — | — | — | — | Neutral language | — | All |
| EDU-12 | Quote | Credits | — | — | EDU-11 | — | — | — | All |
| EDU-13 | Workshop screens | Contracts | A2.8–A2.9 | Repair, sew | — | — | — | — | All |
| EDU-14 | Start flow | Credits | — | Greet mentor | — | — | — | — | All |
| EDU-15 | Both flows | Rewards | — | — | EDU-05, 13 | — | — | — | All |
| EDU-16 | — | — | — | — | Owner | — | — | — | All |

---

## 10. Careers, missions and story (CAR)

### CAR, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| CAR-01 | Five career pillars | Celebrity, politician, mogul, underworld (redemption), security; titles by clout | ST p3 | VERIFIED (tests; APK) | P1 | J | M5 |
| CAR-02 | Hustler chapter 1 | Mama Chidi's parcel run, first salary, first ride; phone "next step" | FR §1; ST §17 | PARTIAL (job works, and New Dawn's parcel desk takes the parcel; Mama Chidi offers the job in a conversation and a chapter card marks the first wage (22 Dec 2026: `.local/evidence/housing-2026-12-22/dialogue.spec.ts` passed in landscape, portrait and desktop; S7 not checked); first salary and first ride not built as story steps; no Mama Chidi figure at the counter) | P0 | J | M1 |
| CAR-03 | Faction missions | 8 multi-step missions | ST p3 | VERIFIED (`government-missions.test.ts`, `mission-objectives.test.ts`, mobile spec 10) | P1 | J | M5 |
| CAR-04 | Custom crew missions | Recruit crew; delivery, escort, rescue, rally | CH | IMPLEMENTED — UNVERIFIED | P2 | J | M5 |
| CAR-05 | Presidency | Rally, contest at 50% approval or 180 clout, cabinet, tax, treasury | Prior code (MVP); OB | PARTIAL (one button; no election) | P2 | J | M5 |
| CAR-06 | Elections and political progression | Volunteer → statesperson; approval, debates, policies, interviews, election | ST "Road to Power"; VT 13A; OB | PLANNED (the presidency itself is PROPOSED: see the reconciliation) | P2 | J | M5 |
| CAR-07 | Presidential convoy and motorcade | Escort mission; convoys in traffic | ST; CH | VERIFIED (`motorcade.test.ts`, `convoy-route.test.ts`, mvp03 specs) | P1 | J | M3 |
| CAR-08 | Security career | Protector, Investigator, Commander paths | ST; VT 13D | PARTIAL (pillar and mission only) | P2 | J | M5 |
| CAR-09 | Government roles | Cabinet appointments; Capital Integrity Taskforce | ST; CH | PARTIAL | P2 | J | M5 |
| CAR-10 | Underworld as drama and redemption | Crime never pays; threats; redemption chapters | FR §5 (OD 16 Dec); VT 13E | PARTIAL (threat scenes; redemption chapters open) | P2 | J | M5 |
| CAR-11 | Musician and NaijaBeats | Studio, promote, royalties, events | ST; VT 13C | PARTIAL | P2 | J | M5 |
| CAR-12 | Business mogul paths | Hustler, Property King, Industrialist, Tech Founder | ST | PARTIAL (missions only) | P2 | J | M5 |
| CAR-13 | Fashion, "Threads of Success" | Regal Ankara Grace, tailoring to manufacturing | ST; VT 13F | PLANNED | P2 | J | M5 |
| CAR-14 | Female storylines | Built with Grace; Beyond the Glass Ceiling; The Spotlight; The Celebration Empire | ST p9–10; VT 13G–I | PLANNED | P2 | J | M5 |
| CAR-15 | Professional and trade careers | Medicine, tech, transport, agriculture, law, teaching, real estate, hospitality, media; mechanic, tailor | ST p10–11; VT 14; MD LS-05 | PLANNED | P2 | J | M5 |
| CAR-16 | Story engine | Dialogue panel, chapter cards, decisions, objective HUD, success and failure | FR Ph03; TR B-F07; ST §15 | PARTIAL (first pass, client only: `ui/DialoguePanel.tsx` with speaker, lines and replies, Mama Chidi's conversation read from the saved job state, one chapter card; no story engine, decisions store or server story state (I-07); 22 Dec 2026: `.local/evidence/housing-2026-12-22/dialogue.spec.ts` passed in landscape, portrait and desktop; S7 not checked) | P0 | J | M1 |
| CAR-17 | Job applications, interviews, performance, promotions, qualifications | | VT 17 (P1); OB | PLANNED | P1 | J | M5 |
| CAR-18 | First shift and first craft | One delivery shift and one apprenticeship first | MD LS-05 | PARTIAL (delivery exists) | P0 | J | M1 |
| CAR-19 | Career switching and crossover | | ST §16 | PLANNED | P2 | C | M5 |
| CAR-20 | Faction missions as chapters | | FR §7 | PLANNED | P2 | J | M5 |
| CAR-21 | Events | Event cards; community events later | HO 4.3 | PARTIAL (static cards) | P2 | J | M5 |
| CAR-22 | Armory and firearm licence | Adult-only; four weapons; no robbery pays | Prior code | IMPLEMENTED — UNVERIFIED (`armory-romance.test.ts`; weapons have no models) | P3 | J | M5 |
| CAR-23 | Missed appointment reschedule | Another opening, or reschedule | MD LS-03 | PROPOSED | P1 | C | M1 |
| CAR-24 | Real-place text clean-up | Skyview Lounge; mission targets on real streets | FR §5 | PLANNED (owner decision open) | P1 | O | M3 |

### CAR, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| CAR-01 | Citizen ID | Progression | — | — | — | — | — | tests | Server |
| CAR-02 | Next-step card | Story state (I-07) | Job point in New Dawn (A1.7) | Carry box | CAR-16 | — | MAC M1 | `phone-next-step.test.ts` | New Dawn drop-off; dialogue |
| CAR-03 | Jobs app | Mission attempts | — | — | — | — | — | tests | Chapter format |
| CAR-04 | Crew UI | Rewards | — | — | — | — | — | — | Test |
| CAR-05 | Aso Rock app | Rules | Government offices | Podium | CAR-06 | — | — | spec 10 | Election design |
| CAR-06 | Campaign and approval UI | Election simulation | Rally ground, podium | Speech | Owner approval of scope | — | — | — | All |
| CAR-07 | Convoy | Traffic cap | Cleared convoy cars | — | FND-11 | — | — | tests | Release fleet |
| CAR-08 | Dashboard | Contracts | Guard post | Patrol | — | — | — | — | All |
| CAR-09 | — | — | — | — | — | — | Fictional agencies only | — | — |
| CAR-10 | Scenes | — | — | Threat clips | — | — | Family version excludes it | threat screenshots | In-world prompt; redemption |
| CAR-11 | NaijaBeats | Royalties | Studio | Sing | — | — | — | `naija-beats.test.ts` | Concerts |
| CAR-12 | Dashboards | BIZ | — | — | BIZ | — | — | — | All |
| CAR-13 | — | — | A5.3 | Sew, measure | EDU-13 | — | — | — | All |
| CAR-14 | — | — | Packages | — | — | — | — | — | All |
| CAR-15 | — | — | VT 14 packages | — | — | — | — | — | All |
| CAR-16 | `DialoguePanel` | Decision engine | Portraits | Talk | Crusher story state | Touch, safe area | MAC M1 | — | All |
| CAR-17 | Screens | Career service | — | — | — | — | — | — | All |
| CAR-18 | — | — | Workshop | — | EDU-13 | — | — | — | Apprenticeship |
| CAR-19 | — | Rules | — | — | — | — | — | — | All |
| CAR-20 | Chapter cards | Story | — | — | CAR-16 | — | — | — | All |
| CAR-21 | Events app | Events | Venues | — | SOC-10 | — | — | — | Live events |
| CAR-22 | — | — | Weapon models | — | Age gate | — | — | test | Models |
| CAR-23 | Notice | Rule | — | — | — | — | — | — | All |
| CAR-24 | Text | — | — | — | Owner | — | No real business at a false spot | — | Decide |

---

## 11. Social life and relationships (SOC)

### SOC, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| SOC-01 | Neighbour friend prompt | NPC neighbours ask "Be friends?" | OD 22 Dec | IMPLEMENTED — UNVERIFIED (uncommitted `housing.ts`, `HousingNotices.tsx`) | P1 | S | M1 |
| SOC-02 | Friendships with trust and history | Friendship level, trust, shared history, falling out and making up | MD LS-09; OB | PROPOSED | P1 | J | M5 |
| SOC-03 | Romance with adult companions | Dating, gifts, relationship level; adult-only | Prior code; ST | IMPLEMENTED — UNVERIFIED (`romance.ts`, `romanceCore.ts`; `armory-romance.test.ts`) | P2 | J | M5 |
| SOC-04 | Marriage and Owambe | Proposal, wedding party | Prior code; ST | IMPLEMENTED — UNVERIFIED (`romanceCore.ts`, `GistApp.tsx`) | P2 | J | M5 |
| SOC-05 | Family Dynasty and children | Children, household, heirs | Prior code; ST | PARTIAL (`romanceCore.ts`, `LifeStyleApp.tsx`; no child models in the world) | P2 | J | M5 |
| SOC-06 | Caregiving and family duties | Look after children and elders; household tasks | MD LS-11; OB | PROPOSED | P2 | J | M5 |
| SOC-07 | Reputation (social) | Neighbourhood standing apart from clout | MD LS-09 | PROPOSED | P2 | C | M5 |
| SOC-08 | Reconciliation | Apologise, repair a relationship | MD LS-09 | PROPOSED | P3 | J | M5 |
| SOC-09 | Invitations and guests | Invite friends home; guest permissions | MD LS-11; Crusher M5 | PROPOSED | P2 | J | M5 |
| SOC-10 | Community events | Street parties, church and mosque events, football | MD LS-10; HO 4.3 | PLANNED (Events app shows static cards) | P2 | J | M5 |
| SOC-11 | Messages and chat | Phone Messages app; ChatBox | HO; FR | PARTIAL (static Messages; `ChatBox.tsx` with no network) | P1 | J | M6 |
| SOC-12 | Accept, decline, report, block | Safety actions on every social request | MD LS-09; Crusher M5 | PLANNED (none in code) | P0 (online) | J | M6 |
| SOC-13 | NaijaGist feed | In-game social feed and news | Prior code | IMPLEMENTED — UNVERIFIED (`GistApp.tsx`) | P2 | S | M5 |
| SOC-14 | Family-safe social rules | Under-18 accounts see no romance or adult content | FR §5 (OD 16 Dec) | PARTIAL (age gate hides content on the client; no server rule) | P0 | J | M5 |
| SOC-15 | Ceremonies | Naming ceremony, birthdays, funerals | MD LS-10; ST | PROPOSED | P3 | J | M5 |

### SOC, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| SOC-01 | Notice card | Relationship record (I-13) | Neighbour NPCs | Wave | HSG | — | Prompt shows once; answer saved | uncommitted | Test; S7 |
| SOC-02 | Relationship panel | Social history (I-13) | — | Greet, hug | NPC memory (NPC) | — | MAC M5 | — | All |
| SOC-03 | LifeStyle app | Server copy | Companion models | Talk, dance | Age gate | — | Adult-only | test | Server; world presence |
| SOC-04 | Wedding flow | Events | Owambe venue | Dance | SOC-03 | — | — | — | Venue; test |
| SOC-05 | Household UI | Household record | Child models (A5.x) | Child idles | FND-08 | — | — | — | Models; world |
| SOC-06 | Duty cards | Schedules | — | Care actions | NED, SOC-05 | — | — | — | All |
| SOC-07 | Badge | Score | — | — | SOC-02 | — | — | — | All |
| SOC-08 | Dialogue | Rule | — | Apologise | CAR-16 | — | — | — | All |
| SOC-09 | Invite UI | Permissions | Home interiors | Sit together | HSG, ONL | — | MAC M5 | — | All |
| SOC-10 | Events app | Event service (I-16) | Venues | Crowd idles | ONL-03 | Crowd cost | — | Events app | Live events |
| SOC-11 | Messages, ChatBox | Chat service | — | — | ONL-01 | Keyboard on phone | — | — | Network |
| SOC-12 | Buttons on every request | Moderation | — | — | ONL-01 | — | MAC M6 | — | All |
| SOC-13 | Feed | Feed service | — | — | — | — | — | — | Server feed |
| SOC-14 | Hide rules | Server age rule | — | — | FND-08 | — | Under 18 sees none | age-gate screenshots | Server |
| SOC-15 | Cards | Events | Venues | — | SOC-10 | — | — | — | All |

---

## 12. Business and enterprise (BIZ)

### BIZ, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| BIZ-01 | Start a business | Register, premises, capital | MD LS-07; ST; OB | PROPOSED (missions mention businesses; no business system) | P2 | J | M5 |
| BIZ-02 | Stock and supply | Buy stock, store it, sell it | MD LS-07; Crusher M5 | PROPOSED | P2 | C | M5 |
| BIZ-03 | Hiring staff | Hire NPCs; wages; performance | MD LS-07 | PROPOSED | P2 | J | M5 |
| BIZ-04 | Orders and settlement | Reserve stock and capacity, settle once, receipt | Crusher M5 | PROPOSED | P2 | C | M5 |
| BIZ-05 | Tailor's shop first | First enterprise is a tailor | Crusher M5; SR M5 | PROPOSED | P2 | J | M5 |
| BIZ-06 | Expansion and branches | More premises, larger shops | MD LS-07 | PROPOSED | P3 | J | M5 |
| BIZ-07 | Competition | NPC rival businesses; prices | MD LS-07 | PROPOSED | P3 | C | M5 |
| BIZ-08 | Business dashboard | Sales, stock, staff, profit | MD LS-07; SR M5 | PROPOSED | P2 | S | M5 |

### BIZ, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| BIZ-01 | Registration flow | Business record (I-14) | Shop shells | — | ECO, HSG | — | MAC M5 | — | All |
| BIZ-02 | Stock UI | Inventory | Shelves, goods | Carry box | BIZ-01 | — | — | — | All |
| BIZ-03 | Staff screen | Payroll | Staff NPCs | Work idles | NPC | — | — | — | All |
| BIZ-04 | Order card, receipt | One settlement | — | — | FND-06 | — | No double settle | — | All |
| BIZ-05 | Tailor screens | Orders | Tailor's shop kit (A5.3) | Sew, measure | EDU-13 | — | MAC M5 | — | All |
| BIZ-06 | Map pins | Premises | — | — | BIZ-01 | — | — | — | All |
| BIZ-07 | Price board | Market simulation | — | — | BIZ-02 | — | — | — | All |
| BIZ-08 | Dashboard | Reports | — | — | BIZ-01 | Readable at 360 px | — | — | All |

---

## 13. Transport and vehicles (TRN)

### TRN, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| TRN-01 | Driving with wheel and pedals | Touch steering wheel and pedals | FR Ph04 | VERIFIED (S7 APK 20–21 Dec; owner acceptance) | P0 | S | M3 |
| TRN-02 | City vehicle rigs (VR01/VR02) | 15 rigged city vehicles: doors, wheels, seats | FR VR01/02 | VERIFIED (owner accepted all 15 rigs, 18 Dec) | P1 | S | M4 |
| TRN-03 | 12 uploaded cars | EQS, Civic, Cullinan, Dawn, Cybertruck and others | FR VR03 | BLOCKED (licence: restricted, likely game rips; dev only) | P2 | O | M4 |
| TRN-04 | Six approved private models | W201 plus five private models | CLAUDE.md | PARTIAL (4 verified; Century and Supra BLOCKED by licence) | P1 | O | M4 |
| TRN-05 | Ownership and dealership | Buy, own, garage | Prior code; FR | PARTIAL (works in browser; S7 20 Dec "can get into bought W201" failed) | P1 | J | M4 |
| TRN-06 | Dealership showroom layout | Car on the left, panel on the right | FR §10 | IMPLEMENTED — UNVERIFIED | P2 | S | M4 |
| TRN-07 | Motorcycles | Ride a bike | Prior code | PARTIAL (S7 20 Dec "bike stopped" timed out; button says "Enter car") | P1 | S | M4 |
| TRN-08 | Estate bus | Bus around the estate | Prior code | IMPLEMENTED — UNVERIFIED | P2 | J | M3 |
| TRN-09 | Wuse II buses | Bus service on OSM roads | AB; Crusher M3 | PLANNED | P2 | J | M3 |
| TRN-10 | Ride-hailing in the W201 | NPC driver, boarding, fare ₦400 + ₦180/km + ₦15/min, minimum ₦600, charge once, refund | CLAUDE.md | VERIFIED (taxi specs; S7 taxi 28 FPS, 20–21 Dec) | P0 | J | M3 |
| TRN-11 | Taxi "Skip ride" | Skip to the destination | MVP session 22 Dec | IMPLEMENTED — UNVERIFIED (uncommitted `TaxiPanel.tsx`; untested) | P2 | S | M3 |
| TRN-12 | Server ride-hailing (DB-05C) | Server rides, consent, reconnect, settlement | DB | IN PROGRESS (C.1–C.2-R2 in snapshots; C.3–C.5 pending; charging off) | P1 | C | M3 |
| TRN-13 | Auto Drive | Car drives itself to a map destination | Prior code | VERIFIED on desktop, 22 Dec (lane fault fixed: `settleSpeed` 3 m/s for the player's Auto Drive only; worst deviation 0.855 → 0.559 m; auto-drive 6/6 and related geo suites pass; 31-min desktop journey passed across the Estate Link both ways). Phone and S7 not tested. Later 22 Dec, uncommitted (road session): the zebra stop is fixed (`gameplay/crossingStops.ts`, the car stands 1 m short of any crossing), and so is a drive that ended 37 m off on Back Lane (`routing.ts`: a destination on a road ends on that road). Tests: crossing-stops 4/4, drive-ends 3/3, 14 related suites pass. Desktop in play: stopped 2.2 m clear of the zebra. Open: the routing change also affects taxis, not checked in play. The message within 25 m now says "You're already here." (fixed later 22 Dec; no automated test, not checked in play) | P2 | S | M3 |
| TRN-14 | Traffic, signals and horns | NPC traffic, lights, horns | FR; OD 19 Dec | PARTIAL (lights placed by rule; traffic simple. 22 Dec desktop check, uncommitted scratch spec: at the OSM-mapped signals of Aminu Kano Crescent × Kashim Ibrahim Way a traffic car stopped 2.02 m before the line on red and went on green; no car crossed on red in 6 attempts; traffic.test.ts 19/19. A rule-placed head (sig--800008, Ahmadu Bello Way) also works: stopped 2.04 m before the line, went on green, none ran the red. Timings fictional; other junctions, phone and S7 not checked; the player is not policed by design) | P1 | J | M3 |
| TRN-15 | Vehicle LODs | Low-detail models at distance | FR F08.2 | PARTIAL (9 of 15 city vehicles) | P1 | S | M6 |
| TRN-16 | Rentals | New player rents a cheap car | Crusher M4; FR Ph04 | AWAITING APPROVAL (owner: rentals only when asked; K15) | P2 | O | M4 |
| TRN-17 | Parking and exits | Park at kerbs, exit to pavement | Crusher M4 | AWAITING APPROVAL | P2 | J | M4 |
| TRN-18 | Car interiors and first-person view | Seat camera | Prior code | PARTIAL (`firstPerson` in camera and rigs) | P2 | S | M4 |
| TRN-19 | Vehicle lamps | Head, tail, brake lights | Prior code | VERIFIED (committed 1293626; APK) | P2 | S | M4 |
| TRN-20 | Engine and horn sound | Code-made engine and horn | Prior code | VERIFIED (APK 20–21 Dec) | P2 | S | M3 |
| TRN-21 | Keke, okada, ambulance, fire engine | Local transport and emergency vehicles | VT; ST | PLANNED (Keke named in services only; no models) | P2 | O | M4 |
| TRN-22 | Lane-aware exit | Passenger exits on the pavement side | CLAUDE.md; Crusher M3 | PLANNED (requested) | P1 | J | M3 |
| TRN-23 | Police and bus ownership | Can a player own one? | Crusher M4 | AWAITING APPROVAL | P3 | O | M4 |
| TRN-24 | Release fleet filter | Only cleared models ship and spawn | Crusher M4 | IMPLEMENTED — UNVERIFIED (`releaseFleet.ts`) | P0 | S | M4 |
| TRN-25 | Damage and fuel | Wear, repairs, refuelling | VT | PLANNED (`fuel` field only) | P3 | J | M4 |

### TRN, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| TRN-01 | Wheel, pedals | — | — | Steer | — | Touch | — | S7 evidence | Driving FPS on low-end |
| TRN-02 | Rigs | Vehicle IDs (I-11) | 15 rigs | Doors | — | — | — | owner 18 Dec | LODs |
| TRN-03 | — | — | Replacement models | — | Owner sources | — | Never ship | licence gate | Sources or replace |
| TRN-04 | — | — | Century, Supra | — | FND-11 | — | Gate clear | gate output | Sources |
| TRN-05 | Dealership, Garage | Ownership (I-11) | — | Enter car | — | — | Enter a bought car on S7 | S7 20 Dec fail | Fix and retest on S7 |
| TRN-06 | Showroom | — | Showroom | — | — | 360 px | — | — | Screenshot check |
| TRN-07 | Bike controls | — | Bikes | Ride | — | — | Ride and stop on S7 | S7 timeout | Fix; button text |
| TRN-08 | Stops | Schedule | Bus | Board | — | — | — | — | Test |
| TRN-09 | Stops | Bus service | Buses | Board | NPC, M3 roads | — | MAC M3 | — | All |
| TRN-10 | Taxi panel | DB-05C later | W201, driver | Board, sit | — | — | CLAUDE.md rules | specs; S7 | Server version |
| TRN-11 | Button | — | — | — | — | — | Fare charged once | — | Test |
| TRN-12 | Render snapshots (I-10) | DB-05C | — | — | FND-06 | — | MAC M3 | `recovery/db` | C.3–C.5 |
| TRN-13 | Auto Drive | — | — | — | Road graph | — | Stays in lane | `tests/geo/auto-drive.test.ts` 6/6; `abuja-journey.spec.ts` 1/1 (road session, 22 Dec) | Phone and S7; never stop on a crossing |
| TRN-14 | Signals | Traffic | Signals, poles | — | — | NPC cars cost | — | — | Junction logic |
| TRN-15 | — | — | 6 LODs | — | — | GPU memory | — | F08.2 | 6 vehicles |
| TRN-16 | Rental screen | Rentals | — | — | Owner | — | — | — | Decision |
| TRN-17 | Parking UI | Parking | Bays | Exit | — | — | — | — | Decision |
| TRN-18 | Camera | — | Interiors | — | — | — | — | — | Interiors per car |
| TRN-19 | — | — | — | — | — | — | — | APK | — |
| TRN-20 | — | — | — | — | — | — | Engine quieter than music | APK | — |
| TRN-21 | — | — | Models (A4.x) | Ride | O | — | — | — | Models |
| TRN-22 | Exit side | Road graph | — | Exit | — | — | Exit on pavement | — | All |
| TRN-23 | — | Rule | — | — | Owner | — | — | — | Decision |
| TRN-24 | Filter | Fleet list | — | — | FND-11 | — | No restricted model in release | — | Test |
| TRN-25 | Gauges | Rules | Pumps | Refuel | — | — | — | — | All |

---

## 14. Interface and phone (UIX)

### UIX, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| UIX-01 | Gameplay HUD | Money, clout, minimap, actions | FR | VERIFIED (APK; graphics standard 21 Dec) | P0 | S | M1 |
| UIX-02 | Phone with 18 apps | AsoRock, Bag, Dealership, Events, Garage, Gist, Home, Jobs, LifeStyle, Locations, Messages, NaijaBeats, Profile, Rides, Travel, Wallet, Wardrobe, plus the home screen | FR | VERIFIED (APK; mobile specs) | P0 | S | M1 |
| UIX-03 | Full map and FCT tap-to-go | Map of the FCT; tap a road to travel | OD 22 Dec | IMPLEMENTED — UNVERIFIED (uncommitted; `public/geo/fct`) | P1 | S | M3 |
| UIX-04 | Settings | Sound, graphics | FR | VERIFIED (APK) | P1 | S | M1 |
| UIX-05 | Touch controls | Joystick, buttons | FR | VERIFIED (S7) | P0 | S | M1 |
| UIX-06 | First-run hints | Short hints for new players | MVP session 22 Dec | IMPLEMENTED — UNVERIFIED (uncommitted `FirstRunHints.tsx`) | P1 | S | M1 |
| UIX-07 | Dialogue panel | Talk to NPCs, choices | FR Ph03; CAR-16 | PARTIAL (bottom panel with portrait initial, lines and 44 px reply buttons; one speaker so far, Mama Chidi; 22 Dec 2026: `.local/evidence/housing-2026-12-22/dialogue.spec.ts` passed in landscape, portrait and desktop; S7 not checked) | P0 | S | M1 |
| UIX-08 | Needs display | Needs bars or cues | MD LS-02; SR M1 | PARTIAL (the HUD cue, and hunger and energy out of 100 at the top of the Bag; 22 Dec 2026: `tests/geo/needs.test.ts` 4/4 (matches the server rules); `.local/evidence/housing-2026-12-22/needs.spec.ts` passed in landscape, portrait and desktop; S7 not checked) | P0 | S | M1 |
| UIX-09 | Icon set | Consistent icons | Design system (OD 16 Dec) | PARTIAL | P2 | S | M1 |
| UIX-10 | Transaction states | Pending, rejected, done on every paid action | Crusher M1; SR M1 | PARTIAL (`gameplay/gameActions.ts` request key per intent, one run per key, refusal stored; `ui/ActionStatus.tsx`; on Mama Chidi's counter and Iya Bisi's order; other paid actions not yet moved over; runs on the device until `/api/game` is switched on. 22 Dec 2026: `tests/geo/game-actions.test.ts` 5/5; `.local/evidence/housing-2026-12-22/uix10.spec.ts` passed in landscape, portrait and desktop (Iya Bisi's only); S7 not checked) | P0 | S | M1 |
| UIX-11 | Accessibility | Text size, contrast, reduced motion | SR M6 | PLANNED (none in code) | P2 | S | M6 |
| UIX-12 | Help panel with licences | Controls, credits, OSM notice | FR | VERIFIED (test; APK) | P1 | S | M0 |
| UIX-13 | Journal | Private record of life events | MD LS-12 | PROPOSED | P2 | S | M5 |
| UIX-14 | Housing notices | Rent due, grace, moved out | OD 22 Dec | IMPLEMENTED — UNVERIFIED (uncommitted) | P1 | S | M1 |
| UIX-15 | Character creation and wardrobe screens | Model on the left, panel on the right | FR §10 | VERIFIED (screenshots; APK) | P1 | S | M1 |

### UIX, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| UIX-01 | `GameplayHUD.tsx` | — | — | — | — | Safe area | — | APK | Needs cues |
| UIX-02 | `ui/phone/*` | Server data later | — | — | — | 360 px | — | specs | Server data |
| UIX-03 | `FullMap.tsx`, `fctTiles.ts` | — | — | — | — | Data size | Travel lands on a road | — | Test; S7 |
| UIX-04 | Settings | — | — | — | — | — | — | APK | Accessibility |
| UIX-05 | Controls | — | — | — | — | — | — | S7 | — |
| UIX-06 | Hints | — | — | — | — | — | Hints once, can be closed | — | Test |
| UIX-07 | Panel | Story (I-07) | Portraits | Talk | CAR-16 | Touch | MAC M1 | — | All |
| UIX-08 | Cues | Needs (I-05) | — | — | NED | Readable | MAC M1 | — | All |
| UIX-09 | Icons | — | — | — | — | — | — | — | Full set |
| UIX-10 | States | Action lifecycle (I-06) | — | — | FND-06 | — | Pending is never shown as success | — | All |
| UIX-11 | Options | — | — | — | — | — | — | — | All |
| UIX-12 | Help | — | — | — | — | — | — | test | — |
| UIX-13 | Journal | Timeline | — | — | LEG | — | Private by default | — | All |
| UIX-14 | Notices | Rent (I-12) | — | — | HSG | — | — | — | Test |
| UIX-15 | Screens | — | Characters | Idles | — | — | — | screenshots | — |

---

## 15. Audio (AUD)

### AUD, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| AUD-01 | Code-made music | Original songs written in code | OD 19 Dec | VERIFIED (APK 20–21 Dec) | P1 | S | M1 |
| AUD-02 | Engine and horn | Code-made | Prior code | VERIFIED (APK) | P2 | S | M3 |
| AUD-03 | UI sounds | Taps and confirmations | MVP session 22 Dec | IMPLEMENTED — UNVERIFIED (uncommitted `uiSound.ts`) | P2 | S | M1 |
| AUD-04 | Recorded sound effects | Doors, footsteps, crowd, market | VT; `missing-animations-and-audio.md` | PLANNED | P2 | O | M1 |
| AUD-05 | Voices | NPC barks, dialogue voices | VT | PLANNED | P3 | O | M5 |
| AUD-06 | Positional gunshot | Armory sound in the world | Prior code | PARTIAL (`armory.ts`) | P3 | S | M5 |
| AUD-07 | Weather sound and car radio | Rain, wind; radio in cars | OD 19 Dec | PARTIAL (car radio switch exists; weather sound not checked) | P2 | S | M3 |
| AUD-08 | Six original songs | GTA-feel songs, never copies | OD 19 Dec | PARTIAL (songs in `songs.ts`; count not checked) | P2 | S | M1 |

### AUD, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| AUD-01 | `theme.ts` | — | — | — | — | CPU | Music louder than engines | APK | — |
| AUD-02 | `engineSound.ts` | — | — | — | — | — | — | APK | — |
| AUD-03 | `uiSound.ts` | — | — | — | — | — | — | — | Test |
| AUD-04 | Players | — | — | — | Licensed or original audio | Size | Rights recorded | — | Sounds |
| AUD-05 | — | — | — | Lip movement | Voice actors | Size | — | — | All |
| AUD-06 | — | — | — | — | — | — | Adult-only | — | Check |
| AUD-07 | Radio | — | — | — | Weather | — | — | — | Weather sound |
| AUD-08 | `songs.ts` | — | — | — | — | — | Original | — | Count |

---

## 16. Performance and graphics (PRF)

All figures carry their dates; none were measured for this register. See K5 in the integration plan.

### PRF, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| PRF-01 | Graphics standard GFX-01/02 | The approved look; the floor for all work | OD 21 Dec | VERIFIED (owner approval 21 Dec) | P0 | S | M0 |
| PRF-02 | GFX-03 | Next graphics pass | FR | IN PROGRESS | P1 | S | M6 |
| PRF-03 | S7 low-end profile | Playable speed on the Galaxy S7 | FR Ph01 | PARTIAL (26.3 FPS vs 14.8, 18 Dec; standing 53–59, walking out 33–37, walking in 18.5–23.6, 20–21 Dec) | P0 | S | M6 |
| PRF-04 | Freezes and spikes | No stall on entry or while walking | FR Ph01 | PARTIAL (load freeze 0.57–0.60 s, 19 Dec; walking spikes up to 1.07–1.37 s, 20–21 Dec) | P0 | S | M6 |
| PRF-05 | Driving speed on low-end | FPS while driving on the S7 | FR Ph01 | PLANNED (unmeasured; taxi ride 28 FPS) | P0 | S | M6 |
| PRF-06 | Build size | Target 150 MB | SR M6 | PARTIAL (796 MB build recorded) | P1 | S | M6 |
| PRF-07 | Character optimisation | Smaller character files | FR F08 | PARTIAL | P1 | S | M6 |
| PRF-08 | KTX2 textures | Compressed textures | FR F08 | PLANNED (dev preview only) | P1 | S | M6 |
| PRF-09 | GPU memory per trip | No memory growth per trip | FR | PARTIAL (memory 363–541 MB on S7; growth per trip recorded) | P0 | S | M6 |
| PRF-10 | 30-minute stability | 30-minute S7 session with no crash | SR M6; Crusher M6 | PLANNED | P0 | J | M6 |
| PRF-11 | Code splitting | Load parts on demand | FR | PARTIAL (`lazy(` in 3 files) | P2 | S | M6 |
| PRF-12 | Multi-client load | 1, 5, 10 and 20 clients | Crusher M6 | PLANNED | P1 | C | M6 |

### PRF, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| PRF-01 | — | — | — | — | — | — | No loss of quality | owner 21 Dec | — |
| PRF-02 | Renderer | — | — | — | PRF-01 | S7 speed | Owner accepts | — | Finish |
| PRF-03 | Profile | — | LODs | — | — | — | MAC M6 | `.local/evidence/s7-*` | Fresh baseline |
| PRF-04 | Streaming | — | — | — | — | — | No stall over 0.5 s | S7 evidence | Walking spikes |
| PRF-05 | — | — | — | — | — | — | Measured | — | Measure |
| PRF-06 | Asset pipeline | — | Compression | — | — | Download | — | build log | Reduce |
| PRF-07 | — | — | Characters | — | — | — | — | — | — |
| PRF-08 | Loader | — | Textures | — | — | — | — | — | All |
| PRF-09 | Disposal | — | — | — | — | — | Flat after 10 trips | S7 evidence | Fix leak |
| PRF-10 | — | Server | — | — | All | — | 30 min, no crash | — | Run |
| PRF-11 | Lazy loading | — | — | — | — | — | — | — | More |
| PRF-12 | — | Load test | — | — | ONL | — | — | — | All |

---

## 17. Online play (ONL)

### ONL, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| ONL-01 | Multiplayer (DB-06) | Other players in the world | HO; DB | PLANNED (no networking code in the client) | P1 | C | M6 |
| ONL-02 | Chat | Text chat between players | HO | PARTIAL (ChatBox UI only) | P2 | J | M6 |
| ONL-03 | Player profiles | Public profile; private data hidden | Crusher M2/M5 | PARTIAL (Profile app, local only) | P2 | J | M6 |
| ONL-04 | Co-op activities | Two accounts complete a shared activity | Crusher M5 | PLANNED | P2 | C | M6 |
| ONL-05 | Shared world clock | One time of day for all players | Crusher M5 | PLANNED | P2 | C | M6 |
| ONL-06 | Report and block | Safety tools | Crusher M5 | PLANNED | P0 (online) | C | M6 |
| ONL-07 | Server authority | Server decides money, ownership, rides | Crusher | PARTIAL (22 Dec: money, needs and the parcel job on the server, not switched; ownership, rides and positions not yet) | P0 | C | M1 |

### ONL, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| ONL-01 | Remote players | Realtime server | Player models | Synced | FND-06 | Network cost | MAC M6 | — | All |
| ONL-02 | ChatBox | Chat | — | — | ONL-01, SOC-12 | — | — | — | Network |
| ONL-03 | Profile | Visibility | — | — | FND-17 | — | Background kept private | — | All |
| ONL-04 | Event UI | Events | — | — | ONL-01 | — | One reward each | — | All |
| ONL-05 | Sky | Clock | — | — | ONL-01 | — | — | — | All |
| ONL-06 | Buttons | Moderation | — | — | ONL-01 | — | — | — | All |
| ONL-07 | Pending states | Authority | — | — | FND-03/04/06 | — | I-06 | — | All |

---

## 18. Personal development and legacy (LEG)

### LEG, table A

| ID | Feature | Description | Source | Status | Pri | Owner | M |
|---|---|---|---|---|---|---|---|
| LEG-01 | Skills | Skills that grow with practice | MD LS-12; OB | PARTIAL (skill text in missions and Jobs app; no skill system) | P1 | J | M5 |
| LEG-02 | Education history | Record of studies | Crusher M2 | PLANNED (see EDU) | P1 | C | M2 |
| LEG-03 | Achievements | Milestones earned | MD LS-12 | PROPOSED | P2 | J | M5 |
| LEG-04 | Reputation | Standing in the city | MD LS-12 | PARTIAL (clout exists) | P1 | J | M5 |
| LEG-05 | Wealth levels | Named stages of wealth | ST | PARTIAL (titles by clout) | P2 | J | M5 |
| LEG-06 | Life events | Birth, marriage, loss, success | MD LS-12 | PROPOSED | P2 | J | M5 |
| LEG-07 | Inheritance and legacy | What passes to heirs | ST; MD LS-12 | PROPOSED | P3 | J | M5 |
| LEG-08 | Private timeline | A private record of the player's life | MD LS-12 | PROPOSED | P2 | J | M5 |
| LEG-09 | Journey step 08 | Final step of the 8-step player journey | FR §1 (standing rule) | PLANNED | P1 | J | M5 |

### LEG, table B

| ID | Frontend | Backend | 3D assets | Animations | Dependencies | Mobile | Acceptance | Evidence | Remaining |
|---|---|---|---|---|---|---|---|---|---|
| LEG-01 | Skill panel | Skill records | — | Practice | CAR, EDU | — | MAC M5 | — | System |
| LEG-02 | History screen | Records | — | — | EDU | — | — | — | All |
| LEG-03 | Badges | Records | — | Celebrate | — | — | — | — | All |
| LEG-04 | Badge | Score | — | — | SOC-07 | — | — | — | Server |
| LEG-05 | Profile | — | — | — | ECO | — | — | — | Names |
| LEG-06 | Cards | Events | — | — | SOC | — | — | — | All |
| LEG-07 | Screens | Rules | — | — | SOC-05 | — | — | — | All |
| LEG-08 | Journal (UIX-13) | Timeline | — | — | — | — | Private by default | — | All |
| LEG-09 | — | — | — | — | All above | — | 8-step journey complete | — | All |

---

## 19. Register summary

The figures below were counted by a script over the table A rows in this file on 22 Dec 2026, recounted after the evening updates (FND-03, -04, -06, -12, -13, -19): 263 rows, 263 unique
IDs. They count features, not effort, because a row such as "Multiplayer" is far larger than "Vehicle lamps".
**Do not read them as a percentage of work done.**

### By status

| Status | Rows |
|---|---|
| VERIFIED | 45 |
| IMPLEMENTED — UNVERIFIED | 37 |
| IN PROGRESS | 3 |
| PARTIAL | 58 |
| PLANNED | 54 |
| PROPOSED | 56 |
| BLOCKED | 6 |
| AWAITING APPROVAL | 4 |
| **Total** | **263** |

### By priority

| Priority | Rows | Of which VERIFIED |
|---|---|---|
| P0 | 62 | 24 |
| P1 | 91 | 16 |
| P2 | 91 | 5 |
| P3 | 19 | 0 |

The 62 P0 rows break down as:

| Status | P0 rows |
|---|---|
| VERIFIED | 24 |
| IMPLEMENTED — UNVERIFIED | 12 |
| PARTIAL | 17 |
| PLANNED | 7 |
| BLOCKED | 1 |
| AWAITING APPROVAL | 1 |

### By milestone and status

| M | Rows | Verified | Impl. unverified | In progress | Partial | Planned | Proposed | Blocked | Awaiting |
|---|---|---|---|---|---|---|---|---|---|
| M0 | 22 | 12 | 5 | 0 | 2 | 1 | 0 | 1 | 1 |
| M1 | 59 | 15 | 13 | 0 | 18 | 4 | 8 | 1 | 0 |
| M2 | 16 | 0 | 0 | 0 | 0 | 2 | 14 | 0 | 0 |
| M3 | 40 | 14 | 6 | 2 | 6 | 6 | 4 | 2 | 0 |
| M4 | 29 | 2 | 6 | 0 | 5 | 8 | 4 | 1 | 3 |
| M5 | 70 | 2 | 6 | 0 | 15 | 21 | 26 | 0 | 0 |
| M5+ | 1 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 |
| M6 | 25 | 0 | 1 | 1 | 12 | 11 | 0 | 0 | 0 |
| none | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |

### MVP compared with the full vision

- **First public release (MVP):**
  - all P0 rows, plus the M0 and M1 rows;
  - 24 of the 62 P0 rows are VERIFIED, and 12 more are built but need a recorded check;
  - the largest open P0 items:
    - server authority (FND-06 PARTIAL since Crusher's 22 Dec stale-save work; ONL-07);
    - transaction states (UIX-10);
    - needs (NED);
    - the dialogue and story engine (CAR-16, UIX-07);
    - the 30-minute S7 run (PRF-10);
    - asset rights (FND-11, BLOCKED).
- **Full vision:** all 263 rows. 45 are VERIFIED. 56 are new proposals that the owner has not yet approved, mostly
  in M2 (education) and M5 (social, business, legacy).

## 20. Decisions the owner needs to make

| # | Decision | Rows affected | Conflict |
|---|---|---|---|
| D1 | Approve the PROPOSED life-simulation scope: needs, education, social, business, legacy. Approve it whole or system by system. **22 Dec owner direction:** proceed with the new roadmap, but do not begin university, marriage, business or other major new life systems until M1 is verified. Rows stay PROPOSED until then | 58 PROPOSED rows | — |
| D2 | Switch accounts to PostgreSQL (built, not switched) | FND-03 | — |
| D3 | Bring the Wuse II interiors and Estate app from `.local/verify/dec18` into the main folder. **Done 22 Dec at the owner's request; uncommitted; integration plan to be presented before it is committed** | FND-19, HSG | — |
| D4 | Asset sources: 12 uploaded cars, Century, Supra, 10 city vehicles, red_rider, slum kit, gate arms. For each, supply proof or replace | FND-11, TRN-03, TRN-04 | — |
| D5 | Rentals for new players: yes or no | TRN-16 | K15 |
| D6 | Parking, and police and bus ownership | TRN-17, TRN-23 | — |
| D7 | The "Graduate" origin: keep the name, or explain that it gives no qualification | EDU, origins | K12 |
| D8 | Missed rent: add a recovery offer during the grace days? | HSG | K11 |
| D9 | Presidency and elections scope (no election simulation is planned in any document) | CAR-05, CAR-06 | — |
| D10 | Real-place text: Skyview Lounge, and Club Cubana (still flagged) | CAR-24, WLD | — |
| D11 | Which S7 figures are the official baseline. Recommended: a fresh, repeatable run | PRF-03, PRF-04 | K5 |
| D12 | Starting money (K1). **Decided 22 Dec:** new characters get their origin's amount, credited once; imported accounts keep the standard allowance | CHR-13, ECO-01 | K1 |
