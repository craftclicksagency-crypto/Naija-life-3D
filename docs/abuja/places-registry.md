# Places and landmarks registry

The registry lives in `packages/shared/src/placesRegistry.ts` and is tested by `tests/geo/places.test.ts`.

## Schema (`PlaceRecord`)

| Field | Meaning |
|---|---|
| `id` | Unique place id |
| `name`, `nameEvidence` | In-game name; for fictional places a generic descriptor (`GENERIC_NAMES`) |
| `category`, `subcategory` | See below; the subcategory must belong to the category |
| `district` | District id, or `null` until assigned from source data |
| `latLon`, `locationEvidence` | WGS 84 position, only where sourced; else `null` |
| `sources` | `osm`, `official`, `survey`, `game-design` or `general-knowledge`, each with a reference and retrieval date |
| `geometry` | `osm-building` (OSM id), `osm-element`, `point`, or `null` |
| `exterior` | Asset reference and evidence |
| `interior` | `none` / `planned` / `available` |
| `level` | Interaction level 0–3 (see [interaction-system.md](interaction-system.md)) |
| `services` | Service kinds offered (`services.ts`) |
| `openingHours`, `openingHoursSource` | Only with a source |
| `activities` | Gameplay activities |
| `status` | `not-collected` / `collected` / `in-game` / `interactive` / `playable` |
| `fictional` | True for generic gameplay places that represent a type, not a real business |

**Categories and subcategories:**
- **major-landmark:** national monument, religious landmark, government complex, stadium, major park, bridge or road feature, public attraction.
- **minor-landmark:** junction, roundabout, local park, market, neighbourhood landmark, community centre, distinctive building.
- **financial:** bank, ATM, microfinance, POS kiosk, bureau de change.
- **healthcare:** hospital, clinic, pharmacy, diagnostic centre, dental clinic.
- **hospitality:** hotel, guesthouse, resort, swimming pool, gym, sports centre.
- **food:** restaurant, café, buka, suya spot, bakery, lounge, entertainment venue.
- **commerce:** shopping mall, supermarket, market, retail shop, car dealership, filling station, workshop.
- **industry:** factory, industrial estate, warehouse, logistics depot, construction facility.
- **education-public:** school, university, library, police station, fire station, government office, transport terminal.
- **religious-community:** mosque, church, community facility.

## Evidence rules (`validatePlace`)

- A VERIFIED name or location needs a cited source (OSM, official or survey). A VERIFIED location also needs coordinates.
- Opening hours need a source.
- A NOT_COLLECTED location has no coordinates. A `not-collected` place is not in the game.
- A fictional place must be TYPICAL or ARTISTIC, use a generic descriptor as its name and have no opening hours.
- An interactive place (level ≥ 2) must offer at least one service.

## Import pipeline

`importOsmPlaces(elements, { district, retrieved })` maps Overpass JSON elements to records through tag rules: `amenity=bank|atm|pharmacy|hospital|clinic|restaurant|cafe|fuel|school|police|fire_station|place_of_worship (religion)|marketplace`, `shop=*`, `tourism=hotel|guest_house|attraction`, `leisure=swimming_pool|fitness_centre|sports_centre|stadium|park`, `historic=monument|memorial`, `office=government`, `landuse=industrial`, `building=warehouse`.
- Names, positions and opening hours come **only** from the tags and are marked VERIFIED with the element cited (`node/123`, with the retrieval date).
- Elements without a matching tag are skipped.
- Elements without a name get `nameEvidence: NOT_COLLECTED`.

No OSM point-of-interest extract has been collected for Abuja yet, so no real place records exist. The pipeline is ready and tested on sample elements.

## Records today

- **Wuse II vertical slice:** generic place types, `fictional: true`, TYPICAL. They are not real businesses and have no names. Each sits at a building chosen by rule (OSM commercial/retail tags for shops), with ARTISTIC positions:
  - Provisions kiosk (level 2, shopping);
  - Suya spot (level 2, food);
  - ATM (level 2, banking);
  - Pharmacy (level 1, healthcare interface only);
  - Taxi rank (level 2, transport).
- **Wanted landmarks (`status: not-collected`):** Aso Rock, Abuja National Mosque, National Christian Centre, Eagle Square, Millennium Park, Moshood Abiola National Stadium, Jabi Lake, Wuse Market.
  - Names come from general knowledge, so `nameEvidence: ESTIMATED`.
  - No district, coordinates or geometry are recorded. They must be confirmed from an authoritative source before use.
  - None of them is in the game.
