# Handover to Crusher

From: Sulex (frontend and visuals). Date: 18 December 2026.

This is the first handover since the work was divided. It covers everything Sulex's side built from 1 to 18 December 2026.

- **[Everything built in December](00-everything-built-in-december.md)** lists every feature, where it is, and whether you have a part in it.
- **The six briefs below** are the sections that wait for you. Each says what is ready, what we need, and how to tell that it is done.

Sulex looks after screens, graphics, models, buildings and sound. You look after the server, accounts, money, physics, movement, traffic,
navigation and missions. Sulex's side also made changes in your area; they are listed in brief 6.

## Start here

| Order | Section | What we need from you | Why this order |
|---|---|---|---|
| 1 | [Accounts, saves and money](01-accounts-saves-money.md) | Server control of money and saves | With accounts on, a modified client can give itself any balance. It also blocks the first chapter |
| 2 | [Auto drive, traffic and closed roads](02-auto-drive-and-traffic.md) | Fix one failing test, take one closed ramp out of routes, fix two traffic faults | Small jobs, and players meet these faults now |
| 3 | [Estate relocation](03-estate-relocation.md) | Answers to four questions, then save version 2 | The server has to accept new saves before the client can write them |
| 4 | [Bridges and multi-level roads](04-bridges-multi-level-roads.md) | Roads on more than one level: height, collision, navigation, server checks | The largest job. The bridge stays out of the game until it exists |
| 5 | [Vehicles](05-vehicles.md) | Server vehicle definitions, who may drive, a safer exit | Needed before rentals or any server-trusted driving |
| 6 | [Changes to review](06-changes-to-review.md) | A review of engine changes that are already made | Nothing waits on it, but this code is yours |

Please send your answers to the questions in sections 1 and 3 first. They decide how the rest is built.

## What you can see on GitHub

**Work up to 15 December is on GitHub; work from 16 December on is not.** On 18 December 2026 the main branch stood at commit 1de9d99 of
15 December. Later work is either committed only on Sulex's computer or not committed at all. The December list marks each feature. Until it is pushed:

- this folder has copies of the documents and the bridge data, in [reference](reference/);
- file paths in the briefs, such as `gameplay/traffic.ts`, are in `apps/client/src` unless they start with another folder. Files named as
  new will not be in your copy;
- please start code for sections 2 to 6 only after the push, or the two versions will collide.

## Rules that apply to all of it

- The approved bridge limits do not change: at least 5.5 m clearance, at most 6 % gradient along the centre line, OpenStreetMap alignments kept.
- Tests are not loosened to make a fault pass.
- Only Wuse II is a playable 3D district. Other places are on the map only.
- OpenStreetMap credit stays wherever its data is used.
- Commit, push, merge and deploy need the owner's approval.

## Tests today

`npm run test:geo` on 18 December 2026: 360 tests, 357 pass, 3 fail.

| Failing test | Cause | Whose |
|---|---|---|
| `auto-drive.test.ts` | car drifts 0.855 m; the limit is under 0.85 m | yours, section 2 |
| `places-registry.test.ts` | 13 raw download files are missing on Sulex's computer | Sulex |
| `wuse2-network.test.ts` | 1,508 m of Constitution Avenue does not connect to the other roads | Sulex: the join lies in a map section that is not approved yet |

## Decisions only the owner can make

You may need these before you can finish a section:

1. May players own or rent police cars and the city bus? Today they can buy them (section 5).
2. Starting balance for each of the five origins (section 1).
3. May the two disused motorway links also be taken out of routes? (section 2)
4. Rent, deposits and house prices, and whether two players can own the same home (section 3).
5. When should online accounts be switched on? Today players enter as guests (section 1).
