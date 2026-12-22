# Building the whole of Abuja: plan

Written 22 December 2026, at the owner's request ("plan on how we can build the entire abuja state, using the building
we provided, and you can generate more buildings using meshy ai, and add good texture and with high quality").
The owner waived roadmap rule F07 for this the same day (`docs/FRONTEND_ROADMAP.md`).

This is a plan. **Nothing beyond Wuse II is built yet.** Sizes and times below are estimates, marked as such; they get
measured as each stage is built.

## 1. Where we are today

| What | Status |
|---|---|
| Wuse II | 37 sections of 600 m (about 13 km²). Roads in all of them. Buildings only in the first window and two sections (`wuse2-e1`, `wuse2-s1`). The other 35 have the main roads only (the "road-only" sections). |
| Abuja Estate, New Dawn Community, Adzope Crescent | Fictional, inside the Wuse II frame. Built. |
| The rest of the FCT | On the map only (districts, neighbourhoods, 18,133 OpenStreetMap places). No ground, no roads, no buildings in 3D. |
| Map | Since 22 Dec: tap any spot to drop a pin; "Go there now" works on built ground. Elsewhere in the FCT the card says the roads are being added. |
| Raw data on disk | Wuse II (full OSM, heights, Microsoft and Google footprints), Gwarinpa (OSM roads and buildings, not built). |
| The owner's own buildings | 13 building models (`public/models/buildings`, 49 MB), the Abuja City Gate, interiors, props, trees. |
| App size | About 800 MB already. A whole city cannot ride in the app itself (see §6). |

## 2. The rules this plan keeps

- **Real places at their real positions only**, from OpenStreetMap, with the credit "© OpenStreetMap contributors"
  (ODbL). No invented roads, landmarks or businesses (CLAUDE.md rules 5–7).
- **Map coverage is not playable 3D.** An area is called built only when its roads and buildings are in; the map and
  phone say "roads only" for an area that has roads but no buildings yet (CLAUDE.md rule 4).
- **Graphics standard (21 Dec):** nothing may look worse than Wuse II looks today.
- **Phones first:** every stage is measured on the Galaxy S7 before the next one starts.
- **Meshy models** are made on the owner's account (owner's answer, 22 Dec). Outputs belong to the owner (Meshy Pro).
  The owner is told before anything that spends credits.

## 3. How a whole city gets built (the method)

One model per real building is impossible: the FCT has hundreds of thousands of buildings. The city is built in layers.

1. **Ground and roads from data.** OSM road centrelines and a height map (DEM) for the FCT, stored compactly (lines and
   a height grid, a few kilobytes per 600 m section). The phone builds the road surfaces as you arrive, the way the 35
   road-only sections already work. About 40 KB per section of data against 1.2 MB of ready-made road shapes today.
2. **Every street and footpath, so every walk has a route** (owner, 22 Dec: "create all the walking route"). Road-only
   sections now keep just the main roads, which is why places on small streets had "No walking route". Each stage
   builds every OSM way a person can use: residential streets, service lanes, `footway`, `path`, `pedestrian`, steps.
   These join the route network, so walking and taxi routes reach every place on built ground. (Short-term fix, 22 Dec:
   a route now reaches a place up to 400 m from a built road, the last stretch on foot.)
3. **Ordinary buildings from footprints plus a kit.** Each OSM / Microsoft / Google footprint becomes a building of its
   real shape and plausible height, dressed with a **facade kit**: Nigerian-style wall, window, balcony, gate, fence and
   roof pieces with good textures. Kits are what Meshy makes best (small pieces, many textures). A footprint never gets
   a made-up name.
4. **The owner's buildings** (apartments, clinic, hospital, market, offices, store, supermarket, villa, …) are used where
   an OSM footprint of that kind and size stands, and for game places (homes for sale, jobs, shops).
5. **Landmarks, made one by one**, at their OSM positions: for example the National Mosque, the National Christian
   Centre, Aso Rock (the rock), Millennium Park, the Central Bank, NNPC Towers, Eagle Square, Jabi Lake. Each is a Meshy
   model checked against photos for shape. (Real-world buildings: shape only, no copied logos.)
6. **Street life**: trees, lights, signals and kerbs by rule (as on Wuse II roads today); billboards (§5); traffic and
   people.

## 4. Order of work (stages)

Each stage ends with: S7 speed check, app/download size check, screenshots, and the owner's approval.

| Stage | Area | What | Why this order |
|---|---|---|---|
| A1 | Whole FCT (map) | Tap-to-go everywhere in the FCT: compact roads and heights for all of the FCT, built on arrival; "roads only" label. | Owner's first ask. Makes every map pin go somewhere real. |
| A2 | Wuse II (all 37 sections) | Every street and footpath; buildings from footprints and the kit in the 35 road-only sections. | Finishes the district we have before growing. |
| A3 | Next to Wuse II | Wuse I, Utako, Maitama, Mabushi, Katampe (all within 3 km, `docs/abuja/expansion-tiles.md`). | Joined by road to Wuse II already. |
| A4 | City centre | Central Area (CBD), Garki I and II, Asokoro, Three Arms Zone. Most landmarks are here. | Biggest landmarks; needs the landmark models. |
| A5 | West and north | Jabi, Gwarinpa (data on disk), Life Camp, Kado, Dawaki, Kubwa. | Large housing areas. |
| A6 | South and airport | Lugbe, Airport Road, Nnamdi Azikiwe Airport area, Gudu, Apo, Lokogoma. | Airport road for travel between states later. |
| A7 | Satellite towns | Nyanya, Karu, Mararaba edge, Bwari, Gwagwalada, Kuje. | The rest of the FCT. |

## 5. Billboards (owner's choice, 22 Dec)

