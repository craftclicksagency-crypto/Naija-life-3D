# Milestone acceptance checklist (M0–M6)

Written 22 December 2026 for the owner, Sulex and Crusher, to use at each milestone review.

The checks come from:
- the Master Life Simulation Design (22 Dec 2026), "Review check" on each page;
- the Sulex Development Roadmap (22 Dec 2026), "Review check" on each page;
- the project's existing definition of done (`docs/FRONTEND_ROADMAP.md` §6);
- CLAUDE.md;
- the Crusher Development Roadmap (22 Dec 2026), "Review check" on each page, marked "(Crusher Mx)". Mapped task by
  task in `docs/SULEX_CRUSHER_INTEGRATION_PLAN.md` §3a.

A milestone is accepted only when every box in its section is ticked **with evidence linked**, and the owner approves.
"Approve a playable milestone only after its outcomes survive a restart" (master design, M6).

## Evidence rules (every milestone)

- [ ] Works in the real game, not only through a test hook.
- [ ] Checked on desktop, a portrait phone viewport and a landscape phone viewport. Desktop phone-sized windows are
      labelled **emulation**.
- [ ] Checked on the Galaxy S7, with the APK identifier, OS, settings preset and route recorded.
- [ ] Screenshots or recordings saved in a dated folder outside test cleanup paths (`.local/evidence/<name>-<date>/` or
      `docs/recordings/<stage>/`). Never only in `test-results/`.
- [ ] Before and after views of the same street, room and vehicle when visuals change.
- [ ] Tests: each command with exact pass / fail / skip counts. Disturbed runs are said so and rerun.
- [ ] No existing test weakened. New behaviour gets a test where it is testable.
- [ ] Production build passes. `npm run release:check-licences` still blocks unresolved assets.
- [ ] Every new asset has a register row (source, creator, licence, credit, changes).
- [ ] No sample or "demo" data shown to players. Every home, payment, neighbour and friend is real saved state.
- [ ] Report lists exact files changed and known remaining defects.
- [ ] Nothing committed, pushed, merged or deployed without the owner's approval.

---

## M0: Foundation

- [ ] Inventory identifies what is **playable, missing, restricted and shared** (Sulex M0).
- [ ] The current build opens a valid starter area **without unavailable files** (Sulex M0). Check this on a release build
      without `models/dev-only`.
- [ ] Account identities and saves reconciled. Guest play, existing buildings, controls, player property and approved
      assets preserved (master M0/M6).
- [ ] Old saves still open, including Abuja Estate saves after the estate's move into Wuse II (CLAUDE.md rule 3).
- [ ] Shared-file ownership for this milestone agreed with Crusher: `App.tsx`, `LocalPlayer.tsx`, `FleetCar.tsx`,
      `traffic.ts` and world streaming (Sulex M0).
- [ ] Versioned lists sent to Crusher:
  - [ ] interaction IDs;
  - [ ] entrance positions;
  - [ ] seat anchors;
  - [ ] safe spawn candidates;
  - each with world, level, orientation and model version.
- [ ] Opening tried twice with different goals. Each character finds a home, a realistic next step and a way to change
      direction without restarting (master M0).
- [ ] Every account, character, world and owned item keeps its identity after the migration has been run **twice** and
      after a restore (Crusher M0).
- [ ] An old client cannot overwrite newer money or ownership. It gets a recoverable conflict, not a silent success
      (Crusher M0).
- [ ] The baseline comparison covers `checkpoint/crusher-dec21`, `integration/dec22` and the local tree (conflict K13).

## M1: First day

- [ ] Whole day finished **with touch controls**. Reload lands at the expected home (Sulex M1).
- [ ] No floating feet, clipping, stuck prompts, missing props or duplicate payment messages (Sulex M1).
- [ ] The day can be finished on the starter budget. Missing the bus or cancelling a task leaves another affordable way
      forward (master M1).
