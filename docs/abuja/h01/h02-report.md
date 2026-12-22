# H02: the road to New Dawn Community

Status: **built; the return drive is being repeated** (18 December 2026). Nothing is committed or pushed.

## What was built

- Two road-only map sections, [2,5] and [3,5], from OpenStreetMap data. They carry Herbert Macaulay Way and Samuel Ademulegun Avenue, which the legal way back to Wuse II needs. The game now has 37 sections.
- One fictional road, **New Dawn Access Lane**, 38.7 m from the centreline of Herbert Macaulay Way to the plot. Cars turn right in and right out; the real median is not cut. The map draws it dashed and labels it fictional. It is kept apart from the OpenStreetMap road lists.
- A turning circle (9 m radius) at the end of the lane.

| Route | Length in the road network |
|---|---:|
| Aminu Kano Crescent to the plot | 4,033 m |
| The plot to Aminu Kano Crescent | 5,052 m |

The way back did not exist in the game before H02.

## Driven in the game

Desktop, first full run, the player's own 1982 Mercedes on auto drive:

| Check | Result |
|---|---|
| Wuse II to the plot | Arrived: 4,347 m in 468 s |
| On a road surface | All 893 samples |
| Page errors | None |
| The plot to Wuse II | **Failed:** auto drive refused to turn the car round |

**Cause:** the car parks at the end of a road, and with its nose on the last few centimetres of a plain dead end it had no room to turn. **Fix:** the turning circle. The driving rules were not changed. The parked position from the failed run now plans a clean turn, and a test covers it.

A kerb was also drawn across the open end of the lane. It came from a rounding sliver in the lane builder and is fixed and tested.

**Still to do:** repeat the round trip on desktop, then run it at phone size.

## Known gaps

- **Constitution Avenue:** 1,508 m of it lies in the new sections but does not connect to the rest of the game's roads. The join is about 130 m away in section [4,5], which is not approved. One network test fails because of this and has not been loosened. **Closed on 19 Dec 2026:** section [4,5] was built and the test passes unchanged except for the section count (see `docs/abuja/expansion-tiles.md` §10).
- The speed panel covers part of the street-name line while driving on desktop. This was there before H02.
