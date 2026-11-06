# Connected Abuja, national places and journeys (2026-10-26)

## Abuja Estate ↔ Wuse II by road: the Estate Link

**Abuja Estate is fictional**, so its position and the road to it are artistic choices. They are labelled `ARTISTIC` in the development metadata (`apps/client/src/world/link/abujaLink.ts`, `LINK_METADATA`) and drawn on the map in a separate dashed amber style as "Abuja Estate (fictional)" and "Estate Link Road (fictional)". Neither is presented as a real Abuja road or place.

| | |
|---|---|
| Where it joins Wuse II | The OSM end of **Dokolo Close** (way 995454713) at (−1840.67, −1001.18), 6 m past the edge of the Wuse II data. The point is exact, so it is a real junction in the road graph |
| Route | It continues Dokolo Close's heading, then turns 50° away from the real house at the end of the close. It runs 85 m to the gate, bends 30°, then runs 110 m to the estate street at s = −36 |
| Real features | None moved or altered. The corridor stays ≥ 13 m from every real building and touches no other OSM road (`tests/geo/estate-link.test.ts`) |
| Inside the Wuse II data | The OSM way of Dokolo Close continues to the data edge, but the GEO-3A road surface stops 7 m short. The link paves that stretch on the terrain, without walls, and its drivable area overlaps the end of the existing surface by 5 m |
| Abuja Estate | Unchanged: every street point is within 1 mm of where it was. Its street frame simply continues straight behind the street (s < −60) |
| Cross-section | 7 m carriageway with centre dashes and edge lines, kerbs, 2.4 m sidewalks, 5.5 m verges with trees and streetlights, rendered walls, open ground beyond. A gate arch over the road reads "ABUJA ESTATE" / "WUSE II" |

### The transition (a road-aligned streaming transition)

- **How it swaps:** each world draws its own side of the link plus a 28 m stub past the gate. Crossing the gate line (with a ±0.6 m margin so it never bounces) hands over to the other world at the same place, height and heading. The camera keeps its pitch and looks the same way; walking or sprinting carries on.
- **Preloading:** approaching the gate from the estate preloads the Wuse II chunk.
- **What the player sees during the swap:** a short "ESTATE LINK ROAD · Entering …" banner over a dimmed view, not a menu.
- **Measured** (dev build):
  - Wuse II → Abuja Estate: ≈ 2.8 s;
  - Abuja Estate → Wuse II: ≈ 3.2–3.7 s.
- **Limitation:** the two worlds are not rendered at the same time. Their physics, ground and frames are separate scenes, and on an HD 530/620, Wuse II's full world plus the estate together would cost more than the frame budget allows. The transition is therefore a short loading swap at the gate rather than seamless streaming. The bend at the gate keeps each side from seeing the other, which hides the swap.

### One road network (`world/link/abujaNetwork.ts`)

- **Contents:** the Wuse II OSM streets, the link and the estate's main street, in one frame (NL-WUSE2-TM world metres). It loads from the street-map file, so routing works in either area without the Wuse II chunk.
- **Used by:** walking guidance, taxi fares and rides, My Car routes, auto drive, the minimaps and the full map.
- **Tested** (`tests/geo/abuja-network.test.ts`):
  - walk and drive routes exist in both directions;
  - auto drive crosses the link both ways;
  - scripted manual driving gets through the link, and a hard turn is stopped at the road edge;
  - all on the same car physics, on the carriageway, never in a building.

## National places registry

`tools/geo/fetch-places.mjs` → `tools/geo/build-places.mjs` → `apps/client/public/geo/places/`. It is reproducible, OpenStreetMap only, and ODbL with "© OpenStreetMap contributors" shown on the map.

- **Taken:** only *named* OSM features in the listed tag groups. Ways and relations come as their centre.
- **Classified** from tags into the map's categories and subcategories:
  - Bank, Microfinance bank, ATM, Hospital, Clinic, Pharmacy, Diagnostic centre;
  - Hotel, Guesthouse, Resort, Swimming pool, Restaurant, Café;
  - Buka and Suya spot (by name or cuisine), Lounge, Market, Shopping mall, Supermarket;
  - Filling station, Factory, Warehouse, Industrial estate, Workshop, Office;
  - School, University, Police station and other public services;
  - Bus/rail/ferry terminal, Airport;
  - Museum, Monument, Historic site, Stadium, Park, Garden;
  - Mosque/Church (only with Wikidata or a cathedral/mosque building), Roundabout, Bridge.
  - Places with a Wikidata id count as *major* landmarks.
- **Deduplicated:** same name and category within 120 m (400 m for bridges and roundabouts).
- **Associated** with a state (point in polygon), an FCT district, and the nearest city or town (within 15 km).
- **Never invented:** names, positions, Wikidata ids and opening hours are exactly the OSM tags (tested). Nothing else (phone numbers, ratings, hours not in OSM) is used.
- **Files:**
  - `index.json`: coverage per state and category, totals;
  - `landmarks.json`: the national landmark layer;
  - one `ng-<iso>.json` per state.
- The map fetches the landmark layer at open, the player's state at once, the states in view from state zoom, and all states when the player searches.
- **Coverage, sources and gaps:** see [places-coverage.md](places-coverage.md). In summary: 18,133 places in all 37 states, 1,655 landmarks and 340 industrial places. The landmark, industry and Abuja-detail groups come from the Geofabrik extract, because the public Overpass server was at capacity. OpenStreetMap's coverage of Nigeria is incomplete and uneven: Abuja and Lagos are much better mapped than most states, and many real places are missing. The map says "Places mapped in OpenStreetMap … Not every place is mapped yet."

## Journeys

- **Destination card:** name, category, area, whether a journey can start, the distance along the road, and walking and taxi times. A dashed route preview is drawn on the map. Opening hours appear only when OSM has them.
- **Reachable places:** those in Abuja Estate or Wuse II, from either area, since they are joined by road. Everything else (Wema Bank in Kaduna, a market in Kano) is map-only: it can be explored but never travelled to.
- **Walking:** the route and marker are drawn on both minimaps. Routes are re-planned when the player strays more than 25 m, including across the link, and arrival is detected at the roadside point in front of the place.
- **Taxi:**
  - the fare comes from the route, and the wallet is checked;
  - booking → pickup → get in (fare charged once) → ride along the actual connected route → arrival, in the other area if needed;
  - cancellation before boarding is free, and an interrupted ride is refunded once.
  - **There is no taxi vehicle**, so the ride is a journey screen along the route.
  - A taxi vehicle plugs in through `taxiVehicle.provider` in `gameplay/localTransport.ts` (available / ride(route, done)) without changing the trip or payment logic.
- **My Car:**
  - **Ownership:** checks ownership, the installed model, availability and location, and lets the player choose among owned cars (My Cars app). Nothing is ever given away.
  - **Model check:** a model counts as installed only if it is registered through the **vehicle adapter** (`world/vehicles/vehicleAdapter.ts`). The old models never count.
  - **Drive myself / Auto drive:** set the route and marker. Auto drive starts only while the player is seated in their drivable car.
  - **Not yet demonstrated in play:** no approved drivable vehicle exists, so the in-game manual and automatic driving are untested in play. They are tested headless only.
