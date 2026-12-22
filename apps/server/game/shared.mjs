/**
 * Shared activities between two players (roadmap M5, interface I-16 without live presence; docs/SOCIAL_BUSINESS_SERVER_M5.md).
 * The first is the paired parcel run: a player invites a friend, the friend accepts within 10 minutes, then each
 * collects and delivers a parcel for Mama Chidi's. Each player is paid the job's wage exactly once, as one ledger entry
 * with a fixed id (tx_shared_<activity>_<account>), however often a request is retried or from how many servers.
 * Either player can leave at any time (the one who leaves is not paid; the other may still finish), block or report.
 */
import { randomUUID } from 'node:crypto';
import { RequestError } from '../accounts.mjs';
import { JOBS } from './catalogue.mjs';
import { Rejection, postWallet } from './wallet.mjs';
import { requireLocks } from './locks.mjs';
import { areFriends, mayInvite } from './social.mjs';
import { requireParcelWork, requireDelivery } from './parcels.mjs';
import { recordPaid } from './rules.mjs';
import { PARCEL_COUNTERS, PARCEL_RADIUS_M, requireAt, travelledSince } from './places.mjs';

export const INVITE_MINUTES = 10;
export const ACTIVITIES = Object.freeze({
  parcel_pair: Object.freeze({ kind: 'parcel_pair', title: 'Parcel run for two', job: JOBS.job_parcel_01, reward: JOBS.job_parcel_01.wage }),
});

const text = (params, key) => (typeof params[key] === 'string' ? params[key] : '');
const profileOf = async (tx, id) => (await tx.query('SELECT id, username, age FROM accounts WHERE id = $1', [id])).rows[0];

/** Invitations past their time become expired (checked whenever an activity is read). */
async function expire(tx, activityId) {
  await tx.query(`UPDATE shared_activities SET status = 'expired', updated_at = clock_timestamp()
    WHERE activity_id = $1 AND status = 'invited' AND expires_at <= clock_timestamp()`, [activityId]);
}

async function activityFor(tx, id, params) {
  const activityId = text(params, 'activityId');
  const { rows: [m] } = await tx.query('SELECT * FROM shared_activity_members WHERE activity_id = $1 AND account_id = $2', [activityId, id]);
  if (!m) throw new Rejection('no_such_activity', 'That activity is not yours.');
  const { rows: members } = await tx.query('SELECT account_id FROM shared_activity_members WHERE activity_id = $1', [activityId]);
  const other = members.find((x) => x.account_id !== id)?.account_id;
  if (other) requireLocks(tx, id, other);
  await expire(tx, activityId);
  const { rows: [a] } = await tx.query('SELECT * FROM shared_activities WHERE activity_id = $1 FOR UPDATE', [activityId]);
  const { rows: [me] } = await tx.query('SELECT * FROM shared_activity_members WHERE activity_id = $1 AND account_id = $2 FOR UPDATE', [activityId, id]);
  return { a, me, other };
}

async function setMember(tx, activityId, accountId, state, rewardId = null) {
  await tx.query(`UPDATE shared_activity_members SET state = $3, reward_transaction_id = coalesce($4, reward_transaction_id),
    updated_at = clock_timestamp() WHERE activity_id = $1 AND account_id = $2`, [activityId, accountId, state, rewardId]);
}

/** Closes the activity once nobody is still taking part. */
async function settle(tx, activityId) {
  const { rows } = await tx.query('SELECT state FROM shared_activity_members WHERE activity_id = $1', [activityId]);
  if (rows.some((r) => ['joined', 'collected'].includes(r.state))) return;
  const finished = rows.some((r) => r.state === 'delivered');
  await tx.query(`UPDATE shared_activities SET status = $2, updated_at = clock_timestamp() WHERE activity_id = $1 AND status = 'active'`,
    [activityId, finished ? 'finished' : 'cancelled']);
}

export async function invite(tx, id, params) {
  const kind = text(params, 'kind') || 'parcel_pair';
  const spec = ACTIVITIES[kind];
  if (!spec) throw new RequestError(400, 'That activity does not exist.');
  const username = text(params, 'username');
  const { rows: [row] } = await tx.query('SELECT id FROM accounts WHERE lower(username) = lower($1) AND deleted_at IS NULL', [username]);
  if (!row || row.id === id) throw new Rejection('no_such_player', 'There is no other player with that name.');
  requireLocks(tx, id, row.id);
  const [me, other] = [await profileOf(tx, id), await profileOf(tx, row.id)];
  await mayInvite(tx, me, other);
  if (!(await areFriends(tx, id, other.id))) throw new Rejection('not_friends', 'Invite friends to an activity.');
  await requireParcelWork(tx, id);
  const busy = await tx.query(`SELECT 1 FROM shared_activity_members m JOIN shared_activities s USING (activity_id)
    WHERE m.account_id = ANY($1) AND m.state IN ('invited', 'joined', 'collected')
      AND (s.status = 'active' OR (s.status = 'invited' AND s.expires_at > clock_timestamp()))`, [[id, other.id]]);
  if (busy.rows.length) throw new Rejection('already_busy', 'One of you is already in an activity.');
  const activityId = 'act2_' + randomUUID();
  await tx.query(`INSERT INTO shared_activities(activity_id, kind, host_id, status, expires_at)
    VALUES ($1, $2, $3, 'invited', clock_timestamp() + make_interval(mins => $4))`, [activityId, kind, id, INVITE_MINUTES]);
  await tx.query(`INSERT INTO shared_activity_members(activity_id, account_id, role, state) VALUES ($1, $2, 'host', 'joined'), ($1, $3, 'guest', 'invited')`,
    [activityId, id, other.id]);
  return { activityId, kind, status: 'invited', with: other.username, expiresInMinutes: INVITE_MINUTES };
}

