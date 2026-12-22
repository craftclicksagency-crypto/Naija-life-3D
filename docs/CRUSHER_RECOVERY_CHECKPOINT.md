# Crusher development checkpoint — 22 December 2026

**Not launch-ready.** No production deployment, real account import, online charging or change to main. The game still starts on Sulex's SQLite service. This branch contains a local-only development preview, a shared steering fix and a regression suite, not a backend cutover.

## Git receipts and recovery

| Source | Verified identifier |
|---|---|
| [Integration baseline](https://github.com/craftclicksagency-crypto/Naija-life-3D/tree/integration/dec18) | 47d089927a4caafe56ef602264cd981ca7d805eb |
| Main, not merged | 1de9d99604853b43b95f4ac004c1a24b8ba39b0c |
| [Original recovery archive](https://github.com/craftclicksagency-crypto/Naija-life-3D/tree/checkpoint/crusher-dec21) | 3546243eb6010c49ea2f0e82c0eb6e5f509bc6ec |
| Original DB / Step 23M worktrees | d19e66773b7139720a873aaddc461646eb7125e2 / 3768a7c23d751d3e4f919a7ebb63f5cefd06afdd, original in-progress edits left in place |
| [Implementation commit](https://github.com/craftclicksagency-crypto/Naija-life-3D/commit/351f381b8d1e2404ada0fa9db09a9251f6c59c00) | 351f381b8d1e2404ada0fa9db09a9251f6c59c00 directly on integration; local tested index and GitHub code tree match 24a30c2635325bf62100e8e960b4b9b09b36693f |
| [Development branch](https://github.com/craftclicksagency-crypto/Naija-life-3D/tree/crusher/launch-integration) | crusher/launch-integration. The documentation receipt follows the implementation. Resolve the final tip with `git ls-remote origin refs/heads/crusher/launch-integration`. |

The [December 21 investigation](https://github.com/craftclicksagency-crypto/Naija-life-3D/blob/3546243eb6010c49ea2f0e82c0eb6e5f509bc6ec/docs/CRUSHER_RECOVERY_CHECKPOINT.md) contains original worktrees, index/stash provenance, interruption point, distinct DB and pilot tests and exclusions. Last accepted database milestone: **DB-05C.2-R2**. The separate Step 23M G.4C pilot, story, character, physics and movement experiments remain archived, not activated. The baseline was fetched into an isolated worktree rather than merging over the owner's local changes. Local Git HTTPS rejected a dry-run push (403); the authorized GitHub connector supports repository writes. Only a separate ref is intended. No force push.

## Implemented here

- Isolated [authority package](../apps/server/authority) using recovered DB 001–012. Mixed, missing and pilot histories fail closed. The [tracker](DATABASE_COMPLETION_TRACKER.md) lists both chains. SQLite identity preflight is read-only. The ordinary start script is unchanged.
- Local preview: synthetic account, idempotent fare estimate, explicit owner-only dispatch, vehicle pose and revision, logout/re-login resume, unpaid cancellation. One session-scoped SQL read polls the rider without locking the game snapshot. No public board, charge, move, arrival or settlement command. Real browser credentials and game storage are not used.
- Private W201 traffic and recovery, scheduled 20 Hz B1 footprint with stop and gate handling, safe alternate spawn when the bus covers the initial point. Host-provided traffic does not get a second bus. Service time advances with revision checkpoints; whole-second scheduling preserves fractional backlog while physics runs at 60 Hz.
- Shorter steering look-ahead while recovering from tight turns, with no change to passing, manual physics or test limits. Graph-only regressions no longer load an unrelated unversioned raw OSM audit. The audit still requires its sources.
- Targeted lock updates: cross-spawn, minimatch and its glob-match dependency only. No forced Capacitor change. No new model, binary, dependency directory, database, credential file, cache or generated asset in the change set.

## Verification on Windows, Node 26.14, disposable PostgreSQL 16

| Gate | Result |
|---|---|
| Authority, adapter and compatibility suite | **29/29 passed**, no skips. Empty and populated migrations, mixed/gapped refusal, rollback, two workers, forged commands, owner separation, unlocked polling, replay, reconnect, detour/refund, guest and signed-in saves, soft-deleted IDs. Includes 20/20 concurrent debits with balanced ledger. |
| Timing regression | Under parallel load, different row clocks initially split a 32-taxi batch and an accelerated crossing stalled. An intermediate fix still allowed query latency to shift the pickup. Final tests include 250 ms jitter, exact 60-tick increments and monotonic service time. Three additional fresh-cluster runs passed both tests each time, no tick errors, 32/32 resumed each run, both directions completed. Unloaded recovery 112–131 ms; local timings are not an SLO. |
| [Mobile Chrome preview](../tests/authority/taxi-preview.browser.mjs) | **1/1 passed** at 390×844 with touch, actual Vite, HTTP scheduler and PostgreSQL. Observed motion, reconnected, waited for pickup and cancelled. Test balance ₦25,000; no settlements. Dedicated preview port avoids the occupied normal port; test server chooses an ephemeral port. Not a physical phone test. |
| [Estate Link desktop](../tests/perf/taxi-estate-return.spec.ts) | **1/1 passed**, 11.2 min including setup, after restoring tracked runtime assets into the sparse checkout. Wuse → Iya Bisi → Spar. No debit before boarding, stayed in taxi at both arrivals, grounded exits and no second debit. This is the existing local gameplay economy, not the online preview. |
| Steering | Wuse 12→95 peak deviation 0.855 → 0.314 m against unchanged <0.85 m; both sharp-turn directions tested at 15, 30 and 60 fps. |
| Full geo suite | **354 passed, 5 failed, 5 skipped (364 reported)**. Missing original raw OSM files: bridge-levels, bridge-sides and wuse2-network require osm-wuse2-full.json, street-features requires osm-benchmark.json, places-registry needs the raw directory. Five existing skips concern withheld models. A file-level failure can prevent individual cases from registering. No synthetic replacements or relaxed thresholds. |
| Compilation / production build | Shared and client TypeScript plus Vite passed (933 modules; chunk-size warning). Zero preview markers in built JS/CSS. Sparse checkout with runtime assets, not a signed Android package or release clearance. |
| Dependency and release checks | Authority runtime audit: zero findings. Root non-dev audit: 8 → 6, no critical remaining; six high findings in tar/plist and dependent tooling. Licence gate still rejects **24** issues. No forced updates, disabled checks or new vehicle activations. |

All database tests used synthetic records in disposable loopback schemas; test clusters stopped. The initial browser port conflict, missing sparse runtime assets and scheduler failures above were resolved before the final passes. Full-geo failures, dependency advisories and licensing remain open. Before a release, recover the original raw snapshots and verify provenance (Wuse full SHA-256 4ff4da88215cd34cf7680acbe52ea96018f2b535f4af979849d782557c9a69ab); do not substitute current roads for a historical audit.

## Local reproduction

Use a current Node installation with native TypeScript and SQLite support (tested 26.14). Run `npm ci` at root and `npm ci --prefix apps/server/authority`. Supply `NAIJA_TEST_DATABASE_URL` privately for a dedicated PostgreSQL database named `naija_disposable` at 127.0.0.1, no URL options. Use a disposable role allowed to create schemas. Never supply a production connection. The launcher creates a unique test schema and drops it on normal shutdown.

- `npm run test:authority`; then `npm run test:taxi-browser` (installed Chrome and free port 5173).
- To inspect manually: `npm run preview:taxi` on 127.0.0.1:18787 and `npm run dev` on 5173, then open `http://127.0.0.1:5173/?taxiAuthority`. Sign out and back in within that tab; reload discards the in-memory synthetic identity.
- `npx playwright test -c playwright.perf.config.ts tests/perf/taxi-estate-return.spec.ts --project=desktop` with the tracked runtime assets present. The perf config uses an in-memory account DB.
- `node --test --test-concurrency=2 "tests/geo/*.test.ts"`, `npm run build`, `npm run release:check-licences` and `npm audit --omit=dev`. A successful development build does not override a failed release gate.

See [alignment and all 13 remaining milestones](CRUSHER_SULEX_ALIGNMENT.md). Next: observe a server-owned W201 in the 3D client without giving the browser control of it or the wallet.
