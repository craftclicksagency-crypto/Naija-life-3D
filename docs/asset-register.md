# Asset Register — NAIJA Life

This file tracks every 3D model, garment and service the game uses or needs.

**Policy:**
- No paid assets or paid services.
- No credentials in the repo.
- Every asset records its source and licence.
- A missing asset is marked **MISSING**. It is never faked with another asset.

Status values:
- **IN USE:** in the game and working.
- **MISSING:** needed but not supplied.
- **UNUSED:** in the repo but not loaded.
- **DEV:** development tool output.

## Characters

| Id | Status | File | Source / licence | Notes |
|---|---|---|---|---|
| `citizen_male` | IN USE | `apps/client/public/models/characters/naija_citizen_9ja.glb` (8.1 MB). Source kept at `assets/source/characters/9ja_life_character_test.glb` (56.2 MB). | "9ja Life character test.glb", supplied by the user (Mixamo Ch20) | Mixamo `mixamorig6`, 65 joints. **Single baked skinned mesh** (27,488 verts): body, head and armoured suit are one mesh, so clothing can't be swapped on it. Walk clip only; idle and sprint are temporary substitutes. This is the playable fallback for every profile. |
| `citizen_female` | **MISSING** | — | — | No rigged female model has been supplied. The creation screen shows female as unavailable. Requirements are in `docs/character-and-clothing.md` §5. |
| Male base body (split head/body/hands/feet) | **MISSING** | — | — | Needed before any garment can be worn. |
| — | UNUSED | `apps/client/public/models/characters/white_mesh.glb` (1.1 MB) | Earlier test mesh | Not referenced by code. Candidate for removal (not removed in this milestone). |

## Vehicles

Nine car models were supplied by the user from `E:\NAIJA LIFE\3D CARS`. They are byte-identical (SHA-256) to the copies kept unchanged in `assets/source/vehicles/`, which is git-ignored and outside `public/`.

**User decision (2026-10-26):** six are the approved collection; three were dropped for licence reasons.
- **Approved cars:** built by `tools/asset-pipeline/build-fleet.mjs` into `apps/client/public/models/fleet/`. See [docs/abuja/vehicle-collection.md](abuja/vehicle-collection.md) for the readiness report.
- **Earlier game copies:** the copies in `apps/client/public/models/vehicles/` came from the withdrawn integration and stay unused (`VEHICLE_MODELS_ACTIVE = false`).

**Licence verification (2026-10-26):** each approved car was checked against its source page through the Sketchfab API (`api.sketchfab.com/v3/models/<uid>`: licence, uploader, title, downloadable), not only against the metadata inside the file. The file contents were also checked for signs of another origin. The machine-readable record is [assets/licences/vehicles.json](../assets/licences/vehicles.json); `npm run build:release` refuses to package while any shipped model is unresolved (`tools/release/check-licences.mjs`). The dev build and dev server are not affected.

