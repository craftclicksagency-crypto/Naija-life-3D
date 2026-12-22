-- One W201 instance per ride. Route geometry is immutable; only the small
-- checkpoint is rewritten on moving ticks. Coordinates use the Abuja frame.
ALTER TABLE taxi_rides ADD CONSTRAINT taxi_driver_owner UNIQUE(id,account_id,driver_id);
CREATE TABLE taxi_motion (
  ride_id uuid PRIMARY KEY,
  account_id text NOT NULL,
  driver_id uuid NOT NULL,
  vehicle_id uuid UNIQUE NOT NULL,
  model text NOT NULL DEFAULT 'w201_1982' CHECK (model='w201_1982'),
  FOREIGN KEY(ride_id,account_id,driver_id) REFERENCES taxi_rides(id,account_id,driver_id),
  approach jsonb NOT NULL CHECK (jsonb_typeof(approach)='array' AND jsonb_array_length(approach)>=2),
  trip jsonb NOT NULL CHECK (jsonb_typeof(trip)='array' AND jsonb_array_length(trip)>=2),
  car jsonb NOT NULL CHECK (jsonb_typeof(car)='object'),
  progress jsonb NOT NULL DEFAULT '{"s":0}' CHECK (jsonb_typeof(progress)='object'),
  passenger_id text CHECK (passenger_id=account_id),
  leg text NOT NULL DEFAULT 'approach' CHECK (leg IN ('approach','pickup','waiting','trip','arrived','closed','blocked')),
  CHECK ((leg IN ('blocked','closed')) OR ((leg IN ('trip','arrived'))=(passenger_id IS NOT NULL))),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision>=0),
  tick_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX taxi_due ON taxi_motion(tick_at) WHERE leg IN ('approach','trip','pickup','arrived');
