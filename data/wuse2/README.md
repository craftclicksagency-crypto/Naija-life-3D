# Wuse II geographic data

Everything here feeds the `?greybox` inspector and, later, the real Wuse II world. **Nothing in the repo
claims geographic accuracy until a dataset built from real data has been checked.**

## Status

Verified from real OpenStreetMap data downloaded by the project owner on 2026-10-18 (Overpass API, ODbL).
The discovery report is `data/wuse2/processed/discovery-report.md` on the owner's machine; the raw downloads are not in git.

| Item | Result |
|---|---|
| Relation `12200353` | **Verified to exist and be named "Wuse II".** `boundary=administrative`, `admin_level=7`, `wikidata=Q59815530`, `description="Phase 1, Cadastral Zone A07, A08"`, `note="Admin level arbitrary"`, `source=https://www.abuja-ng.com/abuja-districts.html`. Bounds: lat 9.0617703 to 9.0886314, lon 7.4565364 to 7.4942602 (about 3.0 km by 4.1 km). **Not an official survey boundary**: its own tags say the level is arbitrary and cite a website. |
| Aminu Kano Crescent | **Exists in OSM**: 4 ways, `secondary`/`tertiary`, `lanes=2`, 8,162 m of way in total. Its junction nodes appear in pairs about 10 m apart, so it is mapped as **dual carriageways**; its two arms are about 1 km apart. Its straight extent is 1,684 m. |
| Alexandria Crescent | **Exists and meets Aminu Kano Crescent** at OSM node 1831001394 (9.0837951, 7.4696236). 4 ways, 839 m, `residential`. |
| Monrovia Street | **Exists and meets Aminu Kano Crescent at both ends**: west end (nodes 1803341289, 1803307274) at about 9.08318, 7.46887; east end (nodes 1803341303, 1803341302) at about 9.08452, 7.47371. 3 ways, 913 m, `residential`. |
| Alexandria to Monrovia | The Alexandria junction and the west end of Monrovia Street are about 107 m apart (computed in NL-WUSE2-TM from the node coordinates). |
| Benchmark window | **Chosen:** centre 9.083089, 7.468576, 300 m square (150 m each way). It holds the Kade Street, Monrovia Street (west end) and Alexandria Crescent junctions of Aminu Kano Crescent's north arm, west to east, each at least 35 m inside the edge. Chosen from junction coordinates only; the road and building geometry has not yet been downloaded or inspected. |
| Benchmark dataset | **Not yet built.** `apps/client/public/greybox/world.json` does not exist yet. |

## Coordinate system: `NL-WUSE2-TM`

Transverse Mercator on the WGS84 ellipsoid (the datum OpenStreetMap uses), centred on the benchmark origin,
scale factor 1, false easting/northing 0. `x` = east, `y` = north, metres. The game scene uses x east, z south.

    +proj=tmerc +lat_0=<lat> +lon_0=<lon> +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m

`tools/geo/projection.mjs` implements it and `tools/geo/projection.test.mjs` checks it against reference values
from PROJ 9.8.1 / pyproj 3.8.0 (worst difference 0.07 mm over 32 points up to about 3 km from four origins).
The Nigeria Mid Belt (EPSG:26392, Minna datum) is deliberately not used: OSM is WGS84 and the Minna to WGS84
shift parameters vary by survey.

## Workflow (Windows PowerShell, from the repo root)

    # 1. Discovery: what are the relation and the streets, and where do real junctions fall?
    node tools/geo/fetch-overpass.mjs discovery
    node tools/geo/discover.mjs              # prints and saves data/wuse2/processed/discovery-report.md
    # By default the window is built around Alexandria Crescent + Monrovia Street. The benchmark chosen for this project
    # also holds Kade Street; to let the report choose around all three use:
    node tools/geo/discover.mjs --require "Kade Street,Monrovia Street,Alexandria Crescent"

    # 2. Download the benchmark window (default 300 m square = --half 150) around the chosen centre
    node tools/geo/fetch-overpass.mjs benchmark --lat 9.083089 --lon 7.468576
    #    saves data/wuse2/raw/benchmark-window.json, benchmark-window.meta.json (server, UTC time, size, SHA-256, query)
    #    and benchmark-window.params.json (centre and half size, read by the builder)

    # If your network blocks the download: print the queries, run the benchmark one at https://overpass-turbo.eu,
    # export the raw JSON, save it (UTF-8) as data/wuse2/raw/benchmark-window.json, then write the matching params file:
    node tools/geo/fetch-overpass.mjs print-queries --lat 9.083089 --lon 7.468576
    node tools/geo/fetch-overpass.mjs write-params --lat 9.083089 --lon 7.468576
    # (the builder refuses a params file that does not match the query that was run; UTF-16 files from PowerShell 5.1 are also accepted)

    # 3. Build, validate and publish to the viewer. Nothing is written if validation fails or Overpass returned an error/empty reply.
    node tools/geo/build-world.mjs           # writes data/wuse2/processed/world.json and apps/client/public/greybox/world.json
                                             # prints a counter for every skipped feature, tag values it could not read, and junctions per road way

    # 4. Look at it
    npm run dev                              # then open http://localhost:5173/?greybox

Run the `node tools/geo/...` commands directly. Through npm the flags need a separator (`npm run geo:build -- --no-publish`); without
`--` npm keeps the flag for itself and the script never sees it. Unknown or misspelled options are refused with a message.

`npm run geo:test` runs the projection, tag-parsing, junction, converter, downloader and discovery tests (they use synthetic data, never real Wuse II data).
If the junctions you asked `discover.mjs` for are further apart than a 300 m window allows, it suggests a larger window (`--half`, up to 400 m each way).
The discovery report prefers junctions where the street's own OSM way shares a node with Aminu Kano Crescent; it only falls back to
an INFERRED or UNSNAPPED candidate (clearly labelled) when no such junction exists.

## Provenance and confidence

`tools/geo/fetch-overpass.ps1` is superseded: Windows PowerShell 5.1 could not negotiate TLS with the Overpass servers.

Every download is saved with a `.meta.json` (query, server, UTC time, size, SHA-256).
Every feature in `world.json` carries `sourceId`, `osmId` and a confidence:

- **verified**: taken directly from a cited source (for example a road centerline, or a width/height OSM tag).
- **estimated**: derived or defaulted (width from `lanes`, a class default, height from `building:levels`, or the
  9 m default when OSM has neither). Press **C** in the viewer to colour by width/height confidence.
- **fictional**: added for gameplay, not from the real world.

OSM multipolygon building relations are counted and skipped, never approximated. Junctions are OSM nodes shared by
two or more roads, not guessed from the drawn geometry.

## Licence and attribution

OpenStreetMap data is (c) OpenStreetMap contributors, available under the Open Database Licence (ODbL) 1.0.
Public use of a game built from it needs a visible "OpenStreetMap" credit linking to
https://www.openstreetmap.org/copyright, and a database derived from OSM data may need to be shared under the
ODbL. Keep OSM-derived files separate from other game data and get legal advice before any public release.

`raw/` downloads are git-ignored (they are reproducible from the saved queries and checksums). Whether to commit
`processed/` is a decision for the project owner.

Reference photos supplied for visual targets are private references only. Do not commit them or use them as textures.
