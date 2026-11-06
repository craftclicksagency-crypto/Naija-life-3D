# National places registry: sources, coverage and gaps (2026-10-26)

`apps/client/public/geo/places/` holds 18,133 named places. Every record is an OpenStreetMap feature with its own `name` tag, and the record's name, position, Wikidata id and opening hours are copied from OSM unchanged. Nothing is invented. Coverage follows OpenStreetMap, which is incomplete and uneven in Nigeria. The map says so ("Not every place is mapped yet").

## Sources and licences

| Groups | Source | Retrieved | Licence |
|---|---|---|---|
| finance, health, hospitality, food, leisure, shopping, fuel, education, public, transport | Overpass API (`https://overpass-api.de/api/interpreter`), national query or state by state (`tools/geo/fetch-places.mjs`) | 2026-10-26 | ODbL 1.0, © OpenStreetMap contributors |
| landmarks, industry, abuja (FCT detail) | Geofabrik daily extract `https://download.geofabrik.de/africa/nigeria-latest.osm.pbf` (OSM data up to 2026-10-25 21:21 UTC; 712 MB; MD5 `365dca8798788bd90a8c1d8b0d3aac04`, verified), filtered locally (`tools/geo/extract-places-pbf.mjs`) | 2026-10-26 | ODbL 1.0, © OpenStreetMap contributors |

- **Why the second source:** the public Overpass server rejected the landmark and industry queries (502 "at capacity", connection failures). Its notice asks automated users to work from a local copy.
- **The Geofabrik extract:** it is the standard OSM country extract, read with a dependency-free PBF reader. The groups use the same tag filters as the Overpass script. Ways and relations are placed at the centre of their bounding box, as with Overpass `out center`.
- **Resumable:** the download resumes (`curl -C -`), and is checked against Geofabrik's MD5. The extractor checkpoints its way/relation passes per extract checksum, and the Overpass groups that succeeded were not downloaded again.
- **Recorded:** every raw file is listed in `data/geo/manifest.json` with its source, query or filter, licence and SHA-256.
- **Reproduce:**
  ```
  curl -L -C - -o data/geo/raw/extract/nigeria-latest.osm.pbf https://download.geofabrik.de/africa/nigeria-latest.osm.pbf
  node tools/geo/extract-places-pbf.mjs            # landmarks, industry, abuja
  node tools/geo/build-places.mjs
  npm run test:geo
  ```

## What each group takes (named features only)

- **landmarks:**
  - tourism attraction, museum, gallery, viewpoint, zoo, theme park, artwork;
  - every `historic` feature;
  - places of worship with a Wikidata id or a cathedral/mosque/church building;
  - roundabouts;
  - bridges on motorway, trunk, primary and secondary roads.
- **industry:** works, `industrial=*`, industrial land use, warehouse and industrial buildings, crafts, and company, industrial and logistics offices.
- **abuja:** within the FCT, every named amenity, shop, tourism, leisure, historic, office, craft or healthcare feature. This is the detail layer for Abuja.
- **Classified elsewhere:** markets, malls, stadiums, parks, universities, pools, recreation centres, filling stations, banks, health, hotels, food and public services come from the other groups.

## Quality rules

These features are tagged but left out, because the name is not the place's own. They are counted in `index.json` → `excluded`.

| Rule | Left out |
|---|---:|
| A bridge segment whose name is the road's ("Ring Road"), not a bridge name | 1,576 |
| A roundabout named only after a road ("Gombe - Biu Road") | 61 |
| A gazetteer (GNS) import of a natural feature mis-tagged as a company ("Bruce Shoals") | 3 |

- **Duplicates:** 612 were merged (the same name and category within 120 m, or 400 m for bridges and roundabouts). For example, "King's Square" in Benin City is mapped both as a park and as the roundabout.
- **Outside the states:** 6 features fall outside the state polygons and are left out.

## Totals

- **Places:** 18,133.
- **Landmarks:** 1,655 (133 major, with a Wikidata id; 1,522 minor). The national landmark layer (`landmarks.json`, shown from state zoom) has 2,759 entries, because it also includes markets, malls, stadiums, universities and transport terminals.
- **Industrial places:** 340:
  - Industrial estate 144, Factory 69, Workshop 75, Industrial building 45, Warehouse 7;
  - plus 267 company offices and 894 filling stations in "Business & industry".

**By category:**

