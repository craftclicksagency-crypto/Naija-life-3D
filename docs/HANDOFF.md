# NAIJA LIFE 3D
## MASTER PROJECT HANDOFF — VISION, DEVELOPMENT HISTORY, TECHNICAL PLAN & FUTURE ROADMAP

**Project:** Naija Life 3D  
**Owner:** Craftclicks Agency  
**Date:** 6 November 2026  
**Repository:** https://github.com/craftclicksagency-crypto/Naija-life-3D.git  
**Previously reported local directory:** `C:\Users\Suleiman\Desktop\naija-life-3d`  
**Primary platform:** Browser-based 3D game

---

# PART 1 — INSTRUCTIONS TO CLAUDE

You are taking over the ongoing development of Naija Life 3D.

This document contains the project's vision, original plans, decisions, previously reported implementation, technical architecture, known problems and future objectives.

Your responsibility is to understand the entire project, preserve its identity and continue developing it without destroying existing work.

**IMPORTANT: This document is a project handoff, not proof that every feature is currently working.**

Some features described below were implemented in earlier development stages, while others are future objectives or known problems. You must inspect the actual repository to establish their current status.

## Non-negotiable rules

1. Preserve all existing working features.
2. Do not replace the project with a simplified rewrite.
3. The original Abuja Estate may be moved into Wuse II and retired as a separate world. Keep its files in the project, and keep old saves working. (Changed by the owner, 19 December 2026.)
4. Do not confuse nationwide map coverage with nationwide playable 3D coverage.
5. Do not invent real-world roads, landmarks, coordinates or businesses.
6. Use properly sourced OpenStreetMap data where geographic accuracy is required.
7. Preserve OpenStreetMap attribution and applicable ODbL requirements.
8. Do not restore vehicle assets previously excluded for licensing reasons.
9. Do not treat embedded model metadata as sufficient proof of commercial licensing rights.
10. Do not create fake functionality merely to make tests pass.
11. Do not weaken tests to hide defects.
12. Do not invent benchmark numbers or test results.
13. Never expose environment variables, passwords, API keys or private credentials.
14. Do not commit, push, merge or deploy without the owner's explicit approval.
15. Do not delete local work or overwrite existing files without understanding their purpose.
16. Maintain compatibility with the existing project architecture.
17. Prioritize a genuinely playable, professional game over decorative features.
18. The owner wants a complete gaming experience, not something presented to players as merely a demo.

When you finish reading this handoff, begin with a repository audit. Do not immediately start a major rewrite.

---

# PART 2 — THE ORIGINAL VISION

## 2.1 What is Naija Life 3D?

Naija Life 3D is a Nigerian open-world life simulation game.

The concept is to create a virtual Nigerian world where players can create characters, explore cities, drive cars, work, earn money, purchase properties and vehicles, interact with people, visit businesses and experience everyday Nigerian life.

The game should combine:

- Open-world exploration.
- Nigerian culture and everyday life.
- Character customization.
- Vehicle ownership and transport.
- Jobs and economic activities.
- Businesses and shopping.
- Social interaction.
- Realistic Nigerian environments.
- A persistent player identity.
- A living virtual society.

The game should have the ambition and immersion of a high-quality open-world title, with visual inspiration from games such as GTA 6.

This is an ambition and quality reference, not permission to copy copyrighted characters, environments, missions, maps or branding.

## 2.2 The central idea

The player should feel as though they are living inside a Nigerian city.

For example, a player should eventually be able to:

1. Create a Nigerian character.
2. Enter Abuja.
3. Walk through recognizable neighbourhoods.
4. Visit shops and businesses.
5. Purchase food and other items.
6. Own a vehicle.
7. Drive through city streets.
8. Book a ride-hailing service.
9. Get a job.
10. Earn money.
11. Pay bills and make purchases.
12. Meet other players.
13. Attend events.
14. Build a home and business.
15. Explore other Nigerian cities.

