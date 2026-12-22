-- 016: ownership on the server (roadmap M4; docs/OWNERSHIP_SERVER_M4.md). Applies after 015. Additive only: no existing
-- row changes. Becomes apps/server/migrations/016_ownership.sql when the DB lane is restored.
--
-- Every deed (a car, a bought home, an Estate property) is one row in the DB lane's own player_ownership (004), with
-- the details in the tables below. Each player has their own copy of every home and property, and may hold several
-- (owner, 22 Dec 2026, conflict K16): nothing here allocates a home or a building to one player only.

-- 1. The player's game clock (game minutes from the start of day 1). It runs only in play: the server moves it on at
--    most 30 game minutes per real minute (a game day is 48 minutes of play), and by the hours slept.
CREATE TABLE player_clock (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  game_minute bigint NOT NULL CHECK (game_minute BETWEEN 0 AND 9007199254740991),
  reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0)
);

-- 2. Cars the player owns: one row per car (two of one model are two cars), with its plate and where it is parked.
--    The purchase is the ledger entry it references, so a car exists only if it was paid for exactly once.
CREATE TABLE player_vehicles (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  ownership_id text NOT NULL REFERENCES player_ownership(ownership_id) ON DELETE CASCADE,
  type_id text NOT NULL CHECK (type_id ~ '^[a-z0-9_]{2,40}$'),
  plate text NOT NULL CHECK (char_length(plate) BETWEEN 3 AND 16),
  price bigint NOT NULL CHECK (price BETWEEN 1 AND 9007199254740991),
  transaction_id text NOT NULL,
  parked jsonb CHECK (parked IS NULL OR jsonb_typeof(parked) = 'object'),
  bought_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, ownership_id),
  UNIQUE (account_id, transaction_id),
  FOREIGN KEY (account_id, transaction_id) REFERENCES wallet_transactions(account_id, id)
);

-- 3. Homes the player rents or owns (gameplay/housing.ts rules). Renting: paid_through is the last game day paid for,
--    overdue_since the day unpaid rent fell due. Owning: no rent, and a deed in player_ownership.
CREATE TABLE player_homes (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  home_id text NOT NULL CHECK (home_id ~ '^[a-z0-9_]{2,40}$'),
  tenure text NOT NULL CHECK (tenure IN ('rent', 'own')),
  -- names this tenancy in its rent ledger ids (tx_rent_<tenancy>_d<due day>): each week is paid at most once, and
  -- renting the same home again later starts a new tenancy whose weeks are new payments
  tenancy text NOT NULL CHECK (tenancy ~ '^[A-Za-z0-9_-]{3,80}$'),
  since_day integer NOT NULL CHECK (since_day >= 1),
  paid_through integer,
  overdue_since integer,
  living_in boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, home_id),
  CHECK ((tenure = 'rent') = (paid_through IS NOT NULL)),
  CHECK (tenure = 'rent' OR overdue_since IS NULL)
);
CREATE UNIQUE INDEX player_homes_one_living ON player_homes(account_id) WHERE living_in;

-- 4. Homes the player has left, and why (moved out, or moved out for unpaid rent), for the client's message and history.
CREATE TABLE player_home_events (
  id bigserial PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  home_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('rented', 'bought', 'rent_paid', 'overdue', 'moved_out', 'evicted')),
  game_day integer NOT NULL CHECK (game_day >= 1),
  amount bigint CHECK (amount IS NULL OR amount > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX player_home_events_recent ON player_home_events(account_id, id DESC);

-- 5. Estate app deeds: each listing once per player (and every player may own their own copy).
CREATE TABLE player_properties (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  listing_id text NOT NULL CHECK (listing_id ~ '^[a-z0-9-]{3,80}$'),
  ownership_id text NOT NULL REFERENCES player_ownership(ownership_id) ON DELETE CASCADE,
  price bigint NOT NULL CHECK (price BETWEEN 1 AND 9007199254740991),
  transaction_id text NOT NULL,
  bought_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, listing_id),
  FOREIGN KEY (account_id, transaction_id) REFERENCES wallet_transactions(account_id, id)
);
