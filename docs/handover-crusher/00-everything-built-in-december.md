# Everything built in December 2026

This is the full list of what Sulex's side added from 1 to 18 December 2026, whether or not it needs you. The six briefs (01 to 06) cover
only what waits for you.

**"On GitHub"** means the main branch as it stood on 18 December. **Local** means committed or uncommitted on Sulex's computer only.

## 1. Opening, accounts and saves

| Feature | What it does | Main files | On GitHub | Your part |
|---|---|---|---|---|
| Mobile opening | Launcher, welcome, world entry and loading screens made for phones | `GameLauncher.tsx`, `screens/` | yes | – |
| Accounts | Sign-up, sign-in, sessions and save upload. **Switched off by default** (`VITE_ENABLE_ACCOUNTS`) | `apps/server/accounts.mjs`, `accounts/` | yes | take over: [01](01-accounts-saves-money.md) |
| Guest mode | The default: play at once, with the save kept on the device | `accounts/accountClient.ts` | yes | – |
| Save recovery | The game checks a save before using it | `gameplay/saveGame.ts`, `saveStorage.ts` | yes | save version 2: [03](03-estate-relocation.md) |
| Guest age question | Asked once. Under 18 gets the family version, without crime, romance or nightlife | `screens/AccountScreen.tsx` | local | server rules for under 18: [01](01-accounts-saves-money.md) |
| Android app | Project files and icons for the Android version | commit ca46454 | local | – |

## 2. Characters and clothes

| Feature | What it does | Main files | On GitHub | Your part |
|---|---|---|---|---|
| New characters | Business Mogul, Emerald Grace, Regal Ankara Grace, two Young Hustlers, Mama Chidi and others; Christian and Muslim looks for women | `character/config/characterAssets.ts` | yes | walking speeds need your approval |
| Gost | A hooded figure: a playable look, and the leader of the kidnap ambush | same file, `world/ThreatScene.tsx` | local | – |
| Character creation | Character on the left, choices on the right, random names; adult and child looks kept apart | `screens/CharacterCreationScreen.tsx` | yes; adult and child rule local | store the origin: [01](01-accounts-saves-money.md) |
| Face shape from a photo | Six measurements are taken on the device; the photo is not stored | `likeness/` | yes | may the profile keep them? [01](01-accounts-saves-money.md) |
| Wardrobe and clothes shop | Try on, buy and wear separate tops and bottoms | `wardrobe/` | yes | prices and ownership |
| Lighter copies for people in the street | Saves memory on phones | `tools/asset-pipeline/make-npc-character.mjs` | yes | – |

## 3. Abuja Estate

| Feature | What it does | Main files | On GitHub | Your part |
|---|---|---|---|---|
| Street people and shop staff | Residents with their own outfits; staff behind the counters | `gameplay/streetNpcs.ts`, `world/buildings/CounterStaff.tsx` | yes | take over the behaviour |
| Street extension, 12 new buildings | Homes, shops, clinic, hospital and offices, with furnished rooms to enter | `world/buildings/estateAdditions.ts`, `estateInteractions.ts` | local | two rooms are cut off: [06](06-changes-to-review.md) |
| Shops and clinics that sell | Food, drinks and medicine, through the wallet | `gameplay/services.ts`, `ui/ServicePanel.tsx` | local | a health system |
| Estate roads | A roundabout, Back Lane, Service Road and Clinic Road | `world/streetlife/estateRoads.ts` | local | traffic on them |
| Restaurant kitchen | A new kitchen inside Iya Bisi's, with its island as the counter | `world/buildings/RestaurantBuilding.tsx` | local | – |
| Abuja City Gate | Stands over the Estate Link Road | `world/link/LinkGate.tsx` | local | – |

## 4. Roads and city

| Feature | What it does | Main files | On GitHub | Your part |
|---|---|---|---|---|
| Travel between Estate and Wuse II | Walking, driving and taxi over the Estate Link, both ways | `world/link/` | yes | – |
| Cars and people that cannot pass through each other | Solid collisions, and correct heights in Wuse II | `gameplay/carPhysics.ts` | yes | take over |
| Real map square | The made-up business district square was replaced by real Wuse II roads and buildings | `public/geo/tiles/wuse2-s1` | local | – |
| Estate Link junction | Opens onto both sides of Ahmadu Bello Way | `world/link/linkJunction.ts` | local | priority rules, signals |
| Wuse II road network | 37 map sections of real roads. Most are roads only, without buildings | `tools/geo/`, `world/wuse2/tiles/` | local | driving faults: [02](02-auto-drive-and-traffic.md) |
| Maps | Minimap and full map; roads you cannot drive are dashed | `ui/GeoMap.tsx`, `ui/map/FullMap.tsx` | partly | street name by road level, later |
| First bridge | Designed, drawn and tested. **Not in the game** | `world/infrastructure/` | local | the multi-level engine: [04](04-bridges-multi-level-roads.md) |
| New Dawn road and community | A fictional starter area outside Wuse II, with a road, a home and two shops. **Still being built**; new players do not start there yet | `world/community/`, `world/link/newDawnLane.ts` | local | start position, saves, missions: [03](03-estate-relocation.md) |

