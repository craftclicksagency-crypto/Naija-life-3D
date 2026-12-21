CREATE TABLE IF NOT EXISTS player_employment (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  career_id text NOT NULL,
  title text NOT NULL,
  salary bigint NOT NULL CHECK (salary >= 0),
  hired_at timestamptz NOT NULL,
  next_salary_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS player_ownership (
  ownership_id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  item_id text NOT NULL,
  ownership_kind text NOT NULL,
  item_name text NOT NULL,
  purchased_at timestamptz NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS player_ownership_account_item_idx ON player_ownership(account_id, item_id);

CREATE TABLE IF NOT EXISTS mission_attempts (
  attempt_id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  mission_id text NOT NULL,
  state text NOT NULL,
  objective_index integer NOT NULL DEFAULT 0,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mission_attempts_account_state_idx ON mission_attempts(account_id, state);
