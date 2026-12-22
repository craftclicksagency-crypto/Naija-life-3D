import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { assignTaxi,boardTaxi,tickTaxi,runBatch } from './taxiWorker.mjs';
import { advanceRide } from './taxiRide.mjs';

// Only invoked inside transaction.test's isolated schema and cleanup boundary.
export async function verifyTaxiWorker({db,url,a,b,sender,target,balance,senderCredentials}) {
  assert.match(url.searchParams.get('options'),/^-c search_path=test_[a-f0-9]{32}$/);
  const owner=sender.account.id;
  const reset=()=>db.pool.query("UPDATE player_worlds SET district='wuse-2',x=-1802.25,z=-1020.27,moved_at=NULL WHERE account_id=$1",[owner]);
  await reset();
  const dest={area:'wuse-2',x:-1699.22,z:-1174.42};
  const request=key=>a('taxi/quote',dest,sender.token,key);
  const {rideId:id,quote}=await request('worker');
  assert.ok(id);
  const read=async key=>(await db.pool.query('SELECT * FROM taxi_motion WHERE ride_id=$1',[key])).rows[0];
  const due=key=>db.pool.query("UPDATE taxi_motion SET tick_at=clock_timestamp()-interval '1 second' WHERE ride_id=$1",[key]);
  await assert.rejects(assignTaxi(db,id,target.account.id),/unknown_ride/);
  await Promise.all([assignTaxi(db,id,owner),assignTaxi(db,id,owner)]);
  const initial=await read(id);
  assert.equal(initial.model,'w201_1982');
  await assert.rejects(boardTaxi(db,id,owner),/invalid_boarding/);
  await assert.rejects(db.transaction((state,tx)=>advanceRide(tx,state.accounts[owner],id,initial.driver_id,
    {type:'arrived',exit:dest,clear:true,routeComplete:true,stopped:true}),{}),/invalid_arrival/);
  for (const action of ['arrive','board','complete','move']) {
    const forged=await a('taxi/'+action,{rideId:id,...dest,fare:1},sender.token);
    assert.equal(forged.ok,false);
  }
  await due(id);
  await Promise.all([tickTaxi(db,id),tickTaxi(db,id)]);
  assert.equal(Number((await read(id)).revision),1);
  const times=[];
  const drive=async goal=>{
    for(let i=0;i<150;i++){
      await due(id);
      const t=performance.now();
      const phase=await tickTaxi(db,id);
      times.push(performance.now()-t);
      assert.notEqual(phase,'blocked');
      if(phase===goal) return;
    }
    assert.fail('did not reach '+goal);
  };
  await drive('waiting');
  const door=(await db.pool.query('SELECT door FROM taxi_rides WHERE id=$1',[id])).rows[0].door;
  await assert.rejects(boardTaxi(db,id,owner),/invalid_boarding/);
  await db.pool.query('UPDATE player_worlds SET x=$1,z=$2 WHERE account_id=$3',[door.x,door.z,owner]);
  assert.equal((await read(id)).passenger_id,null);
  const start=await balance();
  await Promise.all([boardTaxi(db,id,owner),boardTaxi(db,id,owner)]);
  assert.equal(await balance(),start-quote.fare);
  const paid=await read(id);
  assert.equal(paid.passenger_id,owner);
  await assert.rejects(db.pool.query('UPDATE taxi_motion SET passenger_id=$1 WHERE ride_id=$2',[target.account.id,id]),{code:'23514'});
  await db.pool.query("UPDATE taxi_motion SET car=jsonb_set(car,'{speed}','900') WHERE ride_id=$1",[id]);
  await due(id);
  await assert.rejects(tickTaxi(db,id),/invalid_motion/);
  await db.pool.query('UPDATE taxi_motion SET car=$1 WHERE ride_id=$2',[paid.car,id]);
  await tickTaxi(db,id);
  const beforeRestart=await read(id);
  await due(id);
  await promisify(execFile)(process.execPath,['--input-type=module','-e',
    "import {createDatabase} from './db.mjs';import {tickTaxi} from './taxiWorker.mjs';const db=createDatabase();try{await tickTaxi(db,process.argv[1])}finally{await db.close()}",id],
    {cwd:import.meta.dirname,env:{...process.env,DATABASE_URL:url.href}});
  const restored=await read(id);
  assert.equal(restored.vehicle_id,initial.vehicle_id);
  assert.equal(restored.driver_id,initial.driver_id);
  assert.ok(restored.progress.s>beforeRestart.progress.s);
  await drive('completed');
  assert.equal(await tickTaxi(db,id),'completed');
  assert.equal(await balance(),start-quote.fare);
  const end=(await b('checkpoint',undefined,sender.token)).checkpoint.player;
  assert.ok(Math.hypot(end.x-dest.x,end.z-dest.z)<=40);
  times.sort((x,y)=>x-y);
  const idle=performance.now();
  for(let n=0;n<20;n++) assert.equal(await runBatch(db),0);
  console.log('taxi benchmark',JSON.stringify({samples:times.length,p50ms:times[Math.floor(times.length/2)],
    p95ms:times[Math.floor(times.length*.95)],idlePollMs:(performance.now()-idle)/20,revision:(await read(id)).revision}));
  await reset();
  const stalled=(await request('congestion')).rideId;
  await assignTaxi(db,stalled,owner);
  for(let n=0;n<8;n++) {await due(stalled);await tickTaxi(db,stalled,()=>true);}
  const jam=await read(stalled);
  assert.equal(jam.leg,'blocked');
  assert.equal(jam.progress.blocked.cause,'traffic');
  assert.ok(jam.progress.blocked.seconds>=8);
  await db.pool.query("UPDATE taxi_rides SET updated_at=now()-interval '3 minutes' WHERE id=$1",[stalled]);
  assert.equal(await tickTaxi(db,stalled),'cancelled');
  assert.equal(await balance(),start-quote.fare);
  const interrupted=(await request('paid-interruption')).rideId;
  await assignTaxi(db,interrupted,owner);
  for (let n=0;n<20;n++) {
    await due(interrupted);
    if (await tickTaxi(db,interrupted)==='waiting') break;
  }
  await db.pool.query('UPDATE player_worlds SET x=$1,z=$2 WHERE account_id=$3',[door.x,door.z,owner]);
  await boardTaxi(db,interrupted,owner);
  for(let i=0;i<8;i++) {await due(interrupted); await tickTaxi(db,interrupted,()=>({kind:'bus'}));}
  const blocked=await read(interrupted);
  assert.equal(blocked.leg,'blocked');
  assert.ok((await a('accounts/logout',{},sender.token)).ok);
  assert.equal((await b('taxi/active',undefined,sender.token)).error,'unauthenticated');
  sender.token=(await b('accounts/login',senderCredentials)).token;
  assert.equal((await a('taxi/active',undefined,sender.token)).ride.id,interrupted);
  assert.equal((await read(interrupted)).revision,blocked.revision);
  assert.equal((await read(interrupted)).passenger_id,owner);
  await db.pool.query("UPDATE taxi_rides SET updated_at=now()-interval '3 minutes' WHERE id=$1",[interrupted]);
  await due(interrupted);
  await runBatch(db);
  assert.equal(await tickTaxi(db,interrupted),'refunded');
  assert.equal((await read(interrupted)).passenger_id,null);
  assert.equal(await balance(),start-quote.fare);
  assert.ok((await db.reconcile()).every(row=>row.balanced));
}