These are long-term gameplay objectives. Do not claim they are all implemented today.

## 2.3 Platform

The intended release is a **browser-based 3D game**, not a downloadable PC game.

The game should run through a web browser and support desktop and mobile devices.

The owner previously mentioned an initial pilot budget of approximately ₦1 million.

The owner intends to handle frontend development, with another developer handling backend development in the wider project arrangement.

The owner cannot use Blender and wants accessible, preferably free AI tools for generating 3D characters, GLB assets and rigging.

Do not make Blender a required owner workflow.

---

# PART 3 — WORLD AND GEOGRAPHIC PLAN

## 3.1 Abuja-first development

Abuja is the first major real-world city target.

The game should eventually feature recognizable Abuja districts, roads, landmarks, businesses and city life.

However, the world must be developed incrementally to protect performance and geographic accuracy.

## 3.2 The three different world layers

It is extremely important to understand the difference between these:

**A. Abuja Estate**

This is the original fictional environment. Since 19 December 2026 it stands in Wuse II, beside Sani Abacha Way, with no loading between the two (`docs/abuja/one-city-and-roadside.md`).

**B. Wuse II**

This is the first geographically grounded Abuja district, built using OpenStreetMap-derived roads and building data.

**C. Nationwide map**

The game has nationwide place/map coverage. This does not mean the whole country has playable 3D environments.

Never describe mapped-only locations as playable 3D districts.

## 3.3 Abuja Estate

The original fictional Abuja Estate environment must remain intact. It now stands in Wuse II.

Its entrance road, still called **Estate Link Road** in the code, joins a real street of Wuse II. The Abuja Gate no longer stands there: it is on the road from New Dawn Community.

The player must be able to travel in both directions.

Transitions should preserve:
- player position;
- vehicle position;
- heading;
- height;
- movement;
- camera state;
- relevant gameplay state.

Previously, cars and taxis were reported to be able to cross this connection.

Do not destroy this system while expanding the real-world city.

## 3.4 Wuse II

Wuse II is the first real-world Abuja district being made playable.

Previously reported features include:
- real road alignments;
- OSM building footprints;
- road geometry;
- district streaming;
- geographic validation;
- minimap and map integration;
- walking;
- driving;
- taxi routes;
- connection to Abuja Estate.

## 3.5 Abuja expansion plan

Future areas to investigate include:

1. Wuse I.
2. Maitama.
3. Central Business District.
4. Garki.
5. Other geographically adjacent districts.

The expansion must follow verified road continuity.

Do not import the entire city at once.

## 3.6 Other Nigerian cities

The long-term geographic plan includes:

- Abuja.
- Lagos.
- Kaduna.
- Kano.
- Port Harcourt.

Earlier plans identified Wuse 2 as the starting area, with Victoria Island, Port Harcourt and Kano as future expansion targets.

These are future geographic objectives, not current playable 3D coverage.

## 3.7 Nationwide mapping

An earlier Geofabrik/OpenStreetMap extract was reported to contain:

- 18,133 named places.
- 1,655 landmarks.
- 340 industrial places.

The world map was reported to cover all 36 Nigerian states and the FCT.

State-on-demand map search was also implemented.

Preserve geographic attribution and licensing obligations.

A location appearing on the map does not mean it has a detailed 3D model or accessible interior.

---

# PART 4 — PLAYER EXPERIENCE AND GAMEPLAY

The following systems were reported in previous implementation updates. Inspect them and establish their current status.

## 4.1 Welcome and character creation

Previously reported features:

- Welcome screen.
- Adult certification gate.
- Access flow.
- Character creator.
- Skin/melanin tone selection.
- Ankara clothing.
- Urban outfits.
- Fila and heritage-inspired styling.
- Character identity and privacy considerations.
- World entry.

The character creator should celebrate Nigerian identity and culture without resorting to stereotypes.

## 4.2 Movement and camera

Previously reported:

