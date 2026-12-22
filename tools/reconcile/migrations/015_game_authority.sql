-- 015: the server becomes the authority for the first day (roadmap M1; docs/GAME_AUTHORITY_M1.md).
-- Applies after 014_account_saves. Additive only: no existing row is changed.

-- 1. Every change to a wallet goes through apps/server/game/wallet.mjs, which raises this by one. A client that sends
--    the revision it last saw cannot spend from a wallet that has changed since (a recoverable conflict).
ALTER TABLE accounts ADD COLUMN wallet_revision bigint NOT NULL DEFAULT 0 CHECK (wallet_revision >= 0);
-- New writes may never leave a wallet below zero. NOT VALID: existing DB lane rows are not re-checked here.
ALTER TABLE accounts ADD CONSTRAINT wallet_not_negative CHECK (wallet >= 0) NOT VALID;

-- 2. The origin chosen for a new character (packages/shared/src/origins.ts, the owner's "Spread", 22 Dec 2026). Chosen
--    once. transaction_id names the ledger entry that set the starting money (none when it already matched).
CREATE TABLE player_origins (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  origin_id text NOT NULL CHECK (origin_id IN ('hustler', 'graduate', 'family_provider', 'returning_citizen', 'connected_citizen')),
  transaction_id text,
  chosen_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- 3. Needs (interface I-05). 0 to 100; 100 is fully satisfied for every need except stress, where 100 is the worst.
--    as_of is when the values were last brought up to date; decay since then is applied on read (bounded catch-up).
CREATE TABLE player_needs (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  energy smallint NOT NULL CHECK (energy BETWEEN 0 AND 100),
  hunger smallint NOT NULL CHECK (hunger BETWEEN 0 AND 100),
  hygiene smallint NOT NULL CHECK (hygiene BETWEEN 0 AND 100),
  comfort smallint NOT NULL CHECK (comfort BETWEEN 0 AND 100),
  health smallint NOT NULL CHECK (health BETWEEN 0 AND 100),
  social smallint NOT NULL CHECK (social BETWEEN 0 AND 100),
  stress smallint NOT NULL CHECK (stress BETWEEN 0 AND 100),
  motivation smallint NOT NULL CHECK (motivation BETWEEN 0 AND 100),
  as_of timestamptz NOT NULL,
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

-- 4. The action lifecycle (interface I-06). One row per (account, request key), written in the same transaction as the
--    action's effects, so a retry with the same key replays the stored answer and never applies the action twice.
--    Business rejections (not enough money, already done) are stored too; a malformed request is not an action.
CREATE TABLE game_actions (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  request_key text NOT NULL CHECK (request_key ~ '^[A-Za-z0-9_-]{8,80}$'),
  action_id text NOT NULL UNIQUE,
  kind text NOT NULL,
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  status text NOT NULL CHECK (status IN ('succeeded', 'rejected')),
  reason text,
  response jsonb NOT NULL CHECK (jsonb_typeof(response) = 'object'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, request_key),
  CHECK ((status = 'rejected') = (reason IS NOT NULL))
);
CREATE INDEX game_actions_account_time ON game_actions(account_id, created_at DESC);
