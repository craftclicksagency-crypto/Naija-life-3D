# Wuse 2 Street Life — playable reconstruction

Reference: `docs/reference/wuse2_street_life.webp` (1774 × 887). It is used only by the dev
comparison page and is not part of the build or the scene. Nothing in the environment is a
photo texture.

Code: `apps/client/src/world/streetlife/`. It replaces the earlier generic `WuseStreetScene` in `App`.
That file and `DevelopmentTestScene` are no longer mounted.

## Viewing and comparing

| Mode | How |
|---|---|
| Gameplay | Normal third-person camera. Spawns on the left sidewalk at the reference viewpoint. |
| Reference camera in game | Press **V**, or use Dev toolbar → 🎥 Reference Cam. It is separate from the gameplay camera. |
| Comparison page (dev) | `/?refView&mode=overlay` (`render`, `overlay` with an opacity slider, `side`). `&w=1774` renders at the reference size and `&quality=low\|medium\|high` sets the preset. |
| Save a capture (dev) | On the comparison page, run `await __captureRef('name')`. It writes `docs/reference/renders/name.png`. |
| Build comparison images | `node tools/reference/compare.mjs name`. It writes `name_side.png` (reference beside render) and `name_overlay.png` (50/50 blend). |

Final captures, at the same 2:1 aspect as the photo: `docs/reference/renders/final_high*.png` and `final_low*.png`.
The intermediate passes `pass1`–`pass4` document how the alignment was corrected.

## Measurements taken from the photo

Values are derived from vanishing-point and horizon offsets. The camera eye is assumed to be 1.5 m above
the road, and the horizontal field of view is 72°.

- **Reference camera:** on the left sidewalk edge (u = −5.75). Yaw 8° toward the road, because the vanishing
  point is 171 px left of centre. Pitch −1.4°, vertical FOV 40°.
- **Road:** from the left edge to u = 2.3. The centre dashes are at u = −1.5. These come from the dash and
  kerb slopes measured against the vanishing point.
- **Left kerb ensemble, from the road outward:**
  - cream edge kerb, 0.16 m
  - dark gutter, 0.28 m
  - pale slab channel with the drain trench, 0.45 m
  - dark stone kerb, 0.2 m
- **Left kerb curve:** the ensemble follows a measured profile. The kerb line sweeps toward the camera: the
  road edge is at −4.75 m at 4 m ahead, −5.4 m at 12 m, and −5.0 m beyond 30 m. The centre dashes stay
  straight. This is the "gentle curve" in the foreground. Beyond 35 m the whole street bends gently right.
- **Left side:** fence and pillars at u = −11.2, sidewalk slabs about 0.6 × 0.5 m. Street trees sit 1 m inside
  the kerb, with the first at 7.7 m ahead. Houses' front faces are at u ≈ −15 to −17.
- **Right side:** black-and-white kerb, then a 4 m sidewalk with the conical topiary at 17 m ahead, then a
  second kerb, then a parking apron with nose-in bays. Commercial façades are at u = 15.5, starting about
  24 m ahead.
- **Lighting:**
  - Sun at about 32° elevation, coming mostly from ahead with a left component. This was solved so that the
    sidewalk stays sunlit apart from the fence shadow band, tree shadows cross the road diagonally, and
    right-side façades are lit.
  - Warm cream haze at the horizon and a pale blue-grey sky above about 20°, with cumulus ahead-right.
- **Backdrop:** a hill ridge about 1.6 km away, peaking 7.6° above the horizon about 8° right of the street
  axis. The lattice tower stands on the crest about 6° right.

## Assets and licences

| Item | Source | Licence |
|---|---|---|
| All street geometry: road, kerbs, drain, sidewalks, fence, buildings, trees, palms, shrubs, streetlights, vehicles, hills | Modelled procedurally in code (`streetlife/*.ts`) | Project code. No third-party asset. |
| All street textures: slabs, asphalt, plaster, cladding, stone, brick, bark, leaf atlases, fronds, grates, windows, storefront interiors, sky | Generated at runtime on canvas (`streetlife/materials.ts`, `StreetLifeLighting.tsx`) | Project code. No third-party asset. |
| Player character | Existing `naija_citizen_9ja.glb` (user-supplied) | As before |
| Vehicles | Rebuilt after the existing `ParkedSedan` proportions, plus an SUV variant | Project code |

No external asset was downloaded or purchased, and no paid or generative service was used.

## Missing or substituted assets

- **Pedestrians:** the reference shows about 15. No suitable free pedestrian models are in the project, and the
  only character asset is the player's armoured suit. Pedestrians are left out.
- **Vehicles:** the existing vehicle was kept and only re-proportioned. Differences from the photo's cars:
  - box-form bodies, with no headlights, chrome, mirrors or wheel arches
  - glass reads grey rather than as tinted reflective glass
  - fewer paint colours
  - all cars are parked or static, none moving
- **Street signage:** shop names and signage text are not reproduced; sign bands are plain dark.

