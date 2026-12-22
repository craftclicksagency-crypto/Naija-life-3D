/**
 * Server taxi rides on the live game server (roadmap M3; DB-05C.3 to C.5; docs/TAXI_SERVER_M3.md).
 *
 * Crusher's DB lane (recovery/db/apps/server: taxiRide, taxiSettlement, taxiWorker) moved onto the live server's
 * per-player tables. His design is kept: the same tables (migrations 009-012), the same ride phases and driver
 * events, the same checks and the same ledger gate. What changed is how the player is read and how money moves:
 *  - the player is read from player_worlds, street_vehicles and estate_seats for one account at a time, not from the
 *    old all-accounts state object;
 *  - the fare and the refund go through the one wallet writer (wallet.mjs postWallet), with ledger ids fixed by the
 *    ride (tx_taxi_<ride>, tx_taxi_refund_<ride>), so a ride can never be charged or refunded twice;
 *  - every transaction that touches the player's money or ride takes the same per-player lock as the game actions
 *    (game-actions:<account>) first, so actions and the driver worker never cross.
 *
 * Phases (taxi_rides.phase): quoted → dispatched → waiting → paid → completed, or cancelled (before boarding) or
 * refunded (a paid ride that could not finish). The car moves only on the worker (motion legs approach → pickup →
 * waiting → trip → arrived); the trip leg starts only once the passenger is seated and the fare is settled.
 *
 * Charging stays off: the fare is taken only in a disposable test schema (database naija_disposable, schema
 * test_<32 hex>), exactly as Crusher's gate. Anywhere else boarding is refused with charging_disabled.
 */
import { randomUUID } from 'node:crypto';
import { taxiQuote } from '../../../../packages/shared/src/transport.ts';
import { toAbuja } from '../../../client/src/world/link/abujaNetwork.ts';
import { trafficPose } from '../../../client/src/gameplay/trafficCore.ts';
import { Rejection, postWallet } from '../wallet.mjs';
import { accessPose, planTaxi, simulate, alternative, trafficSensor, spawnClear } from './motion.mjs';
import { quoteTaxi } from './routing.mjs';
import { trafficWorld } from './traffic.mjs';

export const ACTIVE = ['dispatched', 'waiting', 'paid'];
const LEASE = "interval '2 minutes'";

/** What a player is told for each refusal the ride code can raise. */
const REASONS = {
  unknown_ride: 'That taxi ride is not yours.',
  ride_closed: 'That taxi ride has ended.',
  stale_quote: 'You moved, or the fare is more than two minutes old. Ask for a new fare.',
  blocked_spawn: 'No car can reach you right now. Try again in a moment.',
  no_pickup_route: 'No car can reach where you are standing. Walk to a road and try again.',
  invalid_boarding: 'Stand at the open rear door of your car to get in.',
  invalid_pickup: 'The car is not at the pickup yet.',
  blocked_door: 'The door is blocked. Wait for the car to move.',
  not_stopped: 'The car is still moving.',
  vehicle_occupied: 'Get out of the car you are in first.',
  driver_expired: 'The driver lost contact. The ride is being closed.',
  charging_disabled: 'Online taxi fares are switched off for now.',
  invalid_route: 'No taxi route goes there.',
  invalid_fare: 'That fare could not be worked out.',
  ride_conflict: 'That ride was already settled differently.',
  inactive_account: 'This account is closed.',
};
export const isRideError = (error) => Object.hasOwn(REASONS, error?.message);
export const asRejection = (error) => (isRideError(error) ? new Rejection(error.message, REASONS[error.message]) : error);

/** Serialises a player's money and ride, as the game actions do (actions.mjs). */
export const lockPlayer = (tx, accountId) => tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['game-actions:' + accountId]);

/** The player as the ride code needs them, from the live tables, locked for this transaction. */
export async function rider(tx, accountId) {
  const { rows: [w] } = await tx.query(`SELECT w.district, w.x, w.z, w.yaw, w.moved_at, a.deleted_at
    FROM player_worlds w JOIN accounts a ON a.id = w.account_id WHERE w.account_id = $1 FOR UPDATE OF w`, [accountId]);
  if (!w || w.deleted_at) throw new Error('inactive_account');
  const { rows: cars } = await tx.query('SELECT vehicle_id, district, x, z, yaw, seat FROM street_vehicles WHERE account_id = $1', [accountId]);
  const { rows: parked } = await tx.query('SELECT 1 FROM estate_seats WHERE account_id = $1', [accountId]);
  return {
    id: accountId,
    position: { x: w.x, z: w.z, area: w.district },
    placed: w.moved_at !== null,
    occupied: cars.some((c) => c.seat) || parked.length > 0,
    streetCars: cars.map((c) => ({ id: c.vehicle_id, district: c.district, x: c.x, z: c.z, yaw: c.yaw })),
  };
}