- [ ] An ordinary run and a disrupted run are recorded. The disrupted run includes:
  - [ ] cancel a meal;
  - [ ] block a chair;
  - [ ] miss a bus;
  - [ ] reconnect after collecting wages.

  Every action finishes or returns control cleanly.
- [ ] One working room, one food source, a commute, a paid shift and an overnight save (master M6 list).
- [ ] A restricted model never blocks the start. The approved fallback residence (Room 7, built in code) works in a
      release build.
- [ ] Pending server actions are animated without crediting the wallet or inventing success. A failed entry leaves the
      player at the previous safe spot.
- [ ] A private time skip (sleep) does not change a shared city clock or advance other players. This becomes relevant
      once multiplayer exists; record how it behaves today.
- [ ] Needs cues: only the most useful hints shown. No unattended offline penalties in the pilot.
- [ ] Launch to the front door in under 3 minutes on a phone (existing Phase 02 gate).
- [ ] Client and server both restarted mid-day. The meal, sleep, wash, rent and wage each apply **exactly once**: no
      repeated credit, fee or wage, compared before and after (Crusher M1).
- [ ] A dropped connection after the rent commit, a retry, and two competing claims on one room are rehearsed. One
      receipt, one home (Crusher M1).

## M2: Education

- [ ] Both starts recorded on a small screen: "Attend university" and "I left university". Each reaches a useful
      objective, can leave the area, and resumes at the correct step after Continue (Sulex M2).
- [ ] Both starts compared after save and reload. A former student can earn, progress and return to study. **Only
      confirmed completion unlocks a qualification** (master M2).
- [ ] A start without enrolment (work or apprenticeship) exists and is equally visible.
- [ ] Changing path is shown before the player confirms.
- [ ] Neutral language for leaving school. The reason can stay private.
- [ ] One practical, one mentor contract and a return-to-study route (master M6 list).
- [ ] Pending or failed states are shown when the education service is unavailable.
- [ ] Campus and course names are fictional. Course rules are game rules.
- [ ] A chosen background (including the "Graduate" origin) grants no degree or credit by itself (Crusher M2; K12).
- [ ] A re-entering student keeps recognised credit under a versioned course map (Crusher M2).

## M3: City life, transport and residents

- [ ] Both directions of the Estate Link recorded (Sulex M3).
- [ ] A second taxi booking near Market Square (Sulex M3).
- [ ] A full bus and a blocked pickup recorded. A driver waiting at zero speed gives visible feedback (Sulex M3).
- [ ] Ride-hailing rules (CLAUDE.md), all checked:
  - [ ] unmodified W201;
  - [ ] visible seated driver;
  - [ ] car does not leave before boarding is complete;
  - [ ] passenger seated and attached;
  - [ ] exits onto the pavement;
  - [ ] fare charged once (₦400 + ₦180/km + ₦15/min, minimum ₦600);
  - [ ] refund applied exactly once.
- [ ] Changing detail levels never loses occupants or briefly hides a vehicle.
- [ ] A resident remembers the outcome of a conversation after the player leaves, changes district and returns. The
      resident appears once and never awards the same job twice (master M3).
- [ ] Mapped-only roads drawn distinct from playable roads. Map attribution present. No invented intersections.
- [ ] A frame trace captured at boarding and at each streaming boundary where a freeze occurs.
- [ ] Bridge preview stays isolated until Crusher's road-level queries and collisions exist.
- [ ] Client arrival alone can never settle a ride. Settlement and refund come from the server (Crusher M3; DB-05C.4).
      Online charging stays disabled until DB-05C.5 passes.
- [ ] The Market Square scenario is run only once Market Square is in the OSM-derived road graph. Until then it is
      reported as blocked, not passed (K14).
- [ ] Multi-level surfaces: level IDs kept; 5.5 m clearance, 6 % grade, 2 cm tolerance (Crusher M3).

## M4: Ownership