- Walking.
- Sprinting.
- Keyboard controls.
- Mobile controls.
- Third-person camera.
- First-person camera.
- Minimap.
- HUD.
- Task widget.
- Leave-world functionality.

Movement must feel responsive and stable.

Mobile controls must not overlap essential UI elements or generate touch-event errors.

## 4.3 AbujaOS smartphone

The player's phone is an important part of the game.

It has been referred to as **AbujaOS 1.0**.

Previously reported applications:

- Wallet.
- Jobs.
- Events.
- Messages.
- Home.
- Citizen ID.
- Locations.
- Travel.
- My Cars.
- Dealership.

Keep the phone interface consistent and professional.

Buttons must perform real actions, not merely display decorative screens.

## 4.4 Wallet and economy

The player's reported starting wallet balance is:

**₦25,000**

Previously reported functions include:

- Wallet display.
- Peer-to-peer transfers.
- Receipts.
- Vehicle purchases.
- Ride-hailing payments.
- Refunds.

Financial transactions must be reliable.

Never charge the player twice for a single purchase or journey.

Refunds must be applied exactly once.

## 4.5 Jobs and activities

The long-term vision includes:

- Employment.
- Business ownership.
- Delivery jobs.
- Events.
- Shopping.
- Services.
- Missions.
- Daily activities.

Each gameplay loop should have a clear beginning, action and outcome.

For example:

1. Player finds a job.
2. Player accepts the job.
3. Player performs the activity.
4. The system confirms completion.
5. Player receives payment.
6. Wallet and progression update.

Avoid buttons that promise features but do nothing.

## 4.6 Social interaction

The vision includes:

- Nearby chat.
- Messaging.
- Player profiles.
- Events.
- Relationships.
- Multiplayer interaction.
- Social activities.

These systems should eventually make the world feel populated and active.

---

# PART 5 — VEHICLE SYSTEM

This is currently one of the most important areas because the owner has reported vehicle glitches.

Do not add more geographic expansion until the vehicle experience is stable.

## 5.1 Approved private vehicles

The six approved vehicle models are:

1. 1982 Mercedes-Benz W201.
2. 1997 Toyota Century.
3. 2023 Toyota GR Corolla.
4. 1987 Toyota Supra Turbo.
5. BMW E36 M3.
6. 1970 Pontiac Firebird Trans Am.

Previously reported dealership functions:

- Browse cars.
- 3D preview.
- Vehicle specifications.
- Prices previously ranging from ₦60,000 to ₦180,000.
- Purchase.
- Roadside delivery.
- Persistent ownership.
- Active vehicle selection.
- Parking location.
- Route to owned vehicle.

Verify the current code and pricing before making changes.

## 5.2 Vehicle licensing

Some supplied model files contained CC-BY 4.0 metadata, but source-page verification was still pending.

Previously excluded:

- Buick — non-commercial licence.
- Corolla — licence unavailable or unverified.
- Hiace — licence unavailable or unverified.
- Silver Lightning FBX — unknown licence.

The Toyota Century and Toyota Supra were also identified as requiring source-rights verification.

Do not restore excluded models.

Record original creators, source pages, licences, attribution requirements and modifications.

Do not distribute models with unresolved rights.

## 5.3 Existing vehicle features

Previously reported:

- Animated wheels.
- Steering-wheel animation.
- Three LOD levels.
- Maximum eight textures per car.
- Nearby-vehicle loading.
- Road collision.
- Road-edge checks.
- Manual driving.
- Keyboard controls.
- Touch controls.
- First-person camera.
- Third-person camera.
- Auto Drive.
- Estate Link Road crossing.

Some models had high near-detail polygon counts. Earlier figures included approximately 95k triangles for the W201, 101k for the Century and 124k for the Firebird.

Preserve quality while controlling performance.

## 5.4 Owner's latest explicit requirements

The owner has clearly requested:

