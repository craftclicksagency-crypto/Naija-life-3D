import { randomUUID } from 'node:crypto';
import { settleTaxi } from './taxiSettlement.mjs';
import { taxiQuote } from '../../../packages/shared/src/transport.ts';

export async function recordQuote(client, account, destination, quote) {
  const id = randomUUID();
  await client.query(`INSERT INTO taxi_rides(id,account_id,origin,destination,route_m,fare)
    VALUES ($1,$2,$3,$4,$5,$6)`,[id,account.id,{...account.position,area:account.positionDistrict},
    destination,quote.routeM,quote.fare]);
  return id;
}

// Only rider-visible fields. Never expose private routes, actors, leases,
// passenger/driver identifiers or internal recovery state.
const rideFields = `r.id,r.phase,r.destination,r.fare,
      CASE WHEN m.ride_id IS NOT NULL THEN jsonb_build_object(
        'vehicleId',m.vehicle_id,'model',m.model,'revision',m.revision::text,
        'frame','abuja','leg',m.leg,'x',m.car->'x','z',m.car->'z',
        'yaw',m.car->'yaw','speed',m.car->'speed') END AS motion`;

export async function activeRide(client, accountId) {
  const {rows:[ride]} = await client.query(`SELECT ${rideFields}
    FROM taxi_rides r LEFT JOIN taxi_motion m ON m.ride_id=r.id AND m.account_id=r.account_id
    WHERE r.account_id=$1 AND r.phase IN ('dispatched','waiting','paid')`,[accountId]);
  return ride ? {...ride,fare:Number(ride.fare)} : null;
}

// Frequent mobile reads must not lock game_state or materialise every player's
// inventory. A single statement gives one consistent session, balance and pose.
export async function activeSessionRide(pool, sessionHash, ttlMs) {
  const {rows:[row]} = await pool.query(`SELECT a.wallet, ${rideFields}
    FROM sessions s JOIN accounts a ON a.id=s.account_id AND a.deleted_at IS NULL
    LEFT JOIN taxi_rides r ON r.account_id=a.id AND r.phase IN ('dispatched','waiting','paid')
    LEFT JOIN taxi_motion m ON m.ride_id=r.id AND m.account_id=a.id
    WHERE s.token_hash=$1 AND s.expires_at>statement_timestamp()
      AND s.created_at<=statement_timestamp()
      AND s.created_at>statement_timestamp()-$2 * interval '1 millisecond'`,[sessionHash,ttlMs]);
  if (!row) return null;
  const {wallet,...ride} = row;
  return {balance:Number(wallet),ride:ride.id ? {...ride,fare:Number(ride.fare)} : null};
}

// Caller is already inside the authenticated transaction. A repeated cancel
// cannot refund a paid ride or cancel a newer request for the same owner.
export async function cancelUnpaidRide(tx, account, id) {
  const {rows:[ride]} = await tx.query(
    'SELECT phase,driver_id FROM taxi_rides WHERE id=$1 AND account_id=$2 FOR UPDATE',
    [id,account.id]);
  if (!ride) return 'unknown_ride';
  if (ride.phase === 'cancelled') return 'cancelled';
  if (!['dispatched','waiting'].includes(ride.phase)) return 'ride_closed';
  return advanceRide(tx,account,id,ride.driver_id,{type:'failed'});
}

// Only the trusted driver may renew its lease. A client disconnect alone never
// authorizes a refund. Resume and driver events serialize on the same ride row.
export async function recoverRide(client,account) {
  const {rows:[ride]} = await client.query(`SELECT id,driver_id,
    updated_at < clock_timestamp() - interval '2 minutes' AS expired
    FROM taxi_rides WHERE account_id=$1 AND phase IN ('dispatched','waiting','paid')
    FOR UPDATE`,[account.id]);
  if (!ride) return null;
  if (!ride.expired) return 'active';
  return advanceRide(client,account,ride.id,ride.driver_id,{type:'failed'});
}

function near(p,q,radius) {
  return p?.area === q?.area && Number.isFinite(p?.x) && Number.isFinite(p?.z)
    && Math.hypot(p.x-q.x,p.z-q.z) <= radius;
}

