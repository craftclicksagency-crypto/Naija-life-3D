# GEO-3B.1: Wuse II style kit

This is the design basis for the building exteriors in the dev viewer (`?geoGreybox`). It contains
no geometry; GEO-3B.2 starts only after the kit is approved. The playable game is not affected.

## Truth levels

| Level | Meaning | Used here for |
|---|---|---|
| VERIFIED | From a recorded dataset, unchanged | Footprints (193 OSM), positions, Open Buildings heights (approximate, see alignment report) |
| ESTIMATED | Derived from data with a stated method | Storey count from height, archetype from height, area and OSM `building=*` |
| TYPICAL | Seen repeatedly in the Abuja references below, applied to buildings without their own evidence | Roof form, wall finish, windows, compound walls |
| ARTISTIC | A design choice for appearance or performance | Exact colours per building, texture choice, variation, weathering |

No rule in this kit is VERIFIED for any particular building. In the Evidence view, every facade,
roof and wall is drawn as TYPICAL or ARTISTIC. No business names, logos or signs are copied from
the references. Signs in the game are generic or invented.

## References

These are Wikimedia Commons photographs, used only as visual reference (never as textures or
in-game images). The 640 px previews are kept outside git in `data/geo/raw/references/`, and
`references.json` records the source, author, licence and retrieval date. The photos show Wuse 2
and nearby Abuja districts, not the benchmark junction itself.

| # | Commons file | Author | Licence | Taken | Shows |
|---|---|---|---|---|---|
| 1 | Panorama view of wuse 2, Abuja.jpg | Biggiepopa | CC BY-SA 4.0 | 2018-05 | Skyline: mid-rise towers, low red roofs, wide roads |
| 2 | Ultimate Mall - 4Guys Restaurant 2.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Flat-roof retail, glazed frontage, forecourt parking (night) |
| 3 | Bijou Cafe.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Rendered compound wall, red long-span roof, wall lamp |
| 4 | Emab Plaza.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Three-storey plaza, arched arcade balconies, red hipped roof |
| 5 | Mall 169 Wuse 2 Abuja.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Gable-front pediment, louvred windows, split AC units, tower water tank |
| 6 | Metro cafe Abuja.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Single-storey shop row, awnings, interlocking paver forecourt |
| 7 | No 6A Embu street - Seed Hub.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Two-storey house, steel rails, black wrought-iron gate, painted kerb |
| 8 | Maison the Cafe - 19 Durban street Wuse.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Blue long-span gable roof, arched window, palisade fence |
| 9 | No. 7 Lingu Crescent, Wuse 2 Abuja.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Bold orange-red painted commercial facade |
| 10 | Savvy Innovation offices - No. 22 Kumasi.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Hipped red roof, peach render, stone-clad base, compound wall |
| 11 | Omega Centre - ketchup cafe.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Concrete-frame plaza, flat canopy, glazed upper floor |
| 12 | The Smart Hub (2).jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Red long-span roof edge, maroon aluminium window frames, satellite dish |
| 13 | Abuja Shopping Malls.jpg | AdastralNg22 | CC BY-SA 4.0 | 2022-09 | Modern glass and dark-cladding retail, flat roofs |
| 14 | Banex Plaza Abuja.jpg | AdastralNg22 | CC BY-SA 4.0 | 2022-09 | Four- to five-storey plaza, peach render, balconies, red roofs |
| 15 | Banned Traffic Light.jpg | AdastralNg22 | CC BY-SA 4.0 | 2022-09 | Arterial road junction, median, mid-rise slab block |
| 16 | Rutyono offices -1 Kandi street.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Grey cement render with banding, aluminium kiosk roof |
| 17 | 16 Bangui Street, Bleu & Hootas cafe.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Two-storey mixed use, balcony, canopy (dusk) |
| 18 | Crossover Restaurant & Cafe Chocolat 2.jpg | OtuNwachinemere | CC BY-SA 4.0 | 2021-11 | Shopfronts, palisade fence (night) |

Two downloaded previews were rejected: "Street of Abuja Suburb in Harmattan" (only a road surface)
and "Abuja Builders" (identifiable people, no architecture).

## Observations (TYPICAL)

- **Roofs.** Pitched long-span aluminium is the most common roof: hipped on houses (10) and
  plazas (4, 14), gable-fronted on converted commercial buildings (5, 8, 17). Brick red dominates,
  and in sun it fades to salmon. Blue (8) and bare aluminium (16) also occur. Modern retail and
  offices have flat roofs hidden by parapets (2, 11, 13). Fascia boards match the roof colour.
