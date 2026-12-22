# Asset production checklist

Written 22 December 2026 for Sulex, the owner and Crusher. It lists the 3D models, animations, sounds and interface art the
M0–M6 milestones need, in delivery order.

Sources:
- `docs/assets/inventory-2026-12-18.md` (second asset count);
- `docs/assets/missing-animations-and-audio.md`;
- `docs/asset-register.md`;
- `docs/FRONTEND_ROADMAP.md` §9 and §11 (model requests R1–R10);
- `docs/abuja/abuja-build-plan.md` §7 (Meshy batches);
- the Sulex Development Roadmap and the Master Life Simulation Design (both 22 Dec 2026).

Feature IDs refer to `docs/NAIJA_LIFE_MASTER_FEATURE_REGISTER.md`.

## Rules for every asset

These apply to every row below.

1. **Who makes it.** The owner supplies models, mostly made in Meshy AI Pro on the owner's account. Claude integrates,
   optimises, documents and requests them, and never makes stand-ins without being asked. The owner approved some
   exceptions:
   - code-built poses (21 Dec);
   - code-built fixtures and furniture;
   - CC0 furniture from Poly Haven, Kenney and Quaternius (21 Dec);
   - code-made sounds and music.
2. **Register first.** Every file gets a row in `docs/asset-register.md` before it enters the game. The row records:
   - the source;
   - the creator;
   - the licence;
   - any credit required;
   - any changes made to it.

   Embedded model metadata is not proof of rights (CLAUDE.md rule 9).
3. **Never shipped.** The following are never shipped:
   - the four withdrawn vehicles (Buick, Corolla E100, Hiace, Silver Lightning);
   - anything with a non-commercial or "personal use" licence;
   - suspected game rips;
   - Synty-pack parts.

   Restricted originals stay local. Releases go through `npm run release:check-licences` and `npm run build:release`.
4. **Mobile budgets.** These are the Visual Asset Master Checklist §19 triangle limits:

   | Asset | Triangles |
   |---|---|
   | Vehicle | 8k–20k (near level) |
   | Main character | 10k–25k |
   | Background NPC | 1k–5k |
   | Building exterior | 2k–10k |
   | Furniture | 500–3k |
   | Small prop | 100–1k |

   Textures are 1024 px for phones. A full-quality near copy may stay for high settings if the low profile has a lighter
   one (the graphics standard approved on 21 Dec is the floor).
5. **Interaction anchors.** Every interactive object gets:
   - a stable ID;
   - an approach point;
   - a use anchor (standing, seated or lying);
   - a facing direction;
   - a clear exit point.

   These go to Crusher (see `docs/SULEX_CRUSHER_INTEGRATION_PLAN.md`).
6. **Real names only at real places.** Real places and businesses are used only at their real OpenStreetMap position, with
   credit. Campus, listings, employers and new businesses are fictional unless they come from OSM. Real buildings keep
   their shape only, with no copied logos.
