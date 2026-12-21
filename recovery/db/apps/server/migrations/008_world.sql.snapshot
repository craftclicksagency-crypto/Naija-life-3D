CREATE TABLE player_worlds (
  account_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  district text NOT NULL CHECK (district IN ('abuja-estate','wuse-2')),
  x double precision NOT NULL CHECK (abs(x) < 'Infinity'::float8),
  z double precision NOT NULL CHECK (abs(z) < 'Infinity'::float8),
  yaw double precision NOT NULL DEFAULT 0 CHECK (abs(yaw) < 'Infinity'::float8),
  moved_at timestamptz,
  revision bigint NOT NULL DEFAULT 0 CHECK (revision BETWEEN 0 AND 9007199254740991),
  saved_at timestamptz NOT NULL DEFAULT now(),
  home jsonb NOT NULL CHECK (jsonb_typeof(home)='object'),
  transition jsonb
);
INSERT INTO player_worlds(account_id,district,x,z,moved_at,home)
SELECT key,coalesce(value->>'positionDistrict','abuja-estate'),
       coalesce((value#>>'{position,x}')::float8,0),
       coalesce((value#>>'{position,z}')::float8,0),
       to_timestamp((value#>>'{movement,timestamp}')::float8/1000),value->'home'
FROM game_state,jsonb_each(state->'accounts');

-- p11 is a stationary, enterable estate car, not a driving entitlement.
CREATE TABLE estate_seats (
  account_id text PRIMARY KEY REFERENCES player_worlds(account_id) ON DELETE CASCADE,
  instance_id text NOT NULL CHECK (instance_id='p11'),
  district text NOT NULL CHECK (district='abuja-estate'),
  entered_at timestamptz NOT NULL
);
INSERT INTO estate_seats
SELECT key,value#>>'{vehicleOccupancy,instanceId}',value#>>'{vehicleOccupancy,districtId}',
       to_timestamp((value#>>'{vehicleOccupancy,enteredAt}')::float8/1000)
FROM game_state,jsonb_each(state->'accounts')
WHERE value->>'vehicleOccupancy' IS NOT NULL;

UPDATE game_state SET state=jsonb_set(state,'{accounts}',
  coalesce((SELECT jsonb_object_agg(key,value-'position'-'positionDistrict'-'movement'
    -'transition'-'vehicleOccupancy'-'home') FROM jsonb_each(state->'accounts')), '{}'::jsonb));
