# Graphics quality restoration

**Started:** 19 December 2026
**Status:** GFX-01 and GFX-02 were approved by the owner on 21 December 2026, who said to keep this standard. GFX-03 is in progress: the first fix is done on PC, and the phone is not yet measured.

The before and after pictures come from a PC drawing the game with the phone's settings. They show how the game looks, not how fast it runs on a phone.

## Safety

- Local checkpoint: branch `gfx/quality-restoration`, tag `gfx-01-start`, commit `a0146bd`. **Do not push it:** it holds car models without cleared rights.
- The original models and textures were not changed.
- No backend, physics or traffic code was changed.

## GFX-01: what was lost on low-end phones

The Galaxy S7 uses the low-end profile, so it shows every loss below. Desktops are not affected by the first four rows.

| Loss | Setting | Effect on the picture | Plan |
|---|---|---|---|
| Sun highlights and sky reflections removed from every material | Removed from the shader | **Largest.** Cars, dark clothes, windows and roads turn flat black | GFX-02 |
| Very low resolution | 270 x 462, stretched over a 1080-pixel-wide screen | Blocky picture | GFX-02 |
| No edge smoothing | Off on all touch devices | Jagged edges, broken power lines | GFX-02 |
| Normal, roughness and metal maps dropped | Light model copies | Flat cloth, skin and bodywork | GFX-03 |
| Shadows off | Low on any device | Objects look less grounded. Soft shadows under cars and people remain | Cheaper shadows, GFX-04 or GFX-05 |
| Weaker sky light and exposure | Low: 0.5 and 1.0. High: 0.85 and 1.08 | Darker, flatter picture, with no speed gain | GFX-02 |
| No distance haze | Low, in Wuse II | No depth | GFX-02 |

**Two faults that were not caused by the optimisation:**

- The light depended on the route. Starting in Wuse II and travelling there gave different brightness and haze, and so did returning to the estate.
- The Wuse II sky was one flat colour at every graphics level.

**Checked and not the cause:** tone mapping is the same at every level, and texture colour spaces are set on the textures checked.

### Average model detail

| Models | Triangles, original to low | Colour texture, original to low | Normal map |
|---|---|---|---|
| Player and main characters | 73,781 to 22,014 | 1,766 to 989 px | Dropped |
| Street people | 40,013 to 10,126 | 1,024 to 512 px | Dropped |
| Drivable cars, nearest version | 80,183 to 50,639 | 853 to 512 px | Dropped |
| City cars, near | 107,012 to 38,352 | 1,479 to 910 px | Dropped |
| Buildings | 31,751 to 23,049 | 1,024 px, unchanged | None in the original |

## GFX-02: light and materials

| Change | File under `apps/client/src/` | Cost |
|---|---|---|
| Sun highlights and sky reflections return, calculated without extra texture reads | `engine/scene/lowEndRendering.ts` | A little more work per pixel |
| Metals use their real material again | `engine/scene/lowEndRendering.ts` | None |
| Edge smoothing on low-end phones | `App.tsx` | Not measured separately |
| Lowest resolution raised from 0.75 to 1.0, 78% more pixels | `App.tsx` | Not measured separately |
| Same exposure and sky light at every level and in both worlds | `engine/scene/daylight.ts` (new), `GraphicsEnhancer.tsx`, `StreetLifeLighting.tsx`, `Wuse2World.tsx` | None expected |
| Haze in Wuse II at every level | `world/wuse2/Wuse2World.tsx` | Very small |
| A real sky in Wuse II, drawn once and kept | `world/wuse2/Wuse2World.tsx`, `StreetLifeLighting.tsx` | One picture on first visit |
| Settings shows "Smooth edges" correctly on low-end phones | `ui/SettingsBody.tsx` | None |
| Test builds can switch single graphics values | `engine/graphicsTuning.ts` (new) | None in release builds |

Medium and High also change slightly: Medium gets the High exposure and sky light, and Wuse II gets its new sky.

### Checks so far

| Check | Result |
|---|---|
| Type check | 0 errors |
| `npm run test:geo`, 20 December | 449 of 451 passed, 2 failed: the auto drive lane test and the "nothing invented" map test, both older |
| Fixed-camera pictures, 9 views | Taken, no page errors |
| Draw calls and triangles | Practically unchanged: one more draw call in Wuse II, for the sky |
| S7 speed, memory and heat | Measured 20 December, see below |
| Production build | Passed |
| Browser tests | See `PHASE02_AB_HANDOVER.md`, section 8 |

