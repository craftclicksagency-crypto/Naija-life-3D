# 9ja Life character — asset & clip audit

Source: `9ja Life character test.glb` (Mixamo "Ch20", exported from Blender glTF I/O 5.1).

**Update, 18 Dec 2026:** the owner asked for the seven static clips (2–8 below) to be deleted. They are gone from the game file and
from its NPC copy. Mesh, skeleton, textures and the two remaining clips are identical to before. The sections below describe the file
as it was. The original upload is no longer at the path in the table. The previous game files are in
`.local/backups/red-rider-clips-2026-12-18/` and in Git.

## Files

| File | Purpose | Size |
|---|---|---|
| `assets/source/characters/9ja_life_character_test.glb` | Unchanged original (SHA-256 `2815391b…6dbb99`, identical to the upload) | 56.2 MB |
| `apps/client/public/models/characters/naija_citizen_9ja.glb` | Served, mobile-optimised copy | 8.1 MB |

Regenerate and verify:

```bash
npm run optimize:character -- assets/source/characters/9ja_life_character_test.glb apps/client/public/models/characters/naija_citizen_9ja.glb
npm run verify:character -- assets/source/characters/9ja_life_character_test.glb apps/client/public/models/characters/naija_citizen_9ja.glb
```

Optimisation only touches textures (4× 4096² PNG → WebP: diffuse 2048² q90, normal 2048² lossless,
metal/roughness 1024² lossless, specular 512²) and removes interpolation-redundant keyframes.
`verify:character` confirms POSITION/NORMAL/UV/JOINTS_0/WEIGHTS_0/indices, the 65-joint list and
inverse bind matrices are bit-identical, all 9 clips keep every channel (max sample error 1.2e-5),
and the material keeps all slots and factors.

## Clip → action mapping

Identified by decoding every track and by watching each clip in `?clipPreview` (filmstrip of
independent instances across the cycle), not by name or order.

| # | Clip name in GLB | Length | What it actually contains | Used for |
|---|---|---|---|---|
| 0 | `Armature.001\|mixamo.com\|Layer0` | 1.07 s, 32 keys @30 fps | **In-place walk cycle**: 2 steps, always one foot planted (0 % flight frames), opposite arm swing, 7.2 cm hip bob, planted-foot speed 1.55 m/s | **Walk** (×0.6–2.0), **Run** (×1.6–2.4), **Turn** (×0.7), source of the derived **Idle** stance |
| 1 | `Armature.001\|mixamo.com\|Layer0.001` | 5.27 s | Clip 0 looped 5× (frame-identical) + a fixed −1.52 m armature-object offset | Not mapped (duplicate). Offset tracks are dropped if ever used |
| 2 | `Armature.002\|mixamo.com\|Layer0` | 1.13 s | Static bind T-pose (2 STEP keys, 0° from rest on every bone) | Excluded |
| 3 | `Armature.003\|mixamo.com\|Layer0` | 1.53 s | Static bind T-pose | Excluded |
| 4 | `Armature.004\|mixamo.com\|Layer0` | 2.30 s | Static bind T-pose | Excluded |
| 5 | `Armature.005\|mixamo.com\|Layer0` | 1.30 s | Static bind T-pose | Excluded |
| 6 | `Armature.006\|mixamo.com\|Layer0` | 1.13 s | Static bind T-pose | Excluded |
| 7 | `Armature.006\|mixamo.com\|Layer0.001` | 5.27 s | Static bind T-pose + fixed +3.15 m armature-object offset | Excluded |
| 8 | `Armature\|mixamo.com\|Layer0` | 1.07 s | Static bind T-pose | Excluded |

Clips 2–8 have the lengths of real Mixamo actions but no motion. The likely cause is that Blender
actions authored on other armatures (`Armature.002`…`.006`, `Armature`) were exported onto
`Armature.001`, whose bones don't match, so only the rest pose was written. Re-exporting those
actions from Blender onto `Armature.001` should recover them.

## Missing actions

| Gameplay state | Status |
|---|---|
| Idle | **No embedded clip.** Uses a static stance built from embedded data: bind-pose hips/legs + mean walk-cycle upper body. No breathing or sway. (The old procedural idle was tested on this rig and left one arm horizontal, so it is not used.) |
| Run | **No embedded clip.** Walk cycle played faster. |
| Wave / Action | **No clip.** Falls back to Idle stance. |
| Sit down / Seated idle / Stand up | **No clip.** Falls back to the standing Idle stance, so the character stands on the bench while "seated". |

## Runtime pipeline (`character/animation/clipPipeline.ts`, `character/GltfCharacter.tsx`)

- Each character clones the scene with `SkeletonUtils.clone` and owns its `AnimationMixer`.
  Clips are prepared once per asset and shared.
- Track validation: every track must bind to a bone of the active skeleton. The 3 `Armature001.*`
  tracks in clips 1 and 7 are dropped. All 195 bone tracks per clip bind.
- Static clips are detected and never mapped. Identity scale tracks are dropped (lossless).
- Root motion: linear horizontal hips drift is removed, so only `LocalPlayer` moves the character.
  Measured in game: the hips stay within 5.1 cm of the controller position (natural sway).
- Procedural bone animation is generated only when a config explicitly binds `procedural:idle`.
  This asset does not.
- Transitions: 0.25 s cross-fade between different clips. Walk ↔ Run share a clip, so the
  playback rate is eased instead (no pose pop).
- Alignment: hips centred on the controller origin, `groundOffset` 0.011 m (lowest sole measured
  −1.1 cm → +0.4 cm over the walk cycle). Faces +Z, so no rotation offset is needed.

## Known issues

- **Foot sliding at speed.** The controller walks at 4.2 m/s and runs at 8.2 m/s. Exact stride
  matching would need ×2.7 / ×5.3 playback, so playback is capped at ×2.0 / ×2.4 and feet slide.
  Fix: a real jog/run clip, or a walk speed of about 1.5–3 m/s.
- Run is visually just a faster walk (no flight phase, no forward lean).
- No obvious deformation problems seen in walk or stance at preview resolution (elbows, knees, shoulders, hips checked from side,
  front and three-quarter views). The bind T-pose was not stress-tested beyond those clips.
- Material is as authored: uniform metalness 0.5 with a fairly glossy roughness map, so the suit looks
  shiny/lacquered under the street lighting.

## Tools

- `?clipPreview` — clip audit screen (dropdown of all raw clips, scrub, measurements table).
  `&strip=N` renders N independent instances across the cycle.
- `window.__recordCanvas(seconds, name)` (dev only) records the canvas to `docs/recordings/`.
- Recording: `docs/recordings/gameplay_9ja_character.webm` (idle → walk → turn → run → walk → stop).
