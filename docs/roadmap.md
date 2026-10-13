# NAIJA Life — Roadmap

Status words used here:

- **Working**: implemented and checked in the browser.
- **Foundation**: data model, UI flow and rules exist, but they wait on assets or a service.
- **Blocked**: needs a model, garment or service that the project does not have yet.
- **Planned**: not started.

## Done

| Area | Status | Notes |
|---|---|---|
| Rigged playable character (male) | Working | `naija_citizen_9ja.glb`, Mixamo 65-joint skeleton. Walk clip; sprint and idle are temporary substitutes (see `docs/character-9ja-clip-audit.md`). |
| Wuse 2 street, free roam, camera, collision | Working | `docs/street-life-reconstruction.md` |
| Mobile controls (portrait and landscape, joystick and camera multitouch) | Working (emulation) | Not yet checked on a physical phone. |
| Delivery job, wallet, Bag | Working (local demo) | Local, not server-secured. `docs/backend-economy-interfaces.md` |
| Enterable shop: Mama Chidi's, basket and checkout at the counter | Working (local demo) | Reusable building and interaction code in `world/buildings` and `gameplay/interactions.ts`. |

| Enterable restaurant: Iya Bisi's Kitchen (takeaway, dine-in at an assigned table, eat from Bag or table) | Implemented; live gameplay and in-world mobile acceptance pending. | Checks so far used manually advanced frames or isolated panel layouts, because the browser pane wasn't rendering; they don't count as acceptance. How to test live: `docs/testing-on-devices.md`. Seated dining and eating gestures are **pending**: the character has no sit/eat clips (only a walk cycle). Food is eaten standing, with UI feedback. Paid orders aren't refundable in the demo; uneaten dine-in food is packed into the Bag when you leave. |
| Starter home: No. 12 (free, local demo): gate, living area, kitchen, bedroom, bathroom, light switch, storage cupboard, Home app, minimap marker | Implemented; desktop checks done with manually advanced frames; live gameplay and in-world mobile acceptance pending. Physical-phone testing pending. | Sitting, lying down and sleeping are **pending**: the character has no sit, lie or sleep clips. Ownership and storage are local demo state; the server requirements are in `docs/backend-handoff.md` §6. |
| Street vehicles: the nine supplied models (registry, near/far detail, instancing, colliders) | Implemented; desktop checks with manually advanced frames; live and mobile performance pending | No driving, no entry/exit yet. Enter/exit test vehicle: Mercedes W201. Licence: the Buick is CC-BY-NC-SA (non-commercial); the Corolla and Hiace are unverified. See `docs/vehicles.md`. |
| Vehicle entry/exit (Mercedes W201 `p11` only; no driving) | Implemented; desktop live and manual-frame checks done; mobile layout checked in emulation; physical-phone acceptance pending | Character hidden while inside (no sitting clip, no separate doors). Driving, wheel rotation and doors come later. See `docs/vehicles.md`. |

## Current milestone: character creation and clothing

Full design: `docs/character-and-clothing.md`.

| Item | Status | Blocker / next step |
|---|---|---|
| Body type choice: male and female | Foundation | Male is playable. Tapping Female is refused with a message until a rigged female model is supplied; the selection never switches silently. |
| Preset appearance (no photo) | Working | Uses the current male model. |
| Face photo: consent, capture or upload, preview, replace, remove, retry | Working (local only) | The photo stays in browser memory and is never uploaded. |
| Personalised likeness generation | Blocked | Provider adapter exists. No provider is connected, so the UI says "unavailable" and never fakes a result. Needs a free or self-hosted provider and a backend. |
| Starter outfits (3 per body type) | Foundation | Catalogue defined. No garment assets yet, so 3D previews are disabled and marked "asset missing". |
| Wardrobe app: starter, owned, for sale; buy, select, clear | Foundation (local demo) | Selecting is recorded as *selected*; the model visibly keeps its built-in red suit. Outfits without garment models are "Coming soon" and can't be bought (a dev-only switch allows test purchases). |
| Server ownership and purchase rules | Planned | Specified in `docs/character-and-clothing.md`. |

## Paused

- **Stage 2 acceptance:** a full journey with ordinary controls, a recording, and a PASS/FAIL report.
- **Stage 3 multiplayer backend handoff:** two-player room joining, movement sync, nearby chat, disconnect and reconnect.

## Next (planned, in rough order)

1. Rigged female base model on a compatible skeleton (see the asset requirements).
2. Garment assets for the six starter outfits, skinned to the shared skeleton.
3. Proper idle and run clips for the male model.
4. Backend: accounts, wallet ledger, ownership, checkout and outfit purchase (server-authoritative).
5. Likeness provider integration (only if a free or self-hosted option meets the privacy rules).
6. Server-side ownership and storage for the starter home (handoff §6).
7. Multiplayer (Stage 3).

## Out of scope for now

- Car entry.
- Restaurant and home gameplay.
- New cities.
- Politics and family systems.