- Fix the car glitches.
- Select one vehicle model for the ride-hailing service.
- Do not put a taxi sign on the roof.
- Do not add taxi stripes or artificial modifications.
- Leave the selected vehicle as originally designed.
- Make the ride-hailing system work like Bolt.
- Show moving vehicles on the streets.
- Make cars stop at traffic lights.
- Add car horns.
- Make the player character actually enter the ride-hailing vehicle.
- Add a visible driver inside.

### Ride-hailing model decision

The previously recommended selection is the existing **Mercedes-Benz W201**.

Use only this model for the ride-hailing fleet for now.

The other five approved models remain available for private ownership.

Do not add:
- TAXI rooftop signs;
- artificial taxi stripes;
- Bolt logos;
- unapproved exterior modifications.

Do not claim an official Bolt partnership.

The intended visual experience is a normal private-looking car arriving to pick up a passenger.

## 5.5 Correct passenger boarding

The current reported defect is that the character does not properly enter the ride-hailing vehicle.

This must be fixed.

Required journey:

1. Player requests a ride.
2. W201 is assigned.
3. Vehicle drives to pickup.
4. Vehicle stops safely.
5. Driver is visibly seated inside.
6. Player approaches passenger door.
7. Boarding interaction appears.
8. Character enters the vehicle.
9. Character sits correctly in passenger seat.
10. Character stays attached to vehicle during travel.
11. Passenger camera is positioned correctly.
12. Vehicle drives to destination.
13. Player exits onto the pavement.
14. Trip completes and wallet updates.

If the model does not have an opening-door rig, do not fake one. Use a carefully aligned boarding animation and camera transition.

Never allow the player to:
- float outside the car;
- stand through the roof;
- clip through the dashboard;
- sit outside the vehicle;
- disappear during the journey.

## 5.6 Visible driver

Every active ride-hailing car needs a visible NPC driver.

The driver must:
- sit in the correct driver seat;
- face forward;
- have correct scale;
- align hands toward the steering wheel where feasible;
- remain attached to the car;
- avoid clipping;
- remain visible from appropriate camera angles.

Use an existing character rig where possible.

Do not add unlicensed character assets.

## 5.7 Moving AI traffic

The owner wants to see cars moving naturally on city streets.

Implement AI traffic gradually.

Cars must:
- follow valid roads;
- use correct lanes and directions;
- maintain safe distances;
- slow before bends;
- stop behind other cars;
- avoid collisions;
- respect traffic lights;
- handle junctions;
- yield where appropriate;
- avoid spawning directly in front of players;
- unload safely when far away.

Start with a small number of vehicles.

Do not fill the world with high-poly cars that destroy performance.

## 5.8 Traffic lights

Previously four traffic signals were reported in the playable area.

Verify their actual locations.

At supported junctions, implement:
- red;
- amber;
- green;
- timed phases;
- stop lines;
- traffic detection;
- safe intersection entry.

If official timings are unavailable, use documented fictional game timings.

Do not present fictional timing as official Abuja data.

## 5.9 Horns and audio

Add:
- player horn input;
- mobile horn button;
- AI traffic horns;
- short realistic sounds;
- distance attenuation;
- volume control;
- no uncontrolled continuous honking;
- proper sound cleanup.

Use original or properly licensed audio.

## 5.10 Auto Drive and vehicle physics

Preserve and improve:

- Progressive acceleration.
- Smooth braking.
- Vehicle-specific handling.
- Speed-sensitive steering.
- Reverse.
- Collision response.
- Road-edge handling.
- Safe parking.
- Camera smoothing.
- Obstacle avoidance.
- Route recovery.
- Junction handling.
- Arrival detection.
- Manual takeover.
- Cancellation.

Previously, Auto Drive could not perform a U-turn when the vehicle faced away from its destination.

Implement safe route-based turnaround or a multi-point turn only when the road and collision checks permit it.

Never teleport a vehicle through buildings.

## 5.11 Ride-hailing payment

Previously reported fare formula:

`₦400 + ₦180/km + ₦15/min`

Minimum fare: ₦600.

Verify the current implementation before changing it.

