# Wuse II geographic data

Everything here feeds the `?greybox` inspector and, later, the real Wuse II world. **Nothing in the repo
claims geographic accuracy until a dataset built from real data has been checked.**

## Status

| Item | Status |
|---|---|
| Relation `12200353` | **Unverified.** Run the discovery step and read `processed/discovery-report.md`. |
| Aminu Kano Crescent / Alexandria Crescent / Monrovia Street | **Unverified.** The discovery report states which exist in OSM. |
| Benchmark dataset | **Not yet downloaded.** `apps/client/public/greybox/world.json` does not exist. |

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
    powershell -ExecutionPolicy Bypass -File tools\geo\fetch-overpass.ps1 -Stage discovery
    node tools/geo/discover.mjs              # prints and saves data/wuse2/processed/discovery-report.md

    # 2. Download the 300 m benchmark window around the centre the report computed
    powershell -ExecutionPolicy Bypass -File tools\geo\fetch-overpass.ps1 -Stage benchmark -CenterLat <lat> -CenterLon <lon>

    # 3. Build, validate and publish to the viewer
    node tools/geo/build-world.mjs           # writes data/wuse2/processed/world.json and apps/client/public/greybox/world.json

    # 4. Look at it
    npm run dev                              # then open http://localhost:5173/?greybox

`npm run geo:test` runs the projection and converter tests (they use synthetic data, never real Wuse II data).

## Provenance and confidence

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
