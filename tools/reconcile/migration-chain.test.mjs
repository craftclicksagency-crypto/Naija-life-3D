/**
 * The migration chain 013-018 on a database that already holds players (roadmap M0-M5): each migration applies in
 * order, and existing accounts, wallets and their ledger, ownership, world positions, job progress and saved state
 * come through unchanged. Run on PGlite always and on a real PostgreSQL server when PG_TEST_URL is set.
 *
 *   node --test tools/reconcile/migration-chain.test.mjs
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { chain, closeAll, liteDb, migrate, realDb, skipLite, skipReal } from './testkit.mjs';

after(closeAll);
const OURS = ['013_game_identity', '014_account_saves', '015_game_authority', '016_ownership', '017_social_business', '018_unified_economy'];

/** Players as the DB lane (001-012) holds them: wallet and ledger, a deed, a world position, a finished job, saved state. */
async function seedLanePlayers(db) {
  await db.query(`INSERT INTO game_state(id, state) VALUES (1, '{"accounts":{},"events":[],"securityEvents":[],"economyAlerts":[]}') ON CONFLICT DO NOTHING`);
  for (const [i, wallet] of [[1, 25000], [2, 31500]]) {
    const id = 'acc_lane_' + i;
    await db.query(`INSERT INTO accounts(id, email, display_name, password_hash, wallet) VALUES ($1, $2, $3, 'salt:hash', $4)`,
      [id, `lane${i}@test.invalid`, 'Lane Player ' + i, wallet]);
    await db.query(`INSERT INTO wallet_transactions(id, account_id, amount, transaction_type, description, created_at)
      VALUES ('tx_seed_' || $1, $1, 25000, 'credit', 'Starter allowance', now())`, [id]);
    if (wallet > 25000) {
      await db.query(`INSERT INTO mission_attempts(attempt_id, account_id, mission_id, state, objective_index, payload)
        VALUES ('att_' || $1, $1, 'job_parcel_01', 'delivered', 2, $2::jsonb)`,
      [id, JSON.stringify({ attemptId: 'att_' + id, accountId: id, jobId: 'job_parcel_01', state: 'delivered', objectiveIndex: 2 })]);
      await db.query(`INSERT INTO wallet_transactions(id, account_id, amount, transaction_type, description, attempt_id, created_at)
        VALUES ('tx_wage_' || $1, $1, $2, 'credit', 'Wage', 'att_' || $1, now())`, [id, wallet - 25000]);
    }
    await db.query(`INSERT INTO player_ownership(ownership_id, account_id, item_id, ownership_kind, item_name, purchased_at)
      VALUES ('own_' || $1, $1, 'starter_home_01', 'home', 'Starter home', now())`, [id]);
    await db.query(`INSERT INTO player_profiles(account_id, appearance) VALUES ($1, '{"pillar":"celebrity"}')`, [id]);
    await db.query(`INSERT INTO player_worlds(account_id, district, x, z, home) VALUES ($1, 'wuse-2', $2, -402.25, '{"homeId":"starter_home_01"}')`, [id, 800 + i]);
    await db.query(`UPDATE game_state SET state = jsonb_set(state, ARRAY['accounts', $1::text], $2::jsonb) WHERE id = 1`,
      [id, JSON.stringify({ id, wardrobe: { selected: 'm_starter_casual' } })]);
  }
}

/** Everything a player has, as rows (columns the lane created, so later columns do not count as changes). */
async function snapshot(db) {
  const q = async (sql) => (await db.query(sql)).rows;
  return {
    accounts: await q('SELECT id, email, display_name, password_hash, wallet::bigint::text AS wallet FROM accounts ORDER BY id'),
    ledger: await q('SELECT account_id, id, amount::bigint::text AS amount, transaction_type, attempt_id FROM wallet_transactions ORDER BY account_id, id'),
    ownership: await q('SELECT ownership_id, account_id, item_id, ownership_kind, item_name FROM player_ownership ORDER BY ownership_id'),
    worlds: await q('SELECT account_id, district, x, z, home FROM player_worlds ORDER BY account_id'),
    missions: await q('SELECT attempt_id, account_id, mission_id, state, objective_index, payload FROM mission_attempts ORDER BY attempt_id'),
    profiles: await q('SELECT account_id, appearance FROM player_profiles ORDER BY account_id'),
    state: await q('SELECT state FROM game_state'),
  };
}

async function check(db) {
  const lane = chain().filter((m) => !OURS.includes(m.version));
  assert.equal(lane.at(-1).version, '012_taxi_motion');
  await seedLanePlayers(db);
  const before = await snapshot(db);
  // 013 to 018, each on its own, in order: the existing rows survive each step
  for (const version of OURS) {
    await migrate(db, chain(version));
    assert.deepEqual(await snapshot(db), before, `after ${version}, every existing row is unchanged`);
  }
  const versions = (await db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map((r) => r.version);
  assert.deepEqual(versions, chain().map((m) => m.version), 'all applied, none twice, in chain order');
  assert.deepEqual(versions.slice(-OURS.length), OURS);
  // the ledger still explains every wallet; the new tables start empty for existing players
  const { rows } = await db.query(`SELECT a.id FROM accounts a LEFT JOIN wallet_transactions t ON t.account_id = a.id
    GROUP BY a.id, a.wallet HAVING a.wallet <> coalesce(sum(t.amount), 0)`);
  assert.deepEqual(rows, []);
  for (const table of ['player_clock', 'player_vehicles', 'player_homes', 'player_properties', 'player_social_settings',
    'player_friends', 'player_blocks', 'shared_activities', 'player_businesses', 'business_orders', 'player_achievements']) {
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n, 0, `${table} starts empty`);
  }
  // running the chain again changes nothing
  await migrate(db, chain());
  assert.deepEqual(await snapshot(db), before);
}

test('013-018 apply in order over existing players and keep their accounts, money, deeds, positions and progress (PGlite)', { skip: skipLite }, async () => {
  await check(await liteDb('012_taxi_motion'));
});

test('013-018 apply in order over existing players and keep everything (real PostgreSQL)', { skip: skipReal }, async () => {
  await check((await realDb('012_taxi_motion')).db);
});
