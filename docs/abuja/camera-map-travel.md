# Camera, map, Locations and Travel (2026-10-25)

## First-person camera

- **Default walking view.** First person is the default when walking. The choice is remembered on the device (`localStorage` `naija-life-3d.cameraMode`; store in `engine/camera/cameraMode.ts`).
- **Switching views:**
  - **C** on the keyboard;
  - the 👁 1ST / 🎥 3RD button beside Sprint (`data-testid="camera-toggle"`), 52 px, shown on touch layouts and desktop alike.
- **Implementation:** `engine/camera/ThirdPersonCamera.tsx`.
  - **Eye position:** 1.62 m above the feet, or 1.15 m when seated. The height is smoothed over kerbs and steps.
  - **Look controls:** the same yaw and pitch input as third person (mouse drag, touch camera zone). Pitch is limited to −69° … +74°. Reset (R) levels the view.
  - **Switching keeps the view direction.**
- **No body in view.** The character is not drawn in first person (`character/LocalPlayer.tsx`), so no head or hair blocks the view.
- **Collision:**
  - **Walls:** the eye sits over the player's collision capsule, so it is always as far from walls as the body (≥ 0.35 m, beyond the 0.2 m near plane).
  - **Ceilings:** indoors, the eye is kept 0.15 m under the ceiling (`physicsWorld.ceilingAt`).
- **In a vehicle** the exterior third-person view is always used; there is no interior camera yet.

## Wuse II map and minimap

- **One source of map data.** `world/mapData.ts` holds the map of the loaded geographic district. `Wuse2World` publishes it on load and clears it on leave:
  - OSM road centrelines and names (VERIFIED);
  - road widths (ESTIMATED);
  - the data bounds (the mapped, playable area);
  - the vertical-slice places (generic, TYPICAL);
  - road exits where OSM roads leave the mapped area.
- **Shared readers.** The minimap and the Locations app both read it, so nothing is duplicated. The navigation marker is one store (`world/waypoint.ts`).
- **Minimap** (`ui/GeoMinimap.tsx` + `ui/GeoMap.tsx`):
  - **Look:** the same circular frame, size, green border and colours as the Abuja Estate minimap, but north-up.
  - **Content:**
    - roads with sidewalk casing;
    - up to two street names (the nearest);
    - the area outside the data shaded, with the mapped-area edge dashed;
    - place markers, the player arrow, and the red marker pin (or an edge arrow when off-map).
  - **Zoom:** − / + (40, 80, 160 m), 44 px targets.
  - **Tap** to open Locations. Reaching the marker (8 m) clears it, with a notice.
- **Abuja Estate** keeps its own street-aligned minimap (`ui/Minimap.tsx`) unchanged. It is fictional and has no geographic coordinates.

## Phone apps

- **📍 Locations** (`ui/phone/LocationsApp.tsx`):
  - **Current location:** district, nearest street (OSM name), and latitude/longitude from NL-WUSE2-TM. In Abuja Estate it shows the estate place name and says it is fictional, with no coordinates.
  - **Map:** Wuse II at 80 / 160 / 320 m. Tap the map to drop a marker (inside the mapped area only). Road exits are marked. The data source is stated.
  - **Destinations:** the places in the district, with distance and a Mark button.
  - **Abuja districts** from the registry:
    - the current one ("You are here");
    - playable ones (Go — free);
    - planned ones (Coming soon).
  - **Local transport** (taxi, bus, keke): coming soon.
- **✈️ Travel** (`ui/phone/TravelApp.tsx`):
  - **Interstate only.** Lists the 36 states and the FCT from `packages/shared/src/statesRegistry.ts`. The FCT is current.
  - **Everything else is "Coming soon"**: no buttons, no charges, no capitals, routes or fares claimed.
  - Activating a state is a deliberate registry change (`status: 'available'` plus an arrival district) and needs approval.
- **Removed:**
  - the pause menu's "Travel…" and its modal;
  - the Wuse II taxi rank's paid ride. The taxi rank is now interaction level 1 and points to the Locations app.
- **Wallet and saves are unchanged.**

## Connected Abuja (preparation)

`packages/shared/src/streaming.ts` provides pure queries on the shared NL-WUSE2-TM frame:

- `edgeDistance` and `nearestSide` against a district's data bounds;
- `roadExits`: where road centrelines leave the mapped area;
- `districtsNear`: the districts a streaming loader should have loaded around a point;
- `streamDecision`: inside / near an edge (and what lies beyond) / outside.

Today only Wuse II has bounds. Beyond every edge is therefore "unmapped": the player is held at the edge by the Wuse II bounds collider, and the HUD says "Edge of the mapped area … the rest of Abuja isn't built yet". When a neighbouring district gets data and bounds in the registry, `streamDecision` returns it, and the loader can stream it in at the edge instead of using a loading transition. Planned districts claim no bounds (a registry test checks this), so no coverage is invented.

Abuja Estate stays a separate fictional world with its own frame. Moving to or from it is a free loading transition from the Locations app.
