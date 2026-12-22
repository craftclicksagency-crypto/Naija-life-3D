-- 018: the unified wallet (roadmap INT-02; docs/INT02_UNIFIED_ECONOMY_PLAN.md). Applies after 017. Additive only: no
-- existing row changes, and nothing here switches a player to the server's wallet.
-- Becomes apps/server/migrations/018_unified_economy.sql when the DB lane is restored.

-- 1. Which wallet an account plays with. 'device' for everyone, old and new, until the owner approves the switch.
ALTER TABLE accounts ADD COLUMN economy_mode text NOT NULL DEFAULT 'device' CHECK (economy_mode IN ('device', 'server'));

-- 2. Economic rules the owner can change without a new build (game/rules.mjs holds the defaults and the allowed range of
--    each). A row here replaces the default. Every change is kept.
CREATE TABLE economy_rules (
  rule_key text PRIMARY KEY,
  value bigint NOT NULL CHECK (value >= 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE economy_rule_changes (
  id bigserial PRIMARY KEY,
  rule_key text NOT NULL,
  old_value bigint,
  new_value bigint NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 300),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- 3. Paid work, for limits and cooldowns. Counted on the database's clock, never the device's or the game's (sleeping
--    moves the game clock on). `ref` is the job, run or order that was paid: one row, one payment.
CREATE TABLE paid_activities (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  activity text NOT NULL,
  ref text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  paid_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, activity, ref)
);
CREATE INDEX paid_activities_recent ON paid_activities(account_id, activity, paid_at DESC);

-- 4. When the player last moved without travelling the distance (map travel, a save loaded elsewhere). Work that means
--    carrying something from one place to another is not paid across such a jump. reloaded_at: the last short jump that a
--    reload explains, so that many short jumps cannot add up to a journey.
ALTER TABLE player_worlds ADD COLUMN travelled_at timestamptz, ADD COLUMN reloaded_at timestamptz;

-- 5. Clout, street heat, and what the player has bought that is not a thing in the Bag (licence, weapons, crew, wedding...).
CREATE TABLE player_standing (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  clout integer NOT NULL DEFAULT 100 CHECK (clout >= 0),
  heat integer NOT NULL DEFAULT 0 CHECK (heat BETWEEN 0 AND 100),
  approval integer NOT NULL DEFAULT 24 CHECK (approval BETWEEN 0 AND 100),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE player_entitlements (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  entitlement_id text NOT NULL CHECK (char_length(entitlement_id) BETWEEN 2 AND 120),
  kind text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data) = 'object'),
  acquired_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, entitlement_id)
);

-- 6. What is kept in each home (player_items has one 'home' only).
CREATE TABLE player_home_items (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  home_id text NOT NULL,
  item_id text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (account_id, home_id, item_id)
);