// Internal driver events only. Never deserialize a browser payload into this function.
// Door and exit are collision-checked district-local poses from the simulation.
// Every call runs under the same database.transaction as the wallet and checkpoint.
export async function advanceRide(client, account, id, driverId, event) {
  const {rows:[ride]} = await client.query(`SELECT *,clock_timestamp() - created_at > interval '2 minutes' AS stale,
    updated_at < clock_timestamp() - interval '2 minutes' AS expired
    FROM taxi_rides WHERE id=$1 AND account_id=$2 FOR UPDATE`,[id,account.id]);
  if (!ride || !driverId || (ride.driver_id && ride.driver_id !== driverId)) throw new Error('unknown_ride');
  const player = {...account.position,area:account.positionDistrict};
  const occupied = account.streetSeat || account.vehicleOccupancy;
  let phase = ride.phase;
  let door = ride.door;
  const {rows:[motion]} = await client.query('SELECT leg,passenger_id,progress FROM taxi_motion WHERE ride_id=$1 FOR UPDATE',[id]);
  if (motion && event.type === 'pickup' && (motion.leg !== 'pickup' || !motion.progress.arrived))
    throw new Error('invalid_pickup');
  if (motion && event.type === 'board' && (motion.leg !== 'trip' || motion.passenger_id !== account.id))
    throw new Error('invalid_boarding');
  if (motion && event.type === 'arrived' &&
      (motion.leg !== 'arrived' || !motion.progress.arrived || motion.passenger_id !== account.id))
    throw new Error('invalid_arrival');
  if (ride.expired && ['dispatched','waiting','paid'].includes(phase) && event.type !== 'failed')
    throw new Error('driver_expired');
  switch (event.type) {
    case 'heartbeat':
      if (!['dispatched','waiting','paid'].includes(phase)) throw new Error('inactive_driver');
      await client.query('UPDATE taxi_rides SET updated_at=clock_timestamp() WHERE id=$1',[id]);
      return phase;
    case 'dispatch':
      if (phase === 'dispatched') return phase;
      if (phase !== 'quoted' || ride.stale || occupied || !near(player,ride.origin,3))
        throw new Error('stale_quote');
      phase = 'dispatched';
      break;
    case 'pickup':
      if (phase === 'waiting') return phase;
      if (phase !== 'dispatched' || !event.stopped || !event.clear || !near(event.door,ride.origin,40))
        throw new Error('invalid_pickup');
      door = event.door;
      phase = 'waiting';
      break;
    case 'board':
      if (phase === 'paid') return phase;
      if (phase !== 'waiting' || occupied || !event.clear || !event.stopped || !event.passengerSeated ||
          !near(player,door,3) || !near(event.door,door,0.1) ||
          taxiQuote(ride.route_m).fare !== Number(ride.fare)) throw new Error('invalid_boarding');
      phase = await settleTaxi(client,account,id,'board',ride.route_m);
      break;
    case 'arrived': {
      if (phase === 'completed') return phase;
      if (phase !== 'paid' || !event.routeComplete || !event.stopped || !event.clear ||
          !Number.isFinite(event.exit?.yaw) || event.exit.area !== ride.destination.area)
        throw new Error('invalid_arrival');
      const {toAbuja} = await import('../../client/src/world/link/abujaNetwork.ts');
      const {area,x,z,yaw} = event.exit;
      if (![x,z].every(Number.isFinite)) throw new Error('invalid_arrival');
      const [ax,az] = toAbuja(area,x,z);
      if (!near({area,x:ax,z:az},ride.destination,40)) throw new Error('invalid_arrival');
      phase = await settleTaxi(client,account,id,'arrived');
      account.position = {x,z};
      account.positionDistrict = area;
      account.yaw = yaw;
      account.movement = {x,z,districtId:area,timestamp:Date.now()};
      break;
    }
    case 'failed':
      if (['cancelled','refunded'].includes(phase)) return phase;
      if (phase === 'completed') throw new Error('ride_closed');
      phase = phase === 'paid' ? await settleTaxi(client,account,id,'failed') : 'cancelled';
      break;
    default: throw new Error('invalid_ride_event');
  }
  if (phase === 'paid' || ride.phase === 'paid') {
    delete account.transition;
    account.revision++;
    account.savedAt = Date.now();
  }
  await client.query(`UPDATE taxi_rides SET phase=$2,driver_id=$3,door=$4,
    settlement_id=$5,updated_at=clock_timestamp() WHERE id=$1`,
    [id,phase,driverId,door,['paid','completed','refunded'].includes(phase) ? id : null]);
  if (motion && ['cancelled','refunded','completed'].includes(phase))
    await client.query("UPDATE taxi_motion SET leg='closed',passenger_id=NULL,revision=revision+1 WHERE ride_id=$1",[id]);
  return phase;
}
