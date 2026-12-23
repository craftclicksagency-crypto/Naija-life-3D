# INT-03 handoff for Crusher and Sulex (23 December 2026)

## Where things stand

- `integration/dec22` is at `95b1a0a` (INT-03 stage 1: safe payments), one commit after `38eb5f3`. `main` is unchanged. Nothing is deployed.
- The server wallet is off for every account, no game screen uses it, and real players stay on SQLite.
- Stage 1: `docs/INT03_STAGE1_REPORT.md`. Next: `docs/INT03_STAGE2_PROPOSAL.md`, approved with conditions; C1 must be integrated first.

## Evidence, by commit

| Commit | What was tested | By |
|---|---|---|
| `f02a8ad` | Full play and regression check: `docs/INTEGRATION_DEC22_VERIFICATION_REPORT.md`, main folder only | Roadmap session |
| `38eb5f3` | Phone tests 09 and 10 only: 4 passed, 0 failed | Roadmap session, independently |
| `95b1a0a` | 152 server tests, 12 client tests, type check, build, phone tests 09 and 10 (10 runs): all passed | The session that built it |

A result on one row says nothing about the others.

## Still to verify

- 09 and 10 on `95b1a0a` by someone else. Stage 1 changes two files that game screens use.
- The deadlock and `pg` fixes in `dce7527` by someone else, from a clean install.
- Everything on a real phone, including loading time.

## Crusher

1. Review `apps/server/game/actions.mjs`: the new `POST /api/game/actions/cancel`. A finished action keeps its result; an unfinished one can never run
   afterwards. No database change.
2. The owner chose `/api/game` here, not `/v1` on `development/world-improvements`. **Do not merge that branch whole:** it lacks INT-01, INT-02 and INT-03 and replaces files they changed.
   It is being audited for unique work to keep.
3. To be built in stage 2: `pilot-account.mjs` and the `naija_pilot` database.
4. Still open: the age route, packaging the game server, the real client address behind the proxy, a second opening after going back, DB-06.

Tests: `node --test` on `tools/reconcile/*.test.mjs` and `tools/reconcile/taxi/*.test.mjs`, with `PG_TEST_URL` on a **disposable** server.

## Sulex

1. The main folder has older copies of `gameplay/gameActions.ts` and `ui/ActionStatus.tsx`. Take the ones from `95b1a0a` before changing either.
2. A screen pays with `useServerAction(outbox, kind)` and shows `ActionStatusLine`. Do not write another sender. Never show "not known" as failed.
3. Review the screens listed in section 3 of the proposal.
4. Agree when C1 comes to `integration/dec22`.
