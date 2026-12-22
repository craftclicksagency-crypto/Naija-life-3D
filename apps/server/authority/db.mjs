import { Pool } from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';
import { isDeepStrictEqual } from 'node:util';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, 'migrations');
const authorityHistory = [
  '001_initial', '002_financial_operations', '003_auth_security', '004_economy_missions',
  '005_transaction_boundary', '006_identity', '007_career_economy', '008_world',
  '009_street_fleet', '010_taxi_settlements', '011_taxi_rides', '012_taxi_motion',
].map(version => version + '.sql');

// Both recovered histories share 001–004. A prefix check on the complete
// ordered names is essential: treating the other 005 as "not run" corrupts
// the pilot. Never infer compatibility from the largest migration number.
async function migrationFiles() {
  const files = (await readdir(migrationsDir)).filter(name => name.endsWith('.sql')).sort();
  if (!isDeepStrictEqual(files, authorityHistory)) throw new Error('Unexpected authority migration files');
  return files;
}

async function checkHistory(client, files, requireComplete) {
  const { rows } = await client.query('SELECT version FROM schema_migrations ORDER BY version COLLATE "C"');
  if (rows.some(({version}, i) => files[i] !== version + '.sql'))
    throw new Error('Incompatible or incomplete authority migration history');
  if (requireComplete && rows.length !== files.length)
    throw new Error('Pending authority migrations');
  return rows.length;
}