- **Walls.** Smooth painted render in cream, warm white or peach/sand (4, 7, 10, 12, 14). Grey
  cement render with banding appears on offices (16). Bold accent colours appear on some
  commercial frontages (9). There are stone-clad plinths on houses (10) and dark composite or glass
  cladding on newer retail (13).
- **Windows.** Aluminium sliding windows, often with coloured frames (maroon, white, bronze), with
  tinted or blue-reflective glass (12, 14). Louvres and blinds (5, 9). Arched feature windows on
  houses (8, 10). Burglar-proof bars on the ground floor.
- **Balconies.** Continuous arcade balconies with arches and red railings on plazas (4). Steel or
  stainless railings on houses (7).
- **Compound walls and gates.** Rendered walls about 2–2.5 m high with pillars and capping (3, 7, 10),
  black steel or wrought-iron gates (7), and palisade railings on low walls (5, 8, 18).
- **Ground.** Interlocking concrete pavers in forecourts and car parks (4, 6), with parking in front
  of commercial buildings.
- **Rooftop and wall clutter.** Water tanks on steel towers or roofs (5, 10), split AC units on
  facades (5, 16), satellite dishes (12).

## Palette

Each colour below was sampled as a median from a marked region of the 480×360 previews
(`scratchpad sample.cjs`). Photo exposure and white balance vary, so each kit colour is an ARTISTIC
adjustment of the sample towards neutral daylight. The shader multiplies each texture by these
colours.

| Kit colour | Hex | Sampled (ref) | Use |
|---|---|---|---|
| Cream render | `#E4D6BC` | `#b8aea3` (7), `#afa5a4` (8), `#b5afaf` (12) | Default wall |
| Warm white render | `#EEE8DC` | `#abb1b9` (4, in shade) | Wall, trim |
| Peach / sand render | `#D3A983` | `#ad8e72` (14), `#98726b` (10) | Plazas, houses |
| Grey cement render | `#8C8A86` | `#6b6a6c` (16) | Offices, compound walls |
| Accent orange-red | `#B83A22` | `#852011` (9) | Rare commercial accent (≤ 5 % of facades) |
| Long-span brick red | `#A4453A` | `#d3968a` (10), `#da9296` (12), `#c897a1` (4); sunlit | Default roof |
| Long-span blue | `#4E78A2` | `#5883ab` (8) | Roof variant |
| Aluminium roof | `#C9C4BE` | `#e8dad5` (16); overexposed | Roof variant, kiosks |
| Window frame maroon | `#5A1A20` | `#4f121b` (12) | Window frames, railings |
| Steel gate black | `#141418` | `#0b0a0f` (7) | Gates, grilles |
| Stone cladding brown | `#5A4038` | `#4f3735` (10) | Plinths |
| Paver buff | `#A58A80` | `#a58981` (6) | Forecourts |
| Dark cladding | `#59616A` | `#2b333a` (13) | Modern retail panels. Lightened in GEO-3B.2 (ARTISTIC): the sampled value rendered as a black box |
| Tinted glass | `#3E5466` | — | ARTISTIC. Reflections come from the environment map |

## Textures (CC0)

There are 12 Poly Haven textures. All are CC0 1.0 (https://polyhaven.com/license, checked
2026-10-20). They were downloaded at 1K (23.4 MB, MD5 checked against the Poly Haven files API) and
reduced to 512 px diffuse and normal maps plus 256 px greyscale roughness, in WebP: 36 files,
956 KB in `apps/client/src/dev/geo/textures/`. The authors, source URLs, hashes and real-world
sizes are in `LICENCES.json` next to them.

| Texture | Role |
|---|---|
| painted_plaster_wall | Smooth painted render (tinted) |
| white_stucco_02 | Textured render for compound walls |
| grey_plaster | Grey cement render |
| corrugated_iron | Kept in the set; not used on roofs. GEO-3B.2 draws the long-span box profile in the roof shader (ribs every 0.25 m, ESTIMATED profile) and uses metal_plate_02 for subtle mottling |
| painted_metal_shutter | Shop roller shutters |
| metal_plate_02 | Steel gates and doors |
| concrete_block_wall | Stone-clad plinths |
| stone_tile_wall | Light stone cladding |
| granite_tile_03 | Commercial plinths and steps |
| rectangular_facade_tiles | Modern facade tile |
| patterned_concrete_pavers | Interlocking paver forecourts |
| brushed_concrete | Driveways, aprons, slabs |

