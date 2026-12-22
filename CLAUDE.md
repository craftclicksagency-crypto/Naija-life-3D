# CLAUDE.md — Naija Life 3D

Browser-based Nigerian open-world life simulation (React 19, TypeScript, Vite, Three.js, React Three Fiber,
Playwright; `apps/client`, `packages/shared`). Full context: `docs/HANDOFF.md` — read it before major work.
The handoff is not proof that a feature works: inspect the repository to establish current status.

## Non-negotiable rules (docs/HANDOFF.md Part 1, word for word)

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

## The three world layers — never confuse them

- **A. Abuja Estate** — the original fictional environment. The owner has approved moving it into Wuse II (19 December 2026); until that is built and checked, it must keep working. The fictional
  **Estate Link Road** connects it to the end of Dokolo Close in Wuse II; travel works in both directions and
  must keep player and vehicle position, heading, height, movement, camera and gameplay state.
- **B. Wuse II** — the first geographically grounded Abuja district, built from OpenStreetMap-derived roads
  and buildings. Expansion tiles (e.g. `wuse2-e1`) are added one at a time, following verified road continuity.
- **C. Nationwide map** — place/map coverage for all 36 states and the FCT. This does **not** mean the country
  has playable 3D environments.

**Warning: map coverage is not playable 3D.** Never describe a mapped-only location (Maitama, Wuse I, CBD,
Garki, Lagos, Kano, …) as a playable 3D district. A place on the map does not mean it has a 3D model or interior.

## Ride-hailing rules

- Use only the existing, unmodified **1982 Mercedes-Benz W201** for the ride-hailing fleet. The other five
  approved models remain for private ownership.
- No TAXI roof sign, no artificial taxi stripes, no Bolt logos or Bolt branding, no unapproved exterior
  modifications. Do not claim an official Bolt partnership. It should look like a normal private car.
- Every active ride-hailing car has a **visible NPC driver**, seated in the correct (left-hand-drive) driver's
  seat, facing forward, correct scale, hands toward the wheel where feasible, attached to the car, not clipping.
- The player boards at a passenger door, sits correctly, stays attached, and exits onto the pavement. The models
  have no opening-door rig: do not fake one; use an aligned boarding transition. Never let the player float
  outside, stand through the roof, clip the dashboard, sit outside or disappear.
- **The car must not begin its journey before passenger boarding is complete.**
- Preserve one-time charging and refund protections (fare `₦400 + ₦180/km + ₦15/min`, minimum ₦600 —
  verify the implementation before changing it).

## Licence rules

- **Withdrawn — never restore:** Buick (non-commercial licence), Toyota Corolla E100 (licence unavailable or
  unverified), Toyota Hiace (licence unavailable or unverified), Silver Lightning FBX (unknown licence).
- **Unresolved — blocking release:** 1997 Toyota Century and 1987 Toyota Supra. Their source rights are not
  verified. They may be used in development, but the release gate (`npm run release:check-licences`,
  `npm run build:release`; `assets/licences/vehicles.json`) must keep blocking release packaging until they are
  cleared or replaced. Do not distribute models with unresolved rights.
- Embedded model metadata is not proof of rights. Record creators, source pages, licences, attribution
  requirements and modifications (`docs/asset-register.md`, `docs/abuja/vehicle-collection.md`).
- Use only original or properly licensed audio and character assets.

## Work method (docs/HANDOFF.md Part 10, word for word)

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

## Report format

Every milestone report must include:

- **Files changed** — exact paths, new and modified.
- **Tests run** — each command with exact pass / fail / skip counts. Say plainly when a run was disturbed
  (machine load, a hot reload during the run) and rerun it; never present an unrun or partial run as a result.
- **Screenshots taken** — paths, and what each one shows.
- **Known remaining defects** — everything still broken, unverified or limited.
