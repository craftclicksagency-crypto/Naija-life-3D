# National map, local transport and journeys (2026-10-26)

## Data

All national map data comes from **OpenStreetMap** (ODbL 1.0, "© OpenStreetMap contributors", shown on the map). It was downloaded with the user's approval through the Overpass API by `tools/geo/fetch-nigeria.mjs`. Raw files are in `data/geo/raw/osm-ng-*.json`, with SHA-256 entries in `data/geo/manifest.json`.

| File (served from `apps/client/public/geo`) | Built by | Content | Size |
|---|---|---|---:|
| `ng-national.json` | `build-nigeria-map.mjs` | Country boundary, 36 states + FCT (≈1.5 km simplification), 75 cities | 66 KB |
| `ng-states.json` | `build-nigeria-map.mjs` | 37 states (≈150 m), 874 towns | 368 KB |
| `ng-fct.json` | `build-nigeria-map.mjs` | 6 FCT area councils (≈60 m), 21 districts (≈8 m), 85 FCT neighbourhoods/villages | 42 KB |
| `streets/wuse-2.json` + `streets/index.json` | `build-street-map.ts` | The 88 roads the game is built on (converted through NL-WUSE2-TM), 23 named OSM points of interest from the existing Wuse II download | 23 KB |

- Nothing is invented. Every feature keeps its OSM id.
- Places with no OSM boundary (Apo, Lokogoma, Lugbe) have no outline.
- No landmarks or businesses outside Wuse II were downloaded, so the **Major landmarks** category is empty, and says so.

## Full-screen map (`ui/map/FullMap.tsx`)

- **Opening it:**
  - tap the circular minimap;
  - the phone's Locations app: "🗺️ Map", or its search box;
  - the Wuse II taxi rank.
  - The 3D view is paused while the map is open (`frameloop: 'never'`).
- **Rendering:** a 2D canvas with Web Mercator projection, from the whole of Nigeria to street level. No map library, nothing in the 3D scene.
- **Layers loaded by zoom and viewport:**
  - country and states;
  - detailed states and towns;
  - FCT councils and districts;
  - streets and places of playable areas (from the street index, so a new district is added as data).
- **Controls:** pan by dragging, zoom by wheel, pinch, double-click, ± buttons or the keyboard; "My location"; "NG" for all of Nigeria; Esc to close.
- **Live location:** the character's in-game position, never the device's. It is converted from the game coordinates (`worldToGeo`), with the heading arrow updated every frame. The location chip changes with zoom:
  - national: the state;
  - Abuja: the district;
  - street: the road.
  - Abuja Estate is fictional, so it has no marker: the map says it isn't on the real map.
- **Search and categories** (`packages/shared/src/destinations.ts`): districts, cities and towns, neighbourhoods, landmarks, banks, health, hotels, food, recreation, shopping, workplaces, schools and public services.
- **Destination status:**
  - *You can go here* (in the playable area): directions.
  - *In another area* (the playable world isn't loaded): "Go to Wuse II", free.
  - *Not open to visit yet*: map only; no journey can start.

## Local transport (`gameplay/localTransport.ts`)

| Option | Status |
|---|---|
| **Walk** | **Working.** Road-graph route (`world/wuse2/geo/routing.ts`; one-way streets allowed on foot), drawn on the minimap and the map. Re-planned if the player strays more than 25 m; cleared on arrival at the roadside point in front of the place |
| **Taxi** | **Working, as a journey transition.** Fare model in `packages/shared/src/transport.ts`: ₦400 + ₦180/km + ₦15/min, minimum ₦600, rounded up to ₦50. The fare is shown first; nothing is charged on request; cancellation before boarding is free; the fare is charged **once** on boarding (idempotent transaction `taxi:<trip>`); not enough money fails without a charge; an interrupted ride is refunded once. The ride is shown as a journey screen along the planned route, ending at a roadside point clear of colliders. **No taxi vehicle is shown yet:** there are no vehicle models |
| **My Car** | **Prepared, inactive.** Ownership store (`gameplay/vehicleOwnership.ts`, saved with the game, empty by default; "My Cars" phone app). A car is usable only when its model is installed and enabled, it is parked in the current area, and it is not in use. With no owned car the option says "You don't own a car yet." An owned car without an installed model says "isn't available to drive yet". The old models are never used |
| **Drive myself** | **Prepared.** Sets the drive route and marker. Needs an owned, drivable car |
| **Auto drive** | **Controller working and tested headless. Inactive in play** (needs a drivable car). See below |

## Auto drive (`gameplay/autoDrive.ts`)

- **Same physics as the player:** it produces throttle and steer input for the same car physics the player drives (`carPhysics.ts`). It is not a teleport.
- **Lane keeping:** it follows the right-hand lane of a road-graph route (pure pursuit). The lane offset comes from the street each route segment is on, eased over ±15 m.
- **Speed:** it slows for bends, junctions and while settling after a turn, and stops at the destination.
- **Obstacles:** it scans its own lane for obstacles (physics free-space queries) and keeps a gap. After 6 s blocked or stalled, it stops and hands back control.
- **Handing back control:** it stops and hands back control if the car leaves the route or the road. Any player steering or throttle takes over at once; cancelling brakes to a stop.
- **Where it runs:** `vehicleDriving.ts` runs it inside the normal seated drive step, and only while the player is seated in a drivable car.
- **Tests:** `tests/geo/auto-drive.test.ts` drives 8 real Wuse II trips (287–783 m) with building collision. Every trip:
  - arrives;
  - stays within 0.85 m of its lane on straights (worst 0.62 m);
  - never leaves the carriageway, never enters a building, and never collides;
  - keeps to ≤ 30 km/h.
  - It also stops for an obstacle placed on the lane, cancels cleanly, hands back control off-route, and is deterministic.

## Abuja as one geographic world

- **Registry** (`packages/shared/src/worldRegistry.ts`): every Abuja district carries its OSM boundary relation (`osmBoundary`), with names exactly as in OSM. So *Wuse* (Cadastral Zone A02) replaces "Wuse I", and *Garki I* and *Garki II* replace "Garki".
- **Shared frame:** the geo tests check that the game's NL-WUSE2-TM coordinates land in the right state, council and district. The Wuse II spawn is in FCT → Municipal Area Council → Wuse II, and 97 % of the playable area lies inside the OSM Wuse II polygon (3 % is in Mabushi).
- **Moves between districts are free.** A taxi fare pays for the ride, not for crossing a district line.
- **Streaming:** street data is listed in `public/geo/streets/index.json`, and `streaming.ts` decides what to load near an edge. A new district's map layer is added as data, without rebuilding the game. Its playable 3D world still needs a world module.
- **Abuja Estate** stays fictional: no position, no boundary, no coordinates.

## Interstate travel

- The phone's Travel app lists the 36 states and the FCT (`statesRegistry.ts`, keyed by ISO 3166-2 codes that match the OSM boundaries).
- Only the FCT is current. Every other state is "Coming soon": no buttons, no charges.
- Abuja districts never appear there.

## Production wording

Player-facing "demo", "prototype", "test route" and evidence labels were removed. Genuine limitations are still stated plainly:
- single-player for now;
- progress is saved on this device;
- online chat and accounts are coming soon;
- naira is in-game money with no real-world value.

Developer tools and hooks are unchanged and are not in the production build.