## 5. Vehicles and transport

| Feature | What it does | Main files | On GitHub | Your part |
|---|---|---|---|---|
| 15 city vehicles | Bus, police cars, motorcycles, SUVs and sports cars | `world/vehicles/cityFleet.json` | yes | server definitions: [05](05-vehicles.md) |
| 12 uploaded cars | Seven on 16 December, five on 18 December | `world/vehicles/uploadedFleet.json` | local | same |
| Measured seats, doors and exits | All 15 city vehicles accepted by the owner; the five newest wait for acceptance | `world/vehicles/vehicleRigs.ts` | local | safer exit: [05](05-vehicles.md) |
| Estate bus | A free bus with stops and passengers | `gameplay/busService.ts`, `world/vehicles/EstateBus.tsx` | yes; later fix local | take over; a taxi can get stuck behind it: [02](02-auto-drive-and-traffic.md) |
| Motorcades | Politician and celebrity convoys in traffic | `gameplay/motorcade.ts` | yes | take over, traffic limit |
| Cars that stay light | Four detail levels for nine city vehicles so far. The last three are built and still being measured | `world/vehicles/lodSelect.ts` | local | – |
| Licence filter for traffic | A release build keeps unlicensed cars out of traffic and motorcades | `gameplay/releaseFleet.ts` | local | bus, dealership and parked cars are not covered: [05](05-vehicles.md) |

## 6. Missions, story and phone

| Feature | What it does | Main files | On GitHub | Your part |
|---|---|---|---|---|
| Mission engine and convoy | Eight missions with steps; a presidential convoy to drive in | `gameplay/missionsCore.ts`, `convoy.ts` | yes | rewards on the server |
| Crime no longer pays | No robbery pays; the vault heist is gone; two missions became a return of stolen goods and a rescue | `armoryCore.ts`, `missionsCore.ts` | local | approve the amounts |
| Underworld scenes | The people behind a threat now appear in the street | `world/ThreatScene.tsx` | local | – |
| Fictional names | Real agencies and a real club were renamed, and old saves are translated | `gameplay/retiredText.ts` | local | – |
| Cash tips | Replaced throwing naira notes, which is an offence | `gameplay/cashTip.ts` | local | – |
| Phone home page and design system | Today page with the next story step, app pages, one style for cards and buttons | `ui/phone/PhoneHome.tsx`, `ui/PlayerSheet.tsx` | local | story progress: [01](01-accounts-saves-money.md) |
| Phone controls and display | Touch controls, status bar, and Low graphics as the default on phones | `ui/MobileControls.tsx`, `ui/InGameHUD.tsx` | yes; new bar local | – |

## 7. Not built yet

So that nobody assumes it exists: choice of origin, story chapters and dialogue, salary from the server, buying or renting a home, car rentals,
multiplayer, a health system, recorded sounds (horn and music are generated by code), and playable bridges.

## 8. Timeline

| Date | Main work | Commit |
|---|---|---|
| 3 Dec | Business Mogul character | 1b5a7cf |
| 7 to 8 Dec | Save recovery, Estate Link travel, missions, convoy, entry to Wuse II, solid collisions | b8e4904, df4be7c, 2764307 |
| 9 Dec | Street people, Emerald Grace, Regal Ankara Grace | 27eeb80, 9544792, d19e667 |
| 13 Dec | Accounts, mobile opening, city vehicles, bus, motorcades, wardrobe | 3768a7c |
| 14 to 15 Dec | Guest mode, character creation, Low graphics on phones, wardrobe screen, Young Hustlers | 8fbf20a, 971a73c, f04cf9e, 1de9d99 |
| 16 Dec | Estate buildings and roads, shops that sell, story fixes, design system, real map square, Android project | ca46454 |
| 17 Dec | Estate Link junction, Wuse II road network, vehicle detail levels, first vehicle rig | partly committed |
| 18 Dec | Gost, kitchen, five cars, all vehicle rigs, first bridge, estate relocation plan, road to New Dawn | a7f532c, 9d4601e, 34db202, 39fb1ac; the rest is uncommitted |
