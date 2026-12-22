# Auth and persistence cutover (roadmap step 2), 22 December 2026

Roadmap: `docs/CRUSHER_SULEX_ALIGNMENT.md`, step 2. It builds on step 1 (`docs/SCHEMA_IDENTITY_RECONCILIATION.md`).

**Status: built and tested on disposable databases only. Nothing is switched over, deployed, committed or pushed.**
The game still uses the SQLite account store unless a server is started with `NAIJA_ACCOUNT_STORE=postgres`.

## 1. Owner decisions (22 Dec 2026)

- Install PostgreSQL 16 on the development PC for honest tests. This was done as the official EnterpriseDB 16.16
  binaries (signature checked) in `.local/tools/pgsql`, which git ignores. It is not a Windows service. A test-only cluster
  is in `.local/pgtest`: it listens on 127.0.0.1:55432 only, and its random superuser password is in
  `.local/pgtest/superuser.pass`.
- **Sign-ins last 7 days**, as the game's SQLite store does. Crusher's `/v1` server uses 24 hours.
- **A guest's progress is carried over** when the guest makes an account.

## 2. What was built

| Part | File | What it does |
|---|---|---|
| Account store on PostgreSQL | `apps/server/accountsPostgres.mjs` (new) | The same `/api/accounts/*` requests and answers as `accounts.mjs` (sign-up, sign-in, `me`, profile change, save, sign-out), on the DB lane schema with 013 and 014. |
| Store setting | `apps/server/index.mjs` | `NAIJA_ACCOUNT_STORE=sqlite` (the default) or `postgres`, which needs `DATABASE_URL`; `STARTER_ALLOWANCE_NAIRA` is required in production. Only one store is used by a running server. |
| Shared rules | `apps/server/accounts.mjs` | Its request, profile and save checks are now exported, so both stores apply exactly the same rules. Nothing else changed. |
| Save table | `tools/reconcile/migrations/014_account_saves.sql` (new) | `account_saves`: the game's save, one row per account. Additive only. |
| Guest conversion | `apps/client/src/accounts/accountClient.ts`, `apps/client/src/gameplay/saveStorage.ts` | On sign-up, a guest's or offline player's save on the device moves to the new account. The launcher then uploads it as it uploads any newer local save. |

The client still calls the same `/api/accounts` requests, so switching stores needs no client change.

### What the PostgreSQL store does

- **New accounts are complete for Crusher's server.** Each new account gets an `accounts` row (no email, username sign-in), a
  starter allowance wallet with its single "Starter allowance" credit, plus `player_profiles`, `player_worlds` and its
  `game_state.state.accounts` entry, all in one transaction. The DB lane server never stops on "Account set mismatch".
- **Passwords:** stored with the game's own scrypt cost (`passwords.mjs`, "game" format). Accounts moved from SQLite sign in
  with their old password.
- **Sessions:** only a sha256 hash of the token is stored, in the DB lane's `sessions` table, lasting 7 days. Expired sessions
  are refused at once and deleted every ten minutes and at each sign-in. Sign-out deletes only that session. A deleted
  account (`deleted_at`) can neither use its sessions nor sign in.
- **Sign-in limits:** 25 sign-in or sign-up attempts per address per minute, counted in the DB lane's `rate_limit_buckets`.
  The limit is shared by every server process and survives a restart. Each process also allows only six password checks at a
  time.
- **Scoped queries:** after sign-in, every statement is limited to the signed-in account's id.
- **Saves:** stored in `account_saves`. A save older than the stored one, such as a slow upload arriving late, never replaces
  it. An account moved from SQLite gets its imported save (`legacy_game_saves`) until it saves again.
- **Start-up safety:** a database without 013 and 014 is refused with a general error before any account is touched.

## 3. Cutover procedure (when the owner approves)

1. Add `pg` (node-postgres) to the project's dependencies. It is not in `package.json` yet; the tests use a copy in
   `.local/tools/pg`.
2. Stop the SQLite account server.
3. Back up both stores, as in step 1 §5: `pg_dump --format=custom`, and copy `.local/accounts.sqlite` with its `-wal` and
   `-shm` files.