const near = (p, q, radius) => p?.area === q?.area && Number.isFinite(p?.x) && Number.isFinite(p?.z)
  && Math.hypot(p.x - q.x, p.z - q.z) <= radius;

export async function activeRide(tx, accountId) {
  const { rows: [ride] } = await tx.query(`SELECT id, phase FROM taxi_rides WHERE account_id = $1 AND phase IN ('dispatched','waiting','paid')`, [accountId]);
  return ride ?? null;
}

/** A fare for the player's saved position; recorded as a quote (no car, no money). From taxiRide.recordQuote. */
export async function recordQuote(tx, player, destination) {
  const quote = quoteTaxi({ positionDistrict: player.position.area, position: player.position }, destination);
  if (!quote) throw new Error('invalid_route');
  const id = randomUUID();
  await tx.query(`INSERT INTO taxi_rides(id, account_id, origin, destination, route_m, fare) VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, player.id, player.position, destination, quote.routeM, quote.fare]);
  return { rideId: id, ...quote };
}

/**
 * The fare and the refund (from taxiSettlement.settleTaxi). Internal only: the ride id, the measured road length and
 * the event come from the server's own route and driver, never from a request body.
 */
async function settle(tx, player, rideId, event, routeM) {
  const { rows: [settled] } = await tx.query('SELECT * FROM taxi_settlements WHERE ride_id = $1 AND account_id = $2 FOR UPDATE', [rideId, player.id]);
  if (event === 'board') {
    // Crusher's release gate at the ledger boundary, unchanged: charging only in a disposable test schema.
    const { rows: [gate] } = await tx.query(`SELECT current_database() = 'naija_disposable'
      AND current_schema() ~ '^test_[0-9a-f]{32}$' AS isolated`);
    if (!gate.isolated) throw new Error('charging_disabled');
    if (!Number.isFinite(routeM) || routeM <= 0) throw new Error('invalid_route');
    if (settled) {
      if (settled.route_m !== routeM) throw new Error('ride_conflict');
      return settled.status;
    }
    if (player.occupied) throw new Error('vehicle_occupied');
    const { fare } = taxiQuote(routeM);
    if (!Number.isSafeInteger(fare) || fare <= 0) throw new Error('invalid_fare');
    const debit = await postWallet(tx, player.id, { id: 'tx_taxi_' + rideId, amount: -fare, description: 'Taxi fare', metadata: { rideId } });
    await tx.query(`INSERT INTO taxi_settlements(ride_id, account_id, route_m, fare, status, debit_id) VALUES ($1, $2, $3, $4, 'paid', $5)`,
      [rideId, player.id, routeM, fare, debit.transactionId]);
    return 'paid';
  }
  if (!settled) throw new Error('unknown_ride');
  if (event !== 'failed' && event !== 'arrived') throw new Error('invalid_ride_event');
  const status = event === 'failed' ? 'refunded' : 'completed';
  if (settled.status === status) return status;
  if (settled.status !== 'paid') throw new Error('ride_closed');
  const refund = event === 'failed'
    ? (await postWallet(tx, player.id, { id: 'tx_taxi_refund_' + rideId, amount: Number(settled.fare), description: 'Taxi refund', metadata: { rideId } })).transactionId
    : null;
  await tx.query(`UPDATE taxi_settlements SET status = $3, refund_id = $4, closed_at = clock_timestamp() WHERE ride_id = $1 AND account_id = $2`,
    [rideId, player.id, status, refund]);
  return status;
}

/**
 * Driver events (from taxiRide.advanceRide). Internal only: never built from a browser payload. Door and exit are
 * collision-checked poses from the simulation. Runs in the caller's transaction, after lockPlayer.
 */
export async function advanceRide(tx, player, id, driverId, event) {
  const { rows: [ride] } = await tx.query(`SELECT *, clock_timestamp() - created_at > ${LEASE} AS stale,
    updated_at < clock_timestamp() - ${LEASE} AS expired FROM taxi_rides WHERE id = $1 AND account_id = $2 FOR UPDATE`, [id, player.id]);
  if (!ride || !driverId || (ride.driver_id && ride.driver_id !== driverId)) throw new Error('unknown_ride');
  let phase = ride.phase;
  let door = ride.door;
  const { rows: [motion] } = await tx.query('SELECT leg, passenger_id, progress FROM taxi_motion WHERE ride_id = $1 FOR UPDATE', [id]);
  if (motion && event.type === 'pickup' && (motion.leg !== 'pickup' || !motion.progress.arrived)) throw new Error('invalid_pickup');
  if (motion && event.type === 'board' && (motion.leg !== 'trip' || motion.passenger_id !== player.id)) throw new Error('invalid_boarding');
  if (motion && event.type === 'arrived' && (motion.leg !== 'arrived' || !motion.progress.arrived || motion.passenger_id !== player.id)) {
    throw new Error('invalid_arrival');
  }
  if (ride.expired && ACTIVE.includes(phase) && event.type !== 'failed') throw new Error('driver_expired');
  switch (event.type) {
    case 'dispatch':
      if (phase === 'dispatched') return phase;
      if (phase !== 'quoted' || ride.stale || player.occupied || !near(player.position, ride.origin, 3)) throw new Error('stale_quote');
      phase = 'dispatched';
      break;
    case 'pickup':
      if (phase === 'waiting') return phase;
      if (phase !== 'dispatched' || !event.stopped || !event.clear || !near(event.door, ride.origin, 40)) throw new Error('invalid_pickup');
      door = event.door;
      phase = 'waiting';
      break;
    case 'board':
      if (phase === 'paid') return phase;
      if (phase !== 'waiting' || player.occupied || !event.clear || !event.stopped || !event.passengerSeated
          || !near(player.position, door, 3) || !near(event.door, door, 0.1) || taxiQuote(ride.route_m).fare !== Number(ride.fare)) {
        throw new Error('invalid_boarding');
      }
      phase = await settle(tx, player, id, 'board', ride.route_m);
      break;
    case 'arrived': {
      if (phase === 'completed') return phase;
      if (phase !== 'paid' || !event.routeComplete || !event.stopped || !event.clear
          || !Number.isFinite(event.exit?.yaw) || event.exit.area !== ride.destination.area) throw new Error('invalid_arrival');
      const { area, x, z, yaw } = event.exit;
      if (![x, z].every(Number.isFinite)) throw new Error('invalid_arrival');
      const [ax, az] = toAbuja(area, x, z);
      if (!near({ area, x: ax, z: az }, ride.destination, 40)) throw new Error('invalid_arrival');
      phase = await settle(tx, player, id, 'arrived');
      // the passenger steps out onto the pavement at the collision-checked exit
      await tx.query(`UPDATE player_worlds SET district = $2, x = $3, z = $4, yaw = $5, moved_at = clock_timestamp(),
        revision = revision + 1, transition = NULL WHERE account_id = $1`, [player.id, area, x, z, yaw]);
      player.position = { x, z, area };
      break;
    }
    case 'failed':
      if (['cancelled', 'refunded'].includes(phase)) return phase;
      if (phase === 'completed') throw new Error('ride_closed');
      phase = phase === 'paid' ? await settle(tx, player, id, 'failed') : 'cancelled';
      break;
    default: throw new Error('invalid_ride_event');
  }
  if (phase === 'paid' && ride.phase !== 'paid') {
    await tx.query('UPDATE player_worlds SET revision = revision + 1, transition = NULL WHERE account_id = $1', [player.id]);
  }
  await tx.query(`UPDATE taxi_rides SET phase = $2, driver_id = $3, door = $4, settlement_id = $5, updated_at = clock_timestamp() WHERE id = $1`,
    [id, phase, driverId, door, ['paid', 'completed', 'refunded'].includes(phase) ? id : null]);
  if (motion && ['cancelled', 'refunded', 'completed'].includes(phase)) {
    await tx.query("UPDATE taxi_motion SET leg = 'closed', passenger_id = NULL, revision = revision + 1 WHERE ride_id = $1", [id]);
  }
  return phase;
}

/** Server-side TrafficCore actors in the shared Abuja frame (from taxiWorker.observe). No browser payloads. */
function observe(liveWorld, owner) {
  if (!liveWorld) return undefined;
  return trafficSensor(liveWorld(owner).map((c) => {
    const { x, z } = trafficPose(c);
    const { length, width } = c.spec;
    if (![x, z, length, width, c.v].every(Number.isFinite) || length <= 0 || width <= 0) throw new Error('invalid_traffic_pose');
    const stop = c.reason === 'signal' ? 'signal' : c.reason === 'yield' ? 'junction'
      : c.v < 0.1 && ['bus_stop', 'pickup'].includes(c.serviceStop) ? c.serviceStop : undefined;
    return { x, z, frame: 'abuja', kind: c.id, length, width, speed: c.v, stop };
  }));
}

/** The ride and its car, locked, with the player, in the caller's transaction (after lockPlayer). */
async function lockRide(tx, id, owner) {
  const { rows: [ride] } = await tx.query('SELECT * FROM taxi_rides WHERE id = $1 AND account_id = $2 FOR UPDATE', [id, owner]);
  if (!ride) throw new Error('unknown_ride');
  const { rows: [motion] } = await tx.query('SELECT * FROM taxi_motion WHERE ride_id = $1 FOR UPDATE', [id]);
  const player = await rider(tx, owner);
  return { ride, motion, player, emit: (event) => advanceRide(tx, player, id, ride.driver_id, event), parked: trafficSensor(player.streetCars) };
}

/** A lifecycle change on its own transaction (the worker's path). Takes the player lock first. */
function transition(db, id, owner, operation) {
  return db.transaction(async (tx) => {
    await lockPlayer(tx, owner);
    return operation(tx, await lockRide(tx, id, owner));
  });
}

/**
 * The player asked for the car (consent; from taxiWorker.assignTaxi). Plans the W201's approach and trip from real
 * road vertices, checks the spawn is clear and dispatches it. In the caller's transaction, after lockPlayer.
 */
export async function assignTaxi(tx, id, owner, liveWorld, prepared) {
  const { ride, motion, emit, parked } = await lockRide(tx, id, owner);
  if (motion) return ride.phase;
  if (ride.phase !== 'quoted') throw new Error('ride_closed');
  // a plan made before the transaction is used only if it was made for this ride's (immutable) origin and destination
  const same = prepared && JSON.stringify([prepared.origin, prepared.destination]) === JSON.stringify([ride.origin, ride.destination]);
  if (same && prepared.error) throw new Error(prepared.error);
  const plan = same ? prepared.plan : planTaxi(ride.origin, ride.destination);
  const live = observe(liveWorld, owner);
  if (!spawnClear(plan.car, (x, z) => parked(x, z) || live?.(x, z))) throw new Error('blocked_spawn');
  ride.driver_id = randomUUID(); // emit reads it when called
  await emit({ type: 'dispatch' });
  await tx.query(`INSERT INTO taxi_motion(ride_id, account_id, driver_id, vehicle_id, approach, trip, car) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, owner, ride.driver_id, randomUUID(), JSON.stringify(plan.approach), JSON.stringify(plan.trip), plan.car]);
  return 'dispatched';
}

