-- 013: the game's own accounts in the DB lane (docs/SCHEMA_IDENTITY_RECONCILIATION.md).
-- Applies after recovery/db 001-012 and becomes apps/server/migrations/013_game_identity.sql when that lane is restored.
-- Additive only: no existing row is changed, and every DB lane account keeps signing in by email as before.

-- 1. The game signs in by username and has no email (apps/server/accounts.mjs). Email becomes optional;
--    every account still needs one way to sign in.
ALTER TABLE accounts ALTER COLUMN email DROP NOT NULL;

-- 2. The game's identity, with the constraints of the 23M pilot's 005_unified_account_identity (same names and rules).
ALTER TABLE accounts
  ADD COLUMN username text,
  ADD COLUMN full_name text,
  ADD COLUMN age integer,
  ADD COLUMN location text,
  ADD COLUMN state text;

CREATE UNIQUE INDEX accounts_username_unique ON accounts (lower(username)) WHERE username IS NOT NULL;

ALTER TABLE accounts
  ADD CONSTRAINT accounts_username_format CHECK (username IS NULL OR username ~ '^[A-Za-z0-9_]{3,24}$'),
  ADD CONSTRAINT accounts_age_range CHECK (age IS NULL OR age BETWEEN 1 AND 120),
  ADD CONSTRAINT accounts_full_name_length CHECK (full_name IS NULL OR char_length(full_name) BETWEEN 2 AND 100),
  ADD CONSTRAINT accounts_location_length CHECK (location IS NULL OR char_length(location) BETWEEN 1 AND 80),
  ADD CONSTRAINT accounts_state_length CHECK (state IS NULL OR char_length(state) BETWEEN 1 AND 80),
  ADD CONSTRAINT accounts_sign_in_identity CHECK (email IS NOT NULL OR username IS NOT NULL);

-- 3. Each imported account's game save, exactly as the SQLite store held it. Nothing in it is trusted or applied here:
--    wallet, items, cars and progress are moved into the ledger and item tables in later steps, by the owner's rules.
--    source_digest identifies the SQLite row that was imported, so a second import run can tell "same" from "changed".
CREATE TABLE legacy_game_saves (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source = 'sqlite-accounts'),
  source_digest text NOT NULL CHECK (source_digest ~ '^[0-9a-f]{64}$'),
  save jsonb CHECK (save IS NULL OR jsonb_typeof(save) = 'object'),
  saved_at timestamptz,
  imported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((save IS NULL) = (saved_at IS NULL))
);
