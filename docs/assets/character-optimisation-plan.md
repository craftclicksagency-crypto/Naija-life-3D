# Character optimisation plan

18 Dec 2026. A plan only: no model has been changed. It covers the 27 full-size characters, their 23 NPC copies and the
three outfit bodies. Figures were read from the shipped files (`.local/evidence/phase01/characters.json`). Texture memory is
calculated as uncompressed RGBA with mipmaps. It was not measured on a phone.

## The problem

- **Triangles.** Full-size characters have 28k–119k. The budget is 10k–25k for a main character and 1k–5k for an NPC. NPC copies
  still have 14k–87k. Only the three outfit bodies (10k–12k) are within budget.
- **Texture memory.** Most adults use about 50 MB each, Emerald Grace 201 MB. An NPC copy uses about 17 MB.
- **A typical street** shows one player and up to five NPCs: about 50 + 5 × 17 = 134 MB of character textures, and about 100k–550k
  triangles before shadows, depending on who is there.
- **No distance levels.** A character is drawn at full detail at any distance. Only the animation rate drops with distance.
- **Download.** Characters are 207.5 MB and NPC copies 61.2 MB of the 569.6 MB build.

Draw calls are not the problem: each character is already one mesh with one material.

## Target

| Level | Used for | Triangles | Colour / normal / metal-rough maps | Texture memory |
|---|---|---|---|---|
| P0 | Player, creation screen, wardrobe, conversation close-up | 18k–25k | 2048 / 1024 / 512 | about 29 MB |
| N0 | NPC nearby | 4k–5k | 1024 / 512 / none | about 7 MB |
| N1 | NPC at middle distance | 1.5k–2.5k | 512 / none / none | about 1.4 MB |
| N2 | NPC far away | 600–1,000 | Shares N1's texture | 0 extra |

- The same street would then use about 64 MB of character textures if all five NPCs were nearby, and at most 50k triangles.
- Every level keeps one mesh, one material and at most four bone influences per vertex. N1 and N2 can use two influences if it looks the same.
- File size target: P0 under 3 MB, the three NPC levels together under 1 MB.
- Compressed GPU textures (KTX2) would cut memory further. They stay experimental until the physical Android test.

## Characters, in working order

| Group | Characters (triangles now) | Main work |
|---|---|---|
| 1. Pilot | `young_hustler` (98,006), `mama_chidi` (87,110), `woman_muslim` / Emerald Grace (38,530) | The first two lead chapter 1; the third has the heaviest textures and a 34-joint rig |
| 2. Seen most often | `taxi_driver` (93,024), `woman_hustler` (97,714), `ankara_elegance` (78,778), `street_runner` (97,104), `shadow_figure` (119,208), `mask_man` (118,536), `gost` (118,836), `police_officer` (89,752), `politician_agbada` (90,996) | P0 and NPC levels |
| 3. Player looks | `amara` (93,230), `zara` (91,584), `sulex` (107,546), `kareem` (99,438), `iron_sentinel` (106,056), `woman_ankara` (28,394), `red_rider` (49,867), `street_guy` (56,262), `rider` (55,936) | P0 first, NPC levels where used |
| 4. Children | `boy9` (48,900), `boy10` (58,966), `boy13` (47,406), `girl7` (50,836), `girl9` (42,708), `girl12` (36,792) | Hands and faces need most care at small size |
| 5. Already light | `business_mogul` (10,334), `musician_star` (10,339), `politician_agbada` outfit body (12,059) | NPC levels only |

## Skeletons

All 30 models use Mixamo-style joint names, but there are 11 different skeletons.

| Joints | Models | Consequence |
|---|---|---|
| 52 | amara, zara, boy9, boy13, girl12, iron_sentinel, kareem, mama_chidi, mask_man, police_officer, street_runner, sulex, taxi_driver, woman_hustler, young_hustler | The reference skeleton: one clip should serve all 15 |
| 65 | red_rider | Prefix `mixamorig6:` instead of `mixamorig:` |
| 66, 63, 61 | woman_ankara, ankara_elegance, girl9 | Extra bones; animate the shared ones |
| 49 | politician_agbada | One spine bone fewer: redistribute spine rotation |
| 46 | gost | Fewer finger bones |
| 34 (two kinds) | woman_muslim; shadow_figure | Reduced hands: grips must be checked by eye |
| 28 | boy10, girl7 | No fingers |
| 24 | three outfit bodies | No fingers |
| 15 | rider, street_guy | No neck, fingers or toes: sitting and phone poses will look stiff. A new rig from the owner is the better fix |

