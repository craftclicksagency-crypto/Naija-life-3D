# Naija Life 3D — Frontend Roadmap After Integration Audit

## First milestone after approval: visual launcher adoption

1. Adopt the incoming `GameLauncher` opening experience behind the existing authoritative account/session client.
2. Keep the current `App` gameplay scene, movement reconciliation, and server-authoritative interactions intact.
3. Replace incoming SQLite account calls with the compatibility facade; do not ship two account flows.
4. Integrate save/continue UI through the server-validated save projection.
5. Add mobile launch, resume, safe-area, network interruption, and sign-out tests.

## Next frontend slices

- Verify and register new character/clothing/vehicle assets with stable shared identifiers.
- Add capability metadata and child-safe filtering to character selection and NPC presentation.
- Integrate bus, police, public transport, and motorcade visuals after occupancy/mission contracts pass.
- Reconcile `App.tsx`, `main.tsx`, vehicle systems, and save files in small reviewed patches.
- Run model-byte/LFS checks, asset licensing review, low-end Android performance checks, and regression screenshots.
- Continue graphics/mobile quality work only after the integration gate is closed.