/** The route plan for a quoted ride, made outside any transaction (planning takes seconds on the full map). */
export function preparePlan(ride) {
  try {
    return { origin: ride.origin, destination: ride.destination, plan: planTaxi(ride.origin, ride.destination) };
  } catch (error) {
    if (!isRideError(error)) throw error; // a defect, not a refusal: never hidden as "no route"
    return { origin: ride.origin, destination: ride.destination, error: error.message };
  }
}

/**
 * The player gets in (from taxiWorker.boardTaxi). The car must be stopped at the pickup with the rear-right door
 * clear, and the player within 3 m of that door. The seat is reserved and the fare taken together: if either fails,
 * both roll back. The trip leg (the car moving off) starts only here.
 */
export async function boardTaxi(tx, id, owner, liveWorld) {
  const { ride, motion: m, emit, parked } = await lockRide(tx, id, owner);
  if (m?.leg === 'trip' && m.passenger_id === owner) return 'paid';
  if (m?.leg !== 'waiting' || ride.phase !== 'waiting') throw new Error('invalid_boarding');
  const live = observe(liveWorld, owner);
  const ambient = trafficWorld(m, false);
  const door = accessPose(m.car, false, (x, z) => parked(x, z) || live?.(x, z) || ambient.sensor(x, z));
  const quote = quoteTaxi({ positionDistrict: ride.origin.area, position: ride.origin }, ride.destination);
  if (!quote || quote.fare !== Number(ride.fare) || quote.routeM !== ride.route_m) throw new Error('stale_quote');
  const seat = await tx.query(`UPDATE taxi_motion SET leg = 'trip', passenger_id = account_id,
      progress = jsonb_strip_nulls(jsonb_build_object('s', 0, 'ambient', progress->'ambient')), tick_at = clock_timestamp(), revision = revision + 1
    WHERE ride_id = $1 AND leg = 'waiting' AND passenger_id IS NULL AND account_id = $2 AND driver_id = $3 RETURNING passenger_id`,
  [id, owner, ride.driver_id]);
  await emit({ type: 'board', door, stopped: Math.abs(m.car.speed) < 0.05, clear: true, passengerSeated: seat.rows[0]?.passenger_id === owner });
  return 'paid';
}

