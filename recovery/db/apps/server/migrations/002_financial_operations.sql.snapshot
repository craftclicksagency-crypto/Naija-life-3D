CREATE TABLE IF NOT EXISTS wallet_transactions (
  id text NOT NULL,
  account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  amount bigint NOT NULL,
  transaction_type text NOT NULL,
  description text NOT NULL,
  attempt_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, id)
);

CREATE INDEX IF NOT EXISTS wallet_transactions_account_time_idx ON wallet_transactions(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS wallet_transactions_attempt_idx ON wallet_transactions(attempt_id) WHERE attempt_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS operational_metrics (
  id bigserial PRIMARY KEY,
  metric_name text NOT NULL,
  metric_value double precision NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS operational_metrics_name_time_idx ON operational_metrics(metric_name, recorded_at DESC);
