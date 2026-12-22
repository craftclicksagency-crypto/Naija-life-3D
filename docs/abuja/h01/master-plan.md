# H01: Abuja Estate relocation and starter community master plan

> **19 December 2026:** the owner chose to keep the estate whole and stand it beside Sani Abacha Way, as one city with Wuse II.
> That is built ([one-city-and-roadside.md](../one-city-and-roadside.md)). Plans below for moving its buildings one by one are not in use.

Status: **location and stage H02 approved by the owner** (18 December 2026). H03 and later stages each need their own approval. No building, road, save or game file had been changed when this plan was written.

| Document | What it holds |
|---|---|
| This plan | Location, layout, housing, road connection, stages, decisions |
| [relocation-table.md](relocation-table.md) | Every estate building and its proposed plot |
| [crusher-handoff.md](crusher-handoff.md) | Save, spawn, mission, server and collision changes |
| [property roadmap](../../property-development-roadmap.md) | From plots to purchase and ownership |

## 1. The problem today

![Before](before.png)

Abuja Estate is fictional, but the game places it inside Wuse II. Its playable strip (1.7 ha) lies across five real streets and service roads, about 373 m of them: Casablanca Street (185 m), Misratah Street (56 m), Dakala Street (54 m) and two service roads (77 m). The game avoids a visible clash only by loading the estate as a separate world behind a gate.

## 2. Proposed location

![After](after.png)

**A 150 × 150 m plot (2.25 ha) west of Herbert Macaulay Way, centred on 9.059263, 7.479277.** It is 744 m south of the Wuse II boundary.

| Check | Result | Source |
|---|---|---|
| Inside Wuse II | No | OSM relation 12200353 |
| Buildings on the plot | 0 in OSM, 0 in Microsoft's data; the nearest is 25 m away | OSM, Microsoft ML footprints (2026-02-03 release) |
| Mapped land use, park or protected land on it | None mapped | OSM |
| River | 41 m to the Wupa River centreline | OSM |
| Motorway or trunk road | 744 m to Sani Abacha Way | OSM |
| Ground | 0.6 m height difference over the part the game has terrain for | Game terrain, 15 samples |
| Satellite | Vegetation, with a bare patch on the west side | Sentinel-2, 7 November 2026, 10 m pixels |

![Satellite check](site-satellite.png)

What this does not prove:

- "No building mapped" is not proof that the land is empty, and 10 m pixels cannot show small structures.
- The plot is beside a river. Flooding and Abuja's green-area plans were not checked.
- The settlement is fictional. The map must label it as fictional, as it does the estate today.

### Other sites considered

| Site | Why not |
|---|---|
| 9.0617, 7.4857 | Its only short access is a closed former slip road (`access=no`); about 250–300 m from the Yar'Adua Centre and the Conference Centre |
| 9.0602, 7.4945 | Next to Eagle Square and Constitution Avenue, a national ceremonial area |
| Pockets closer to Wuse II (1.2–5.8 ha) | None holds a 150 m square; most cannot hold the 103 m shanty model at all |

Any site closer to Wuse II would mean cutting the shanty model down first.

## 3. Starter community

![Concept plan](community-plan.png)

- **West side:** "Ghetto slum.glb", about 103 × 102 m. *Corrected during H02:* it is not one merged cluster. It holds 411 separate parts (huts, roofs, fences, footbridges, barrels), so huts can be placed one by one along new walkable lanes. Its canals are sunk 2 m below the ground and will be left out. The model stays in development only until its licence is verified.
- **East side:** the starter home, Mama Chidi's shop, Iya Bisi's Kitchen, two shared compounds, a water point and a bus and ride stop.
- **North and south strips:** kept free for the buildings you plan to upload.

The starter home and the two shops move here, not to Wuse II, because a new player's first day uses all three.

### Housing categories

| Category | Where | Built from |
|---|---|---|
| Affordable starter rooms | Starter community | Starter home No. 12 first; rooms in the shanty blocks later |
| Shared residential compounds | Starter community | Two plots; **models needed** |
| Self-contained apartments | Wuse II | Tama Apartments, two estate houses, smaller existing homes |
| Middle-class houses | Wuse II | Red House, Modern Haven, Hearth House, six estate houses |
| Luxury residential | Wuse II | Estate Villa, Modern Farmhouse, the largest existing homes |

## 4. Building relocation

