import { onEstateLeg, trafficWorld } from './taxiTraffic.mjs';
import { estateBusSensor } from './taxiBus.mjs';
import { trafficPose } from '../../client/src/gameplay/trafficCore.ts';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { createDatabase } from './db.mjs';
import { advanceRide } from './taxiRide.mjs';
import { accessPose, planTaxi, simulate, alternative, trafficSensor, clearBusSpawn, spec } from './taxiMotion.mjs';
import { quoteTaxi } from './taxiRouting.mjs';

// Server-side TrafficCore actors in the shared Abuja frame. Sample once per
// operation, never per wheel or simulation substep. No browser payloads.
function observe(liveWorld,owner) {
  if (!liveWorld) return;
  return trafficSensor(liveWorld(owner).map(c=>{
    const {x,z}=trafficPose(c);
    const {length,width}=c.spec;
    if (![x,z,length,width,c.v].every(Number.isFinite) || length<=0 || width<=0)
      throw new Error('invalid_traffic_pose');
    const stop=c.reason==='signal'?'signal':c.reason==='yield'?'junction':
      c.v<0.1 && ['bus_stop','pickup'].includes(c.serviceStop)?c.serviceStop:undefined;
    return {x,z,frame:'abuja',kind:c.id,length,width,speed:c.v,stop};
  }));
}

// Only lifecycle changes take the existing account/ledger transaction.
function transition(db,id,owner,operation) {
  return db.transaction(async (state,tx)=>{
    const {rows:[ride]}=await tx.query(`SELECT *,extract(epoch FROM clock_timestamp())::double precision AS observed_at
      FROM taxi_rides WHERE id=$1 AND account_id=$2 FOR UPDATE`,[id,owner]);
    if (!ride) throw new Error('unknown_ride');
    const {rows:[motion]}=await tx.query('SELECT * FROM taxi_motion WHERE ride_id=$1 FOR UPDATE',[id]);
    const account=state.accounts[owner];
    if (!account || account.deletedAt) throw new Error('inactive_account');
    const emit=event=>advanceRide(tx,account,id,ride.driver_id,event);
    return {status:200,phase:await operation(tx,ride,motion,emit,trafficSensor(Object.values(account.streetCars)))};
  },{});
}