export function createDatabase(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) return null;

  const pool = new Pool({
    connectionString,
    max: Number(process.env.DB_POOL_MAX ?? 10),
    connectionTimeoutMillis: Number(process.env.DB_CONNECTION_TIMEOUT_MS ?? 5000),
    idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT_MS ?? 30_000),
    statement_timeout: Number(process.env.DB_STATEMENT_TIMEOUT_MS ?? 10_000),
    application_name: 'naija-life-server',
  });

  const scope = new AsyncLocalStorage();
  const query = (...args) => (scope.getStore() ?? pool).query(...args);
  pool.on('error', error => console.error('Idle database connection failed', error.code));
  return {
    pool,
    async assertReady() {
      await checkHistory(pool, await migrationFiles(), true);
    },
    async migrate() {
      const files = await migrationFiles();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(42875102)');
        await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
        const applied = await checkHistory(client, files, false);
        for (const file of files.slice(applied)) {
          const version = file.replace(/\.sql$/, '');
          await client.query(await readFile(join(migrationsDir, file), 'utf8'));
          await client.query('INSERT INTO schema_migrations(version) VALUES($1)', [version]);
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    // Serialize the remaining shared snapshot until all domains have row repositories.
    async transaction(handle, initial, sessionHash, tokenHash) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows: [snapshot] } = await client.query('SELECT state FROM game_state WHERE id=1 FOR UPDATE');
        if (!snapshot) throw new Error('Missing gameplay state');
        const state = { ...initial, ...snapshot.state, idempotency: {}, sessions: {}, authTokens: {} };
        const session = (await client.query('SELECT * FROM sessions WHERE token_hash=$1 AND expires_at>clock_timestamp() FOR UPDATE', [sessionHash])).rows[0];
        if (session) state.sessions[sessionHash] = { accountId: session.account_id, createdAt: session.created_at.getTime() };
        const token = (await client.query('SELECT * FROM account_tokens WHERE token_hash=$1 AND expires_at>clock_timestamp() FOR UPDATE', [tokenHash])).rows[0];
        if (token) state.authTokens[tokenHash] = { accountId: token.account_id, type: token.purpose,
          createdAt: token.created_at.getTime(), expiresAt: token.expires_at.getTime() };
        const accounts = Object.values(state.accounts);
        const balances = await client.query(`SELECT a.*,p.appearance,p.details,w.*
          FROM accounts a JOIN player_profiles p ON p.account_id=a.id
          JOIN player_worlds w ON w.account_id=a.id ORDER BY a.id FOR UPDATE`);
        if (balances.rowCount !== accounts.length) throw new Error('Account set mismatch');
        for (const row of balances.rows) {
          const a = state.accounts[row.id];
          Object.assign(a, { email: row.email, displayName: row.display_name, password: row.password_hash,
            deletedAt: row.deleted_at?.getTime() ?? null, emailVerifiedAt: row.email_verified_at?.getTime() ?? null,
            profile: row.appearance, details: row.details });
          a.wallet = Number(row.wallet);
          a.transactions = [];
          a.ownership = [];
          a.inventory = {};
          a.position = { x:row.x,z:row.z };
          a.positionDistrict = row.district;
          a.yaw = row.yaw;
          a.revision = Number(row.revision);
          a.savedAt = row.saved_at.getTime();
          a.home = row.home;
          a.transition = row.transition;
          a.streetCars = {};
          a.streetSeat = null;
          a.vehicleOccupancy = null;
          if (row.moved_at) a.movement = { ...a.position,districtId:row.district,timestamp:row.moved_at.getTime() };
          a.home.storage = {};
          a.wardrobe.owned = [];
        }
        for (const row of (await client.query('SELECT * FROM street_vehicles')).rows) {
          const a = state.accounts[row.account_id];
          a.streetCars[row.vehicle_id] = {districtId:row.district,x:row.x,z:row.z,yaw:row.yaw};
          if (row.seat) a.streetSeat = {vehicleId:row.vehicle_id,seat:row.seat,session:row.session_hash};
        }
        for (const row of (await client.query('SELECT * FROM estate_seats')).rows) {
          state.accounts[row.account_id].vehicleOccupancy = { instanceId:row.instance_id,
            districtId:row.district,enteredAt:row.entered_at.getTime() };
        }
        for (const row of (await client.query('SELECT * FROM wallet_transactions ORDER BY created_at DESC,id')).rows) {
          state.accounts[row.account_id].transactions.push({
            id: row.id, amount: Number(row.amount), type: row.transaction_type,
            description: row.description, timestamp: row.created_at.getTime(),
            ...(row.attempt_id ? { attemptId: row.attempt_id } : {}),
          });
        }
        for (const row of (await client.query('SELECT * FROM player_ownership ORDER BY purchased_at')).rows) {
          state.accounts[row.account_id].ownership.push({ ownershipId: row.ownership_id, itemId: row.item_id,
            kind: row.ownership_kind, name: row.item_name, purchasedAt: row.purchased_at.getTime() });
        }
        state.jobs = {};
        for (const {payload} of (await client.query('SELECT payload FROM mission_attempts')).rows) {
          state.jobs[payload.attemptId] = payload;
        }
        for (const row of (await client.query('SELECT * FROM player_progression')).rows) {
          state.accounts[row.account_id].progression = { careerXp: row.career_xp,
            reputation: row.reputation, lastMissionAt: row.last_mission_at?.getTime() ?? 0 };
        }
        for (const row of (await client.query('SELECT * FROM player_employment FOR UPDATE')).rows) {
          state.accounts[row.account_id].employment = { careerId: row.career_id, title: row.title,
            salary: Number(row.salary), hiredAt: row.hired_at.getTime(), nextSalaryAt: row.next_salary_at.getTime() };
        }
        for (const row of (await client.query('SELECT * FROM player_items')).rows) {
          const a = state.accounts[row.account_id];
          if (row.location === 'wardrobe') a.wardrobe.owned.push(row.item_id);
          else (row.location === 'bag' ? a.inventory : a.home.storage)[row.item_id] = row.quantity;
        }
        for (const row of (await client.query('SELECT * FROM idempotency_keys')).rows) {
          state.idempotency[row.storage_key] = { version: 2, fingerprint: row.fingerprint,
            response: row.response, createdAt: row.created_at.getTime() };
        }
        const before = structuredClone(state);
        const response = await scope.run(client, () => handle(state, client));
        if (response.status >= 500) {
          await client.query('ROLLBACK');
          return response;
        }
        if (!isDeepStrictEqual(before, state)) {
          await this.persist(client, before, state);
        }
        await client.query('COMMIT');
        return response;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    async initialize(initial) {
      await pool.query('INSERT INTO game_state(id,state) VALUES(1,$1) ON CONFLICT DO NOTHING', [initial]);
    },
    async persist(client, before, state) {
        const snapshot = structuredClone(state);
        delete snapshot.idempotency;
        delete snapshot.sessions;
        delete snapshot.authTokens;
        delete snapshot.jobs;
        for (const a of Object.values(snapshot.accounts)) {
          delete a.streetCars;
          delete a.streetSeat;
          delete a.employment;
          delete a.progression;
          for (const key of ['email','displayName','password','deletedAt','emailVerifiedAt','profile','details']) delete a[key];
          delete a.wallet;
          delete a.transactions;
          delete a.ownership;
          delete a.inventory;
          for (const key of ['home','position','positionDistrict','movement','vehicleOccupancy','transition','yaw','revision','savedAt']) delete a[key];
          delete a.wardrobe.owned;
        }
        await client.query('UPDATE game_state SET state=$1,updated_at=now() WHERE id=1', [snapshot]);
        for (const account of Object.values(state.accounts)) {
          const old = before.accounts[account.id];
          if (isDeepStrictEqual(old, account)) continue;
          const entries = account.transactions.slice(0, account.transactions.length - (old?.transactions.length ?? 0));
          const expected = entries.reduce((sum, tx) => sum + tx.amount, old?.wallet ?? 0);
          if (!Number.isSafeInteger(expected) || expected !== account.wallet) throw new Error('Ledger delta mismatch');
          await client.query(`
            INSERT INTO accounts(id, email, display_name, password_hash, wallet, email_verified_at, deleted_at, updated_at)
            VALUES($1, $2, $3, $4, $5, to_timestamp($6 / 1000.0), to_timestamp($7 / 1000.0), now())
            ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, display_name = EXCLUDED.display_name, password_hash = EXCLUDED.password_hash, wallet = EXCLUDED.wallet, email_verified_at = EXCLUDED.email_verified_at, deleted_at = EXCLUDED.deleted_at, updated_at = now()
          `, [account.id, account.email, account.displayName, account.password, account.wallet, account.emailVerifiedAt ?? null, account.deletedAt ?? null]);
          const { storage, ...home } = account.home;
          await client.query(`INSERT INTO player_worlds(account_id,district,x,z,yaw,moved_at,revision,saved_at,home,transition)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            ON CONFLICT(account_id) DO UPDATE SET district=excluded.district,x=excluded.x,z=excluded.z,
              yaw=excluded.yaw,moved_at=excluded.moved_at,revision=excluded.revision,saved_at=excluded.saved_at,
              home=excluded.home,transition=excluded.transition`,
            [account.id,account.positionDistrict,account.position.x,account.position.z,account.yaw ?? 0,
             account.movement ? new Date(account.movement.timestamp) : null,account.revision ?? 0,
             new Date(account.savedAt ?? Date.now()),home,account.transition ?? null]);
          for (const [id,pose] of Object.entries(account.streetCars ?? {})) {
            const seat = account.streetSeat?.vehicleId === id ? account.streetSeat : null;
            if (isDeepStrictEqual(old?.streetCars?.[id],pose) && isDeepStrictEqual(old?.streetSeat,account.streetSeat)) continue;
            await client.query(`INSERT INTO street_vehicles VALUES($1,$2,$3,$4,$5,$6,$7,$8)
              ON CONFLICT(account_id,vehicle_id) DO UPDATE SET district=excluded.district,x=excluded.x,
              z=excluded.z,yaw=excluded.yaw,seat=excluded.seat,session_hash=excluded.session_hash`,
              [account.id,id,pose.districtId,pose.x,pose.z,pose.yaw,seat?.seat ?? null,seat?.session ?? null]);
          }
          if (!isDeepStrictEqual(old?.vehicleOccupancy,account.vehicleOccupancy)) {
            const seat = account.vehicleOccupancy;
            if (seat) await client.query('INSERT INTO estate_seats VALUES($1,$2,$3,$4)',
              [account.id,seat.instanceId,seat.districtId,new Date(seat.enteredAt)]);
            else await client.query('DELETE FROM estate_seats WHERE account_id=$1',[account.id]);
          }
          if (!old || !isDeepStrictEqual(old.profile,account.profile) || !isDeepStrictEqual(old.details,account.details)) {
            await client.query(`INSERT INTO player_profiles(account_id,appearance,details) VALUES($1,$2,$3)
              ON CONFLICT(account_id) DO UPDATE SET appearance=excluded.appearance,details=excluded.details`,
              [account.id,account.profile,account.details ?? {}]);
          }
          if (old && (old.password !== account.password || old.deletedAt !== account.deletedAt)) {
            await client.query('DELETE FROM sessions WHERE account_id=$1',[account.id]);
            await client.query('DELETE FROM account_tokens WHERE account_id=$1',[account.id]);
          }
          const items = a => [a.inventory, a.home.storage, a.wardrobe.owned];
          if (!old || !isDeepStrictEqual(items(old), items(account))) {
            await client.query('DELETE FROM player_items WHERE account_id=$1', [account.id]);
            const wardrobe = Object.fromEntries(account.wardrobe.owned.map(key => [key,1]));
            for (const [location, contents] of Object.entries({bag: account.inventory, home: account.home.storage, wardrobe})) {
              await client.query('INSERT INTO player_items SELECT $1,$2,key,value::integer FROM jsonb_each_text($3::jsonb)', [account.id, location, contents]);
            }
          }
          for (const transaction of entries) {
            await client.query(`
              INSERT INTO wallet_transactions(id, account_id, amount, transaction_type, description, attempt_id, created_at)
              VALUES($1, $2, $3, $4, $5, $6, to_timestamp($7 / 1000.0))
            `, [transaction.id, account.id, transaction.amount, transaction.type, transaction.description, transaction.attemptId ?? null, transaction.timestamp]);
          }
          const progress = account.progression;
          if (progress && !isDeepStrictEqual(old?.progression, progress)) {
            await client.query(`INSERT INTO player_progression(account_id,career_xp,reputation,last_mission_at)
              VALUES($1,$2,$3,$4) ON CONFLICT(account_id) DO UPDATE SET career_xp=excluded.career_xp,
              reputation=excluded.reputation,last_mission_at=excluded.last_mission_at`,
              [account.id,progress.careerXp,progress.reputation,progress.lastMissionAt ? new Date(progress.lastMissionAt) : null]);
          }
          if (account.employment && !isDeepStrictEqual(old?.employment, account.employment)) {
            await client.query(`INSERT INTO player_employment(account_id, career_id, title, salary, hired_at, next_salary_at, updated_at) VALUES($1, $2, $3, $4, to_timestamp($5 / 1000.0), to_timestamp($6 / 1000.0), now()) ON CONFLICT (account_id) DO UPDATE SET career_id = EXCLUDED.career_id, title = EXCLUDED.title, salary = EXCLUDED.salary, hired_at = EXCLUDED.hired_at, next_salary_at = EXCLUDED.next_salary_at, updated_at = now()`, [account.id, account.employment.careerId, account.employment.title, account.employment.salary, account.employment.hiredAt, account.employment.nextSalaryAt]);
          }
          for (const ownership of account.ownership.slice(old?.ownership.length ?? 0)) {
            await client.query(`INSERT INTO player_ownership(ownership_id, account_id, item_id, ownership_kind, item_name, purchased_at) VALUES($1, $2, $3, $4, $5, to_timestamp($6 / 1000.0))`, [ownership.ownershipId, account.id, ownership.itemId, ownership.kind, ownership.name, ownership.purchasedAt]);
          }
        }
        for (const key of Object.keys(before.sessions)) {
          if (!state.sessions[key]) await client.query('DELETE FROM sessions WHERE token_hash=$1',[key]);
        }
        for (const [key,s] of Object.entries(state.sessions)) {
          if (!before.sessions[key]) await client.query(
            "INSERT INTO sessions(token_hash,account_id,created_at,expires_at) VALUES($1,$2,$3,$3::timestamptz+interval '24 hours')",
            [key,s.accountId,new Date(s.createdAt)]);
        }
        for (const key of Object.keys(before.authTokens)) {
          if (!state.authTokens[key]) await client.query('DELETE FROM account_tokens WHERE token_hash=$1',[key]);
        }
        for (const [key,t] of Object.entries(state.authTokens)) {
          if (before.authTokens[key]) continue;
          await client.query('DELETE FROM account_tokens WHERE account_id=$1 AND purpose=$2',[t.accountId,t.type]);
          await client.query('INSERT INTO account_tokens VALUES($1,$2,$3,$4,$5)',
            [key,t.accountId,t.type,new Date(t.createdAt),new Date(t.expiresAt)]);
        }
        for (const [key, record] of Object.entries(state.idempotency)) {
          if (Object.hasOwn(before.idempotency, key)) continue;
          await client.query('INSERT INTO idempotency_keys VALUES($1,$2,$3,$4,to_timestamp($5 / 1000.0))',
            [key, key.split(':')[0], record.fingerprint, record.response, record.createdAt]);
          const receipt = record.response.receipt;
          if (receipt) await client.query('INSERT INTO purchase_receipts VALUES($1,$2,$3,$4)',
            [receipt.receiptId,key.split(':')[0],receipt.transactionId,receipt]);
        }
        for (const attempt of Object.values(state.jobs ?? {})) {
          if (isDeepStrictEqual(before.jobs[attempt.attemptId], attempt)) continue;
          await client.query(`INSERT INTO mission_attempts(attempt_id, account_id, mission_id, state, objective_index, payload, created_at, updated_at) VALUES($1, $2, $3, $4, $5, $6::jsonb, to_timestamp($7 / 1000.0), now()) ON CONFLICT (attempt_id) DO UPDATE SET state = EXCLUDED.state, objective_index = EXCLUDED.objective_index, payload = EXCLUDED.payload, updated_at = now()`, [attempt.attemptId, attempt.accountId, attempt.jobId, attempt.state, attempt.objectiveIndex ?? 0, JSON.stringify(attempt), attempt.acceptedAt ?? Date.now()]);
        }
        for (const event of state.securityEvents ?? []) {
          await client.query(`INSERT INTO security_events(id, account_id, event_type, ip_address, metadata, created_at) VALUES($1, $2, $3, $4, $5::jsonb, to_timestamp($6 / 1000.0)) ON CONFLICT (id) DO NOTHING`, [event.id, event.accountId, event.type, event.ip, JSON.stringify(event.metadata ?? {}), event.timestamp]);
        }
    },
    async reconcile() {
      const result = await query(`
        SELECT a.id, a.wallet, COALESCE(SUM(w.amount), 0)::bigint AS ledger_balance
        FROM accounts a LEFT JOIN wallet_transactions w ON w.account_id = a.id
        GROUP BY a.id, a.wallet
        ORDER BY a.id
      `);
      return result.rows.map((row) => ({ accountId: row.id, wallet: Number(row.wallet), ledgerBalance: Number(row.ledger_balance), balanced: Number(row.wallet) === Number(row.ledger_balance) }));
    },
    async recordMetric(name, value) {
      await query('INSERT INTO operational_metrics(metric_name, metric_value) VALUES($1, $2)', [name, value]);
    },
    async consumeRateLimit(key, limit, windowMs) {
      const result = await query(`
        INSERT INTO rate_limit_buckets(bucket_key, window_started_at, request_count, updated_at)
        VALUES($1, now(), 1, now())
        ON CONFLICT (bucket_key) DO UPDATE SET
          window_started_at = CASE WHEN rate_limit_buckets.window_started_at <= now() - ($3 * interval '1 millisecond') THEN now() ELSE rate_limit_buckets.window_started_at END,
          request_count = CASE WHEN rate_limit_buckets.window_started_at <= now() - ($3 * interval '1 millisecond') THEN 1 ELSE rate_limit_buckets.request_count + 1 END,
          updated_at = now()
        RETURNING request_count <= $2 AS allowed
      `, [key, limit, windowMs]);
      return Boolean(result.rows[0]?.allowed);
    },
    async close() { await pool.end(); },
  };
}

export function databaseBackupPath() {
  return resolve(process.env.DB_BACKUP_DIR ?? 'data/backups');
}