/** The player called it off before getting in. A paid ride is not cancelled: it finishes, or the server refunds it. */
export async function cancelTaxi(tx, id, owner) {
  const { ride, emit } = await lockRide(tx, id, owner);
  if (['cancelled', 'refunded', 'completed'].includes(ride.phase)) throw new Error('ride_closed');
  if (ride.phase === 'paid') return null;
  if (ride.phase === 'quoted') {
    await tx.query("UPDATE taxi_rides SET phase = 'cancelled', updated_at = clock_timestamp() WHERE id = $1", [id]);
    return 'cancelled';
  }
  return emit({ type: 'failed' });
}

/** On reconnect: a ride whose driver lease ran out (no worker for 2 minutes) is closed, and refunded if paid. */
export async function recoverRide(tx, owner) {
  const { rows: [ride] } = await tx.query(`SELECT id, driver_id, updated_at < clock_timestamp() - ${LEASE} AS expired
    FROM taxi_rides WHERE account_id = $1 AND phase IN ('dispatched','waiting','paid') FOR UPDATE`, [owner]);
  if (!ride) return null;
  if (!ride.expired) return 'active';
  return advanceRide(tx, await rider(tx, owner), ride.id, ride.driver_id, { type: 'failed' });
}

async function finalize(db, row, live) {
  return transition(db, row.ride_id, row.account_id, async (tx, { ride, motion: m, emit, parked }) => {
    const ambient = trafficWorld(m, false);
    const occupied = (x, z) => parked(x, z) || live?.(x, z) || ambient.sensor(x, z);
    if (m.leg === 'pickup') {
      const door = accessPose(m.car, false, occupied);
      await emit({ type: 'pickup', door, stopped: true, clear: true });
      await tx.query("UPDATE taxi_motion SET leg = 'waiting', revision = revision + 1 WHERE ride_id = $1", [ride.id]);
      return 'waiting';
    }
    if (m.leg === 'arrived') {
      const exit = accessPose(m.car, true, occupied);
      return emit({ type: 'arrived', routeComplete: true, stopped: true, clear: true, exit });
    }
    return ride.phase;
  });
}