| Fleet id | Source file | Author | Licence (as supplied) | Source page | Status |
|---|---|---|---|---|---|
| `w201_1982` | `1982_mercedes_w201.glb` | Dave Love SketchFab (Tyler_Dave) | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/1982-mercedes-w201-9b2ea34482654173a7f421aab8f1b287 | **APPROVED; LICENCE VERIFIED** (source page): dealership; the taxi |
| `century_1997` | `1997_toyota_century.glb` | Randomness | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/1997-toyota-century-39c2d9dcf4af48eb81c47e2ba3fb8520 | **APPROVED (dev); LICENCE UNRESOLVED, blocks release**: the page says the model is from 3D Warehouse by another user (panyawat-B), whose terms are unchecked; a material named `vehiclelights128` matches a Grand Theft Auto texture name |
| `gr_corolla_2023` | `2023_toyota_gr_corolla (1).glb` | XENVOR creations | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/2023-toyota-gr-corolla-204283fa663d4ccea7f3bdfd1ba6680e | **APPROVED; LICENCE VERIFIED** (source page): dealership |
| `supra_1987` | `1987_toyota_supra_turbo.glb` | tonielpro520 | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/1987-toyota-supra-turbo-f3cb2d62134144c6b8bec82514f97d08 | **APPROVED (dev); LICENCE UNRESOLVED, blocks release**: every material is named after `jester` (a Grand Theft Auto vehicle), suggesting a converted game asset; the page gives no origin |
| `m3_e36` | `bmw_e36_m3.glb` | Martin Trafas | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/bmw-e36-m3-762b90efd3dc413cb61c3e3c8097b8ac | **APPROVED; LICENCE VERIFIED** (source page; the profile in the file, Bexxie, is the uploader's earlier username): dealership |
| `firebird_1970` | `1970_pontiac_firebird_trans_am.glb` | everhard | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/1970-pontiac-firebird-trans-am-192ee303d279425b974ccfe4eb3edfff | **APPROVED; LICENCE VERIFIED** (source page): dealership |
| — | `buick_riviera_1963-1965__www.vecarz.com.glb` | vecarz | **CC-BY-NC-SA-4.0: no commercial use** | sketchfab.com/3d-models/buick-riviera-1963-1965-wwwvecarzcom-cff9c088a0f746bb8cc8e96d405f2d5a | **DROPPED** (user decision; non-commercial licence). Not built |
| — | `corolla.glb` | unknown | **UNVERIFIED**: no licence or author metadata | — | **DROPPED** (user decision; no licence recorded). Not built |
| — | `Hiace.glb` | unknown | **UNVERIFIED**: no licence or author metadata | — | **DROPPED** (user decision; no licence recorded). Not built |
| — | `mercedes-benz-silver-lightning/source/SILVRLIGHt.fbx` and `textures/*.png` | unknown (Blender 2.93.2 export; author, title and licence fields empty) | **UNKNOWN** | — | **AUDITED ONLY**, not added (user decision). See the readiness report |

Attribution:
- **In game:** the Help panel lists every approved model with its title, author, licence and source page, and the dealership credits the car on show.
- **Licences:** four verified against the source pages; two unresolved (Century, Supra) and flagged above. CC BY 4.0 also requires saying the models were modified: the Help panel credits say so. Car makers' names and badges are trademarks, which no copyright licence covers; that needs its own legal review before release.

Removed: the procedural placeholder cars (`buildVehicle`/`placeVehicle` and the `car*`
materials) from the active street.

## Starter garments

None of these garment assets exist yet. Catalogue entries are in `apps/client/src/wardrobe/catalogue.ts`.

| Outfit id | Body | Outfit | Status |
|---|---|---|---|
| `m_starter_casual` | Male | Casual shirt, trousers, trainers | **MISSING** |
| `m_starter_ankara` | Male | Ankara outfit | **MISSING** |
| `m_starter_kaftan` | Male | Kaftan (+ optional cap mesh) | **MISSING** |
| `f_starter_casual` | Female | Casual blouse, trousers, trainers | **MISSING** (also needs a female body) |
| `f_starter_ankara` | Female | Ankara dress or coordinated set | **MISSING** (also needs a female body) |
| `f_starter_long` | Female | Modest long outfit (+ optional hijab mesh) | **MISSING** (also needs a female body) |

## Shop garments

These are catalogue only; no garment assets exist yet.

| Outfit id | Body | Status |
|---|---|---|
| `m_senator_suit` | Male | **MISSING** |
| `m_agbada_set` | Male | **MISSING** |
| `f_iro_buba` | Female | **MISSING** |
| `f_kaftan_gown` | Female | **MISSING** |
| `u_tracksuit_green_m` / `u_tracksuit_green_f` | Male / Female (one asset each) | **MISSING** |

## Animation clips needed for everyday activities

| Clip | Status | Used for |
|---|---|---|
| Sit down / seated idle / stand up | **MISSING** | Seated dining (pending); benches; home sofa (pending) |
| Lie down / lying idle / get up; sleep | **MISSING** | Home bed: lying down and sleeping (pending) |
| Eat / drink gesture | **MISSING** | Eating at a table or from the Bag (pending; the UI gives text feedback instead) |
| Idle, run | **MISSING** (substitutes in use) | See `docs/character-9ja-clip-audit.md` |

## Services

| Service | Status | Notes |
|---|---|---|
| Likeness generation provider | **MISSING**, not connected | Adapter: `apps/client/src/likeness/provider.ts`. Must be free or self-hosted, run behind the backend and meet the deletion rules in `docs/character-and-clothing.md` §2. |
| Backend: wallet, ownership, checkout | **MISSING** | Specs in `docs/backend-economy-interfaces.md` and `docs/character-and-clothing.md` §4. |

## Environment

| Id | Status | File / source | Notes |
|---|---|---|---|
| Wuse 2 Street Life scene | IN USE | Procedural geometry in `apps/client/src/world/streetlife` | Project-made. `docs/street-life-reconstruction.md` |
| Mama Chidi's shop (exterior and interior) | IN USE | Procedural geometry in `apps/client/src/world/buildings` | Project-made. Interior loads only near the shop. |
| Starter home No. 12 (bungalow, plot walls, gate, interior) | IN USE | Procedural geometry in `apps/client/src/world/buildings/StarterHomeBuilding.tsx` | Project-made. Replaces the decorative villa at s ≈ 12. Interior (partitions, furniture, switchable lights) loads only nearby. |
| Iya Bisi's Kitchen (shopfront and interior) | IN USE | Procedural geometry in `apps/client/src/world/buildings/RestaurantBuilding.tsx` | Project-made. Counter, kitchen hatch, menu board, cooler, 3 tables, food plates. Interior loads only nearby. |
| City export | DEV | `apps/client/public/models/wuse_2_city.glb` | Output of the dev "export city" tool. Not loaded by the game. |
| Reference photos | IN USE (reference only) | `apps/client/public/references/*.jpg` | Visual references supplied by the user. Not game assets. |
| Wuse II style-kit references (18) | REFERENCE ONLY | Wikimedia Commons, CC BY-SA 4.0; previews outside git in `data/geo/raw/references/` | Authors and links in `docs/geo/wuse2-style-kit.md`. Never used as textures; business names and logos are not copied. |
| "Niger Life building 001.glb" (modular facade kit) | DEV (boutique facade modules, dev viewer) | Supplied by the user; original at `Documents/Niger Life building 001.glb` (not modified). Dev copy `apps/client/src/dev/geo/models/niger-life-building-001.glb` (1.16 MB, SHA-256 `f8580136…c13d`, identical). **Author and licence not stated in the file: confirm before any release.** | Blender glTF I/O 5.1.20 export. 31 meshes, 6 flat proxy materials, no textures. Its modules are assembled into the boutique on OSM 248402647 (`apps/client/src/dev/geo/glbFacade.ts`, test `tests/geo/glb-boutique.test.ts`). Not loaded by the game. |
| GEO-3B building textures (12 sets) | DEV (style kit approved; used by the GEO-3B.2 sample) | Poly Haven, CC0 1.0; `apps/client/src/dev/geo/textures/` | 512 px diffuse and normal, 256 px roughness WebP (956 KB). Source, authors and hashes in `LICENCES.json`. Dev viewer only. |
| National map data (Nigeria states + FCT, FCT councils and districts, cities, towns, neighbourhoods) | IN USE (full-screen map) | OpenStreetMap via Overpass, **ODbL 1.0, © OpenStreetMap contributors** (attribution shown on the map). Raw: `data/geo/raw/osm-ng-*.json` (SHA-256 in `data/geo/manifest.json`); served: `apps/client/public/geo/*.json` | Downloaded 2026-10-26 with the user's approval (`tools/geo/fetch-nigeria.mjs`), simplified by `tools/geo/build-nigeria-map.mjs`. Share-alike applies to the derived map data. `docs/abuja/national-map-and-transport.md` |
| Wuse II street map (roads, 23 named points of interest) | IN USE (full-screen map, destinations) | Derived from the existing Wuse II OSM data (ODbL 1.0); `apps/client/public/geo/streets/` | `tools/geo/build-street-map.ts` |

## History

Milestone 1 used a procedural mannequin (`char_placeholder_mannequin_v1`) and a procedural
test scene (`env_dev_test_scene_v1`). Both have been replaced by the entries above.