## Mobile and graphics presets

- **Rendering cost:**
  - Static geometry is merged per material: about 54–59 draw calls for the whole street.
  - Repeated parts are instanced: kerb blocks, drain covers, grates, dashes and bay lines.
  - Textures are at most 1024 px. Alpha leaves use alpha test, with a matching depth material so shadows are dappled.
  - The shadow frustum follows the player.
- **Distance detail:** drain and fence detail end at 95 m and 80 m (45 m on low). Far houses and blocks drop
  window frames. Far trees carry fewer leaf clusters.
- **Presets:** they change leaf density and kerb micro-detail, plus the existing DPR, shadow and antialiasing
  settings. The layout and architecture are identical across presets (compare `final_low` with `final_high`).

## Validation (this session)

- **`npm run build`:** passes. `dist` is 14 MB. The street adds no asset files; the main JS chunk grew by about 18 kB.
- **Walking route** (scripted, at 45 fps), heights in metres:
  - left sidewalk 0.20 → drain channel 0.06 → road 0.00
  - → black-and-white kerb and right sidewalk 0.18 → parking apron 0.12
  - The player was stopped by a parked car's collider.
  - Walking left, the player stopped at the fence and planters. Walking forward measured 1.54 m/s.
- **Collision:** fence, planters, houses, commercial blocks, street trees, poles, topiary, parked and road
  cars, and playable bounds (s −26…40) are all registered.
- **Camera obstruction:** orbiting the camera over the fence pulls it in front of the fence face, instead of
  into the compound, and lifts it over the player's shoulder.
- **Mobile (emulated in Chromium):**
  - Portrait 375×812 and landscape 812×375: the canvas fills the viewport with no horizontal scroll.
  - Joystick and camera drag held together (two touches) both work; turning and stopping work.
  - The sprint toggle works.
  - Fixed a pre-existing bug: an inline `position: relative` placed the mobile action buttons under the HUD header, where they were invisible.

### Measured performance

Measured on this PC: Intel HD Graphics 620 (integrated), Chromium 152 via ANGLE/D3D11, inside the Claude
desktop app's browser pane. All figures are while walking.

| Viewport | Preset | Render buffer | FPS | Avg / p95 frame | Draw calls | Triangles |
|---|---|---|---|---|---|---|
| 375×812 phone emulation (DPR 2) | low | 375×812 | 59.4 (vsync) | 16.8 / 19.9 ms | 53 | 174k |
| 375×812 phone emulation (DPR 2) | medium | 562×1218 | 42.7 | 23.4 / 35.3 ms | 54 | 231k |
| 375×812 phone emulation (DPR 2) | high | 750×1624 | 26.7 | 37.5 / 42.6 ms | 54 | 235k |
| 723×598 desktop (DPR 1) | low | 723×598 | 59.3 (vsync) | 16.9 / 22.2 ms | 58 | 175k |
| 723×598 desktop (DPR 1) | medium | 1084×897 | 36.1 | 27.7 / 44.8 ms | 59 | 231k |
| 723×598 desktop (DPR 1) | high | 1446×1196 | 23.9 | 41.9 / 47.5 ms | 59 | 236k |

**These are browser-emulation results on a desktop GPU. No physical phone was tested.** Phone GPUs, thermal
throttling and Safari/iOS behaviour may differ.

## Remaining differences from the reference

This is not an exact match. Compare `final_high_side.png` with `final_high_overlay.png`.

1. **Pedestrians:** none.
2. **Vehicles:** low-detail forms (see above).
3. **Trees:**
   - Crowns are made from leaf cards: greener and more uniform than the photo's light-filtered, layered canopies.
   - Branch structure is simplified.
   - Distant crowns close the far vista more than in the photo, where the road stays open to the apartments and hills.
4. **Vanishing point:** the apartment blocks there are mostly hidden behind trees, while the photo shows them clearly.
5. **Sky:** paler and greyer. The photo's warm cumulus at upper right sits mostly behind the nearest right-hand building in the render.
6. **Hills:** the ridge is a flat hazy silhouette with an approximate profile, without the photo's vegetation texture.
7. **Colour:** the photo is more saturated and golden. The sun at 32° is a compromise; the photo's shadows look longer.
8. **Left houses:** simpler massing and fewer cornices, no glass balustrades, and roof forms that are only approximate. Palm fronds are coarser.
9. **Right façades:** simplified. There is one stacked-stone pier, no shop signage, and the window rhythm differs from the photo's near building.
10. **Drain:** inlets are simplified. The open slot reads as a dark rectangle, without the photo's sunlit trench walls.
11. **Stone kerb:** reads as chunkier blocks than the photo's smooth kerb.
12. **Ground textures:** the slab pattern is close but more uniform, and the asphalt lacks fine aggregate and patching.
13. **Far road:** bends right from 35 m, measured from the centre line. Beyond the cars, the photo's far kerb suggests a slight left return that is only approximated.