All 33 estate buildings have a proposed place: 30 on real Wuse II footprints (no plot used twice) and 3 in the starter community.

- **14 homes:** 6 of your Meshy models and 8 generated houses.
- **6 shops, health and office buildings**, and **10 generated shop blocks**.
- Supermarket, market, clinic, villa, apartments and Hearth House already have copies standing in Wuse II. The original takes over its copy's plot, so nothing appears twice.
- Newly matched models stay within 83–117% of today's size. The generated houses and blocks stay within 93–112%.
- Footprints with a real name, a public use or an existing game role were excluded.
- Building, room, service and map ids stay the same. The generated houses and blocks have no ids today, so they get new ones.

**Two poor fits:**

| Building | Problem | Recommendation |
|---|---|---|
| Capital Offices | 57 m tall today; would be 67 m on a plot whose real building is 9 m | Keep it in the asset library until a high-rise district is playable |
| Estate General Hospital | 20 m tall at 83% scale; the real building is 14 m | Accept, or hold it the same way |

Also affected: the estate's bins, bench and golf cart move to the community. The link road and the gate model retire from the map, but their files stay.

## 5. Road connection

A new, fictional 35 m access lane joins the southbound side of **Herbert Macaulay Way** (OSM way 28933603). It crosses no road or waterway. Herbert Macaulay Way is a dual carriageway, so cars turn right in and right out. The real median is not cut.

| Drive | Distance | Route | Playable today? |
|---|---|---|---|
| Aminu Kano Crescent to the community | 4.0 km | Ahmadu Bello Way, Adetokunbo Ademola Crescent, Ibrahim Babangida Way, Herbert Macaulay Way | Yes, up to the new lane |
| The community to Aminu Kano Crescent | 5.1 km | South on Herbert Macaulay Way, round by Samuel Ademulegun Avenue, then back north by the same roads | **No: needs sections [2,5] and [3,5]** |

Distances are measured on OSM roads with one-way rules respected. They have not been driven in the game.

Adding the two sections extends the 184.8 km network; it removes nothing from it. The way out crosses the Wupa River on Herbert Macaulay Way, so that bridge needs a surface check.

## 6. Stages after approval

Each stage stops for approval. The estate stays playable until the last one.

| Stage | Work | Done when |
|---|---|---|
| H02 | Build sections [2,5] and [3,5] and the access lane | The round trip is driven both ways in the game |
| H03 | Split and optimise the shanty model; build the community | A new player can walk, enter the home and use both shops, on desktop and phone |
| H04 | Place the estate buildings on their Wuse II plots | Every door, counter and id works at its new address |
| H05 | Save migration, new spawn, missions, taxi, traffic and convoy changes | Old saves load safely; all missions complete |
| H06 | Retire the estate from the map | Nothing points at the old location; the files remain in the project |
| H07 | Property purchase | See the property roadmap |

## 7. Decisions needed

1. **Location: approved** (18 December 2026), the Herbert Macaulay Way plot, outside Wuse II with continuous road access.
2. **Project rule 3** says the original Abuja Estate must not be removed. H06 takes it off the active map and keeps its files. Do you approve changing that rule? *Owner, 19 December 2026: yes, the rule is changed.*
3. **Capital Offices and the hospital:** hold the offices in the library, and accept the hospital at 83%?
4. **Shanty model:** where did "Ghetto slum.glb" come from, and what is its licence? It cannot ship until that is recorded. *Owner, 18 December 2026: development use only until the licence is verified.*
5. **Name:** the owner's proposed name is **New Dawn Community** (18 December 2026). It is fictional. The project's downloaded OpenStreetMap place and street data holds no "New Dawn"; that data does not cover every settlement in Nigeria.

**Models needed:** a shared compound (face-me-I-face-you), a single starter room, a water point or borehole, and small kiosks.

## 8. Sources and how to repeat this

Maps and footprints: © OpenStreetMap contributors (ODbL 1.0) and Microsoft Global ML Building Footprints (ODbL 1.0). Satellite: contains modified Copernicus Sentinel data 2026.

Run in this order with `node`: `h01-fetch-context`, `h01-fetch-footprints`, `h01-site-search`, `h01-site-plan`, `h01-relocation`, `h01-maps` (all in `tools/geo/`, `.mjs`). `h01-route.mjs` repeats the drive distances. `site-verify.json` is an early, rougher screening, superseded by `site-facts.json`.
