-- 017: social life, households, shared activities, the tailor's business and achievements on the server (roadmap M5;
-- docs/SOCIAL_BUSINESS_SERVER_M5.md). Applies after 016. Additive only: no existing row changes.
-- Becomes apps/server/migrations/017_social_business.sql when the DB lane is restored.
--
-- Privacy: other players only ever see a player's public name (their username). Full name, age, location, state and
-- email stay in accounts and are never returned about another player.

-- 1. Each player's social settings (the DB lane's player_profiles, 006, holds appearance). Absent row = the defaults.
CREATE TABLE player_social_settings (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  family_safe boolean NOT NULL DEFAULT false,      -- family-safe mode: no romance offers, hidden from player search
  discoverable boolean NOT NULL DEFAULT true,      -- others may find this player by name
  friend_requests text NOT NULL DEFAULT 'anyone' CHECK (friend_requests IN ('anyone', 'nobody')),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- 2. Friend requests and friendships between players. At most one open request per pair, either direction.
CREATE TABLE player_friend_requests (
  request_id text PRIMARY KEY,
  from_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  decided_at timestamptz,
  CHECK (from_id <> to_id)
);
CREATE UNIQUE INDEX player_friend_requests_open ON player_friend_requests (least(from_id, to_id), greatest(from_id, to_id))
  WHERE status = 'pending';
CREATE INDEX player_friend_requests_to ON player_friend_requests (to_id) WHERE status = 'pending';

-- one row per direction, so "my friends" is one index lookup
CREATE TABLE player_friends (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  friend_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  since timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, friend_id),
  CHECK (account_id <> friend_id)
);

-- 3. Blocks, mutes and reports. A block stops every invitation both ways; a report is kept for review.
CREATE TABLE player_blocks (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  blocked_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, blocked_id),
  CHECK (account_id <> blocked_id)
);
CREATE TABLE player_mutes (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  muted_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, muted_id),
  CHECK (account_id <> muted_id)
);
CREATE TABLE player_reports (
  report_id text PRIMARY KEY,
  reporter_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reported_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('harassment', 'cheating', 'offensive_name', 'unsafe_for_minors', 'spam', 'other')),
  context jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(context) = 'object'),
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (reporter_id <> reported_id)
);

-- 4. The player's relationships with non-player characters (neighbours, companions). Declining is recorded and costs
--    nothing: no money, reputation, job or achievement depends on these rows.
CREATE TABLE npc_relationships (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  npc_id text NOT NULL CHECK (npc_id ~ '^[a-z0-9_]{2,40}$'),
  kind text NOT NULL CHECK (kind IN ('neighbour', 'companion')),
  status text NOT NULL CHECK (status IN ('acquainted', 'friend', 'declined', 'dating', 'ended')),
  familiarity integer NOT NULL DEFAULT 0 CHECK (familiarity BETWEEN 0 AND 100),
  trust integer NOT NULL DEFAULT 0 CHECK (trust BETWEEN 0 AND 100),
  history jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(history) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, npc_id)
);

-- 5. Sharing a home the player holds (016 player_homes) with a friend. Every permission is explicit and off by default.
CREATE TABLE home_shares (
  share_id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  home_id text NOT NULL,
  guest_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('invited', 'active')),
  can_enter boolean NOT NULL DEFAULT false,
  can_decorate boolean NOT NULL DEFAULT false,
  can_pay_rent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (owner_id, home_id) REFERENCES player_homes(account_id, home_id) ON DELETE CASCADE,
  UNIQUE (owner_id, home_id, guest_id),
  CHECK (owner_id <> guest_id)
);
CREATE INDEX home_shares_guest ON home_shares (guest_id);

-- 6. Shared activities between two players (the paired parcel run). Each member is paid at most once: their reward is
--    one ledger entry with a fixed id (tx_shared_<activity>_<account>).
CREATE TABLE shared_activities (
  activity_id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('parcel_pair')),
  host_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('invited', 'active', 'finished', 'cancelled', 'expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE shared_activity_members (
  activity_id text NOT NULL REFERENCES shared_activities(activity_id) ON DELETE CASCADE,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('host', 'guest')),
  state text NOT NULL CHECK (state IN ('invited', 'joined', 'collected', 'delivered', 'left', 'declined')),
  reward_transaction_id text,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (activity_id, account_id),
  UNIQUE (account_id, reward_transaction_id),
  FOREIGN KEY (account_id, reward_transaction_id) REFERENCES wallet_transactions(account_id, id)
);
CREATE INDEX shared_activity_members_account ON shared_activity_members (account_id);

-- 7. The player's tailor business: fabric stock (some of it reserved by orders), workbench capacity, assistants.
CREATE TABLE player_businesses (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  business_id text NOT NULL CHECK (business_id IN ('tailor')),
  ownership_id text NOT NULL REFERENCES player_ownership(ownership_id) ON DELETE CASCADE,
  fabric_yards integer NOT NULL DEFAULT 0 CHECK (fabric_yards >= 0),
  reserved_yards integer NOT NULL DEFAULT 0 CHECK (reserved_yards >= 0),
  assistants integer NOT NULL DEFAULT 0 CHECK (assistants BETWEEN 0 AND 2),
  reputation integer NOT NULL DEFAULT 0 CHECK (reputation >= 0),
  orders_delivered integer NOT NULL DEFAULT 0 CHECK (orders_delivered >= 0),
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (account_id, business_id),
  CHECK (reserved_yards <= fabric_yards)
);
CREATE TABLE business_orders (
  order_id text PRIMARY KEY,
  account_id text NOT NULL,
  business_id text NOT NULL,
  customer_id text NOT NULL,
  garment_id text NOT NULL,
  yards integer NOT NULL CHECK (yards > 0),
  price bigint NOT NULL CHECK (price > 0),
  status text NOT NULL CHECK (status IN ('reserved', 'delivered', 'cancelled')),
  placed_minute bigint NOT NULL,
  ready_minute bigint NOT NULL,
  breakdown jsonb,
  transaction_id text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  settled_at timestamptz,
  FOREIGN KEY (account_id, business_id) REFERENCES player_businesses(account_id, business_id) ON DELETE CASCADE,
  UNIQUE (account_id, transaction_id),
  FOREIGN KEY (account_id, transaction_id) REFERENCES wallet_transactions(account_id, id),
  CHECK ((status = 'delivered') = (transaction_id IS NOT NULL))
);
CREATE INDEX business_orders_open ON business_orders (account_id, business_id) WHERE status = 'reserved';

-- 8. Achievements: the path the player chose, and each achievement earned once.
CREATE TABLE player_achievements (
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  achievement_id text NOT NULL CHECK (achievement_id ~ '^[a-z0-9_]{2,40}$'),
  chosen boolean NOT NULL DEFAULT false,
  chosen_at timestamptz,
  earned_at timestamptz,
  PRIMARY KEY (account_id, achievement_id)
);
CREATE UNIQUE INDEX player_achievements_one_chosen ON player_achievements (account_id) WHERE chosen;
