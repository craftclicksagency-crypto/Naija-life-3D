# Abuja Estate: preservation notes

Abuja Estate is the existing fictional playable environment (`world/streetlife/*`, the shop, restaurant, home, vehicles, delivery job and test route). It stays the **default** world.

## What was audited before changing anything

| System | Where | How it works |
|---|---|---|
| App flow | `App.tsx`, `screens/*` | Welcome → character → world entry → world. The Canvas renders behind the menus |
| Scene | `world/streetlife/StreetLifeScene.tsx` | Memoised street; registers colliders through `StreetContent` → `registerStreetPhysics` |
| Player | `character/LocalPlayer.tsx`, `engine/playerMotion.ts` | Camera-relative walking, gravity, step tolerance 0.25 m, recovery to the last safe point |
| Camera | `engine/camera/ThirdPersonCamera.tsx` | Orbit and zoom, obstruction raycast, ceiling clamp, vehicle view |
| Physics | `engine/physics/collision.ts`, `world/streetlife/physics.ts` | Axis-aligned boxes and cylinders in the curved street frame; ground profile sampler |
| Vehicles | `world/vehicles/*`, `gameplay/vehicleOccupancy.ts` | Placed GLB models with LOD; car p11 can be entered and exited; **no driving** |
| Shops, restaurant, home, job | `gameplay/demoEconomy.ts`, `gameplay/interactions.ts`, `world/buildings/*` | One in-memory economy store; street-frame interactables |
| Wallet, inventory, phone | `demoEconomy`, `ui/phone/*` | Same store |
| Game state | In memory | Reset on reload (before this stage) |

## What changed for Abuja Estate

Behaviour is unchanged except for the visible location name:
- **Name:** "Abuja Estate" on the entry badge and picture caption, the HUD (`📍 Abuja Estate · <place>`) and the pause menu. Before, these read "Wuse 2 · Abuja" or "Wuse 2 street". This was renamed after the location system was verified.
- **Entry screen:** a location picker (Abuja Estate selected by default) and a Continue button when a save exists. "Enter World" still enters Abuja Estate by default.
- **Pause menu:** a "Travel…" item.
- **Saving:** autosaves every 10 s, on travel, on leaving and on page hide. A new game starts exactly as before; only Continue restores a save.
- **Code paths that did not change:** physics boxes and cylinders, ground sampling, camera clamp (0.4 m), vehicle placements, entry and exit, interactables, economy actions, scene content and assets. A test covers the physics paths; the game suite covers the rest.

## Verification

- `tests/geo/physics.test.ts`: box and cylinder behaviour unchanged.
- `tests/perf/wuse2-play.spec.ts`: travel to Abuja Estate; estate physics registered (street frame, no grid colliders); spawn; wallet kept; walking works.
- Game suite (`npx playwright test --project="chromium-*"`) compared with the baseline in [test-baseline.md](test-baseline.md); results are in [testing-and-known-issues.md](testing-and-known-issues.md).