7. **Animation format.** Clips are in place, 30 fps, on the Mixamo-style humanoid rig, and named as listed. Sit, lie, wave,
   thumbs up and point are code-built poses (owner's choice, 21 Dec). Proper clips may replace them later.

Status words, as in the register:

| Status | Meaning |
|---|---|
| **HAVE** | In the game and in use |
| **PARTIAL** | Exists but over budget, incomplete or restricted |
| **MISSING** | Needed and not supplied |
| **CODE** | Built in code; no file needed |
| **RESTRICTED** | Exists, but cannot ship until its rights are cleared |

---

## M0: Foundation (inventory and protection)

| # | Asset or task | Status | Notes / next action |
|---|---|---|---|
| A0.1 | Scene inventory: building, interior, character, outfit, vehicle, animation and sound, each with ID, location, licence and owner | PARTIAL | Counts exist (14 and 18 Dec). Per-item location and owner columns are missing. Extend `inventory-2026-12-18.md` into a per-ID table |
| A0.2 | Licence records for 12 uploaded cars, Century, Supra, 10 city vehicles | RESTRICTED | Owner to supply source pages (Sketchfab/Free3D named 21 Dec, licences not yet shown) |
| A0.3 | `red_rider`: designer's written agreement | RESTRICTED | Owner |
| A0.4 | `Ghetto slum.glb` source and licence | RESTRICTED | Dev-only. Room 7 is built in code so the start works without it |
| A0.5 | Abuja City Gate coat of arms review | RESTRICTED | Owner and legal adviser |
| A0.6 | Desert town (Adzope Crescent), Sketchfab-exported market, clubs, apartment, penthouse | RESTRICTED | Local only (`models/dev-only`). The game switches them off when absent |
| A0.7 | Starter area that opens without unavailable files | PARTIAL | Room 7 is code-built (ships). Neighbour huts are slum-kit (dev only), so neighbours stand on bare earth in a release build. Needs an original or cleared hut set |

## M1: First day in New Dawn

| # | Asset | Budget | Status | Notes |
|---|---|---|---|---|
| A1.1 | Room 7 room shell, door, window | building 2k–10k | CODE | `world/community/SlumRoom.tsx`. Shipped in every build |
| A1.2 | Bed / mattress, chair, small table, storage, wardrobe | furniture 500–3k | PARTIAL | Mattress, chair, table exist in code. Wardrobe spot and a washing point are missing (Sulex PDF M1) |
| A1.3 | Washing point (bucket and basin, or shared tap/bathroom) with discreet privacy transition | 500–3k | MISSING | Master design LS-01 "wash". The design rule is to keep personal washing private with a fade, never shown |
| A1.4 | Cooking point (stove or coal pot) and food seller stall in New Dawn | 500–3k / 2k–10k | MISSING | The first-day "food source". Meshy or CC0 |
| A1.5 | New Dawn bus stop / keke park sign and shelter | 100–1k | MISSING | Street furniture batch (`abuja-build-plan.md` §7) |
| A1.6 | Original or cleared neighbour huts (replacing dev-only slum-kit) | 2k–10k each | MISSING | Blocks a release-quality community |
| A1.7 | First-job workplace in or next to New Dawn | 2k–10k | MISSING | The current first job's drop-off is in the estate plaza (`phase02-slum-start`) |
| A1.8 | Story NPCs: Mama Chidi light copy, gateman, two neighbours | NPC 1k–5k | PARTIAL | Mama Chidi exists at 87k triangles (R5) |
| A1.9 | Poses: sit, rise, lie, get up, wave, thumbs up, point | - | CODE | Built 21–22 Dec. Emote "shown from outside" failed on the S7 on 22 Dec (`.local/evidence/s7-22dec-emotes`) |
| A1.10 | Clips: `Sleep`, `Wash`, `Dress`, `Eat_Seated`, `Drink_Standing`, `Cook`, `Hand_Over`, `Phone_Use`, `Carry_Box_*`, `Pick_Up`, `Put_Down`, `Talk_A/B` | - | MISSING | `missing-animations-and-audio.md` (first-chapter priority) |
| A1.11 | UI sounds: tap, done, problem, chime | - | CODE | `engine/audio/uiSound.ts` (22 Dec) |
| A1.12 | Footsteps (4 surfaces), New Dawn day/night ambience, door, tap water, money received/paid | - | MISSING | Original or CC0 only |
| A1.13 | Interface: rent card, receipt, need cues, objective, cancel | - | PARTIAL | Housing notices and Homes app exist. Need cues and receipt screen are missing |
| A1.14 | 2D item icons replacing emoji (food, Bag, shop) | - | MISSING | Phase 03 item in the roadmap |

## M2: Education (university, former student, apprentice)

All campus content is fictional. The campus site is an owner decision (master design, "Decisions to record").

| # | Asset | Budget | Status | Notes |
|---|---|---|---|---|
| A2.1 | Fictional campus entrance and gate sign | 2k–10k | MISSING | Original name; no real university marks |
| A2.2 | Lecture room interior (benches, lectern, board) | rooms per interior plan | MISSING | Reuse modular pieces where possible |
| A2.3 | Library corner (shelves, desks, computers) | 500–3k per item | MISSING | |
| A2.4 | Canteen (counter, tables) | | MISSING | May reuse restaurant counter pattern |
| A2.5 | Noticeboard (timetable, results, notices) with readable textures | 100–1k | MISSING | Interface-driven texture |
| A2.6 | Campus transport stop | 100–1k | MISSING | Shares the bus-stop asset |
| A2.7 | Student hub (later: hostel, laboratory) | | MISSING | Plan only in M2 |
| A2.8 | Mentor's workbench and workshop (mechanic, tailor or technician) | 2k–10k | MISSING | Apprentice and former-student start |
| A2.9 | Tools and work props: sewing machine, toolbox, laptop, parts | 100–1k | MISSING | |
| A2.10 | Mentor and lecturer NPC looks | 1k–5k | MISSING | Modular outfits on existing bodies |
| A2.11 | Clips: `Study`, `Take_Notes`, `Type`, `Demonstrate_Repair`, `Greet`, `Present` | - | MISSING | Same anchors across outfits and body types |
| A2.12 | Screens: opening choice (side-by-side paths), course card, registration, timetable, results, portfolio, return-to-study quote | - | MISSING | `ds-*` design system |
| A2.13 | Campus ambience; bell or announcement cue | - | MISSING | Original |

## M3: City life, transport and residents

| # | Asset | Budget | Status | Notes |
|---|---|---|---|---|
| A3.1 | W201 near model within budget | 8k–20k | PARTIAL | Now about 95k (R7). It is the only ride-hailing car and must stay unmodified |
| A3.2 | Ride-hailing driver seated look | 1k–5k | PARTIAL | Driver exists. Everyday-shirt look open (roadmap Phase 04) |
| A3.3 | Six remaining city-fleet vehicles' LODs | 8k–20k | PARTIAL | 9 of 15 have four levels (F08.2-B.2) |
| A3.4 | Pickup and drop-off kerb markers | 100–1k | MISSING | Phase 04 item |
| A3.5 | Bus stop shelters, keke park, kiosks, roadside stalls | 100–1k / 2k–10k | MISSING | Meshy street-furniture batch |
| A3.6 | Resident clips: `Queue_Idle`, `Work_Counter`, `Greet`, `Rest_Seated`, `Drive_Idle`, `Passenger_Idle`, `Ride_Motorbike`, `Enter_Car`, `Exit_Car` | - | MISSING | Role-specific idles |
| A3.7 | NPC modular appearance variations | 1k–5k | PARTIAL | 23 light NPC copies, many still 14k–87k |
| A3.8 | Engine loops (saloon, SUV, bus, motorcycle), tyres, doors, siren | - | PARTIAL | Engine and horn sounds are made in code (owner accepted 21 Dec). Recorded effects are missing |
| A3.9 | Bridge kit deck, ramp, walkway, pier, underside | 20k/6k/1.5k LOD | HAVE (preview) | Kept out of play until Crusher's multi-level engine is ready |
| A3.10 | Closed-ramp signs and markings | 100–1k | PARTIAL | No-entry sign on ramp 169622029 |
| A3.11 | Opening-hours sign and "alternative contact" panel for shops | - | MISSING | Interface |
| A3.12 | Wuse II facade kit (65 → 76 striped placeholders) | 2k–10k | MISSING | R10; Meshy facade kit 1 (about 30 pieces) |

## M4: Ownership (homes, furniture, rentals, parking)

| # | Asset | Budget | Status | Notes |
|---|---|---|---|---|
| A4.1 | Property card art: listing photo, floor plan, door marker | - | PARTIAL | The Estate app (16 listings, `ui/phone/EstateApp.tsx`) was merged into the main folder from `.local/verify/dec18` on 22 Dec; uncommitted, not checked in play. Photos are rendered from real models only |
| A4.2 | Furnished flats (two bedrooms, parlour, kitchen, bathroom, doors) | | PARTIAL | Built 22 Dec (`world/wuse2/interiors/roomLayout.ts`, `ModelRoom.tsx`); merged into the main folder from `.local/verify/dec18` on 22 Dec. Not committed, not checked on the S7 |
| A4.3 | Placeable furniture set with footprint, orientation, reach point (bed, chair, table, cooker, wardrobe, sofa) | 500–3k | PARTIAL | Furniture exists but is fixed. There is no placement mode |
| A4.4 | Placement interface: ghost preview, rotate, invalid tint, undo, cancel | - | MISSING | |
| A4.5 | Rental counter or office (location, sign) | 2k–10k | MISSING | Rentals not started (owner said "only when asked") |
| A4.6 | Garage view distinguishing owned / rented / unavailable | - | MISSING | Interface |
| A4.7 | Two or three decorative parked cars per district | uses fleet LODs | MISSING | Proposed interpretation; uses cleared cars only |
| A4.8 | Dealership showroom (turntable, stats, swatches, carousel) | - | PARTIAL | Layout §10.3 not built |
| A4.9 | Shared compound model (second housing step) | 2k–10k | MISSING | `property-development-roadmap.md` step 2 |

## M5: Expansion (social, household, enterprise, construction, memories)

| # | Asset | Budget | Status | Notes |
|---|---|---|---|---|
| A5.1 | Clips: `Greet`, `Invite`, `Share_Meal`, `Celebrate`, `Apologise`, `Dance_A/B`, `Hug` (family-safe) | - | MISSING | Code poses first is acceptable |
| A5.2 | Ceremony settings (several styles, fictional venues) and attire | | MISSING | Owner decision on styles. Respect religious variety (Christian/Muslim variants exist) |
| A5.3 | Tailor's shop: workbench, sewing machine, stock shelf, order board, fitting mirror | 500–3k each | MISSING | First enterprise ("Threads of Success", Regal Ankara Grace) |
| A5.4 | Fence, extension and paint swatches for construction | 100–3k | MISSING | Only on fictional plots; never on public terrain or real landmarks |
| A5.5 | Journal/memories screen art; achievement badges | - | MISSING | Original |
| A5.6 | Career packages (Business Mogul, Fashion, Security, Politician, Musician, Underworld): locations, outfits, props | per checklist §11 | PARTIAL | Missions exist. Most props are missing (no POS, microphones, radios, posters, cartons). Weapon models are absent |
| A5.7 | Presidential convoy vehicles (cleared models only) | 8k–20k | PARTIAL | Motorcade exists. Release fleet filter (`releaseFleet.ts`) |

## M6: Quality (Galaxy S7, release)

| # | Asset task | Status | Notes |
|---|---|---|---|
| A6.1 | Every slice asset within budget; textures 1K, KTX2/WebP | PARTIAL | KTX2 evaluated, not adopted until device test |
| A6.2 | `dist/` under 150 MB, or overflow to Play Asset Delivery | MISSING | 796.2 MB on 19 Dec |
| A6.3 | Character LODs: player 10k–25k, NPC 1k–5k | PARTIAL | `character-optimisation-plan.md` |
| A6.4 | Launcher icon, favicon, launch screen on a physical phone | PARTIAL | Icon built 18 Dec, not yet seen on a phone |
| A6.5 | Licence notices packaged (MediaPipe Apache-2.0, OSM ODbL, CC0 credits) | HAVE | Help panel and `licences/` |
| A6.6 | Recorded audio pack (footsteps, ambience) | MISSING | See M1 and M3 rows |

## Request order to the owner

Items are numbered to continue the roadmap's R1–R10.

| # | What | For | Why first |
|---|---|---|---|
| R11 | Original or cleared New Dawn hut set (3–4 variants) and a food stall | M1 | Release-quality starter area without dev-only files |
| R12 | Washing point, cooker, wardrobe | M1 | The first-day loop (wash, dress, eat) |
| R13 | Everyday clips (`missing-animations-and-audio.md`, "First" rows) | M1 | Eat, sleep, hand over, carry, talk |
| R14 | Fictional campus kit: entrance, lecture room, library corner, canteen, noticeboard | M2 | Both education starts |
| R15 | Mentor workshop (tailor or mechanic) and tools | M2 | Former-student and apprentice start |
| R16 | Street furniture: bus shelter, keke park, kiosks | M1/M3 | Commute |
| R17 | Facade kit 1 (Meshy, about 30 pieces) | M3 | Wuse II placeholders (credits shown to the owner first) |
| R18 | Tailor's enterprise kit | M5 | First business |
| R2, R7, R9 | Lighter characters, W201, city vehicles | M6 (needed throughout) | Performance |
