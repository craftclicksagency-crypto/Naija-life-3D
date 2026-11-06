# Naija Life 3D: Abuja multi-district architecture

Naija Life 3D aims to become a geographically grounded recreation of Abuja and the FCT, with districts, landmarks, businesses and services. This stage builds the foundation and the first playable real-world district. It does **not** build the other districts or landmarks.

```
Naija Life 3D
├─ Abuja Estate ............ fictional starter environment (default, unchanged)
├─ Abuja Geographic World .. one coordinate frame (NL-WUSE2-TM) for every real district
│   ├─ Wuse II ............. playable (benchmark area: 600 × 600 m of real map data)
│   └─ Wuse I, Garki, Maitama, Asokoro, CBD, Jabi, Utako, Wuye, Gwarinpa, Guzape, Katampe,
│      Jahi, Apo, Lokogoma, Lugbe … planned (registry records only; no data or bounds claimed)
├─ Shared gameplay systems . player, camera, physics, vehicles and driving, wallet, inventory,
│                            wardrobe, jobs, phone, interactions, services
├─ World registry .......... packages/shared/src/worldRegistry.ts
├─ Places registry ......... packages/shared/src/placesRegistry.ts (+ services.ts)
├─ Location travel ......... App (loading transition) + ui/TravelUI.tsx
├─ Save and load ........... gameplay/saveGame.ts (versioned, local)
└─ World streaming ......... per location: Abuja Estate's own LOD; Wuse II: 60 m cells, worker-built
```

## Layers

| Layer | Modules | Notes |
|---|---|---|
| Data (shared, no rendering) | `packages/shared/src/worldRegistry.ts`, `placesRegistry.ts`, `services.ts`, `geo.ts` | Districts, worlds, coordinate frames, spawns, places, service contracts. Tested in Node. |
| Location state | `apps/client/src/world/activeLocation.ts` | Which district is mounted (`id`, `phase: loading/ready`). Abuja Estate is the default. |
| World loaders | `apps/client/src/world/worldLoaders.ts` | Registry `entry` key → lazy world module. Abuja Estate is mounted directly by App (main bundle). |
| Worlds | `world/streetlife/*` (Abuja Estate), `world/wuse2/*` (Wuse II) | Each registers its own physics (colliders, ground, bounds) on mount and clears it on unmount. |
| Shared gameplay | `engine/*`, `character/*`, `gameplay/*`, `ui/*` | Not duplicated per location. Location-specific data (interactables, vehicle placements) carries a location id. |

## One location at a time

App mounts exactly one world: `StreetLifeScene` for Abuja Estate, or `WORLD_LOADERS[id]` inside `Suspense`. Travel works like this:
1. Save the game.
2. Reset any vehicle occupancy, close the panels and clear the inputs.
3. Set `activeLocation` to `{ id, phase: 'loading' }`. The old world unmounts and clears the physics; the new chunk loads and mounts, then registers its physics.
4. The world calls `onReady`.
5. App places the player at the destination spawn, or at the saved position.

A loading overlay covers steps 2–5. Districts are **not** connected seamlessly: no connecting road or map data exists yet, so travel is always a loading transition.

## Shared systems and how they became location-aware

Every change is additive and backward-compatible; Abuja Estate's paths are unchanged.
- **Physics (`engine/physics/collision.ts`):**
  - new grid colliders: polygon prisms (rotated footprints), wall segments and circles, in an 8 m spatial grid;
  - an optional `cameraFloor`.
  - Box, cylinder, frame and ground-sampler behaviour is unchanged, and a test covers it.
- **Camera (`ThirdPersonCamera`):** uses `physicsWorld.cameraFloor` when a world provides one; otherwise the original fixed 0.4 m.
- **Vehicles (`vehiclePlacements`, `vehicleOccupancy`):** dynamic placements with a world pose and a `drivable` flag. Abuja Estate's placements are static and not drivable, exactly as before.
- **Driving (`gameplay/carPhysics.ts`, `vehicleDriving.ts`):**
  - runs inside the player's seated step;
  - does nothing for non-drivable cars;
  - the location provides the drivable area.
- **Interactions (`gameplay/interactions.ts`):** an interactable may carry a `location` and a world position `at()`. Those without one are Abuja Estate's, in its street frame, as before.
- **Economy (`gameplay/demoEconomy.ts`):** new `servicePurchase`, `payForService`, `snapshot` and `hydrate`; the existing actions are untouched.
- **UI:**
  - The HUD and pause menu take a location label and hide the estate-only tools (minimap, test route, job tracker) elsewhere.
  - The entry screen has a location picker and Continue.
  - The service panel, travel modal and loading overlay are new.

## Where things live

See [world-registry.md](world-registry.md), [coordinates-and-streaming.md](coordinates-and-streaming.md), [places-registry.md](places-registry.md), [interaction-system.md](interaction-system.md), [abuja-estate-preservation.md](abuja-estate-preservation.md), [wuse2-integration.md](wuse2-integration.md), [performance.md](performance.md), [testing-and-known-issues.md](testing-and-known-issues.md) and [district-expansion-guide.md](district-expansion-guide.md).