// SQL time, not frame rate or client timestamps. Compare-and-swap under a ride lock prevents double integration
// when two workers see the same tick. (From taxiWorker, unchanged apart from the database handle.)
const snapshot = `SELECT m.*, r.phase,
    (SELECT json_agg(json_build_object('id',v.vehicle_id,'driving',v.seat='driver','yaw',v.yaw,'district',v.district,'x',v.x,'z',v.z,'kind','street_car'))
      FROM street_vehicles v WHERE v.account_id = m.account_id) AS vehicles,
    extract(epoch FROM statement_timestamp())::double precision AS observed_at,
    floor(extract(epoch FROM clock_timestamp() - m.tick_at) * 60) AS ticks,
    r.updated_at < clock_timestamp() - ${LEASE} AS expired
    FROM taxi_motion m JOIN taxi_rides r ON r.id = m.ride_id`;

export async function tickTaxi(db, id, occupied) {
  const { rows: [m] } = await db.query(snapshot + ' WHERE m.ride_id = $1', [id]);
  if (!m) throw new Error('unknown_ride');
  return integrate(db, m, occupied);
}

async function integrate(db, m, occupied) {
  const id = m.ride_id;
  if (m.leg === 'closed') return m.phase;
  if (m.expired) {
    return transition(db, id, m.account_id, async (tx, { ride, motion: current, emit }) => {
      const still = await tx.query(`SELECT 1 FROM taxi_rides WHERE id = $1 AND updated_at < clock_timestamp() - ${LEASE}`, [id]);
      return still.rowCount && current.leg !== 'closed' ? emit({ type: 'failed' }) : ride.phase;
    });
  }
  if (['pickup', 'arrived'].includes(m.leg)) return finalize(db, m, occupied);
  if (!['approach', 'trip', 'blocked'].includes(m.leg) || m.ticks < 60) return m.leg;
  const recovering = m.leg === 'blocked';
  const currentLeg = recovering ? (m.passenger_id ? 'trip' : 'approach') : m.leg;
  if (currentLeg === 'trip' ? m.phase !== 'paid' || m.passenger_id !== m.account_id : m.phase !== 'dispatched') throw new Error('occupancy_mismatch');
  // Compare validated world poses, never client speed or client time.
  const previous = m.progress.traffic;
  const elapsed = m.observed_at - previous?.at;
  const vehicles = m.vehicles ?? [];
  for (const v of vehicles) {
    const last = previous?.cars.find((c) => c.id === v.id && c.district === v.district);
    if (v.driving && last && elapsed > 0 && elapsed <= 3) v.speed = Math.hypot(v.x - last.x, v.z - last.z) / elapsed;
  }
  const parked = trafficSensor(vehicles);
  // A host-provided world already owns ambient spawning; checkpointed actors still finish their lanes.
  const world = trafficWorld(m, !occupied);
  const sensor = (x, z) => parked(x, z) || occupied?.(x, z) || world.sensor(x, z);
  const recovery = m.progress.recovery ?? { attempts: 0, replans: 0, stalls: 0, detours: 0 };
  const stalled = m.progress.stalledTicks ?? 0;
  let replacement = null;
  if (recovering) {
    if (m.ticks < 60 * (recovery.cooldown ?? 2)) return 'blocked';
    if (recovery.attempts >= 3) {
      return transition(db, id, m.account_id, async (tx, { ride, motion: current, emit }) => {
        if (current.revision !== m.revision || current.leg !== 'blocked') return ride.phase;
        return emit({ type: 'failed' });
      });
    }
    recovery.attempts++;
    if (recovery.attempts === 2 && m.progress.obstruction) {
      recovery.replans++;
      replacement = alternative(m.car, m[currentLeg], (x, z) => {
        const hit = sensor(x, z);
        return hit && !hit.stop && !(hit.speed > 0.5);
      });
      if (replacement) recovery.detours++;
    }
    m.progress = { s: replacement ? 0 : m.progress.s };
  }
  const ticks = recovering ? 60 : Math.min(Number(m.ticks), 120);
  const progress = simulate(replacement ?? m[currentLeg], m.car, m.progress, ticks, sensor, m.tick_at.getTime() / 1000, world.step);
  progress.ambient = world.checkpoint();
  // A queue advertising movement or an endless yield must not keep the lease alive indefinitely.
  const station = m.progress.watchStation ?? m.progress.s;
  progress.watchStation = progress.s - station >= 1 ? progress.s : station;
  progress.stalledTicks = progress.s - station >= 1 ? 0 : stalled + ticks;
  if (!progress.arrived && !progress.blocked && progress.stalledTicks >= 3600) {
    progress.blocked = { reason: 'queue_timeout', cause: progress.hold ?? 'no_progress', seconds: progress.stalledTicks / 60,
      station: progress.s, x: m.car.x, z: m.car.z, speed: m.car.speed };
    progress.stalledTicks = 0;
  }
  if (vehicles.length) progress.traffic = { at: m.observed_at, cars: vehicles.map(({ id: v, district, x, z }) => ({ id: v, district, x, z })) };
  if (progress.blocked) {
    recovery.stalls++;
    recovery.last = { ...progress.blocked, obstruction: progress.obstruction };
    recovery.cooldown = 2 ** (recovery.attempts + 1);
  }
  if (recovery.stalls) progress.recovery = recovery;
  const leg = progress.blocked ? 'blocked' : progress.arrived ? (currentLeg === 'trip' ? 'arrived' : 'pickup') : currentLeg;
  if (progress.arrived) m.car.speed = 0;
  const result = await db.query(`WITH locked AS MATERIALIZED (
      SELECT id FROM taxi_rides WHERE id = $1 AND phase = $2 AND driver_id = $3
        AND updated_at >= clock_timestamp() - ${LEASE} FOR UPDATE
    ), moved AS (
      UPDATE taxi_motion SET car = $4, progress = $5, leg = $6, revision = revision + 1,
        ${replacement ? (currentLeg === 'trip' ? 'trip = $9,' : 'approach = $9,') : ''}
        tick_at = CASE WHEN leg = 'blocked' OR $6 = 'blocked' THEN clock_timestamp()
          ELSE tick_at + ($7::double precision / 60) * interval '1 second' END
      WHERE ride_id IN (SELECT id FROM locked) AND revision = $8 RETURNING ride_id
    ), renewed AS (
      UPDATE taxi_rides SET updated_at = clock_timestamp() WHERE id IN (SELECT ride_id FROM moved)
        AND updated_at < clock_timestamp() - interval '30 seconds'
    ) SELECT ride_id FROM moved`, [id, m.phase, m.driver_id, m.car, progress, leg, ticks, m.revision,
    ...(replacement ? [JSON.stringify(replacement)] : [])]);
  if (!result.rowCount) return 'superseded';
  return progress.arrived ? finalize(db, m, occupied) : leg;
}