// Plan outside the snapshot lock, then recheck the session (HTTP caller),
// ownership, quote and current position under lock. The caller never supplies
// geometry, identity, vehicle choice or timing as part of a dispatch request.
export async function prepareDispatch(db,id,owner,liveWorld) {
  const {rows:[request]}=await db.pool.query('SELECT origin,destination,phase FROM taxi_rides WHERE id=$1 AND account_id=$2',[id,owner]);
  if (!request) throw new Error('unknown_ride');
  const plan=request.phase==='quoted' ? planTaxi(request.origin,request.destination) : null;
  return async (tx,account)=>{
    if (!account || account.deletedAt || account.id!==owner) throw new Error('inactive_account');
    const {rows:[ride]}=await tx.query(`SELECT *,extract(epoch FROM clock_timestamp())::double precision AS observed_at
      FROM taxi_rides WHERE id=$1 AND account_id=$2 AND origin=$3 AND destination=$4 FOR UPDATE`,
      [id,owner,request.origin,request.destination]);
    if (!ride) throw new Error('unknown_ride');
    if (['dispatched','waiting'].includes(ride.phase)) return ride.phase;
    if (ride.phase!=='quoted' || !plan) throw new Error('ride_closed');
    const other=await tx.query("SELECT 1 FROM taxi_rides WHERE account_id=$1 AND phase IN ('dispatched','waiting','paid')",[owner]);
    if (other.rowCount) throw new Error('ride_active');
    const occupied=trafficSensor(Object.values(account.streetCars));
    const live=observe(liveWorld,owner);
    const bus=!live && onEstateLeg(plan.approach,0,ride.origin.area)
      ? estateBusSensor(ride.observed_at,spec.width/2) : undefined;
    const start=clearBusSpawn(plan,(x,z)=>occupied(x,z) || live?.(x,z),bus);
    ride.driver_id=randomUUID();
    await advanceRide(tx,account,id,ride.driver_id,{type:'dispatch'});
    await tx.query(`INSERT INTO taxi_motion(ride_id,account_id,driver_id,vehicle_id,approach,trip,car)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,owner,ride.driver_id,randomUUID(),
      JSON.stringify(start.approach),JSON.stringify(start.trip),start.car]);
    return 'dispatched';
  };
}

export async function assignTaxi(db,id,owner,liveWorld) {
  const assign=await prepareDispatch(db,id,owner,liveWorld);
  return db.transaction(async (state,tx)=>({status:200,phase:await assign(tx,state.accounts[owner])}),{});
}

// No public boarding route. Settlement rehearsal is restricted to disposable
// test schemas until live passenger and collision verification is approved.
export function boardTaxi(db,id,owner,liveWorld) {
  return transition(db,id,owner,async (tx,ride,m,emit,occupied)=>{
    if (m?.leg==='trip' && m.passenger_id===owner) return 'paid';
    if (m?.leg!=='waiting' || ride.phase!=='waiting') throw new Error('invalid_boarding');
    const live=observe(liveWorld,owner);
    const ambient=trafficWorld(m,false,!live && ride.origin.area==='abuja-estate' ? ride.observed_at : undefined);
    const door=accessPose(m.car,false,(x,z)=>occupied(x,z) || live?.(x,z) || ambient.sensor(x,z));
    const quote=quoteTaxi({positionDistrict:ride.origin.area,position:ride.origin},ride.destination);
    if (!quote || quote.fare!==Number(ride.fare) || quote.routeM!==ride.route_m) throw new Error('stale_quote');
    // Reserve the rear-right seat before debiting; failed checks roll both back.
    const seat=await tx.query(`UPDATE taxi_motion SET leg='trip',passenger_id=account_id,progress=jsonb_strip_nulls(jsonb_build_object('s',0,'ambient',progress->'ambient')),
      tick_at=clock_timestamp(),revision=revision+1 WHERE ride_id=$1 AND leg='waiting'
      AND passenger_id IS NULL AND account_id=$2 AND driver_id=$3 RETURNING passenger_id`,[id,owner,ride.driver_id]);
    await emit({type:'board',door,stopped:Math.abs(m.car.speed)<0.05,clear:true,
      passengerSeated:seat.rows[0]?.passenger_id===owner});
    return 'paid';
  });
}

async function finalize(db,row,live) {
  return transition(db,row.ride_id,row.account_id,async(tx,ride,m,emit,parked)=>{
    const area=m.leg==='arrived' ? ride.destination.area : ride.origin.area;
    const ambient=trafficWorld(m,false,!live && area==='abuja-estate' ? ride.observed_at : undefined);
    const occupied=(x,z)=>parked(x,z) || live?.(x,z) || ambient.sensor(x,z);
    if (m.leg==='pickup') {
      const door=accessPose(m.car,false,occupied);
      await emit({type:'pickup',door,stopped:true,clear:true});
      await tx.query("UPDATE taxi_motion SET leg='waiting',revision=revision+1 WHERE ride_id=$1",[ride.id]);
      return 'waiting';
    }
    if (m.leg==='arrived') {
      const exit=accessPose(m.car,true,occupied);
      return emit({type:'arrived',routeComplete:true,stopped:true,clear:true,exit});
    }
    return ride.phase;
  });
}

// Consume whole one-second scheduling quanta at 60 Hz. Query latency must
// not change the length of a physics step or the point of the next restart.
// tick_at advances by only the time actually integrated, retaining fractional
// backlog. Compare-and-swap prevents two workers integrating the same tick.
const snapshot=`SELECT m.*,r.phase,r.origin,r.destination,
    (SELECT json_agg(json_build_object('id',v.vehicle_id,'driving',v.seat='driver','yaw',v.yaw,'district',v.district,'x',v.x,'z',v.z,'kind','street_car'))
      FROM street_vehicles v WHERE v.account_id=m.account_id) AS vehicles,
    extract(epoch FROM statement_timestamp())::double precision AS observed_at,
    floor(extract(epoch FROM statement_timestamp()-m.tick_at))*60 AS ticks,
    r.updated_at < clock_timestamp()-interval '2 minutes' AS expired
    FROM taxi_motion m JOIN taxi_rides r ON r.id=m.ride_id`;

export async function tickTaxi(db,id,occupied) {
  const {rows:[m]}=await db.pool.query(snapshot+' WHERE m.ride_id=$1',[id]);
  if (!m) throw new Error('unknown_ride');
  return integrate(db,m,occupied);
}

async function integrate(db,m,occupied) {
  const id=m.ride_id;
  if (m.leg==='closed') return m.phase;
  if (m.expired) return (await transition(db,id,m.account_id,async(tx,ride,current,emit)=>{
    const stillExpired=await tx.query("SELECT 1 FROM taxi_rides WHERE id=$1 AND updated_at<clock_timestamp()-interval '2 minutes'",[id]);
    return stillExpired.rowCount && current.leg!=='closed' ? emit({type:'failed'}) : ride.phase;
  })).phase;
  if (['pickup','arrived'].includes(m.leg)) return (await finalize(db,m,occupied)).phase;
  if (!['approach','trip','blocked'].includes(m.leg) || m.ticks<60) return m.leg;
  const recovering=m.leg==='blocked';
  const currentLeg=recovering ? (m.passenger_id?'trip':'approach') : m.leg;
  if (currentLeg==='trip' ? m.phase!=='paid' || m.passenger_id!==m.account_id : m.phase!=='dispatched')
    throw new Error('occupancy_mismatch');
  // Compare validated world poses, never client speed or client time. Carry
  // the sample with the revision so process changes need no shared cache.
  const previous=m.progress.traffic;
  const elapsed=m.observed_at-previous?.at;
  const vehicles=m.vehicles ?? [];
  for (const v of vehicles) {
    const last=previous?.cars.find(c=>c.id===v.id && c.district===v.district);
    if (v.driving && last && elapsed>0 && elapsed<=3)
      v.speed=Math.hypot(v.x-last.x,v.z-last.z)/elapsed;
  }
  const parked=trafficSensor(vehicles);
  // A host-provided world already owns ambient spawning. Don't add a second
  // fleet on top of it; any checkpointed actors must still finish their lanes.
  const target=currentLeg==='trip' ? m.destination : m.origin;
  // A delayed or replayed batch must not rewind signals or B1 while advancing
  // the car. Keep the last simulated instant in the same CAS as the motion.
  const clock=Math.max(m.tick_at.getTime()/1000,m.progress.simulatedUntil ?? 0);
  const scheduled=!occupied && onEstateLeg(m[currentLeg],m.progress.s,target.area);
  const world=trafficWorld(m,!occupied,scheduled ? clock : undefined);
  const sensor=(x,z)=>parked(x,z) || occupied?.(x,z) || world.sensor(x,z);
  const recovery=m.progress.recovery ?? {attempts:0,replans:0,stalls:0,detours:0};
  const stalled=m.progress.stalledTicks ?? 0;
  let replacement=null;
  if (recovering) {
    if (m.ticks<60*(recovery.cooldown ?? 2)) return 'blocked';
    if (recovery.attempts>=3) {
      return (await transition(db,id,m.account_id,async(tx,ride,current,emit)=>{
        if (current.revision!==m.revision || current.leg!=='blocked') return ride.phase;
        return emit({type:'failed'});
      })).phase;
    }
    recovery.attempts++;
    if (recovery.attempts===2 && m.progress.obstruction) {
      recovery.replans++;
      // Do not turn a snapshot of moving traffic into permanent road closures
      // for the entire route probe. Live collision checks still run every step.
      replacement=alternative(m.car,m[currentLeg],(x,z)=>{
        const hit=sensor(x,z);
        return hit && !hit.stop && !(hit.speed>0.5);
      });
      if (replacement) recovery.detours++;
    }
    m.progress={s:replacement?0:m.progress.s};
  }
  const ticks=recovering?60:Math.min(Number(m.ticks),120);
  const progress=simulate(replacement ?? m[currentLeg],m.car,m.progress,ticks,sensor,clock,world.step);
  progress.simulatedUntil=clock+ticks/60;
  progress.ambient=world.checkpoint();
  // A queue advertising movement or an endless yield must not keep the lease
  // alive indefinitely. Count simulated time with no meaningful route gain.
  const station=m.progress.watchStation ?? m.progress.s;
  progress.watchStation=progress.s-station>=1 ? progress.s : station;
  progress.stalledTicks=progress.s-station>=1 ? 0 : stalled+ticks;
  if (!progress.arrived && !progress.blocked && progress.stalledTicks>=3600) {
    progress.blocked={reason:'queue_timeout',cause:progress.hold ?? 'no_progress',
      seconds:progress.stalledTicks/60,station:progress.s,x:m.car.x,z:m.car.z,speed:m.car.speed};
    progress.stalledTicks=0;
  }
  if (vehicles.length) progress.traffic={at:m.observed_at,cars:vehicles.map(({id,district,x,z})=>({id,district,x,z}))};
  if (progress.blocked) {
    recovery.stalls++;
    recovery.last={...progress.blocked,obstruction:progress.obstruction};
    recovery.cooldown=2**(recovery.attempts+1);
  }
  if (recovery.stalls) progress.recovery=recovery;
  const leg=progress.blocked?'blocked':progress.arrived?(currentLeg==='trip'?'arrived':'pickup'):currentLeg;
  if (progress.arrived) m.car.speed=0;
  const result=await db.pool.query(`WITH locked AS MATERIALIZED (
      SELECT id FROM taxi_rides WHERE id=$1 AND phase=$2 AND driver_id=$3
        AND updated_at>=clock_timestamp()-interval '2 minutes' FOR UPDATE
    ), moved AS (
      UPDATE taxi_motion SET car=$4,progress=$5,leg=$6,revision=revision+1,
        ${replacement ? (currentLeg==='trip'?'trip=$9,':'approach=$9,') : ''}
        tick_at=CASE WHEN leg='blocked' OR $6='blocked' THEN clock_timestamp()
          ELSE tick_at+($7::double precision/60)*interval '1 second' END
      WHERE ride_id IN (SELECT id FROM locked) AND revision=$8 RETURNING ride_id
    ), renewed AS (
      UPDATE taxi_rides SET updated_at=clock_timestamp() WHERE id IN (SELECT ride_id FROM moved)
        AND updated_at<clock_timestamp()-interval '30 seconds'
    ) SELECT ride_id FROM moved`,[id,m.phase,m.driver_id,m.car,progress,leg,ticks,m.revision,
      ...(replacement?[JSON.stringify(replacement)]:[])]);
  if (!result.rowCount) return 'superseded';
  return progress.arrived ? (await finalize(db,m,occupied)).phase : leg;
}

// In-process TrafficCore only: never accept an HTTP obstacle list. A provider
// must read the requested private world in the shared Abuja frame.
export async function runBatch(db,liveWorld) {
  const {rows}=await db.pool.query(snapshot+`
    WHERE (m.leg IN ('approach','trip','pickup','arrived') AND m.tick_at<=now()-interval '1 second')
       OR (m.leg='blocked' AND m.tick_at<=now()-coalesce((m.progress#>>'{recovery,cooldown}')::int,2)*interval '1 second')
       OR (m.leg IN ('blocked','waiting') AND r.updated_at<now()-interval '2 minutes')
    ORDER BY m.tick_at LIMIT 32`);
  // Bound outstanding writes; no connection is held during physics.
  for (let i=0;i<rows.length;i+=4) {
    await Promise.all(rows.slice(i,i+4).map(async row=>{
      try {
        await integrate(db,row,observe(liveWorld,row.account_id));
      }
      catch (error) { console.error('Taxi tick failed',row.ride_id,error.code ?? error.message); }
    }));
  }
  return rows.length;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const db=createDatabase();
  if (!db) throw new Error('PostgreSQL required');
  let stop=false;
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{stop=true;});
  try {
    await db.assertReady();
    while (!stop) {
      const count=await runBatch(db);
      await sleep(count ? 250 : 1000);
    }
  } finally { await db.close(); }
}
