# Asset inventory, 18 Dec 2026 (Phase 01)

Second count. The first one (14 Dec) is in `docs/FRONTEND_ROADMAP.md` §9. Sizes and triangles were read from the files of the
production build written on 18 Dec at 12:35 (569.6 MB, 576 files; MB = 1,000,000 bytes).

## What the build contains

| Group | Files | MB | Notes |
|---|---|---|---|
| Characters, full size | 27 | 207.5 | 28k–119k triangles; budget for a main character 10k–25k |
| Characters, NPC copies | 23 | 61.2 | 14k–87k triangles; budget 1k–5k. `mama_chidi` was not simplified (87,110 in both copies) |
| City and uploaded vehicles | 102 | 120.3 | 27 vehicles; 9 have four detail levels |
| Older fleet | 18 | 12.7 | 6 vehicles, three levels each |
| Withheld first car set | 12 | 11.4 | Never drawn (`VEHICLE_MODELS_ACTIVE` is false). Left out of builds from now on |
| Buildings, near | 12 | 41.8 | About 250k triangles each; budget 2k–10k |
| Buildings, far | 12 | 9.3 | 24k–50k triangles |
| Shop garments | 18 models | 18.6 | 9 tops, 9 bottoms |
| Outfit bodies | 3 | 4.5 | |
| Restaurant kitchen | 2 | 4.2 | Near and far |
| Abuja City Gate | 2 | 3.3 | Near and far |
| Props and golf cart | 5 | 2.3 | Bench, bin, wheelie bin, counter, golf cart |
| Face scan | 3 | 13.3 | Model bundle and its runtime |

The raw uploads are left out as intended. Files named in the register: every shipped model, the garments as a group.

### Textures inside those models

719 images, 193 MB of the files. Sizes are the longest side in pixels. Loose pictures (vehicle previews, look thumbnails, garment
pictures, trees) and textures drawn in code are not included.

| Group | Images | MB | Sizes |
|---|---|---|---|
| Characters, full size | 82 | 102.2 | 40 at 2048, 39 at 1024, 2 at 4096 (Emerald Grace), 1 at 512 |
| Characters, NPC copies | 70 | 9.7 | 1024, one at 512 |
| City and uploaded vehicles | 316 | 52.6 | 54 at 2048, 110 at 1024, the rest 512 or smaller |
| Older fleet, first car set and golf cart | 156 | 6.1 | 4 at 2048, 49 at 1024, the rest 512 or smaller |
| Buildings | 24 | 14.2 | 2048 near, 1024 far |
| Garments and outfit bodies | 63 | 5.7 | 1024 |
| Kitchen, City Gate and props | 8 | 2.9 | 3 at 2048, 2 at 1024, 3 at 512 |

## Changes since 14 Dec

| Category | 14 Dec | 18 Dec |
|---|---|---|
| Landmark environments | No City Gate | The gate stands on the Estate Link Road |
| Interiors | 6 rooms in 3 interiors | Also the restaurant kitchen |
| Street props | No benches or bins in the Estate | Bench, bin and wheelie bin models in the Estate |
| Vehicles | 20 | 33 types: 6 older fleet, 15 city, 12 uploaded. The 12 uploads and 10 city vehicles have no cleared licence |
| NPC looks | 2 NPC-only looks | Lighter NPC copies exist for 23 characters; the named street NPCs use 9 of the looks |
| Animation | 9 clips | Walking, running, two door clips, two seated clips, two stage walks, one idle and a jump. Most characters have only walk and run. `red_rider` has one walk and a duplicate of it; seven clips without movement were deleted on 18 Dec |
| Audio | 8 sounds, all synthesised, no files | No audio files. The sounds in code are still synthesised |
| Buildings without a known height | 65 striped placeholders | 22 of 193 in the core district data and 54 of 383 in the tile data have no height and are drawn as striped placeholders |

### Groups counted from the code

The method differs from the 14 Dec count, so do not read small differences as gains or losses.

| Category | 18 Dec | Remarks |
|---|---|---|
| Road and street modules | Traffic signals, bus stops, crossings, speed calming, street lights, power poles and wires, street-name signs, drain grates, driveway slabs, on top of carriageway, kerb, gutter and sidewalk | Signals, stops, crossings and calming stand only where OpenStreetMap has them. No bus shelters or bollards |
| Furniture | Home 16 kinds, shop 7, restaurant 5 | All generated boxes, except the owner's kitchen, counter, bench and bins |
| Food and drink | 22 items, plus 4 medicines | Emoji icons; no 3D models |
| Career props | No new models | Delivery parcels are generated boxes. Weapons have no models |
| Interactive objects | 10 kinds besides doors and vehicles: shelf, checkout, restaurant order, restaurant table, storage, bedroom, service desk, landmark, dealership, map | No ATM, fuel pump or vending machine |
| UI screens and panels | 44 in the game, 7 more for development only | No conversation screen and no onboarding |
| Graphics presets | 3: low, medium, high | Not tuned on a phone. No post-processing, weather or time of day |

## Gaps that matter most

1. **Animation.** `Sit_and_Drink` (`taxi_driver`) and `Sit_Cross_Legged` (`zara`) are in the files but no state plays them. Idle is
   derived from the standing pose. There is no wave, talk, carry, phone or sleep clip.
   See `docs/assets/missing-animations-and-audio.md`.
2. **Audio.** No ambience, footsteps or vehicle sound files.
3. **Size.** Characters are 47% of the build. The target is under 150 MB (Phase 08).
   The build of 19 Dec is 796.2 MB in 763 files; 238.2 MB of it is the new low-end model set, which ships beside the originals.
4. **Triangles.** Every full-size character except the three outfit bodies, and every near building, is over budget.
   See `docs/assets/character-optimisation-plan.md`.
