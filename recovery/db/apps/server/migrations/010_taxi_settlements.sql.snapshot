-- A verified boarding creates a debit. Only a failed paid ride can be refunded.
CREATE TABLE taxi_settlements (
  ride_id uuid PRIMARY KEY,
  account_id text NOT NULL REFERENCES accounts(id),
  route_m double precision NOT NULL CHECK (route_m > 0 AND route_m < 'Infinity'::float8),
  fare bigint NOT NULL CHECK (fare BETWEEN 1 AND 9007199254740991),
  status text NOT NULL CHECK (status IN ('paid','completed','refunded')),
  debit_id text NOT NULL,
  refund_id text,
  boarded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  closed_at timestamptz,
  CHECK ((status='paid') = (closed_at IS NULL)),
  CHECK ((status='refunded') = (refund_id IS NOT NULL)),
  CHECK (refund_id IS DISTINCT FROM debit_id),
  UNIQUE (account_id,debit_id),
  UNIQUE (account_id,refund_id),
  FOREIGN KEY (account_id,debit_id) REFERENCES wallet_transactions(account_id,id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (account_id,refund_id) REFERENCES wallet_transactions(account_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE UNIQUE INDEX taxi_one_paid_ride ON taxi_settlements(account_id) WHERE status='paid';
