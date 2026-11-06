# Intel HD 530 test checklist (GEO-3B.2 full benchmark)

## Before you start
- Plug the laptop into mains power, and set the Windows power mode to **Best performance**.
- Close other heavy apps (browsers with many tabs, Claude, ChatGPT, video).
- Use Chrome or Edge. Check that `chrome://gpu` shows "Hardware accelerated" for WebGL2.
- Open the viewer at `…/?geoGreybox` and wait about 10 s for the textures and first cells.

## The performance display (top right)
- **fps:** green at 50 or more, amber at 30–50, red below 30.
- **frame:** median, p95 (the slowest 5 %), p99 and maximum frame time in ms over the last 5 s, plus the number of frames over 50 ms in that window.
- "preparing building shaders…" is shown until the building shaders have compiled in the background after load (a few seconds).
- **draw calls and tris:** the renderer's counts.
- **near detail:** how many buildings and cells currently show 3D geometry.
- **GPU name:** should read "HD Graphics 530".

## Test sequence
Note fps and p95 for each step. Wait 5 s after each camera change.

1. Sample panel → **All five**, then the Legend buttons **street**, **junction**, **overhead**, **top**.
2. **House** → Street level, Three-quarter, Close-up.
3. **Plaza** → Street level. This is the densest near-detail view.
4. **Commercial** → Three-quarter. **Retail** → Three-quarter.
5. Repeat 3 and 4 with **Near detail: OFF**. The difference is the near-detail cost.
6. Repeat 3 and 4 at **Resolution 75%**.
7. Orbit slowly round the junction for 30 s and watch the maximum frame time for hitches.

## Targets
- 30 fps or more, with p95 under 50 ms, in every view at 100% resolution.
- If a view misses this, note whether **Resolution 75%** or **Near detail: OFF** brings it back.
  Send me the numbers and I'll tune the defaults (near distance, resolution or shadows).