export async function answer(tx, id, params) {
  if (typeof params.accept !== 'boolean') throw new RequestError(400, 'Answer with accept true or false.');
  const { a, me, other } = await activityFor(tx, id, params);
  if (me.role !== 'guest' || me.state !== 'invited') throw new Rejection('not_invited', 'You have no open invitation to this activity.');
  if (a.status === 'expired') throw new Rejection('expired', 'The invitation ran out of time.');
  if (a.status !== 'invited') throw new Rejection('activity_closed', 'This activity is no longer open.');
  if (params.accept) {
    await mayInvite(tx, await profileOf(tx, id), await profileOf(tx, other));
    await requireParcelWork(tx, id);
  }
  await setMember(tx, a.activity_id, id, params.accept ? 'joined' : 'declined');
  await tx.query(`UPDATE shared_activities SET status = $2, updated_at = clock_timestamp() WHERE activity_id = $1`,
    [a.activity_id, params.accept ? 'active' : 'cancelled']);
  return { activityId: a.activity_id, status: params.accept ? 'active' : 'declined' };
}

export async function collect(tx, id, params) {
  const { a, me } = await activityFor(tx, id, params);
  if (a.status !== 'active') throw new Rejection('not_active', 'This activity is not under way.');
  const world = await requireAt(tx, id, PARCEL_COUNTERS, PARCEL_RADIUS_M, "Go to Mama Chidi's counter for the parcel.");
  // a parcel taken before map travel does not count: it can be collected again
  if (me.state !== 'joined' && !(me.state === 'collected' && travelledSince(world, me.updated_at))) {
    throw new Rejection('wrong_step', me.state === 'collected' ? 'You already have your parcel.' : 'You cannot collect now.');
  }
  await setMember(tx, a.activity_id, id, 'collected');
  return { activityId: a.activity_id, state: 'collected' };
}

export async function deliver(tx, id, params) {
  const { a, me } = await activityFor(tx, id, params);
  if (me.state === 'delivered') throw new Rejection('already_paid', 'You have delivered and been paid.');
  if (a.status !== 'active') throw new Rejection('not_active', 'This activity is not under way.');
  if (me.state !== 'collected') throw new Rejection('wrong_step', 'Collect your parcel first.');
  await requireDelivery(tx, id, me.updated_at);
  const spec = ACTIVITIES[a.kind];
  const paid = await postWallet(tx, id, { id: `tx_shared_${a.activity_id}_${id}`, amount: spec.reward,
    description: 'Wage: ' + spec.title, metadata: { activityId: a.activity_id, jobId: spec.job.id } });
  await recordPaid(tx, id, 'parcel', a.activity_id, spec.reward);
  await setMember(tx, a.activity_id, id, 'delivered', paid.transactionId);
  await settle(tx, a.activity_id);
  return { activityId: a.activity_id, state: 'delivered', wage: spec.reward };
}

export async function leave(tx, id, params) {
  const { a, me } = await activityFor(tx, id, params);
  if (['delivered', 'left', 'declined'].includes(me.state)) throw new Rejection('not_taking_part', 'You are not taking part any more.');
  await setMember(tx, a.activity_id, id, 'left');
  if (a.status === 'invited') {
    await tx.query(`UPDATE shared_activities SET status = 'cancelled', updated_at = clock_timestamp() WHERE activity_id = $1`, [a.activity_id]);
  } else {
    await settle(tx, a.activity_id);
  }
  return { activityId: a.activity_id, state: 'left' };
}

/** The player's activities (recent and open), with the other player's public name and both players' steps. */
export async function activities(tx, id) {
  const { rows } = await tx.query(`SELECT s.activity_id FROM shared_activity_members m JOIN shared_activities s USING (activity_id)
    WHERE m.account_id = $1 ORDER BY s.created_at DESC LIMIT 10`, [id]);
  const out = [];
  for (const { activity_id: activityId } of rows) {
    await expire(tx, activityId);
    const { rows: [a] } = await tx.query('SELECT * FROM shared_activities WHERE activity_id = $1', [activityId]);
    const { rows: members } = await tx.query(`SELECT m.role, m.state, x.username, m.account_id = $2 AS me
      FROM shared_activity_members m JOIN accounts x ON x.id = m.account_id WHERE m.activity_id = $1 ORDER BY m.role DESC`, [activityId, id]);
    out.push({ activityId, kind: a.kind, title: ACTIVITIES[a.kind].title, status: a.status,
      members: members.map((m) => ({ username: m.username, role: m.role, state: m.state, me: m.me })) });
  }
  return out;
}

/** Parcels this player has delivered in shared runs (for achievements). */
export const sharedDeliveries = async (tx, id) =>
  Number((await tx.query(`SELECT count(*)::int AS n FROM shared_activity_members WHERE account_id = $1 AND state = 'delivered'`, [id])).rows[0].n);
