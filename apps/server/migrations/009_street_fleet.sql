-- Private world instances are materialized on first use; no ownership grant.
CREATE TABLE street_vehicles (
  account_id text REFERENCES player_worlds(account_id) ON DELETE CASCADE,
  vehicle_id text CHECK (vehicle_id ~ '^street-(estate|wuse)-[1-4]$'),
  district text NOT NULL CHECK (district IN ('abuja-estate','wuse-2')),
  x double precision NOT NULL CHECK (abs(x) < 'Infinity'::float8),
  z double precision NOT NULL CHECK (abs(z) < 'Infinity'::float8),
  yaw double precision NOT NULL CHECK (abs(yaw) < 'Infinity'::float8),
  seat text CHECK (seat IN ('driver','front_passenger')),
  session_hash text CHECK (session_hash ~ '^[a-f0-9]{64}$'),
  CHECK ((seat IS NULL) = (session_hash IS NULL)),
  PRIMARY KEY(account_id,vehicle_id)
);
CREATE UNIQUE INDEX street_one_seat ON street_vehicles(account_id) WHERE seat IS NOT NULL;