Estimated GPU memory for all sets is 36 MB (RGBA8 with mipmaps). KTX2/Basis compression could cut
this to roughly a quarter if HD 530 needs it at GEO-3B.5.

## Building archetypes (ESTIMATED assignment)

Each building is assigned an archetype only from its own data: Open Buildings height (171
buildings, approximate), footprint area and OSM `building=*` (30 commercial, 4 retail, 159
untagged). The assignment is an estimate and the Evidence view labels it as one.

| Archetype | Rule | Count now | Form (TYPICAL) |
|---|---|---|---|
| H. House in compound | Untagged, height < 9 m (any area) | 101 | 1–2 storeys, hipped long-span roof, render, stone plinth |
| C. Low commercial | `building=commercial`, height < 9 m | 18 | 2 storeys, gable-front pediment, shopfront ground floor, awnings, paver forecourt |
| P. Plaza | Height 9–15 m | 45 | 3–4 storeys, arcade balconies, hipped red roof, cream/peach render |
| O. Mid-rise office | Height > 15 m | 3 | Concrete frame, flat roof and parapet, banded render or glass |
| R. Modern retail | `building=retail` with height < 15 m | 4 | Flat roof and parapet, glazed frontage, dark cladding |
| U. Unknown height | No Open Buildings height (22) | 22 | Drawn as H or C at 2 storeys. Height shown as **unknown** in the Evidence view |

Rules apply in the order U, O, R, P, C, H (counts above follow that order; 193 total). Revised on approval: storefronts only on buildings tagged `building=commercial` or `building=retail`; an untagged large building is not assumed to be a business (it stays H, without shops). Storeys = round(height / 3.2 m),
minimum 1. Building height and footprint are never changed to fit an archetype. The roof
sits within the recorded height: the eaves are at the top storey, and a ridge that would
exceed the height lowers the pitch.

## Dimensions (ESTIMATED, general Nigerian construction practice, not measured on site)

| Element | Value |
|---|---|
| Storey height | 3.2 m (3.0 for houses, 3.6 for plaza ground floor) |
| Plinth or stone-clad base | 0.45–0.9 m |
| Long-span roof pitch | 15–22°; eaves overhang 0.6–0.9 m; fascia 0.25 m |
| Parapet (flat roofs) | 0.9–1.2 m |
| Window | 1.2 × 1.2 m sliding (house), 1.5 × 1.5 m (plaza), sill 0.9 m |
| Door | 0.9 × 2.1 m; double 1.5 × 2.4 m; shopfront 2.4–3.0 m wide |
| Balcony depth | 1.2–1.8 m; railing 1.0 m |
| Compound wall | 2.1–2.7 m high, pillars about every 3 m, capping 0.1 m |
| Vehicle gate | 3.6–4.5 m wide, height of the wall |
| Awning projection | 1.2–2.0 m |

## Design rules

1. Never move, simplify or overwrite a VERIFIED footprint or height. Walls stand on the footprint
   outline exactly.
2. Compound walls and gates are TYPICAL or ARTISTIC. They are placed only where they do not cross
   a road, sidewalk or footprint, stay behind a toggle, and are off in the Evidence view.
3. Variation is deterministic per OSM id (seeded), so the same building always looks the same.
4. Roofs: 60 % brick red, 20 % blue, 15 % aluminium, 5 % flat-parapet on H/C (ARTISTIC
   proportions, from the reference mix). P is always pitched red or peach; O and R are always flat.
5. Walls: cream 40 %, peach 25 %, white 20 %, grey 10 %, accent 5 % (ARTISTIC).
6. Ground-floor windows on houses get burglar bars. Shopfronts get roller shutters or glazing.
7. Signs are generic shapes with no text, or invented names.
8. Rooftop and facade clutter (tanks, AC units, dishes) uses a few instanced meshes, with a capped count per building.
9. Performance: merge by material, instance repeated parts, keep facade detail in textures and
   normal maps rather than geometry, use LOD (simple box and roof beyond about 150 m), and target
   ≤ 60 draw calls for the building layer.

## Not in this kit

There is no data on individual buildings' real colours, signage, roof forms or walls at the
benchmark junction. Collecting it would need a site visit or licensed street-level imagery,
which is not approved.