/**
 * One worker pass: every ride that is due, 32 at most, four writes in flight. In-process TrafficCore only: never an
 * HTTP obstacle list. (From taxiWorker.runBatch.)
 */
export async function runBatch(db, liveWorld) {
  const { rows } = await db.query(snapshot + `
    WHERE (m.leg IN ('approach','trip','pickup','arrived') AND m.tick_at <= now() - interval '1 second')
       OR (m.leg = 'blocked' AND m.tick_at <= now() - coalesce((m.progress#>>'{recovery,cooldown}')::int, 2) * interval '1 second')
       OR (m.leg IN ('blocked','waiting') AND r.updated_at < now() - ${LEASE})
    ORDER BY m.tick_at LIMIT 32`);
  for (let i = 0; i < rows.length; i += 4) {
    await Promise.all(rows.slice(i, i + 4).map(async (row) => {
      try {
        await integrate(db, row, observe(liveWorld, row.account_id));
      } catch (error) {
        console.error('Taxi tick failed', row.ride_id, error.code ?? error.message);
      }
    }));
  }
  return rows.length;
}

/** What the client draws and resumes from (interface I-10): the ride, its W201 and its visible driver. */
export async function rideView(tx, owner) {
  const { rows: [ride] } = await tx.query(`SELECT r.*, m.vehicle_id, m.model, m.car, m.leg, m.progress, m.passenger_id, m.revision AS motion_revision,
      jsonb_array_length(m.approach) AS approach_points, jsonb_array_length(m.trip) AS trip_points
    FROM taxi_rides r LEFT JOIN taxi_motion m ON m.ride_id = r.id
    WHERE r.account_id = $1 ORDER BY r.created_at DESC LIMIT 1`, [owner]);
  if (!ride) return null;
  return {
    rideId: ride.id,
    phase: ride.phase,
    fare: Number(ride.fare),
    routeM: ride.route_m,
    origin: ride.origin,
    destination: ride.destination,
    door: ride.door,
    car: ride.vehicle_id ? {
      vehicleId: ride.vehicle_id,
      model: ride.model,
      // the driver is part of the ride: an NPC in the left-hand driver's seat whenever the car exists
      driver: { id: ride.driver_id, seat: 'driver', visible: true },
      frame: 'abuja',
      x: ride.car.x, z: ride.car.z, yaw: ride.car.yaw, speed: ride.car.speed,
      leg: ride.leg,
      progressM: ride.progress?.s ?? 0,
      blocked: ride.progress?.blocked ?? null,
      passengerSeated: ride.passenger_id === owner,
      revision: Number(ride.motion_revision),
    } : null,
  };
}