4. Apply migrations 001–014.
5. Dry run, then import (step 1 §5) with the server's `STARTER_ALLOWANCE_NAIRA`.
6. Start the server with `NAIJA_ACCOUNT_STORE=postgres`, `DATABASE_URL` and `STARTER_ALLOWANCE_NAIRA`.
7. Players sign in once more. SQLite sign-in tokens do not carry over: they are hashes, by design.

**Rollback:** stop the PostgreSQL server and start the SQLite one again (`NAIJA_ACCOUNT_STORE` unset). Nothing was deleted from
SQLite. Saves made on PostgreSQL after the cutover stay there, and on players' devices.

## 4. Checks run (22 Dec 2026)

`node --test tools/reconcile/auth-cutover.test.mjs` with `PG_TEST_URL` (the `.local/pgtest` cluster) and
`PG_BIN=.local/tools/pgsql/bin`: **12 passed, 0 failed, 0 skipped**.

On PGlite 0.6.4 (PostgreSQL in WebAssembly):

- the SQLite store's contract test (`tests/account-service.test.mjs`), every check, on PostgreSQL;
- a new account is complete for the DB lane server: wallet ₦25,000 equal to its one credit, profile, world, `game_state`
  entry, and the DB lane's own account-set check holds;
- expired sign-ins are refused and cleaned up, and sessions last seven days;
- the sign-in limit survives a server restart and reopens after the minute;
- every request reaches only the signed-in account, and a deleted account is shut out;
- an older save arriving late never replaces a newer one;
- an account moved from SQLite (made by the real SQLite server, then imported) signs in with its old password and keeps its
  save;
- a database without 014 is refused;
- a backup (PGlite data directory) restores accounts and saves, and nothing written after the backup.

On PostgreSQL 16.16 (real server, several connections):

- the contract, plus eight sign-ups for one name at once (exactly one succeeds) and six different sign-ups at once (no
  `game_state` entry lost);
- two server processes, each with its own connection pool, share one sign-in limit;
- `pg_dump` and `pg_restore` with the options of Crusher's `backup.mjs` and `recover.mjs`, after which the restored database
  signs players in with their saves.

Guest conversion: `node --test tests/guest-conversion.test.mjs`: **1 passed**. It runs the game's own client code (bundled
with esbuild) against the account server. A guest's save moves to the new account and uploads. Signing in to an existing
account moves and overwrites nothing.

Regression: `tests/account-service.test.mjs` 1 passed; `tools/reconcile/reconcile.test.mjs` 8 passed; `tsc --noEmit` on the
client: no errors. Server start-up: SQLite mode answers `/api/accounts/me` with 401, and a missing `DATABASE_URL`, an
unknown store name, or a missing production starter allowance each stop the server with a clear message.

Deliberate faults, each caught by its own test and then removed:

- no save-order guard → "older save arriving late";
- no `game_state` entry → "a new account is complete";
- deleted accounts keep their sessions → "every request reaches only the signed-in account";
- 24-hour sessions → "sessions last seven days";
- sign-up without guest conversion → "a guest who signs up keeps their progress".

## 5. Not done, and open questions

- **Not tested in the game itself.** Guest conversion was run as the game's code in Node, not by clicking through the game in
  a browser or on the phone. The phone build has accounts switched off (`VITE_ENABLE_ACCOUNTS`) and has no service address.
- **`authoritativeGameClient.ts`** (Crusher's `/v1` wallet, shop, jobs, taxi and vehicle calls) is not wired. It belongs with
  steps 3 and 4, where the server becomes the authority for money and vehicles.
- **"Relay"** in the roadmap's list: nothing in Crusher's DB lane is called that. To be asked of Crusher.
- **The save still holds the wallet as the client sees it.** The database wallet is the starter allowance only. Step 3 makes
  the ledger the real balance.
- **Password recovery** for accounts without email does not exist yet, in either store.
- **`passwords.mjs` lives in `tools/reconcile`** and is imported by the server. Move it into `apps/server` when Crusher's
  server folder is restored.
- **Crusher's `transaction.test.mjs`** has still not been run. It needs his restored `/v1` server, not only PostgreSQL.
