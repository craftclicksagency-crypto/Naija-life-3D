import { makeTrafficCar } from '../../client/src/gameplay/trafficCore.ts';
import { streetPoint } from '../../client/src/world/streetlife/layout.ts';
import { estateToAbuja } from '../../client/src/world/link/abujaLink.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabase } from './db.mjs';
import { assignTaxi,boardTaxi,tickTaxi,runBatch } from './taxiWorker.mjs';
import { recordQuote } from './taxiRide.mjs';
import { quoteTaxi } from './taxiRouting.mjs';
import { planTaxi } from './taxiMotion.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

test('bounded queue recovery: concurrent private worlds, restart, detour, terminal refund',async t=>{
  const url=new URL(process.env.NAIJA_TEST_DATABASE_URL);
  assert.equal(url.hostname,'127.0.0.1');
  assert.equal(url.pathname,'/naija_disposable');
  const schema='test_'+randomUUID().replaceAll('-','');
  url.search='';
  url.searchParams.set('options','-c search_path='+schema);
  const db=createDatabase(url.href);
  const query=(sql,args)=>db.pool.query(sql,args);
  await query('CREATE SCHEMA '+schema);
  t.after(async()=>{
    try { await query('DROP SCHEMA '+schema+' CASCADE'); }
    finally { await db.close(); }
  });
  await db.migrate();
  await db.initialize({accounts:{},jobs:{}});
  const owners=['detour','refund'];
  const dest={area:'wuse-2',x:-1729.54,z:-1295.53};
  const rides=[];
  await db.transaction(async state=>{
    for(const id of [...owners,'spawn']) state.accounts[id]={id,email:id+'@test.invalid',displayName:id,password:'disabled',
      wallet:5000,inventory:{},home:{storage:{}},wardrobe:{owned:[]},ownership:[],profile:{},
      position:{x:-1802.25,z:-1020.27},positionDistrict:'wuse-2',revision:0,
      transactions:[{id:randomUUID(),type:'credit',amount:5000,description:'fixture',timestamp:Date.now()}]};
    return {status:200};
  },{});
  await db.transaction(async(state,tx)=>{
    for(const owner of [...owners,'spawn']){
      const a=state.accounts[owner];
      rides.push(await recordQuote(tx,a,dest,quoteTaxi(a,dest)));
    }
    return {status:200};
  },{});
  const read=async id=>(await query('SELECT * FROM taxi_motion WHERE ride_id=$1',[id])).rows[0];
  const due=async(id,seconds=1)=>query("UPDATE taxi_motion SET tick_at=clock_timestamp()-$2*interval '1 second' WHERE ride_id=$1",[id,seconds]);
  // A parked private vehicle is read-only even when it obstructs the proposed spawn.
  const spawnRide=rides.pop();
  const {car}=planTaxi({area:'wuse-2',x:-1802.25,z:-1020.27},dest);
  const vehicle=await query(`INSERT INTO street_vehicles(account_id,vehicle_id,district,x,z,yaw)
    VALUES($1,'street-wuse-1','wuse-2',$2,$3,$4) RETURNING *`,['spawn',car.x,car.z,car.yaw]);
  await assert.rejects(assignTaxi(db,spawnRide,'spawn'),/blocked_spawn/);
  assert.deepEqual((await query('SELECT * FROM street_vehicles')).rows,vehicle.rows);
  assert.equal(await read(spawnRide),undefined);
  await Promise.all(rides.map((id,i)=>assignTaxi(db,id,owners[i])));
  for(let n=0;n<6;n++){
    await Promise.all(rides.map(id=>due(id)));
    await runBatch(db);
  }
  for(const [i,id] of rides.entries()){
    const m=await read(id);
    assert.equal(m.leg,'waiting');
    const {door}=(await query('SELECT door FROM taxi_rides WHERE id=$1',[id])).rows[0];
    await query('UPDATE player_worlds SET x=$1,z=$2 WHERE account_id=$3',[door.x,door.z,owners[i]]);
    const bus=makeTrafficCar('traffic_2',{length:11,width:2.5,wheelBase:5,maxSteer:0.55},m.trip,[],8);
    bus.s=0;
    await assert.rejects(boardTaxi(db,id,owners[i],()=>[bus]),/blocked_door/);
    assert.equal((await read(id)).passenger_id,null);
    await boardTaxi(db,id,owners[i]);
  }
  const jam=()=>({kind:'bus',speed:0});
  const [detour,refund]=rides;
  const motion=await read(detour);
  const leader=makeTrafficCar('traffic_1',{length:5,width:2,wheelBase:3,maxSteer:0.55},motion.trip,[],8);
  leader.reason='signal';
  await due(detour);
  await runBatch(db,owner=>owner==='detour'?[leader]:[]);
  assert.equal((await read(detour)).progress.hold,'signal');
  assert.equal((await read(refund)).progress.hold,undefined);
  leader.reason='free';
  for(const serviceStop of ['bus_stop','pickup']){
    await due(detour);
    await runBatch(db,owner=>owner==='detour'?[{...leader,serviceStop}]:[]);
    assert.equal((await read(detour)).progress.hold,serviceStop);
  }
  // Exercise the standalone scheduler's real database feed, without a sensor override.
  const ahead=motion.trip.find(([x,z])=>Math.hypot(x-motion.car.x,z-motion.car.z)>7);
  await query(`INSERT INTO street_vehicles(account_id,vehicle_id,district,x,z,yaw)
    VALUES('detour','street-wuse-2','wuse-2',$1,$2,0)`,ahead);
  await due(detour);
  await runBatch(db);
  const observed=await read(detour);
  assert.equal(observed.progress.traffic.cars[0].id,'street-wuse-2');
  assert.equal(observed.progress.obstruction.kind,'street_car');
  assert.equal((await read(refund)).progress.traffic,undefined);
  await query("DELETE FROM street_vehicles WHERE account_id='detour' AND vehicle_id='street-wuse-2'");
  // A junction hold interrupts the prior stationary interval. A subsequent
  // genuine jam must get the entire eight seconds before the first retry.
  leader.reason='yield';
  await due(detour);
  await runBatch(db,owner=>owner==='detour'?[leader]:[]);
  assert.equal((await read(detour)).progress.hold,'junction');
  assert.equal((await read(detour)).progress.idle,0);
  const wait=async(id,n)=>{
    for(let k=0;k<n;k++){
      const m=await read(id);
      await due(id,m.leg==='blocked'?m.progress.recovery.cooldown:1);
      await tickTaxi(db,id,jam);
    }
  };
  await Promise.all(rides.map(id=>wait(id,8)));
  const before=await read(detour);
  assert.equal(before.leg,'blocked');
  assert.equal(await tickTaxi(db,detour,jam),'blocked');
  assert.equal((await read(detour)).revision,before.revision);
  await due(detour,2);
  await promisify(execFile)(process.execPath,['--input-type=module','-e',
    "import {createDatabase} from './db.mjs';import {tickTaxi} from './taxiWorker.mjs';const db=createDatabase();try{await tickTaxi(db,process.argv[1],()=>({kind:'bus'}))}finally{await db.close()}",detour],
    {cwd:import.meta.dirname,env:{...process.env,DATABASE_URL:url.href}});
  const restart=await read(detour);
  assert.equal(restart.progress.recovery.attempts,1);
  assert.equal(restart.driver_id,before.driver_id);
  assert.equal(restart.vehicle_id,before.vehicle_id);
  await wait(detour,7);
  const [x,z]=before.trip[25];
  const obstruction=(a,b)=>Math.hypot(a-x,b-z)<4;
  await due(detour,4);
  const planningStart=performance.now();
  assert.equal(await tickTaxi(db,detour,obstruction),'trip');
  const replanMs=performance.now()-planningStart;
  const result=await read(detour);
  assert.equal(result.progress.recovery.detours,1);
  assert.ok(result.progress.s>0);
  for(let i=0;i<90;i++){
    await due(detour,2);
    if(await tickTaxi(db,detour,obstruction)==='completed') break;
  }
  assert.equal(await tickTaxi(db,detour),'completed');
  await wait(refund,24);
  const final=await read(refund);
  assert.equal(final.progress.recovery.attempts,3);
  assert.equal(final.progress.recovery.replans,1);
  assert.equal(final.progress.recovery.detours,0);
  await due(refund,16);
  const refundStart=performance.now();
  assert.deepEqual(await Promise.all([tickTaxi(db,refund,jam),tickTaxi(db,refund,jam)]),['refunded','refunded']);
  console.log('recovery wall ms',JSON.stringify({replanMs,concurrentRefundMs:performance.now()-refundStart}));
  assert.equal((await query("SELECT * FROM wallet_transactions WHERE account_id='refund' AND description='Taxi refund'")).rowCount,1);
  assert.equal(Number((await query("SELECT wallet FROM accounts WHERE id='refund'")).rows[0].wallet),5000);
  // Iya Bisi map entrance (restaurant anchor and estatePlaces sidewalk).
  const kitchen=streetPoint(24,4.6);
  const [kx,kz]=estateToAbuja(kitchen.x,kitchen.z);
  for(const [district,x,z,target] of [
    ['wuse-2',-1671.94,-1245.30,{area:'abuja-estate',x:kx,z:kz}],
    ['abuja-estate',0,0,dest]
  ]) {
    await query('UPDATE player_worlds SET district=$1,x=$2,z=$3 WHERE account_id=$4',[district,x,z,'detour']);
    let ride;
    await db.transaction(async(state,tx)=>{
      const a=state.accounts.detour;
      ride=await recordQuote(tx,a,target,quoteTaxi(a,target));
      return {status:200};
    },{});
    await assignTaxi(db,ride,'detour');
    let phase;
    const start=performance.now();
    for(let n=0;n<120 && phase!=='completed';n++){
      await due(ride,2);
      phase=await tickTaxi(db,ride);
      if(phase==='waiting'){
        const {door}=(await query('SELECT door FROM taxi_rides WHERE id=$1',[ride])).rows[0];
        assert.equal(door.area,district);
        await query("UPDATE player_worlds SET x=$1,z=$2 WHERE account_id='detour'",[door.x,door.z]);
        await boardTaxi(db,ride,'detour');
      }
    }
    const last = await read(ride);
    assert.equal(phase,'completed', JSON.stringify({district,phase,leg:last.leg,blocked:last.progress.blocked,
      hold:last.progress.hold,recovery:last.progress.recovery}));
    assert.equal((await read(ride)).passenger_id,null);
    assert.equal((await query("SELECT district FROM player_worlds WHERE account_id='detour'")).rows[0].district,target.area);
    console.log('crossing',district,target.area,'accelerated ms',performance.now()-start);
  }
  await query("UPDATE player_worlds SET district='wuse-2',x=-1802.25,z=-1020.27 WHERE account_id='refund'");
  // A broken junction producer must not renew an immobile ride forever.
  let queued;
  await db.transaction(async(state,tx)=>{
    const a=state.accounts.refund;
    queued=await recordQuote(tx,a,dest,quoteTaxi(a,dest));
    return {status:200};
  },{});
  await assignTaxi(db,queued,'refund');
  const endless=()=>({kind:'traffic_1',stop:'junction',speed:0});
  for(let attempt=0;attempt<=3;attempt++){
    for(let i=0;i<32;i++){
      const m=await read(queued);
      await due(queued,m.leg==='blocked'?m.progress.recovery.cooldown:2);
      if(await tickTaxi(db,queued,endless)==='blocked') break;
    }
    const held=await read(queued);
    assert.equal(held.progress.blocked.reason,'queue_timeout');
    assert.equal(held.progress.recovery.attempts,attempt);
    assert.ok(held.progress.blocked.seconds>=60);
  }
  await due(queued,16);
  assert.equal(await tickTaxi(db,queued,endless),'cancelled');
  assert.equal(Number((await query("SELECT wallet FROM accounts WHERE id='refund'")).rows[0].wallet),5000);
  assert.ok((await db.reconcile()).every(row=>row.balanced));
  assert.deepEqual((await query('SELECT * FROM street_vehicles')).rows,vehicle.rows);
});
