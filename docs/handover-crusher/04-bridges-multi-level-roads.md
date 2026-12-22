# 4. Bridges and multi-level roads

**Status:** the first bridge is designed, drawn and tested: Ahmadu Bello Way over Nnamdi Azikiwe Expressway. It is **not in the game**. It waits
for an engine that knows more than one road level. The last corrections (Stage C.4-A.2) are finished and await the owner's approval.

## The problem

`physicsWorld.getGroundHeight(x, z)` gives one height for each point. On a bridge there are two roads at the same point, so a car on the deck
would drop to the road below.

## What we need

| # | Part | In short |
|---|---|---|
| 1 | **Height** | Add the body's present height to the question: `getGroundHeight(x, z, fromY)`. The answer is the highest surface at most 0.5 m above it, otherwise the ground. Every caller that follows a moving body has to send it |
| 2 | **Collision** | Barriers, parapets, piers, abutments and the underside. The present colliders already have a minimum and maximum height, so they can be used |
| 3 | **Navigation** | Road edges need a height, so that the nearest road is the one on the player's level. Traffic below must not brake for cars above |
| 4 | **Pedestrians** | The walkway, its crossings and the dropped kerbs; people walking need the same height rule |
| 5 | **Server** | When movement or saves are checked: accept only heights that are on a surface, and no change of level without a path |
| 6 | **Level of detail** | Call the ready-made rule in `lod.ts`, and load the bridge early with `loadBridgeKit`. Collision must not depend on it |

## Where to begin

1. Read [levels.ts](reference/bridge/levels.ts). It is a working example of part 1: which surfaces lie at a point, and which one a body is on.
2. Read the surface data in [interchange-pilot-ab-nae.json](reference/bridge/interchange-pilot-ab-nae.json) through [contract.ts](reference/bridge/contract.ts).
3. Test your engine against [interchange-pilot-ab-nae-checks.json](reference/bridge/interchange-pilot-ab-nae-checks.json): points with the expected heights, to within 2 cm.
4. Look at it: run the game in development and open `?bridgePilot`.

Every column, size and rule is in the [full handoff](reference/CRUSHER_HANDOFF_3768a7c.md), section 12.

## Watch out for

- **Do not treat the surface as a straight line from edge to edge.** Use `surfaceY`, with the columns `d1` to `d7`. Without them there is a step of
  up to 13 cm at ramp 585654962.
- **The outer edges of merges are steeper than the centre line:** up to 9.5 % over a few metres. Check that cars take it well.
- **Heights are design values, not survey data.** OpenStreetMap has none for this bridge.
- Seven more sites with bridges follow later. They are not started.

## Done when

- A car drives under the bridge at full speed, and another stays on top.
- The level changes only over a ramp or at the ends, also after saving and loading, a teleport or a network correction.
- A pedestrian can walk each walkway from end to end, over every crossing.
- The camera never ends up inside the bridge.
- All points of the checks file agree within 2 cm.

**More detail:** [Stage C.4-A.2](reference/wuse2-stage-c4a2.md) and [Stage C.4-A.1](reference/wuse2-stage-c4a1.md), for sizes and design values.