| Category | Places |
|---|---:|
| Hospitals & pharmacies | 5,554 |
| Schools & public services | 3,301 |
| Hotels & guesthouses | 2,159 |
| Landmarks (minor) | 1,522 |
| Business & industry | 1,501 |
| Restaurants & cafés | 1,180 |
| Shops & markets | 1,005 |
| Banks & ATMs | 888 |
| Transport terminals | 482 |
| Recreation | 373 |
| Major landmarks | 133 |
| Other places | 35 |

**Landmark subcategories:**
- Park 340, Church 298, Historic site 104, Mosque 73, Tourist attraction 69, Monument 61, Roundabout 50, Garden 34, Public artwork 30, Museum 25, Bridge 23, Place of worship 11, Viewpoint 9, Theme park 8, Gallery 6, Zoo 6.
- Universities (263), colleges (163) and stadiums (80) are also landmarks.

**Also on the map:** markets 480, shopping malls 142, embassies 78.

**By state** (places · landmarks · industrial):

| State | Places | Landmarks | Industrial |
|---|---:|---:|---:|
| Lagos | 2,486 | 278 | 73 |
| Federal Capital Territory | 1,236 | 158 | 22 |
| Kano | 1,142 | 69 | 1 |
| Edo | 1,036 | 102 | 22 |
| Delta | 932 | 68 | 15 |
| Borno | 912 | 106 | 8 |
| Rivers | 853 | 53 | 38 |
| Bauchi | 829 | 31 | 0 |
| Ogun | 779 | 25 | 13 |
| Plateau | 768 | 38 | 15 |
| Kaduna | 732 | 83 | 20 |
| Enugu | 613 | 57 | 6 |
| Oyo | 607 | 74 | 10 |
| Bayelsa | 590 | 24 | 2 |
| Adamawa | 579 | 8 | 1 |
| Ondo | 468 | 20 | 11 |
| Gombe | 456 | 49 | 9 |
| Kwara | 442 | 109 | 8 |
| Niger | 355 | 17 | 8 |
| Osun | 335 | 49 | 6 |
| Yobe | 298 | 3 | 3 |
| Imo | 250 | 52 | 12 |
| Sokoto | 198 | 3 | 3 |
| Kebbi | 186 | 6 | 0 |
| Anambra | 137 | 31 | 4 |
| Zamfara | 132 | 3 | 1 |
| Katsina | 128 | 22 | 4 |
| Nasarawa | 105 | 16 | 1 |
| Cross River | 87 | 15 | 3 |
| Kogi | 83 | 11 | 7 |
| Akwa Ibom | 74 | 17 | 6 |
| Ebonyi | 73 | 14 | 2 |
| Abia | 67 | 11 | 2 |
| Ekiti | 54 | 13 | 2 |
| Benue | 42 | 9 | 2 |
| Taraba | 37 | 8 | 0 |
| Jigawa | 32 | 3 | 0 |

## Unresolved gaps

- **OpenStreetMap coverage itself:**
  - **Sparse states:** Jigawa, Taraba, Benue, Ekiti, Abia, Ebonyi, Akwa Ibom and Kogi each have fewer than 90 named places.
  - **Few landmarks:** Yobe, Sokoto, Zamfara, Jigawa and Kebbi have 3–6 each.
  - **No named industrial sites:** Bauchi, Kebbi, Taraba and Jigawa.
  - **Not filled in:** these gaps reflect what is mapped. Nothing has been added to fill them.
- **Neighbourhoods:** named neighbourhoods and villages are on the map for the FCT only (`ng-fct.json`). Other states show cities and towns, not neighbourhoods.
- **Industry:** few factories and warehouses in Nigeria carry a name in OSM (340 industrial places nationally). Most industrial land is mapped without one.
- **Detail that OSM does not hold:** no phone numbers, ratings or verified business details are used. Opening hours appear only where OSM has them.
- **Snapshots differ:** the Overpass groups are a snapshot from 2026-10-26, and the extract groups are OSM data up to 2026-10-25. A full rebuild from one extract would align them.

## On the map

- **When each layer loads:**
  - the landmark layer and the index load when the map opens;
  - the player's state loads at once;
  - the states in view load from state zoom.
- **Search:** a search loads only the states whose search index (`search.json`, 189 KB) can match. For example, "dangote" loads 5 of 37 states (`statesForQuery`, tested never to miss a match).
- **Markers:**
  - landmarks are amber diamonds from state zoom, labelled at closer zooms;
  - every other category is a coloured dot from city zoom.
- **Place detail:** name, OSM subcategory and area, and opening hours where OSM has them.
  - Only places inside a playable area (Wuse II, or Abuja Estate via the Estate Link) offer journeys and route previews.
  - Every other place is "Map only" / "Not open to visit yet".
  - No mapped landmark has a playable 3D model or interior.
