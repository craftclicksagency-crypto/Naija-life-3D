# Schema and identity reconciliation (roadmap step 1), 22 December 2026

Step 1 of the ordered roadmap in [CRUSHER_SULEX_ALIGNMENT.md](CRUSHER_SULEX_ALIGNMENT.md): how the game's own accounts and
saves move into the PostgreSQL database, designed and rehearsed on disposable databases. **Nothing has switched over.** The game
still uses its SQLite account store (`apps/server/accounts.mjs`), online charging stays off, and no applied SQL was edited.

New files: `tools/reconcile/migrations/013_game_identity.sql`, `tools/reconcile/import-sqlite-accounts.mjs`,
`tools/reconcile/passwords.mjs`, `tools/reconcile/reconcile.test.mjs`, and this document. Nothing in `apps/server/` or
`recovery/` was changed.

## 1. Decision: the base chain

The owner chose on 22 Dec 2026: **the DB lane (`recovery/db`, migrations 001 to 012, DB-05C.2-R2) is the base.**

- 001 to 004 are identical in both lanes (same SHA-256 after line endings).
- The pilot's 005 identity columns come in as **013** (same column names, same constraints, the same index name).
- The pilot's vehicle chain (006 to 011: vehicle types, instances, occupancy, world isolation, driving state, world positions,
  walking credit) comes later as new numbers, in roadmap step 4 and step 6. It is not merged here, and the two SQL sequences
  are never merged as they stand.

## 2. Identity: three stores, one account

| | Game today (SQLite) | DB lane (001–012) | After 013 |
|---|---|---|---|
| Id | UUID (`randomUUID`) | `acc_…` text | kept as is: both are `text` |
| Sign-in | username, case-insensitive (`username_key`) | email | email **or** username (`accounts_sign_in_identity`) |
| Email | none | required, unique | optional, still unique |
| Username | 3–24 `[A-Za-z0-9_]` | — | same rule, unique on `lower(username)` |
| Name, age, town, state | `full_name`, `age`, `location`, `state` | — | same columns, pilot 005 constraints |
| Display name | `save.displayName` | `display_name` | imported accounts: the username; the save keeps its own name |
| Password | scrypt N 32768 r 8 p 3, 64 bytes, salt BLOB | `salt:hash` hex, scrypt defaults, 32 bytes | both, see §4 |
| Sessions | SHA-256 of token, 7 days | SHA-256 of token, `sessions` | **not imported**: players sign in again |
| Wallet | inside the save (client-side) | `accounts.wallet` = sum of `wallet_transactions` | the standard starter allowance (§3) |

**Guests and offline players** (`naija-life-3d.offline-profile`, ids `guest` and `offline-<uuid>`) exist only on their
device, never on a server, so there is nothing to import. Conversion stays as it is today: the player makes an account, and the
game uploads the device save to it (`PUT /api/accounts/save`). Once accounts live in PostgreSQL, that upload lands in
`legacy_game_saves` the same way, and step 3 treats it like any other imported save.

## 3. What happens to each part of a save

The importer keeps the whole save, byte for byte as JSON, in `legacy_game_saves`, and copies only what is safe to copy now.

| Save field | Now (step 1) | Later |
|---|---|---|
| `player`, `location` | `player_worlds` district, x, z, yaw | step 5 checks frames: saves before `city: 2` are in the old estate frame (`world/link/movedCity.ts`) |
| `appearance` | `player_profiles.appearance` | — |
| `economy.wallet`, transactions | **not used.** Owner decision, 22 Dec 2026: every account starts from the server's standard starter allowance (`STARTER_ALLOWANCE_NAIRA`, one "Starter allowance" credit, as the DB lane's register gives a new account) | the saved balance stays in `legacy_game_saves` only |
| `economy` inventory, wardrobe, home, housing | kept in the save only | step 3: `player_items`, `player_ownership` |
| `owned` (cars) | kept in the save only | step 4: `player_ownership` and vehicle instances from the **filtered** fleet; withheld cars stay unavailable and are never charged |
| `vehicles` (parked poses) | kept in the save only | step 4 |
| missions, music, government, armory, underworld, romance, sky | kept in the save only | steps 3 and 5, or stay client-side |

An imported account is created as the four records the DB lane's server needs together. `db.mjs` stops with "Account set
mismatch" if any is missing:

1. `accounts` (no email; the wallet equals one "Starter allowance" credit in `wallet_transactions`, or 0 with no entry when
   the allowance is 0);
2. `player_profiles`;
3. `player_worlds` (the save's position, otherwise the DB lane's start at Abuja Estate; `home` is `{}`, so no house is granted);
4. its entry in `game_state.state.accounts`.

## 4. Passwords

A password can't be converted without the password itself, so both formats live in `accounts.password_hash`:

- DB lane: `<salt hex 32>:<hash hex 64>`;
- game: `scrypt$32768$8$3$<salt hex 32>$<hash hex 128>` (the exact bytes from SQLite, with their cost settings).

