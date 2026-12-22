import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabase } from './db.mjs';
import { planTaxi } from './taxiMotion.mjs';
import { runBatch } from './taxiWorker.mjs';

test('32 private-world W201s: one checkpoint per due taxi, no idle rewrites',async t=>{
  const url=new URL(process.env.NAIJA_TEST_DATABASE_URL);
  assert.equal(url.hostname,'127.0.0.1');
  assert.equal(url.pathname,'/naija_disposable');
  const schema='test_'+randomUUID().replaceAll('-','');
  url.search='';
  url.searchParams.set('options','-c search_path='+schema);
  const db=createDatabase(url.href);
  await db.pool.query('CREATE SCHEMA '+schema);
  t.after(async()=>{
    try { await db.pool.query('DROP SCHEMA '+schema+' CASCADE'); }
    finally { await db.close(); }
  });
  await db.migrate();
  const origin={area:'wuse-2',x:-1802.25,z:-1020.27};
  const dest={area:'wuse-2',x:-1699.22,z:-1174.42};
  const plan=planTaxi(origin,dest);
  await db.pool.query(`INSERT INTO accounts(id,email,display_name,password_hash,wallet)
    SELECT 'test_'||n,n||'@test.invalid','Fixture','disabled',0 FROM generate_series(1,32) AS n;
    INSERT INTO player_worlds(account_id,district,x,z,home) SELECT id,'wuse-2',-1802.25,-1020.27,'{}' FROM accounts`);
  const {quoteTaxi}=await import('./taxiRouting.mjs');
  const quote=quoteTaxi({positionDistrict:origin.area,position:origin},dest);
  await db.pool.query(`INSERT INTO taxi_rides(id,account_id,origin,destination,route_m,fare,phase,driver_id)
    SELECT gen_random_uuid(),id,$1,$2,$3,$4,'dispatched',gen_random_uuid() FROM accounts`,
    [origin,dest,quote.routeM,quote.fare]);
  await db.pool.query(`INSERT INTO taxi_motion(ride_id,account_id,driver_id,vehicle_id,approach,trip,car)
    SELECT id,account_id,driver_id,gen_random_uuid(),$1,$2,$3 FROM taxi_rides`,
    [JSON.stringify(plan.approach),JSON.stringify(plan.trip),plan.car]);
  const samples=[];
  const observed=new Map();
  for(let n=0;n<4;n++){
    // Advance all 32 fixtures from one instant, not 32 different row-update times.
    // Include 250 ms of scheduler jitter. It must stay queued, not be lost or
    // shift a pickup across the obstruction insertion boundary.
    const due=await db.pool.query(`UPDATE taxi_motion SET tick_at=statement_timestamp()-interval '1.25 seconds'
      RETURNING tick_at`);
    const t0=performance.now();
    assert.equal(await runBatch(db),32);
    samples.push(Math.round(performance.now()-t0));
    assert.equal((await db.pool.query("SELECT 1 FROM taxi_motion WHERE revision=$1 AND leg='approach'",[n+1])).rowCount,32);
    const instants=await db.pool.query("SELECT ride_id,tick_at,progress->>'simulatedUntil' AS at FROM taxi_motion");
    for (const {ride_id,tick_at,at} of instants.rows) {
      assert.equal(tick_at.getTime()-due.rows[0].tick_at.getTime(),1000);
      const instant=Number(at);
      assert.ok(Number.isFinite(instant) && instant>0);
      if (n>0) assert.ok(instant>=observed.get(ride_id)+1,'the simulated traffic clock never replays a second');
      observed.set(ride_id,instant);
    }
  }
  await db.pool.query('UPDATE taxi_motion SET tick_at=clock_timestamp()');
  assert.equal(await runBatch(db),0);
  assert.equal((await db.pool.query("SELECT 1 FROM taxi_motion WHERE revision=4")).rowCount,32);
  console.log('32 taxi batch milliseconds',samples);
  const fleet=await db.pool.query("SELECT account_id,progress->'ambient' AS world FROM taxi_motion");
  const agents=fleet.rows.flatMap(row=>row.world.actors);
  assert.ok(agents.some(c=>c.v>0));
  assert.equal(new Set(fleet.rows.map(row=>row.world.cursor)).size,32);
  // A stopped vehicle six metres ahead in each isolated world. Exercise
  // the default worker, not the test callback or a browser obstruction.
  await db.pool.query(`INSERT INTO street_vehicles(account_id,vehicle_id,district,x,z,yaw)
    SELECT account_id,'street-wuse-1','wuse-2',
      (car->>'x')::float8+6.1*sin((car->>'yaw')::float8),
      (car->>'z')::float8+6.1*cos((car->>'yaw')::float8),
      (car->>'yaw')::float8 FROM taxi_motion`);
  const batch=async seconds=>{
    await db.pool.query("UPDATE taxi_motion SET tick_at=statement_timestamp()-$1*interval '1 second'",[seconds]);
    const start=performance.now();
    assert.equal(await runBatch(db),32);
    return performance.now()-start;
  };
  for(let i=0;i<10;i++){
    await batch(1);
    const count=await db.pool.query("SELECT 1 FROM taxi_motion WHERE leg='blocked'");
    if(count.rowCount===32) break;
  }
  const blocked=await db.pool.query("SELECT account_id,progress,driver_id,vehicle_id FROM taxi_motion WHERE leg='blocked'");
  assert.equal(blocked.rowCount,32);
  assert.ok(blocked.rows.every(r=>r.progress.obstruction.kind==='street_car'));
  await db.pool.query("DELETE FROM street_vehicles WHERE vehicle_id='street-wuse-1'");
  const recoveryMs=await batch(2);
  const resumed=await db.pool.query("SELECT * FROM taxi_motion WHERE leg='approach'");
  assert.equal(resumed.rowCount,32);
  for(const row of resumed.rows){
    const prev=blocked.rows.find(b=>b.account_id===row.account_id);
    assert.equal(row.driver_id,prev.driver_id);
    assert.equal(row.vehicle_id,prev.vehicle_id);
    assert.ok(row.progress.s>prev.progress.s);
    assert.equal(row.progress.recovery.attempts,1);
  }
  console.log('traffic metrics',JSON.stringify({agents:agents.length,recoveryMs,resumed:resumed.rowCount}));
});