Preserve one-time charging and refund protections.

Do not let the ride-hailing vehicle begin its journey before passenger boarding is complete.

---

# PART 6 — TECHNICAL ARCHITECTURE

Previously reported stack:

- React 19.
- TypeScript.
- Vite 6.
- Three.js.
- React Three Fiber.
- Playwright.
- `apps/client`.
- `packages/shared`.

Previously reported local development URLs:

- Playable app: `http://localhost:5174/`
- Development geographic viewer: `http://localhost:5174/?geoGreybox`

Verify current versions, scripts and paths in the repository.

Do not make unnecessary major dependency upgrades.

## 6.1 Hardware target

The game must be optimized for modest hardware, including:

- Intel HD 530.
- Intel HD 620.

Performance matters.

Use:
- LOD;
- instancing;
- efficient textures;
- bounded draw calls;
- controlled traffic populations;
- geometry reuse;
- resource cleanup;
- efficient streaming;
- limited animation budgets.

Do not assume every player has a gaming GPU.

## 6.2 Git repository

Previously reported repository:

`https://github.com/craftclicksagency-crypto/Naija-life-3D.git`

Previously reported branch: `main`.

Check Git status before editing.

Do not overwrite local changes.

Do not commit, push, merge or deploy without permission.

---

# PART 7 — PERFORMANCE AND WORLD STREAMING

## 7.1 Known problem

Earlier reports identified stuttering when moving quickly through the world.

District-detail streaming was suspected.

A later report measured approximately:

- 352 MB JavaScript heap without the east expansion tile.
- 710 MB with the east expansion tile.
- Approximately 600,000 triangles in the expanded scene.

These are historical measurements, not guaranteed current figures.

Re-measure using controlled and comparable conditions.

## 7.2 Required optimization

Profile:

- CPU time;
- GPU time;
- frame-time spikes;
- walking;
- sprinting;
- manual driving;
- Auto Drive;
- taxi journeys;
- traffic population;
- tile loading;
- tile unloading;
- JavaScript heap;
- GPU geometry;
- texture count;
- draw calls;
- triangle counts.

Investigate:
- duplicated geometry;
- duplicated materials;
- retained scene references;
- collision geometry;
- texture loading;
- repeated tile loading;
- shader compilation;
- main-thread blocking.

Implement where appropriate:
- shared geometry and materials;
- instancing;
- simplified distant buildings;
- smaller collision representations;
- texture deduplication;
- resource reference tracking;
- GPU resource disposal;
- bounded caches;
- direction-aware preloading.

Do not improve benchmark numbers by simply deleting essential features.

## 7.3 Multi-tile world

The future architecture should allow connected geographic tiles.

Requirements:
- continuous roads;
- connected junctions;
- no invisible walls;
- no overlapping geometry;
- continuous player movement;
- continuous vehicle movement;
- taxi journeys across tiles;
- Auto Drive across tiles;
- safe preload and unload;
- stable player and vehicle transforms;
- correct map position.

The original Abuja Estate and Estate Link Road must remain functional.

Do not add several new districts until the existing vehicle and streaming problems are resolved.

---

# PART 8 — PREVIOUS DEVELOPMENT HISTORY

The following results were reported at earlier points. They are historical, not proof of current status.

## Earlier implementation report

- Geographic tests: 125/125.
- TypeScript clean.
- Production build successful.
- Gameplay QA: 75/75 on desktop.
- Gameplay QA: 75/75 on phone portrait.
- Gameplay QA: 75/75 on phone landscape.
- Regression suite: 36 passed, 0 failed, 12 skipped.

## Later implementation report

- Geographic tests: 154/154.
- Gameplay QA: 82/82 on desktop.
- Gameplay QA: 82/82 on phone portrait.
- Gameplay QA: 82/82 on phone landscape.
- Connected journey tests: 20/20.
- New east-side tile `wuse2-e1`.
- 247 building footprints.
- 97 roads.
- Four traffic signals mapped.
- Two bus stops mapped.