The guard test in `tests/geo/device-profile.test.ts` now expects 2 shader edits instead of 4, because only 2 remain. It still checks every edit.

### Speed on the Galaxy S7, 20 December

Low-end graphics, in the build installed on 20 December at 06:43. That build also has the new weather, clouds, night, street lights and trees.

| Place or activity | Average FPS | Longest pause |
|---|---|---|
| Main road, standing: day | 59.0 | 50 ms |
| Main road, standing: night | 46.8 | 402 ms |
| Main road, standing: rain | 58.7 | 117 ms |
| Main road, walking | 51.9 | 67 ms |
| Junction, standing: day, first view after loading | 39.4 | 419 ms |
| Junction, standing: night | 56.8 | 50 ms |
| Junction, standing: day, second view | 57.7 | 134 ms |
| Junction, walking | 45.5 | 218 ms |
| Walking through the Abuja Gate | 48.2 | 184 ms |
| New Dawn, new player | 52.9 | 50 ms |
| Walking out of the estate | 37.0 | 1,374 ms |
| Walking back into the estate | 18.5 | 938 ms |
| Riding in a taxi | 28.1 | 469 ms |

App memory was 331 to 541 MB and the phone was at 34 to 41 °C. There was no crash.

**Not measured:**

- The old graphics on the same build. These numbers do not show what GFX-02 alone costs.
- Auto Drive speed. The only full trip reached its destination, but the phone was touched during it, so its 12.1 FPS does not count.
- 30 minutes of continuous play.

### Evidence

Under `.local/evidence/gfx/` on Sulex's PC. Each sheet shows before, after, then the original quality.

- `before/`: baseline pictures
- `after1/sheet-a.jpg`: estate street and player
- `after1/sheet-c.jpg`: Ajesa Street and a car
- `after2/sheet.jpg`: Ajesa Street with the final sky

The S7 logs and pictures are in `.local/evidence/final-s7/`.

## GFX-03: characters and vehicles

### Fault found: people drawn as metal on low-end phones

The code for the player and most named characters sets metalness and roughness to 1 and lets the model's metal/roughness map
scale them down (`prepareAuthoredOutfitMaterials` in `character/characterStyle.ts`, called from `GltfCharacter.tsx` and
`SeatedFigure.tsx`). The phone copies had that map removed (`tools/asset-pipeline/build-low-models.mjs`). On low-end phones those
characters were therefore drawn as solid metal, so their clothes turned dark and specked.

This is the "people look very dark" seen on the S7 on 20 December.

Measured in Wuse II on PC, with the low profile: before the fix, 3 of the 5 character materials drawn were metal 1 with no map. After it, all 5 have their maps, as on the full profile.

### Change

`tools/asset-pipeline/build-low-models.mjs`: people (`characters/`, `outfits/`, `garments/`) and close-up vehicles (`fleet/` and
`vehicles/collection/` except `_far`, `_mid` and `_lod1`) keep their normal and metal/roughness maps, at half the colour size
(256 to 512 px). Car paint also keeps its real shine: before, any textured metal was set to matte (metal 0, roughness 0.85).

The phone copies were rebuilt from the untouched originals:

- Size went from 226 to 230 MB, for the same 194 files.
- Triangle counts are unchanged.
- The old copies are in `.local/low-before-gfx03/` on Sulex's PC.

No game code was changed.

### Checks

| Check | Result |
|---|---|
| `npm run test:geo` | 449 of 451 passed, 2 failed: the same 2 older failures |
| Fixed views, before and after | No change in the street, the player or the Firebird. None of them use the restored maps |
| Close-up of a street woman | Dark metal before, green dress after, close to the full profile |
| Draw calls | Unchanged |
| S7 speed and memory | **Not measured yet.** Each close-up person or car now reads two more small textures per pixel |

Evidence, under `.local/evidence/gfx03/`: `person-0-sheet.jpg` (before, after, full profile), `sheet-cars.jpg`, `before/`, `after/`.

## Still visible, for later milestones

- Thin coloured specks on clothes: partly the metal fault above. Check again on the S7 (GFX-03)
- The simplified car body looks slightly dented close up (GFX-03)
- Windows are plainer than the original (GFX-03)
- Leaves look like flat cut-outs close up (GFX-04)
- No tree or building shadows on low-end phones (GFX-04 or GFX-05)
