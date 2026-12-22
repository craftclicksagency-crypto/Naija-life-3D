# Historical feature reconciliation

Written 22 December 2026 for the owner, Sulex and Crusher.

This document shows where every item from the older plans now lives. Each item is mapped to its row in
`docs/NAIJA_LIFE_MASTER_FEATURE_REGISTER.md` and to a milestone (M0–M6). **Nothing has been dropped.** Where an old
item has no row of its own, it says which row covers it.

The status shown is the register's status on 22 Dec 2026, checked against the code. The old documents' ticks were not
trusted on their own.

Conflicts between documents are listed in §12. Their full text is in `docs/SULEX_CRUSHER_INTEGRATION_PLAN.md` §7.
Neither side was overwritten.

---

## 1. HANDOFF.md, Part 9: development priorities (6 Nov 2026)

| # | Old priority | Register rows | M | Status today |
|---|---|---|---|---|
| 1 | Fix vehicle glitches | TRN-01, TRN-02, TRN-05, TRN-07 | M3–M4 | Driving and rigs VERIFIED. Two S7 failures on 20 Dec are still open: entering a bought W201, and stopping the bike |
| 2 | Fix ride-hailing boarding | TRN-10, NPC-04 | M3 | VERIFIED (S7 20–21 Dec) |
| 3 | Add AI traffic | TRN-14 | M3 | PARTIAL |
| 4 | Traffic lights and horns | TRN-14, WLD-11, TRN-20 | M3 | Lights and horns VERIFIED; signal logic PARTIAL |
| 5 | Re-test transport systems | TRN-05, TRN-07, PRF-05 | M3 | Retest needed after the 20 Dec failures; driving speed unmeasured |
| 6 | Optimise performance | PRF-03 to PRF-11 | M6 | PARTIAL |
| 7 | Expand Abuja | WLD-03, WLD-04, WLD-13, WLD-14 | M3–M5 | Wuse II roads VERIFIED; whole FCT on the map only (WLD-13) |
| 8 | Expand life simulation | NED, EDU, SOC, BIZ, LEG | M1–M5 | Mostly PROPOSED (the 22 Dec master design) |

## 2. roadmap.md (the earliest milestone list)

| Old item | Register rows | M | Status today |
|---|---|---|---|
| Rigged playable male character | CHR-01, ANM-01 | M0 | VERIFIED |
| Wuse 2 street, free roam, camera, collision | WLD-03 | M3 | VERIFIED (now the full Wuse II network) |
| Mobile controls | UIX-05 | M1 | VERIFIED (S7) |
| Delivery job, wallet, Bag | CAR-02, ECO-01 | M1 | Job PARTIAL; wallet VERIFIED |
| Mama Chidi's shop with checkout | ECO-05, NPC-03 | M1 | VERIFIED |
| Iya Bisi's Kitchen | ECO-05, WLD-07 | M1 | VERIFIED; seated eating needs ANM-05 |
| Starter home No. 12 | HSG-03, WLD-07 | M1–M4 | IMPLEMENTED — UNVERIFIED (for sale or rent since 22 Dec) |
| Street vehicles and W201 entry | TRN-01, TRN-10 | M3 | VERIFIED |
| Next 1: rigged female base | CHR-01 | M0 | VERIFIED |
| Next 2: garments for six starter outfits | CHR-08 | M1 | IMPLEMENTED — UNVERIFIED |
| Next 3: idle and run clips | ANM-01, ANM-02 | M1 | Walk VERIFIED; idle PARTIAL |
| Next 4: server accounts, ledger, ownership, checkout | FND-02, FND-06, ECO-08 | M0–M1 | Accounts built; server ledger PLANNED |
| Next 5: likeness provider | CHR-03 | M1 | IMPLEMENTED — UNVERIFIED (on-device face shape) |
| Next 6: server storage for the starter home | HSG-06 | M4 | PLANNED |
| Next 7: multiplayer (Stage 3) | ONL-01 | M6 | PLANNED |
| Out of scope then: politics and family systems | CAR-05, CAR-06, SOC-05 | M5 | Now in scope: see §8 and §9 |

## 3. FRONTEND_ROADMAP.md: Phases 01–08 and the 8-step journey

### Phases

| Phase | Name | Register rows | New milestone |
|---|---|---|---|
| 01 | Asset audit and integration | FND-09 to FND-14, PRF-03, TRN-15 | M0 |
| 02 | Starter-home experience (journey 01–02) | CHR-02, CHR-13, HSG-01, HSG-02, ANM-04, UIX-06, AUD-03, WLD-05, WLD-06 | M1 |
| 03 | Abuja Estate (journey 03–06) | WLD-07, WLD-22, WLD-25, CAR-02, CAR-16, UIX-07, ECO-05, ECO-06 | M1 |
| 04 | Transportation (journey 07, vehicles) | TRN-01 to TRN-24 | M3–M4 |
| 05 | Wuse II commercial district | WLD-03, WLD-04, WLD-15, WLD-20 | M3 |
| 06 | Career packages | CAR-08 to CAR-14 | M5 |
| 07 | NPC variety and daily-activity animation | NPC-02, NPC-05, ANM-05, ANM-08 | M3 and M5 |
| 08 | Mobile optimisation and release | PRF-01 to PRF-11, FND-15 | M6 |