The latest recorded full regression result at that stage was:

- 35 passed.
- 1 failed.
- 12 skipped.

The full regression suite had not been rerun after the final fixes.

Do not report these as current test results.

Run the tests again.

---

# PART 9 — CURRENT DEVELOPMENT PRIORITIES

Work in this exact order unless repository findings reveal a critical dependency.

## Priority 1: Fix vehicle glitches

Identify and correct actual issues involving:
- body/wheel alignment;
- floating and sinking;
- shaking and jitter;
- scale;
- LOD flicker;
- textures;
- collisions;
- road positioning;
- cameras;
- tile transitions.

Fix root causes.

## Priority 2: Fix ride-hailing boarding

Use the unmodified W201.

Remove taxi roof signs and modifications.

Add the visible driver.

Make the player enter, sit, travel and exit correctly.

## Priority 3: Add AI traffic

Add a small population of vehicles that drive properly and respect road geometry.

## Priority 4: Traffic lights and horns

Make supported traffic lights functional and add controlled vehicle horn sounds.

## Priority 5: Re-test transport systems

Test:
- manual driving;
- Auto Drive;
- ride-hailing;
- traffic;
- collisions;
- Estate Link Road;
- map;
- save/load.

## Priority 6: Optimize performance

Fix memory and streaming issues.

## Priority 7: Expand Abuja

Add geographically connected tiles one at a time.

## Priority 8: Expand life simulation

Develop jobs, businesses, economy, events, social systems and eventual multiplayer.

---

# PART 10 — HOW YOU SHOULD WORK

For every development milestone:

1. Inspect the actual codebase.
2. Read the project documentation.
3. Check current Git status.
4. Identify the files and systems involved.
5. Reproduce reported problems.
6. Explain root causes.
7. Present a concise plan.
8. Make focused changes.
9. Preserve existing functionality.
10. Run targeted tests.
11. Run full regression tests where appropriate.
12. Run the production build.
13. Test actual gameplay.
14. Test desktop and mobile layouts.
15. Capture screenshots or recordings for visual claims.
16. Report exact files changed.
17. Report passed, failed and skipped tests.
18. Identify remaining defects.
19. Do not commit, push, merge or deploy without approval.

Automated tests alone are not sufficient for vehicle systems. Actual gameplay and visual inspection are required.

---

# PART 11 — YOUR FIRST TASK

Before making major changes, inspect the repository and respond with a complete project audit.

Your first report must include:

1. Your understanding of the Naija Life 3D vision.
2. The product decisions you will preserve.
3. Current repository structure.
4. Current implementation versus this handoff.
5. Current Git status.
6. Current build and test results.
7. Confirmed vehicle glitches and their root causes.
8. Ride-hailing boarding and driver status.
9. AI traffic status.
10. Traffic-light status.
11. Horn/audio status.
12. Performance and memory status.
13. Missing features.
14. A prioritized implementation plan.

Do not start a major refactor before providing this audit.

You may fix a small, isolated issue if it is safe, but report it.

---

# PART 12 — THE NORTH STAR

The ultimate goal is to build:

**A polished, browser-based Nigerian open-world life simulation where players can create their identity, explore recognizable Nigerian environments, travel through connected cities, own and use vehicles, work, earn and spend money, interact with people, discover places and participate in a living Nigerian virtual society.**

The experience must be:

- Geographically honest.
- Culturally grounded.
- Technically scalable.
- Visually convincing.
- Smooth on modest hardware.
- Responsive on mobile.
- Genuinely playable.
- Professionally designed.

Do not chase feature quantity at the expense of quality.

The immediate mission is to fix the vehicle experience, make ride-hailing work correctly, add believable traffic, traffic lights and horns, then stabilize performance and continue expanding Abuja.

**PRESERVE THE VISION. PRESERVE THE EXISTING GAME. FIX THE FUNDAMENTALS. EXPAND CAREFULLY.**