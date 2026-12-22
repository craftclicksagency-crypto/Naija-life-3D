# Crusher recovery — 21 December 2026

**Post-push receipt (local):** GitHub [cd73406f471559e5bb99fb84e47b4fdfd3fa3f94](https://github.com/craftclicksagency-crypto/Naija-life-3D/commit/cd73406f471559e5bb99fb84e47b4fdfd3fa3f94) fetched and verified. Local audit c73dd506338758394e5b2807161fb6501240464c and GitHub have identical tree ca965567c0aaac56cdbdad81d83172a81130a6d1 (213 additions; no runtime changes). Local HTTPS returned 403; the authorized GitHub connector published the same tree. Both protected-by-instruction tips below remained unchanged. Outgoing scan covered the single new commit; email hits were test.invalid fixtures.

**Review only. No cutover.** [Checkpoint branch](https://github.com/craftclicksagency-crypto/Naija-life-3D/tree/checkpoint/crusher-dec21) targets a single additive commit atop integration/dec18, not a merge. Resolve its tip with git ls-remote origin refs/heads/checkpoint/crusher-dec21. The push receipt belongs outside the commit it identifies.

## Provenance

| Source | Commit and evidence |
|---|---|
| integration/dec18 | 47d089927a4caafe56ef602264cd981ca7d805eb, verified on GitHub; keep entire tree |
| GitHub main | 1de9d99604853b43b95f4ac004c1a24b8ba39b0c, verified; untouched |
| Naija-life-3D, development/world-improvements | d19e66773b7139720a873aaddc461646eb7125e2; DB lane, 29 staged paths, 16 unstaged tracked paths including overlaps, 90 total status entries before reporting |
| Naija-Life-3D-integration, integration/dec13 | 3768a7c23d751d3e4f919a7ebb63f5cefd06afdd; Step 23M pilot, 176 entries including historical backup copies |
| backup/physics-backend-checkpoint and stash 0 | d42b391c266cc6fae6635a46cd8f652e7a084980; earlier index e7b3378 and untracked d37283f, not a later milestone |
| Local main, feature/abuja-story-foundation, agents/1-ground-probe-with-surface-normal-2-maximum | b8e490467968ab469556898b8c05a47604589ad5; separate story (25 entries: save, delivery, parking, link, art) and motor (10: character, camera, input, collision) experiments retained locally |

December 15–18 session records distinguish 23M-G.4A database verification from **G.4C**, the accepted locked reservation plus LEFT JOIN position read. The rejected combined write was not reinstated. Local 23M-B through F backups and the DB05R2 pre-edit copies remain local. The last completed database report was **DB-05C.2-R2**. Subsequent commands audited overlap against then-main and launched PostgreSQL, concurrency, TypeScript and geo checks. The transcript ends without their final verdict or a push receipt. No later verified milestone, Crusher remote head or integrated PostgreSQL server was found. The old temporary merge audit is not a dec18 merge.

## Recovery format

On the checkpoint branch, recovery/db and recovery/pilot contain inert text snapshots relative to the respective base commits. Remove only the final .snapshot suffix in separate disposable checkouts to inspect a file. Never overlay both trees or run these as deployment instructions. The working version wins over the index for double-edited paths; the original index and all local worktrees are retained. Matching content shares Git blobs. The tracker is here in docs. Generated pilot estate physics must be rebuilt with apps/server/build-estate-physics.mjs on its original base; it is not dec18 geometry.

Excluded: local backups, audit scratch, environment files, data, dumps, dependency directories, binaries, models, large generated bundle, root lock churn, export utility and unrelated presentation work. No original assets deleted. Historical instructions in snapshots are not approvals. No runtime path is changed.

## Verification on original working trees — Node 26.14, PostgreSQL 16

| Check | Result |
|---|---|
| DB server, serial, six test files | 12 passed, 0 failed/skipped/cancelled. Disposable loopback database. Two workers, retries, rollback, balance and item isolation, district rides, queues, detours, restart, refund and replay. 40 tick samples p50/p95 19.00/43.40 ms; idle 3.74 ms. |
| Pilot server and gameplay module tests | Without DB 289/300, 11 failures. Fresh isolated cluster, migrations and seed (21 types, eight disabled instances), serial rerun 391/391, zero skipped/cancelled. Includes ownership, stale/forged input, walking, isolation, driving and exit. Both clusters stopped. |
| Client TypeScript --noEmit | Both passed. |
| All tests/geo/*.test.ts, native Node | DB 201/203; pilot 208/215. Both lack data/geo/raw for places-registry and osm-benchmark.json for street features. Pilot also cannot resolve extensionless vehicleShape from collision.ts in abuja-network, auto-drive-plan, auto-drive, physics-ownership and physics. No skipped/cancelled tests or relaxed assertions. |
| Vite production bundles | Both passed with large-chunk warnings. JS API, public directory copying off; DB runner loader, pilot default loader. Unsupported CLI switch and incorrect pilot runner were discarded; sandbox config access required an external retry. Not a packaged Android or complete asset build. |
| Integration fleet static check | 15 city + 6 base definitions, 12 uploaded IDs withheld. No missing declared LOD paths or matching withheld filename prefixes in public tree. Fleet filters withheld IDs. No models added. |

Historical only: R2 recorded 20/20 concurrent debits, 57 targeted checks and the 5.8-minute offline taxi-estate-return.spec.ts round trip. Not rerun here. No joined client/server, live charging, device, restore, load or production certification. See [alignment](CRUSHER_SULEX_ALIGNMENT.md) for gates and migration inventory.