### The 8-step player journey (§4.1)

| Step | Register rows | M | Status today |
|---|---|---|---|
| 01 Create a character | CHR-01 to CHR-13 | M1 | Creation VERIFIED; polish and hair open |
| 02 Wake up at home | HSG-01, HSG-02, ANM-04 | M1 | IMPLEMENTED — UNVERIFIED (browser only, 22 Dec) |
| 03 Walk into the city | WLD-02, WLD-03, WLD-05, NPC-01 | M1/M3 | VERIFIED walk-through on S7 |
| 04 Find employment | CAR-02, CAR-16, UIX-07 | M1 | PARTIAL (no dialogue panel) |
| 05 Career activities | CAR-18, CAR-03 | M1/M5 | PARTIAL |
| 06 Earn and spend | ECO-01, ECO-05, ECO-06 | M1 | Spend VERIFIED; salary PLANNED |
| 07 Purchase assets | TRN-05, HSG-03, HSG-04 | M4 | PARTIAL |
| 08 Build a legacy | LEG-01 to LEG-09, BIZ | M5 | PLANNED or PROPOSED |

## 4. H01–H07: estate relocation and starter community (18 Dec)

| Item | Register rows | M | Status today |
|---|---|---|---|
| H01 Master plan | WLD-01 | M0 | Written; the owner approved the move (19 Dec) |
| H02 Map sections and access lane | WLD-01, WLD-02 | M3 | Built as one city (19 Dec) |
| H03 Starter community | WLD-05 | M1 | PARTIAL (built; licence of the slum kit open) |
| H04 Estate buildings on Wuse II plots | WLD-01 | M0 | VERIFIED on S7 |
| H05 Save migration, spawn, missions, taxi, traffic, convoy | FND-07, HSG-01, TRN-10 | M0–M1 | IMPLEMENTED — UNVERIFIED (`moved-city.test.ts` not re-run) |
| H06 Estate retired from the map, files kept | WLD-01 | M0 | Done in the one-city build; files kept |
| H07 Property purchase | HSG-03, HSG-04 | M4 | IMPLEMENTED — UNVERIFIED |

## 5. property-development-roadmap.md: stages P0–P6

| Stage | Register rows | M | Status today |
|---|---|---|---|
| P0 Inventory | HSG (all) | M0 | Done |
| P1 Starter accommodation | HSG-01 | M1 | IMPLEMENTED — UNVERIFIED |
| P2 Property records | HSG-06 | M4 | PLANNED (server) |
| P3 Viewing | HSG-04 | M4 | IMPLEMENTED — UNVERIFIED (merged into the main folder 22 Dec; FND-19) |
| P4 Renting | HSG-03, HSG-14 | M4 | Client rules built; server open; conflict K11 |
| P5 Buying | HSG-03 | M4 | Client rules built; server open |
| P6 Living there | HSG-02, HSG-07, TRN-17 | M1/M4 | Wake-up built; furniture and parking open |

## 6. abuja/abuja-build-plan.md: stages A1–A7

| Stage | Register rows | M | Status today |
|---|---|---|---|
| A1 Whole FCT map, tap-to-go | WLD-13, UIX-03 | M3 | IMPLEMENTED — UNVERIFIED (roads only; uncommitted) |
| A2 All of Wuse II | WLD-04, WLD-24 | M3 | PARTIAL |
| A3 Next to Wuse II | WLD-14 | M5 | PLANNED (map coverage only; **not playable 3D**) |
| A4 City centre | WLD-14, WLD-18 | M5 | PLANNED |
| A5 West and north | WLD-14 | M5 | PLANNED |
| A6 South and airport | WLD-14 | M5 | PLANNED |
| A7 Satellite towns | WLD-14 | M5 | PLANNED |

## 7. Other numbering schemes