-- 7. Dine-in meals: paid for, then eaten portion by portion or packed. One at a table at a time.
CREATE TABLE restaurant_orders (
  order_id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  transaction_id text NOT NULL,
  table_id text NOT NULL,
  remaining jsonb NOT NULL CHECK (jsonb_typeof(remaining) = 'object'),
  status text NOT NULL CHECK (status IN ('served', 'finished', 'packed')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (account_id, transaction_id) REFERENCES wallet_transactions(account_id, id)
);
CREATE UNIQUE INDEX restaurant_orders_one_served ON restaurant_orders(account_id) WHERE status = 'served';

-- 8. Mission runs. The server holds the steps; one run at a time; one payment per run (tx_mission_<run>).
CREATE TABLE mission_runs (
  run_id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  mission_id text NOT NULL,
  objective_type text,
  target_place text,
  step integer NOT NULL DEFAULT 0 CHECK (step >= 0),
  status text NOT NULL CHECK (status IN ('active', 'paid', 'cancelled')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  step_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  transaction_id text,
  CHECK ((status = 'paid') = (transaction_id IS NOT NULL)),
  FOREIGN KEY (account_id, transaction_id) REFERENCES wallet_transactions(account_id, id)
);
CREATE UNIQUE INDEX mission_runs_one_active ON mission_runs(account_id) WHERE status = 'active';

-- 9. Songs the player recorded, and the royalties not yet taken.
CREATE TABLE player_tracks (
  track_id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 60),
  artist text NOT NULL CHECK (char_length(artist) BETWEEN 1 AND 60),
  genre text NOT NULL,
  streams bigint NOT NULL DEFAULT 0 CHECK (streams >= 0),
  unclaimed bigint NOT NULL DEFAULT 0 CHECK (unclaimed >= 0),
  promoted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX player_tracks_account ON player_tracks(account_id, created_at DESC);

-- 10. Money a friend paid towards someone's rent. It belongs to that home and that week's rent, never to the owner's
--     wallet: held until the rent falls due, then used, or given back if the rent ends first.
CREATE TABLE home_rent_contributions (
  contribution_id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  home_id text NOT NULL,
  tenancy text NOT NULL,
  due_day integer NOT NULL CHECK (due_day >= 1),
  guest_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  amount bigint NOT NULL CHECK (amount > 0),
  state text NOT NULL DEFAULT 'held' CHECK (state IN ('held', 'used', 'refunded')),
  transaction_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  settled_at timestamptz,
  UNIQUE (guest_id, transaction_id),
  CHECK (owner_id <> guest_id),
  CHECK ((state = 'held') = (settled_at IS NULL)),
  FOREIGN KEY (guest_id, transaction_id) REFERENCES wallet_transactions(account_id, id)
);
CREATE INDEX home_rent_contributions_due ON home_rent_contributions(owner_id, tenancy, due_day);

-- One row for each week's rent paid, by whom. The key is what stops a week being paid twice when friends cover it all
-- and the owner has no ledger entry for it.
CREATE TABLE home_rent_payments (
  owner_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  tenancy text NOT NULL,
  due_day integer NOT NULL CHECK (due_day >= 1),
  home_id text NOT NULL,
  total bigint NOT NULL CHECK (total > 0),
  from_friends bigint NOT NULL CHECK (from_friends >= 0),
  from_owner bigint NOT NULL CHECK (from_owner >= 0),
  paid_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (owner_id, tenancy, due_day),
  CHECK (total = from_friends + from_owner)
);

-- 11. Money owed to a player that another player's action released (rent help given back). The player's own next request
--     puts it in their wallet, once, so nobody ever has to lock a third player's wallet.
CREATE TABLE wallet_pending_credits (
  credit_id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  amount bigint NOT NULL CHECK (amount > 0),
  description text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  taken_at timestamptz
);
CREATE INDEX wallet_pending_credits_open ON wallet_pending_credits(account_id) WHERE taken_at IS NULL;

-- 12. Money sent to a friend: prepared (the sender sees who and how much), then confirmed.
CREATE TABLE player_transfers (
  transfer_id text PRIMARY KEY,
  from_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  amount bigint NOT NULL CHECK (amount > 0),
  status text NOT NULL CHECK (status IN ('prepared', 'sent', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  sent_at timestamptz,
  CHECK (from_id <> to_id),
  CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);
CREATE INDEX player_transfers_sent ON player_transfers(from_id, sent_at DESC) WHERE status = 'sent';

-- 13. Guest play: a pass the server gives a device when guest play starts. It proves only when that play began, and is
--     spent on one account.
CREATE TABLE guest_passes (
  pass_hash text PRIMARY KEY CHECK (pass_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  used_by text UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  used_at timestamptz,
  CHECK ((used_by IS NULL) = (used_at IS NULL))
);

-- 14. How an account's money arrived on the server: once per account, whichever way.
CREATE TABLE wallet_openings (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('save', 'guest')),
  status text NOT NULL CHECK (status IN ('posted', 'review')),
  save_digest text NOT NULL CHECK (save_digest ~ '^[0-9a-f]{64}$'),
  found bigint NOT NULL CHECK (found >= 0),       -- the balance in the save
  verified bigint NOT NULL CHECK (verified >= 0), -- what its history accounts for
  posted bigint CHECK (posted >= 0),              -- the wallet after posting; null while under review
  flags jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(flags) = 'array'),
  decision text,                                  -- the owner's reason, when a reviewed balance is released
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  posted_at timestamptz,
  CHECK ((status = 'posted') = (posted IS NOT NULL AND posted_at IS NOT NULL))
);

-- 15. Paged history.
CREATE INDEX wallet_transactions_history ON wallet_transactions(account_id, created_at DESC, id DESC);

-- 16. The save an account had before the server's balance and goods were written back into it (rollback tool).
CREATE TABLE account_save_backups (
  id bigserial PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  save jsonb,
  saved_at bigint,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
