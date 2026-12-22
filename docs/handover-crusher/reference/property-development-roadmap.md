# Property development roadmap

Created 18 December 2026 with H01 ([master plan](abuja/h01/master-plan.md)). **Nothing here is built yet.** Today the game has one home (`starter_home`) and no rent, purchase or ownership.

## Housing ladder

| Step | Category | Location | Homes identified |
|---|---|---|---|
| 1 | Affordable starter rooms | Starter community | Starter home No. 12; more when the shanty model is split |
| 2 | Shared residential compounds | Starter community | 2 plots; models needed |
| 3 | Self-contained apartments | Wuse II | 3 estate buildings, 69 existing footprints |
| 4 | Middle-class houses | Wuse II | 9 estate buildings, 147 existing footprints |
| 5 | Luxury residential | Wuse II | 2 estate buildings, 54 existing footprints |

The 270 existing footprints are real building outlines from OpenStreetMap in the three built Wuse II sections. They are listed in `abuja/h01/relocation-inventory.json` (`forSale`).

- OpenStreetMap does not say which are homes. The game infers it from height (under 9 m) and the absence of a commercial tag.
- The categories are a first split by footprint area: under 180 m², 180–449 m², and 450 m² or more.
- Listings must use fictional names, and must never present a real building as being for sale. Footprints with a mapped name or public use are already excluded.

## Stages

- [x] **P0. Inventory:** homes identified and sorted (H01)
- [ ] **P1. Starter accommodation:** new players live in the community (H03, H05)
- [ ] **P2. Property records:** id, OSM way, category, door position, interior and status for each home
- [ ] **P3. Viewing:** map filter, property card, and a visit to the door
- [ ] **P4. Renting:** deposit, rent and what happens when it is missed
- [ ] **P5. Buying:** one charge, proof of ownership, set as home, sell
- [ ] **P6. Living there:** wake up, wardrobe, parking and furniture

Start P2–P5 with the 14 relocated estate homes. Six of them already have furnished rooms. The 270 existing buildings have no interiors, so offer one only once it has an interior to enter.

## Decisions for the owner

1. Rent, purchase prices and deposits in naira
2. Whether a player can own more than one home
3. Whether a home can belong to only one player, or every player can buy the same one

## Needed from Crusher

- Ownership stored and checked by the server, with a single charge per purchase and a safe refund if it fails
- A list of properties with their status
- Which home the player wakes up in, replacing the fixed `starter_home`
- Rules for missed rent