`tools/reconcile/passwords.mjs` verifies both formats (`verifyStoredPassword`) and rejects anything else. A server signing in
against these rows must use it. It may re-hash an imported password in its own format after the next successful sign-in
(`needsUpgrade`). There is no CHECK constraint on the format, because the DB lane's own test fixtures store placeholder text
(`'test'`, `'fixture'`).

## 5. Migration and cutover

013 is additive: it adds columns, constraints and a table, and changes no row. It runs in the DB lane's normal migration run
(one transaction, advisory lock 42875102, recorded in `schema_migrations`).

Cutover, when the owner approves it:

1. Stop the SQLite account server (no old writer may run, the same rule as DB lane 005).
2. Take a full backup of the PostgreSQL database (`pg_dump`), and copy `.local/accounts.sqlite` together with its `-wal` and
   `-shm` files.
3. Apply migrations (013 included).
4. Rehearse first: `node tools/reconcile/import-sqlite-accounts.mjs --sqlite <copy> --dry-run` (prints counts only).
5. Import: `DATABASE_URL=… STARTER_ALLOWANCE_NAIRA=<the server's amount> node tools/reconcile/import-sqlite-accounts.mjs
   --sqlite <copy> --apply --writers-stopped`. Like the server, the importer has no default allowance and refuses to run
   without one.
   It runs in one transaction under the same lock: every account or none. Running it again on the same file changes nothing.
   A row that changed since, a username or id already in use, or a bad save stops it with nothing written. Messages give
   the account's position in the file, never its name or contents.
6. Switch the game's account calls to the PostgreSQL server (step 2, not part of this step).

**Rollback.** Forward-only, as the DB lane is: there is no down migration. A failed migration or import rolls back by itself. To
undo a completed cutover, restore the backup from step 2 and start the SQLite server again; nothing was deleted from SQLite.

## 6. Checks run (22 Dec 2026)

On PGlite 0.6.4 (PostgreSQL 19.0 compiled to WebAssembly), installed only in `.local/tools/pglite`.
`node --test tools/reconcile/reconcile.test.mjs`: **8 passed, 0 failed, 0 skipped**:

- empty database: 001–012 and 013 in one migration run (13 versions); DB lane fixtures still insert; username rules hold;
- populated database: three game accounts made by the game's own account server, beside a DB lane account with its starter
  ledger: all four records each, passwords verify in both formats, saves kept exactly, positions and appearance copied, each
  wallet the ₦25,000 development starter allowance with one matching credit (a save claiming ₦48,000 is not used), every
  wallet equal to its ledger, no sessions, the existing account and its ledger untouched;
- the starter allowance must be given (missing, negative, fractional or text is refused with nothing written); 0 writes no
  ledger entry;
- a second run changes nothing; a changed row stops the run and nothing is written;
- a username clash on the third account stops the whole batch (the first two are not kept);
- a bad save stops the run before writing, with a message free of personal data; without 013 the importer refuses to run;
- rollback rehearsal: a failing 013 leaves the 001–012 schema exactly as it was; a backup taken before the import restores it.

Two deliberate faults were put into the importer (before the starter allowance was added) and each was caught by its own test
(a wallet of 5 with no ledger entry → "every wallet equals its ledger"; a missing `game_state` entry → "the DB lane server
would load every account"), then removed.

Dry run on a copy of the real `.local/accounts.sqlite` (counts only): 1 account, 1 with a save, no row rejected. The copy
was taken without its `-wal` file, so the most recent writes may not be in it.

## 7. Not done, and open questions

- **Not run:** Crusher's `transaction.test.mjs` and the pilot's `database-persistence.test.mjs`. They need a real PostgreSQL
  server (`NAIJA_TEST_DATABASE_URL` at 127.0.0.1, database `naija_disposable`) and start separate server processes; PGlite
  serves one connection. The same seven checks should also be run on PostgreSQL 16, the version Crusher tested with.
- **Decided (owner, 22 Dec 2026):** every account starts from the server's standard starter allowance; a saved wallet is not
  carried over. The server's other starter items for a new account (three starter outfits, the starter home) are not given at
  import; step 3 decides them with the rest of the save's items.
- **For Crusher:** the DB lane's server signs in by email only. Signing in by username, and recovery for accounts without
  email, are step 2 (auth cutover). `display_name` for imported accounts is the username; the DB lane's own rule for new names
  is 3–40 characters.
- **PostgreSQL 16 (done 22 Dec 2026):** the same file runs on a real PostgreSQL 16.16 server when `PG_TEST_URL` is set:
  9 passed, 0 failed, 0 skipped. This includes a new M0 check: the migration rehearsed twice, then a `pg_dump`/`pg_restore`,
  with every identity unchanged (`AUTH_PERSISTENCE_CUTOVER.md` §6).