- Large roadside billboards along main roads (dual carriageways), placed by rule (spacing, clear of junctions and
  drives), never claimed to stand there in real life.
- Content: **the game's own adverts** (the music chart's top song, the dealership, Lifestyle, the Rides app, jobs, homes
  for sale) and **the owner's own adverts** (images the owner supplies: a folder `public/ads/` with a list file).
- No real companies or brands.
- Built in stage A2 for Wuse II, then in every new stage.

## 6. Size and download

- The app cannot hold the whole city. **Areas download when first visited** (stage A3 onwards), from the game's
  server, and stay on the phone afterwards. The app keeps Wuse II and the estate.
- Budget per area (estimate, to be measured): roads and heights a few MB; buildings from footprints 10–40 MB with the
  shared kit; landmarks 2–5 MB each after optimisation (the Abuja City Gate came from Meshy at 40–77 MB and has to be
  reduced, `docs/FRONTEND_ROADMAP.md` line 321).
- Phone versions of every Meshy model (`tools/asset-pipeline/build-low-models.mjs`) keep the approved look.

## 7. Meshy work (on the owner's account)

| Batch | Items | Notes |
|---|---|---|
| Facade kit 1 | About 30 pieces: walls (plaster, painted block, tile cladding), windows with burglary bars, balconies, gates, fences with razor wire, water tanks, roofs (long-span aluminium, concrete). | Shared by every ordinary building. Good textures, phone versions. |
| Billboard frames | 3 sizes, steel frames with lights. | Adverts are drawn on them by the game. |
| Landmarks | One model each, from stage A4. | Checked against photos; no logos. |
| Street furniture | Kiosks, bus stops, keke park, roadside stalls. | Fills streets. |

Before each batch: the list, the prompts and the expected credit use go to the owner.

### Facade kit 1: the list for approval (22 Dec 2026)

Cost estimate from the Meshy CLI's own planner (`meshy make … --dry-run`, 22 Dec 2026): **about 30 credits a piece**
(text-to-3D preview 20 + textured refine 10). 30 pieces ≈ **900 credits**; a redo of a weak piece is another 30 and is
asked first. Balance not yet read (the CLI is not signed in to the owner's account).

Each piece is one module on a 3 m storey grid so footprints of any shape can be dressed with it; the phone versions
are made by `tools/asset-pipeline/build-low-models.mjs`. All prompts ask for an everyday Nigerian city look, no
logos, no text.

| # | Piece | Prompt (short form) |
|---|---|---|
| 1–3 | Plain wall, 3 m wide × 3 m | cream plaster; painted block (ochre); brown tile cladding |
| 4–6 | Wall with window | burglar-barred casement window; louvre (naco) window; tinted aluminium sliding window |
| 7–8 | Wall with door | steel security door; glass shop front with roller shutter |
| 9–10 | Corner piece | plastered corner pillar; tiled corner pillar |
| 11–12 | Balcony | concrete balcony with balusters; steel-rail balcony |
| 13–14 | Ground floor shop bay | open shop bay with awning; pharmacy-style bay with glass, no signage |
| 15–17 | Roof | long-span aluminium hip roof piece; red aluminium gable piece; flat concrete roof edge with parapet |
| 18 | Roof water tank | black plastic overhead water tank on steel stand |
| 19–20 | Compound fence | block fence with plaster and coping; fence with razor wire on top |
| 21–22 | Gate | sliding steel compound gate (black); pedestrian gate |
| 23 | Gatehouse | small security gatehouse with window |
| 24 | Generator house | small generator shed with louvres |
| 25 | AC units | split air-conditioner outdoor units, wall-mounted |
| 26 | Staircase | external concrete stair with rail |
| 27 | Satellite dish | small satellite dish on bracket |
| 28 | Signboard blank | blank wall signboard frame (the game draws the text) |
| 29 | Parapet | rooftop parapet with decorative blocks |
| 30 | Canopy | concrete entrance canopy with columns |

## 7a. Stage A1 as built (22 Dec 2026, untested in play)

- `tools/geo/fetch-fct.mjs` downloads the FCT boundary (OSM admin level 4) and every road (motorway to residential,
  service, living street, pedestrian; no tracks or footpaths yet) through Overpass in 0.25° pieces, and the Copernicus
  DEM GLO-30 for the FCT's box (`data/geo/raw/fct`).
- `tools/geo/build-fct.mjs` packs them into blocks of 8 × 8 sections (4.8 km) on the same 600 m grid as Wuse II's
  sections: `public/geo/fct/h/*.bin` (heights every 30 m, decimetres, same vertical reference as Wuse II) and
  `public/geo/fct/r/*.json` (road runs of original OSM vertices), plus `index.json` (grid, boundary, blocks, datasets).
- In the game, `world/wuse2/tiles/fctTiles.ts` makes a 600 m section from its block in the tile worker, as the same data
  a built section has, so streaming, ground, physics, driving, the network, the map and the HUD take it unchanged.
  Built sections are never replaced. A section has terrain and asphalt with a dashed centre line on two-way roads;
  widths are estimated by class. No kerbs, pavements, buildings, trees or street furniture yet.
- The full map: a pin anywhere in the FCT says "Roads only" and offers "Go there now".
- Known limits: routes (walking, taxi) only reach as far as the sections loaded round the player; the join between a
  built section's edge and FCT ground is not checked; S7 speed and download size not yet measured.

## 8. Next steps

1. Finish stage A1 (tap-to-go in the whole FCT): download OSM roads and heights for the FCT, store them compactly, build
   them on arrival. Download size and S7 speed reported before it ships.
2. Billboards in Wuse II.
3. Stage A2: every street and footpath in Wuse II, then the first facade kit (Meshy batch 1, after the owner sees the
   list and credit cost).
