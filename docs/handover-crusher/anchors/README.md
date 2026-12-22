# Interaction anchors for the server (version 2, 22 Dec 2026)

**For Crusher.** This is the list of places in the game where something happens: interaction points, entrances, spawn
points and vehicle seats. It is the export the M0 review asks for (register FND-13; integration plan I-03;
`MILESTONE_ACCEPTANCE_CHECKLIST.md` M0, "Versioned lists sent to Crusher").

- **File:** `anchors-v2.json` (use this one). `anchors-v1.json` is kept unchanged for reference: v2 has the same 69 ids
  and identical positions, and adds two fields.
- **Made by:** `node tools/export/export-anchors.mjs`
- The script reads the client's own data modules. It holds no copy of their numbers, so running it again always
  matches the code.

## What it contains (counted from the file)

| Group | Count | Notes |
|---|---|---|
| Anchors | 252 | v1's 69 (estate, New Dawn, Room 7, spawns), plus 183 in Wuse II (v2) |
| … Wuse II model sites | 47 doors, 47 room entries, 47 room exits, 37 counters | The owner's building models and generated rooms on real OSM buildings: banks, hotels, clubs, the market, properties for sale (`world/wuse2/modelSites.ts`, `interiors/roomLayout.ts`) |
| … Wuse II flagship venues | 5 | Fictional businesses on real OSM footprints (`world/wuse2/flagshipVenues.ts`) |
| Rigged vehicles | 20 | The 15 city vehicles, plus 5 uploaded cars that are restricted (licence) and must never ship |

Each anchor has these fields:
- `id`: stable and unique. The script fails on a duplicate.
- `kind`
- `world` and `level`
- `x`, `z` and, where the game stores one, `y`
- `yaw` and `radius` where defined
- the building's local point
- the source file
- **v2:** `answersIn`, the location where the interaction actually answers (`wuse-2` or `abuja-estate`)
- **v2:** `estateFrame` (`s`, `u`) on every `estate.*` anchor: its position in the estate's own street frame

The file also records the commit and the SHA-256 of every source file. You can tell whether the code has moved since
the export.

## Frame

The frame is the **Abuja frame of the one-city world** (location `wuse-2`):

- metres; x east, z south, y up;
- yaw in radians about +y.

The estate's buildings are converted from its own street frame with `estateToAbuja`
(`apps/client/src/world/link/abujaLink.ts`).

- **`y: null`** means the game sets the height from the ground when it places the player. It is not guessed.
- **Level:** every point is `ground` today. Multi-level surfaces are not in play.

Vehicle seats are in vehicle-local metres: x right, y up, z forward. The cars are left-hand drive, so the driver is
on +X.

## Checks made on 22 Dec

- No missing or non-numeric positions.
- Every building's points fall in one small cluster at its own place:
  - New Dawn copies inside the New Dawn plot;
  - estate buildings along the estate street.
- The estate shop's door is 15.8 m inside the estate gate.
- The wake-up spawn is exactly at Room 7's mattress approach point.

## Checked in play (22 Dec, v2)

Browser, portrait 390×844, main folder, dev server, with all other sessions holding saves. A scratch test stood the
player at each of the 69 points and recorded the buttons offered. 1 run, 0 console errors.
Evidence: `.local/evidence/m1-22dec/anchors-walk/` (`result.json` and one screenshot per anchor).

| Group | Anchors | Result |
|---|---|---|
| New Dawn interactions | shop counter (Talk to Mama Chidi, Counter), 3 shelves, restaurant counter (Order food), Room 7 light, trunk, chair, mattress, the wake-up spawn | **Confirmed**: each answers at its point. The sit and lie seats stand 0.5–0.58 m off (the furniture pushes the player beside it) |
| Gated by game state | No. 12's switch, storage and bed (not owned); restaurant tables (no order); parcel desk (no parcel) | Position confirmed; the action needs the state first, as expected |
| **Estate copies (44, `estate.*`)** | shops, kitchen, starter home, clinic, market, supermarket, store, hospital, offices, villa, farmhouse, apartments, red-house, haven, hearth, reset spawn | Positions land exactly, but **at the one-city x/z in Wuse II these buildings are shells and nothing answers.** Their stations answer only in the Abuja Estate location (`estateFrame`) or in the New Dawn copies (`gameplay/interactions.ts`, `nearbyInteractables`). v1 wrongly implied they work in Wuse II; v2 marks them `answersIn: "abuja-estate"` |
| New Dawn doors | 4 doors | Not reached: a long jump with the test hook landed 663–692 m away at the same spot (y −16.57). The counters inside, reached by a short step, were exact. Unexplained; see Known gaps |

**Server rule advice:** check a player's position against `x`/`z` only where `answersIn` is `wuse-2`. For the estate,
use `estateFrame` in the Abuja Estate location.

## Wuse II points (added in v2): read before using them

- **Doors are nominal.** At run time the game moves a site's door point up to 8 m out from the walls until it stands
  on open ground (`Wuse2ModelSites.tsx`, `doorAt`). Allow for that in any distance check.
- **Room points** use each room's own frame. The room's floor height is set at run time, so `y` is null.
- **Three clubs** (CAGE CLUB, Nevada Lifestyle, Hustle & Bustle) use the owner's interior models where those local-only
  files are present (development and the Android performance build). Their bar and exit then come from the model.
  Builds without the files, including release, use the generated room listed here.
- **Checked in play (22 Dec, browser portrait, one run of 15.2 min):** 50 of the 52 doors and venues answer at their point
  (the msite_* or flagship_* button shows, the player within 3 m). Two were not reached by the test travel, so they are
  unconfirmed: `w2-shop-1274785876` (corner shop) and `w2-prop-farmhouse`. Rooms (22 Dec, one run, 36 of 47 sites recorded before the page reloaded itself):
  - **28 generated rooms: entry, exit and counter match the export exactly (0.00 m), and the counter and leave buttons
    work.**
  - **3 clubs** with the owner's interior models were 7–33 m off, as expected: the export lists the generated room that
    builds without those local-only models use.
  - **Not entered:** the properties for sale (offices, hospital, nl-bank-01) need ownership first. The two corner shops
    were missed by the test (the travel fault in `CURRENT_DEVELOPMENT_STATUS.md` §8, or timing).
  - **Not yet reached:** 11 sites after the reload.
  Evidence: `.local/evidence/m1-22dec/w2rooms/`. Evidence: `.local/evidence/m1-22dec/w2doors/`.
- `interactions` lists the game's interaction ids at each point.

## Known gaps (next version)

- **Wuse II shop copies** (`wuse2CopyPlan.ts`): its import without a file extension only resolves under Vite, so the
  exporter can't read it yet.
- **New Dawn doors by long jump.** Travelling with the dev hook to a New Dawn door lands far away. Find out whether
  a player can hit this (a map pin or a saved position at a door) before relying on the door points.
- **Vehicle boarding and exit points.** These are derived at run time from the fleet specs (`vehicleAdapter.ts`). The
  lane-aware exit is still requested.
- **NPC posts and taxi kerb points.**
- **One uncommitted source.** `starterHome.ts` has uncommitted changes, and so does the wake-up formula in `App.tsx`.
  If those change before a commit, run the export again.
