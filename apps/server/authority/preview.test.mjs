import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { disposableSchema, previewProcess } from './preview.mjs';
import { createTaxiPreview } from '../../client/src/dev/taxiPreview.ts';

test('preview refuses production, non-isolated schemas and connection overrides before connecting', async () => {
  const options = '?options=-c%20search_path%3Dtest_' + 'a'.repeat(32);
  const local = 'postgresql://127.0.0.1:1/naija_disposable';
  for (const [mode, url] of [
    ['production', local + options], ['development', local],
    ['development', local + options + '&host=example.invalid'],
    ['development', local + '?options=-c%20search_path%3Dpublic'],
  ]) {
    await assert.rejects(promisify(execFile)(process.execPath, ['server.mjs'], {
      cwd: import.meta.dirname, env: {...process.env, NODE_ENV:mode, NAIJA_TAXI_PREVIEW:'1',
        DATABASE_URL:url, HOST:'127.0.0.1', AUTH_EMAIL_MODE:'', AUTH_DELIVERY_URL:''},
    }), /Taxi preview requires local development/);
  }
});

test('concurrent debits reconcile against the ledger in an isolated schema', async t => {
  const fixture = await disposableSchema();
  t.after(() => fixture.close());
  const {stdout} = await promisify(execFile)(process.execPath, ['concurrency-test.mjs'], {
    cwd: import.meta.dirname, env: {...process.env, DATABASE_URL: fixture.url.href, DB_POOL_MAX: '10'},
  });
  assert.match(stdout,/20\/20 debits, wallet and ledger balanced/);
});

test('migration preflight rejects pilot, mixed and missing versions without writing', async t => {
  const fixture = await disposableSchema();
  t.after(() => fixture.close());
  const {db} = fixture;
  await db.migrate();
  await db.assertReady();
  await db.pool.query("INSERT INTO schema_migrations(version) VALUES('005_unified_account_identity')");
  await assert.rejects(db.assertReady(), /Incompatible/);
  await assert.rejects(db.migrate(), /Incompatible/);
  await db.pool.query("DELETE FROM schema_migrations WHERE version='005_transaction_boundary'");
  await assert.rejects(db.migrate(), /Incompatible/);
  await db.pool.query("DELETE FROM schema_migrations WHERE version='005_unified_account_identity'");
  await assert.rejects(db.migrate(), /Incompatible/);
  assert.equal((await db.pool.query('SELECT version FROM schema_migrations')).rowCount,11);
});

test('real client, HTTP scheduler and PG: consent, private motion, resume and cancellation without fares', async t => {
  const fixture = await disposableSchema();
  const {db} = fixture;
  const child = previewProcess(fixture.url);
  t.after(async () => {
    if (child.exitCode === null && !child.signalCode) {
      const done = once(child,'exit');
      child.kill();
      await done;
    }
    await fixture.close();
  });
  const port = await new Promise((resolve,reject) => {
    child.once('exit', () => reject(Error('Preview startup failed')));
    child.stdout.on('data', line => {
      const match = /localhost:(\d+)/.exec(line.toString());
      if (match) resolve(match[1]);
    });
  });
  const base = 'http://127.0.0.1:' + port + '/preview/v1/';
  assert.equal((await fetch(base+'taxi/active')).status,401);
  assert.equal((await fetch(base+'taxi/active',{headers:{origin:'https://example.invalid'}})).status,403);
  assert.equal((await fetch(base+'checkpoint')).status,404);
  assert.equal((await fetch(base+'accounts/register',{method:'POST',body:JSON.stringify({
    email:'not-a-test@example.invalid',displayName:'Not synthetic',password:crypto.randomUUID(),
  })})).status,400);
  function user() {
    let auth;
    const client = createTaxiPreview(async (url, init) => {
      const response = await fetch(base + url.split('/v1/')[1], init);
      if (url.includes('/accounts/')) auth = (await response.clone().json()).token;
      return response;
    });
    const post = async (action, data) => (await fetch(base + 'taxi/' + action, {
      method: 'POST', body: JSON.stringify(data), headers: {authorization:'Bearer ' + auth},
    })).json();
    return {client, post, token:()=>auth};
  }
  const {client,post,token} = user(), other = user();
  const snapshot = () => {
    const s = client.snapshot();
    assert.equal(s.error,'');
    assert.equal(s.balance,25000);
    return s;
  };
  await client.connect();
  await other.client.connect();
  assert.equal(other.client.snapshot().error,'');
  await client.quote();
  const {rideId} = snapshot().estimate;
  assert.equal((await db.pool.query('SELECT 1 FROM taxi_motion')).rowCount,0);
  assert.equal((await other.post('dispatch',{rideId})).error,'unknown_ride');
  assert.equal((await post('dispatch',{rideId,fare:1})).error,'invalid_request');
  await client.dispatch();
  const first = snapshot().ride.motion;
  assert.equal(first.model,'w201_1982');
  assert.equal(first.frame,'abuja');
  assert.deepEqual(Object.keys(first).sort(),['frame','leg','model','revision','speed','vehicleId','x','yaw','z']);
  assert.equal((await post('dispatch',{rideId})).ride.motion.vehicleId,first.vehicleId);
  assert.equal((await other.post('cancel',{rideId})).error,'unknown_ride');
  await other.client.refresh();
  assert.equal(other.client.snapshot().ride,null);
  const active = authorization => fetch(base+'taxi/active',{headers:{authorization},signal:AbortSignal.timeout(3000)});
  const original = token();
  assert.equal((await active('Basic '+original)).status,401);
  const blocker = await db.pool.connect();
  try {
    await blocker.query('BEGIN');
    await blocker.query('SELECT id FROM game_state WHERE id=1 FOR UPDATE');
    const poll = await active('Bearer '+original);
    assert.equal(poll.status,200);
    assert.equal((await poll.json()).ride.motion.vehicleId,first.vehicleId);
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
  }
  for (const action of ['board','arrive','pay','move','complete'])
    assert.equal((await post(action,{rideId})).error,'not_found');
  await client.disconnect();
  assert.equal((await active('Bearer '+original)).status,401);
  await client.connect();
  assert.equal(snapshot().ride.motion.vehicleId,first.vehicleId);
  for (let i=0; i<30 && snapshot().ride.motion.revision===first.revision; i++) {
    await sleep(250);
    await client.refresh();
  }
  assert.ok(BigInt(snapshot().ride.motion.revision)>BigInt(first.revision));
  await client.cancel();
  assert.equal(snapshot().ride,null);
  assert.equal((await post('cancel',{rideId})).ok,true);
  assert.equal((await post('dispatch',{rideId})).error,'ride_closed');
  assert.deepEqual((await db.pool.query('SELECT leg FROM taxi_motion')).rows,[{leg:'closed'}]);
  assert.equal((await db.pool.query('SELECT 1 FROM taxi_settlements')).rowCount,0);
  assert.equal((await db.pool.query('SELECT 1 FROM wallet_transactions WHERE amount<0')).rowCount,0);
  assert.ok((await db.reconcile()).every(r => r.balanced));
});