- **Keep joint names, order and rest pose at P0.** Seating, the driver's pose and the wardrobe depend on them.
- **NPC levels may drop finger and toe bones** by moving their weights to the hand and foot. About 22 joints remain, so each NPC
  costs less to animate. Do it only after P0 is accepted.
- No model has face bones or morph targets, so lip movement and blinking are out of scope.

## Animation compatibility

- The shared clips become one library file made on the 52-joint skeleton, instead of a copy inside every character.
- Each other skeleton gets a retargeted version made **offline**, so phones do no extra work. `retarget-city-walks.mjs` already does
  this for two models and is the starting point.
- Clips are in place, and the hips are scaled by leg length so that children do not float or sink.
- Required check on every skeleton: feet within 2 cm of the ground, hips on the seat, and no change in the walk and run from today.
- Today 39 character settings name clips that are not in the files (`Dance`, `GiveCash`, `Sit`). Remove or fill each one when the
  library arrives. The clips needed are listed in `docs/assets/missing-animations-and-audio.md`.

## How to make the levels

Simplifying the existing mesh alone is not enough. In the December trial, a 20% cut showed patches of the wrong texture on faces
and jeans, because the simplifier ignored texture seams. The vehicle method solved the same problem:

1. Start from the owner's original upload, not from the game file.
2. Simplify with texture seams, normals and skin weights protected; lock the face, hands and silhouette. Trial it at P0 first.
3. Where that fails, make a new low mesh with new texture coordinates, then bake colour and normals from the original.
4. Copy skin weights from the nearest point on the original, keep the four strongest, and make them sum to 1.
5. Resize textures to the target table. Remove the unused 512 texture in `red_rider`.
6. Write the levels under **new file names**. Keep today's files until the owner accepts the result.

If steps 2 and 3 both fail on a face or hand, ask the owner for a lighter Meshy export (request R2, 10k–25k triangles). Do not ship a bad copy.

In the game, the level is chosen by height on screen with a margin against flicker, as for vehicles (`lodSelect.ts`). The player and
anyone in conversation always use P0. A level is swapped only after it has loaded, so nobody disappears. All levels share one
skeleton and animation clock, so a swap does not change the pose.

## Checks before accepting a character

| Check | Pass |
|---|---|
| Triangles, textures, file size | Inside the target table |
| Skeleton at P0 | Joint names, order and rest pose identical to today |
| Shape | Same height and width within 1 cm; silhouette compared from 8 angles |
| Animation | Walk, run and every clip it owns, recorded side by side with today's model; no tearing at shoulders, hips or robes |
| In use | Seated in a car, behind a counter, in the wardrobe and creation screens, on a 390 × 844 viewport |
| Level changes | Walk from 2 m to 60 m and back: no blank frame, no flicker |
| Speed | Same street, old against new, repeated on a quiet computer, then on a real Android phone |

Also run the type check, the character tests and the production build. Save before and after pictures for the owner.

## Steps, with approval between them

1. **Tool and pilot:** three characters, all levels, pictures and measurements. Stop for approval.
2. **Distance levels in the game,** with a switch back to the old behaviour. Stop for approval.
3. **Groups 2–5,** a group at a time.
4. **Animation library** on all 11 skeletons, when the clips arrive.
5. **Remove the old files from the build** once every user of them has moved. Keep the sources.

## Risks

- Robes, agbada and headscarves deform differently from bodies and may need more triangles than the table allows.
- The wardrobe changes clothes on these bodies. Garment fit must be tested at P0 before any body is replaced.
- Character drawing also drives traffic drivers, bus passengers and the ambush scene. Each needs its own look.
- The phone gain is unknown until a real device is measured.

## Questions for the owner

- Are the three pilot characters the right ones to start with?
- Can you supply new rigs for `rider` and `street_guy`?