| Scheme | What it was | Where it went |
|---|---|---|
| VR01–VR03 | Vehicle rigging | TRN-02 (VR01/02, VERIFIED); TRN-03 (VR03 cars, BLOCKED by licence) |
| F08.1, F08.2-A to B.2 | Vehicle marks and LODs | TRN-15 (9 of 15 done); FND-11 |
| Wuse II stages C.1–C.4-A.2 | Roads, then bridges | WLD-03 (VERIFIED); WLD-15 (BLOCKED on Crusher's multi-level engine) |
| GFX-01 to GFX-03 | Graphics passes | PRF-01 (VERIFIED), PRF-02 (IN PROGRESS) |
| DB-02 to DB-08, DB-05C.1 to C.5 | Crusher's database lane | FND-03, FND-04, FND-06, ECO-08, TRN-12, ONL-01 |
| Crusher steps 1–8 | Ordered server roadmap | Step 1: FND-04. Step 2: FND-03. Steps 3–8: FND-06, ONL-07 |

## 8. Historical PDFs

### Storyline, "The Nigerian Dream"

| Storyline item | Register rows | M |
|---|---|---|
| Five career pillars | CAR-01 | M5 |
| Origins (§11) | CHR-13 | M1 |
| Road to Power (volunteer to national statesperson) | CAR-06 | M5 |
| Business mogul paths | CAR-12, BIZ | M5 |
| Musician | CAR-11 | M5 |
| Security | CAR-08 | M5 |
| Underworld as drama and redemption | CAR-10 | M5 |
| Fashion, Threads of Success | CAR-13, BIZ-05 | M5 |
| Female storylines (p9–10) | CAR-14 | M5 |
| Professional and trade careers (p10–11) | CAR-15 | M5 |
| Living Society, NPC memory (§14) | NPC-05, NPC-07 | M3 |
| Capped offline economy (§14) | ECO-13 | M5 |
| Story format (§15) | CAR-16 | M1 |
| Crossover (§16) | CAR-19 | M5 |
| Monetisation (§12) | FND-18 | M6 |
| "What we should build first" (§17) | CAR-02 | M1 |

### Sulex Task Roadmap (Part A and Part B)

Only the Part A items named in the 22 Dec audit are listed by number. The rest of Part A is covered by topic in the
CHR, ANM and WLD areas.

| Item | Topic | Register rows |
|---|---|---|
| A-F02 | Day, night and weather | WLD-10 |
| A-F03 | Character creation | CHR-01 to CHR-07 |
| A-F04 | Animation | ANM-01, ANM-06 |
| A-F05 | Clothing | CHR-08, CHR-09, CHR-11 |
| B-F01 | Frontend integration and builds | FND-09, FND-16 |
| B-F03 | Realistic graphics | PRF-01, PRF-02 |
| B-F04 | Abuja city and buildings | WLD-03, WLD-04, WLD-14 |
| B-F05 | Functional interiors | WLD-07, WLD-08 |
| B-F06 | Living society presentation | NPC-01 to NPC-14 |
| B-F07 | Story and career experience | CAR-16, CAR-20 |
| B-F08 | Vehicles and transport | TRN |
| B-F09 | Economy, lifestyle and smartphone UI | ECO, UIX-02, HSG-09 |
| B-F10 | Audio | AUD |
| B-F11 | Mobile optimisation and UX | PRF, UIX |
| B-F12 | Release and commercial | FND-15, FND-18 |
| B-F13 | Multiplayer visual expansion | ONL-01 to ONL-06 |

### Visual Production Tracker (1,126 items: 303 P0, 668 P1, 155 P2)

The tracker lists individual assets. They are covered by `docs/ASSET_PRODUCTION_CHECKLIST.md` (rows A0.x to A6.x),
not by one register row each. Workstreams cited in the register:

| Workstream | Topic | Register rows |
|---|---|---|
| 01 | Inventory | FND-12 |
| 02 | Landmarks | WLD-18 |
| 03 | University | WLD-23, EDU-02, EDU-08 |
| 05 | Estate props | WLD-25 |
| 06 | Characters | CHR-04 to CHR-06, CHR-16 |
| 07 | NPC variety | NPC-02 |
| 08 | Clothing | CHR-08 to CHR-11 |
| 09 | Animations | ANM-05 to ANM-10 |
| 12 | Interiors | WLD-07 |
| 13A–I | Career packages | CAR-06, CAR-08, CAR-10, CAR-11, CAR-13, CAR-14 |
| 14 | Professional careers | CAR-15 |
| 17 | HUD and systems | NED-01 to NED-03, CAR-17, ECO-07, HSG-07 |
| 20 | Licensing | FND-11 |

### Visual Asset Master Checklist

- Targets: 1,293 assets for the full game; 347 for the first playable.
- §19 triangle budgets: PRF-07, TRN-15.
- §23 interaction anchors: FND-13.
- §18–22 asset groups: `docs/ASSET_PRODUCTION_CHECKLIST.md`.

### Game Proposal and Quick Brief (22 Dec)

Same scope as the master design. Their items are under MD and SR sources in the register.

## 9. The owner's 22 Dec brief, Phase 2 list

| Brief item | Register rows | Status today |
|---|---|---|
| Abuja Estate and Wuse II | WLD-01 to WLD-04 | VERIFIED / PARTIAL |
| New Dawn | WLD-05, HSG-01 | PARTIAL |
| Nationwide map | WLD-16 | VERIFIED **as map only** |
| Character creation and wardrobe | CHR | Mostly VERIFIED |
| Careers, including the political career | CAR-01 to CAR-24 | Mixed |
| **Presidency** | CAR-05 | PARTIAL: see the note below |
| **Elections** | CAR-06 | PLANNED as a ladder; election simulation PROPOSED |
| Convoys and motorcades | CAR-07 | VERIFIED |
| Transport, ride-hailing, ownership | TRN | Mixed |
| Economy and property | ECO, HSG | Mixed |
| Online play and technical foundations | ONL, FND | Mostly PLANNED |

**Note on the presidency.**

- **What exists in code:** `contestPresidency`, one button that wins at 50 % approval or 180 clout, plus a cabinet,
  tax and treasury screens (Aso Rock app), and the Presidential Motorcade Escort mission.
- **What no document plans:** an election simulation with campaigns, votes, debates or opponents. The Storyline's
  political ladder stops at "national statesperson".
- **Recorded as:** CAR-05 PARTIAL, and the election simulation within CAR-06 PROPOSED. It needs the owner's decision
  on scope (decision D9 in the register).

## 10. New in the 22 Dec documents

These rows are new. They come from the Master Life Simulation Design (MD), the Sulex Development Roadmap (SR) or the
Crusher Development Roadmap, and all need the owner's approval (PROPOSED):

- **Needs:** NED-04 to NED-09, NED-11, NED-12.
- **Education:** EDU-01 to EDU-16, except EDU-08 (the hostel asset was already planned).
- **Social:** SOC-02, SOC-06 to SOC-09, SOC-15.
- **Business:** BIZ-01 to BIZ-08.
- **Legacy:** LEG-03, LEG-06 to LEG-08.
- **Characters:** CHR-14.
- **Residents:** NPC-06, NPC-08 to NPC-10, NPC-14.
- **Economy:** ECO-09, ECO-11, ECO-14.
- **Housing:** HSG-08, HSG-13, HSG-14.
- **Careers:** CAR-23.
- **Interface:** UIX-08, UIX-13.

**Confirmed requirements** come from earlier owner decisions (OD) and CLAUDE.md, and are not marked PROPOSED.
**Proposed additions** are the 22 Dec items above.

## 11. Items recovered from older documents that the 22 Dec PDFs do not mention

None of these were dropped:

- Abuja Estate kept working and old saves kept (rule 3): WLD-01, FND-07.
- Estate Link Road both ways: WLD-02.
- Nationwide map: WLD-16.
- Musician and NaijaBeats: CAR-11.
- Armory: CAR-22.
- Romance, marriage and Family Dynasty: SOC-03 to SOC-05.
- NaijaGist: SOC-13.
- Day, night and weather: WLD-10.
- Billboards: WLD-12.
- Adzope Crescent town: WLD-19.
- Monetisation: FND-18.
- iOS build: FND-16.
- Car radio: AUD-07.

## 12. Conflicts found

| Code | Conflict | Register rows |
|---|---|---|
| K1 | Starting money: server ₦25,000 vs the per-origin "Spread" | CHR-13, ECO-01 |
| K2 | Session length: 7 days (owner) vs 24 h (Crusher `/v1`) | FND-03 |
| K3 | What "relay" means in the database lane | FND-02 |
| K4 | Two different `backend-handoff.md` files | FND-06 |
| K5 | S7 figures: PDFs say 25.7 / 14.3 / 21.4 FPS and a 7.9 s stall; the records say otherwise | PRF-03, PRF-04 |
| K6 | Milestone numbering: M0–M6 vs Phases, H, P, DB and steps | This document |
| K7 | Ownership split vs the owner's "do Crusher's tasks too" | All rows marked C |
| K8 | Estate "must remain intact" vs the 19 Dec move into Wuse II | WLD-01 |
| K9 | F07 "finish before expanding" vs the 22 Dec waiver to build all of Abuja | WLD-14 |
| K10 | Fictional campus vs the real-names direction | WLD-23 |
| K11 | Missed rent: owner's rule vs a recovery option | HSG-03, HSG-14 |
| K12 | "Graduate" origin vs a background grants no credit | CHR-13, EDU-14 |
| K13 | Crusher's M0 baseline names dec18, not dec22 | FND-04 |
| K14 | Market Square taxi scenario, but Market Square has no road graph | TRN-12 |
| K15 | Rentals for new players vs "only when asked" | TRN-16 |
| K16 | Housing exclusivity vs "each player their own copy" | HSG-03 |
