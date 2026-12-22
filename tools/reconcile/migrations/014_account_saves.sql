-- 014: the game's save for each account, written by apps/server/accountsPostgres.mjs (docs/AUTH_PERSISTENCE_CUTOVER.md).
-- Applies after 013_game_identity. Additive only.
-- The save stays the game's own JSON, as the SQLite store kept it in accounts.save_json. Nothing in it is trusted as money,
-- items or position by the database: the ledger and item tables take those over in roadmap step 3.
-- saved_at is the save's own savedAt (milliseconds since 1970, from the client); an older save never replaces a newer one.
CREATE TABLE account_saves (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  save jsonb NOT NULL CHECK (jsonb_typeof(save) = 'object'),
  saved_at bigint NOT NULL CHECK (saved_at >= 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