- [ ] Demonstrations of:
  - [ ] rent;
  - [ ] renewal;
  - [ ] return;
  - [ ] moving home;
  - [ ] reconnect.

  The UI agrees with the saved receipt, and the correct home and car show after restart (Sulex M4).
- [ ] Rent payment retried after losing connection gives **one receipt and one home**. Reload restores item positions and
      a safe spawn (master M4).
- [ ] Interface states shown:
  - [ ] affordable;
  - [ ] insufficient funds;
  - [ ] changed quote;
  - [ ] unavailable stock;
  - [ ] pending;
  - [ ] completed.

  The action is disabled while pending, and its status can be checked.
- [ ] No fixed client price overrides a confirmed server quote.
- [ ] A visit is offered only where the interior is usable.
- [ ] Furniture placement:
  - [ ] preview;
  - [ ] rotate;
  - [ ] invalid placement;
  - [ ] undo;
  - [ ] cancel;
  - [ ] door and exit path stay clear.
- [ ] Rented, owned and unavailable vehicles are distinct in the garage. Decorative parked cars are never hidden to meet
      a scenery target.
- [ ] Starting funds checked against rent, deposit, two meals, essential travel and a contingency, from both the student
      and work starts (master M4 fairness test).
- [ ] Two-player tests: two accounts try to take the same room, car and parking space. Neither gets a double allocation,
      and the outcome matches the approved housing rule (K16) (Crusher M4).
- [ ] An unavailable or restricted saved model never spawns and is never charged for (Crusher M4).

## M5: Expansion

- [ ] A successful interaction, a polite refusal and a recovery path demonstrated (Sulex M5).
- [ ] Tested with and without sound. Touch controls remain reachable.
- [ ] A meaningful progression path is finished **without romance, a degree or property ownership**, and the game
      recognises the chosen achievement (master M5).
- [ ] Declining romance carries no career penalty. Shared homes require explicit permissions. Players control
      invitations, photos, blocking and reports.
- [ ] Family-safe profiles respected. Children appear only as family (existing rule). No private information on public
      screens.
- [ ] Construction never edits public terrain or real landmarks. Cost and footprint previewed before confirming.
- [ ] Setbacks offer recovery and never silently erase progress.
- [ ] Two accounts complete one shared activity. Each gets exactly one reward, and either can block, report or leave
      (Crusher M5).
- [ ] A business order reserves stock and capacity and settles once, with one receipt (Crusher M5).

## M6: Quality (Galaxy S7 and release)

- [ ] Repeatable S7 run:
  - same device, build, route, lighting and camera;
  - begins on Ajesa Street;
  - covers standing, walking, boarding, turning, taxi travel, room entry and district transitions.
- [ ] Evidence pack:
  - [ ] APK identifier;
  - [ ] device OS;
  - [ ] settings;
  - [ ] screenshots;
  - [ ] recorder export;
  - [ ] frame-time percentiles;
  - [ ] peak memory;
  - [ ] freeze timestamps;
  - [ ] 30-minute stability result.
- [ ] Proposed targets reported honestly:
  - steady 30 FPS;
  - world-entry stall under 1 s;
  - no later freezes of 1 s or more;
  - touch feedback under 65 ms.

  Steering response is tested separately.
- [ ] Driving measured on its own (still unmeasured on the low profile).
- [ ] Graphics standard of 21 Dec 2026 kept on every profile. Any trade of looks for speed is offered to the owner as an
      option.
- [ ] Fresh install and update with preserved saves.
- [ ] Launcher icon, favicon and licence notices checked on the phone.
- [ ] Only devices and modes with supporting evidence are approved. Failed scenes are listed by location and
      reproduction steps, with one named owner for each fix.
- [ ] Server load measured with 1, 5, 10 and 20 clients (Crusher M6).
- [ ] Each milestone classified with Crusher's words: verified in play / isolated test only / snapshot only / incomplete /
      blocked (Crusher M6; integration plan §3b).
- [ ] Joint acceptance by Crusher and the owner.
