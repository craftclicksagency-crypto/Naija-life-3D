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

These nine models were supplied by the user, read from `E:\`. The originals are kept unchanged
in `assets/source/vehicles/`, which is git-ignored and outside `public/`. The game copies are in
`apps/client/public/models/vehicles/`; see `docs/vehicles.md` for processing and measurements.

The licence and author below are copied from each file's embedded metadata (Sketchfab
export). They have **not** been verified against the source pages.

| Id | Source file | Author | Licence (as supplied) | Source page | Status |
|---|---|---|---|---|---|
| `toyota_corolla_e100` | `corolla.glb` | unknown | **UNVERIFIED**: no licence or author metadata | — | IN USE |
| `toyota_hiace` | `Hiace.glb` | unknown | **UNVERIFIED**: no licence or author metadata. Part names (`*.smd`) suggest a game-engine model; confirm the origin before release. | — | IN USE |
| `bmw_e36_m3` | `bmw_e36_m3.glb` | Martin Trafas | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/bmw-e36-m3-762b90efd3dc413cb61c3e3c8097b8ac | IN USE |
| `toyota_supra_a70` | `1987_toyota_supra_turbo.glb` | tonielpro520 | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/1987-toyota-supra-turbo-f3cb2d62134144c6b8bec82514f97d08 | IN USE |
| `toyota_century_g50` | `1997_toyota_century.glb` | Randomness | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/1997-toyota-century-39c2d9dcf4af48eb81c47e2ba3fb8520 | IN USE |
| `toyota_gr_corolla` | `2023_toyota_gr_corolla (1).glb` | XENVOR creations | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/2023-toyota-gr-corolla-204283fa663d4ccea7f3bdfd1ba6680e | IN USE |
| `pontiac_firebird_1970` | `1970_pontiac_firebird_trans_am.glb` | everhard | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/1970-pontiac-firebird-trans-am-192ee303d279425b974ccfe4eb3edfff | IN USE |
| `mercedes_w201` | `1982_mercedes_w201.glb` | Dave Love SketchFab (Tyler_Dave) | CC-BY-4.0 (credit required) | sketchfab.com/3d-models/1982-mercedes-w201-9b2ea34482654173a7f421aab8f1b287 | IN USE (enter/exit test vehicle) |
| `buick_riviera_1963` | `buick_riviera_1963-1965__www.vecarz.com.glb` | vecarz | **CC-BY-NC-SA-4.0: no commercial use, share-alike** | sketchfab.com/3d-models/buick-riviera-1963-1965-wwwvecarzcom-cff9c088a0f746bb8cc8e96d405f2d5a | IN USE: **must be replaced or relicensed before any commercial release** |

Release requirements:
- **CC-BY models:** credit each author, with the title, source link and licence, on an
  in-game or website credits page.
- **Buick:** its NonCommercial licence forbids commercial use.
- **Corolla and Hiace:** their origin and licence must be confirmed before public release.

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

## History

Milestone 1 used a procedural mannequin (`char_placeholder_mannequin_v1`) and a procedural
test scene (`env_dev_test_scene_v1`). Both have been replaced by the entries above.
