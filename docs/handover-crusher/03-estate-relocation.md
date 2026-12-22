# 3. Estate relocation and the new starter community

**Status:** the plan is written, and the owner approved the site. The road to it is built; its round trip still has to be repeated after a fix.
Building the community is approved and under way. **The steps that need you (new start position, save migration, missions, house purchase) are
not started, and the owner has not approved them yet.**

## The idea

The fictional Abuja Estate stands on top of real Wuse II streets. The plan moves its buildings onto plots in Wuse II. New players would start in
a fictional low-income community, New Dawn Community, outside Wuse II.

We recommend **one world**: everything in the Wuse II coordinates, under the location `wuse-2`. There is then no gate and no conversion between
two coordinate systems.

## Questions for you

| # | Question | Your answer |
|---|---|---|
| 1 | Do you agree with one world, instead of a second district? | |
| 2 | Can the server accept save version 2 before the client is released? | |
| 3 | Will house purchases and the wallet be checked on the server? | |
| 4 | Who writes the migration and its tests? | |

## What we will need from you

1. **Save version 2.** `validateSave` refuses any version except 1. **The server has to accept 1 and 2 before any client writes 2.**
2. **Migration of estate saves:** new location, a safe position outside a moved door or the starter home, vehicles on checked parking places, and
   money, missions, family and looks unchanged. Keep the old save until the new one has loaded.
3. **The start position,** which replaces the estate spawn. `App.tsx` also uses `DEFAULT_DISTRICT` to mean "in the estate"; separate those uses first.
4. **Missions, convoy, taxi, traffic and people** at the new positions. The drive becomes about 4.0 km in and 5.1 km out, so check fares and timers.
5. **House ownership on the server:** one charge per purchase, a safe refund, which home the player wakes up in, and rules for missed rent.

## Done when

- An old save made in a home, on the street, in a car or in the middle of a mission loads in a safe place with nothing lost, doubled or charged.
- A version 1 client can still sign in after the server update.
- A car can drive from Wuse II to the community and back.

**More detail:** [relocation handoff](reference/estate-relocation-handoff.md), with the tests to update and the risks, and the
[property roadmap](reference/property-development-roadmap.md).
