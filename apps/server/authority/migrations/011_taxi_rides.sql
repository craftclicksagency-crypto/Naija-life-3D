ALTER TABLE taxi_settlements ADD CONSTRAINT taxi_settlement_owner UNIQUE(account_id,ride_id,fare,route_m);
CREATE TABLE taxi_rides (
  id uuid PRIMARY KEY,
  account_id text NOT NULL REFERENCES player_worlds(account_id),
  origin jsonb NOT NULL CHECK (jsonb_typeof(origin)='object'),
  destination jsonb NOT NULL CHECK (jsonb_typeof(destination)='object'),
  route_m double precision NOT NULL CHECK (route_m > 0 AND route_m < 'Infinity'::float8),
  fare bigint NOT NULL CHECK (fare BETWEEN 1 AND 9007199254740991),
  phase text NOT NULL DEFAULT 'quoted' CHECK (phase IN
    ('quoted','dispatched','waiting','paid','completed','refunded','cancelled')),
  driver_id uuid,
  door jsonb,
  settlement_id uuid,
  FOREIGN KEY(account_id,settlement_id,fare,route_m)
    REFERENCES taxi_settlements(account_id,ride_id,fare,route_m),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (phase IN ('quoted','cancelled') OR driver_id IS NOT NULL),
  CHECK (phase <> 'waiting' OR (door IS NOT NULL AND jsonb_typeof(door)='object')),
  CHECK ((phase IN ('paid','completed','refunded')) = (settlement_id IS NOT NULL)),
  CHECK (settlement_id IS NULL OR settlement_id=id)
);
CREATE UNIQUE INDEX taxi_active_account ON taxi_rides(account_id)
  WHERE phase IN ('dispatched','waiting','paid');
CREATE UNIQUE INDEX taxi_active_driver ON taxi_rides(driver_id)
  WHERE phase IN ('dispatched','waiting','paid');
CREATE INDEX taxi_account_history ON taxi_rides(account_id,created_at DESC);
