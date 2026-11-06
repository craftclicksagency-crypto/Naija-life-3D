# GEO-3B performance gate (district styling + restored boutique)

Measured on this PC (Intel HD 620, 1280 × 720, 100 % resolution, vsync on, shaders warmed, no browser pane or other test running).

**Method.** Background load from other apps varied between 13 % and 97 % CPU during the day. At 97 %, even the approved look fell to a locked 30 fps, so separate runs could not be compared. Every result below therefore comes from `tests/perf/geo-perf-paired.spec.ts`:
- one page, the same camera;
- the approved look and district styling alternated 4 times;
- medians across those rounds.

Optional third arms hide one part, to attribute its cost. No GPU timer query is exposed by the browser, so GPU cost is inferred: CPU render-submit time stays about 3–5 ms in both looks, and the frame time is GPU-bound.

## Root cause and fixes

| Finding (paired evidence) | Fix | Visual change |
|---|---|---|
| The boutique's near/far switch ignored camera height, and React re-renders reset its visibility | 3D distance; visibility owned by the per-frame switch | none |
| One district-wide always-visible trim mesh (family bands, cornices, pilasters, canopies, balconies; about 38k triangles) could not be frustum-culled and was drawn at every distance. Hiding it alone restored 60 fps at the plaza and boutique views. | Trim cut into 120 m chunks: culled off-screen, hidden beyond 175 m | none at street level; beyond 175 m the pieces are ≤ 2 px |
| Thin pieces (bands, pilasters, fins) are sub-pixel slivers at middle distance | Separate thin chunks, drawn within 85–95 m (the far facade already paints floor bands) | bands beyond ~90 m come from the facade painting |
| Overdraw where trim lies on walls | Trim and boutique drawn before the walls (renderOrder −1; early depth test) | none (no measurable gain, kept as harmless) |

Draw calls rise a little where trim chunks are in view (plaza 52 → 64, top 67 → 115). The view-to-view numbers show this is not the limiting cost here.

## Result (paired medians after the fixes)

| View | Approved fps / median / p95 / p99 ms | Styled fps / median / p95 / p99 ms | Frames > 50 ms (4 × 4 s) | Triangles approved → styled |
|---|---|---|---|---|
| Plaza street | 59.8 / 16.7 / 20.7 / 32.5 | **52.2 / 19.1 / 23.4 / 30.3** | 2 / 2 | 183k → 207k |
| Retail three-quarter | 60.1 / 16.7 / 19.7 / 25.8 | 60.0 / 16.7 / 20.2 / 22.6 | 3 / 2 | 179k → 152k |
| District top | 60.1 / 17.0 / 21.5 / 27.8 | 58.5 / 16.7 / 23.8 / 44.3 | 2 / 5 | 195k → 260k |
| Boutique three-quarter | 60.1 / 16.8 / 20.2 / 22.0 | 59.4 / 16.8 / 20.8 / 28.1 | 2 / 2 | 188k → 229k |

Before the fixes, the same paired method gave:

| View | Approved | Styled (before fixes) |
|---|---|---|
| Plaza street | ~60 fps | ~52 fps |
| Boutique three-quarter | 60 fps | 55 fps |
| Retail three-quarter | — | ~40 fps under heavy load |

The older separate-run numbers (59 → 41 fps at the plaza and similar) were inflated by background load.

## Remaining regression: plaza street, about 52 vs 60 fps

At this street-level camera, the styled plazas and commercial buildings around the viewer carry about 21k triangles of approved architectural trim within 85 m. That trim includes string courses, cornices, pilasters, quoins, canopies and balcony slabs. Hiding the thin pieces gives 56.7 fps, hiding the bulky pieces 54.5 fps, and hiding both about 58.5 fps.

The cost is the detail itself at close range, not wasted work. Its 120 m chunk contains the camera, so distance culling cannot remove it.

Options, for your decision:
1. **Accept** about 52 fps at this one view; the other three views are restored.
2. **Lighter plaza and commercial trim:** for example, pilasters every second bay and no stepped second cornice band. This changes the approved visuals.
3. **A cheaper dedicated shader for family trim:** one texture sample, no anti-tiling. This adds one shader program. The expected gain is 1–2 ms and is not yet proven.

The continuous street flight has not been repeated, because the static regression is not fully resolved.
