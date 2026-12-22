/**
 * Who may change what at the same time (INT-01). There is one lock per player, the advisory lock game-actions:<account>,
 * and every action, clock report, position and taxi step takes its player's lock before it touches any row.
 *
 * An action between two players (friends, blocks, home sharing, rent help, shared activities) takes BOTH players' locks,
 * in one fixed order, before it reads or locks anything else. That is what makes a deadlock between two players
 * impossible: before INT-01 each action locked its own wallet first and the other player second, so two players acting
 * on each other each held what the other was waiting for.
 *
 * The other player is looked up before the locks are taken, from ids that never change owner (a share's owner and guest,
 * a request's two players, an activity's members). Everything that decides the action is read again under the locks.
 */
const KEY = 'game-actions:';

/** Which players' locks each open transaction holds. */
const held = new WeakMap();

/** Takes these players' locks, always in the same order (by lock number, so equal numbers cannot cross either). */
export async function lockPlayers(tx, ids) {
  await tx.query(`SELECT pg_advisory_xact_lock(k) FROM
    (SELECT DISTINCT hashtext(x) AS k FROM unnest($1::text[]) AS x ORDER BY k) AS ordered`, [ids.map((id) => KEY + id)]);
  held.set(tx, new Set(ids));
}

/** The other player was not known when the locks were taken (they have only just appeared): run the action again. */
export class PartnerChanged extends Error {}

/** For code that changes two players' things: both locks must already be held (actions.mjs takes them). */
export function requireLocks(tx, ...ids) {
  const mine = held.get(tx);
  if (!mine || ids.some((id) => !mine.has(id))) throw new PartnerChanged('This action needs both players\' locks.');
}

const text = (params, key) => (typeof params[key] === 'string' ? params[key] : '');
const byName = async (tx, id, params) =>
  (await tx.query('SELECT id FROM accounts WHERE lower(username) = lower($1) AND deleted_at IS NULL', [text(params, 'username')])).rows[0]?.id;
const byRequest = async (tx, id, params) => (await tx.query(`SELECT CASE WHEN from_id = $2 THEN to_id ELSE from_id END AS id
  FROM player_friend_requests WHERE request_id = $1 AND $2 IN (from_id, to_id)`, [text(params, 'requestId'), id])).rows[0]?.id;
const byShare = async (tx, id, params) => (await tx.query(`SELECT CASE WHEN owner_id = $2 THEN guest_id ELSE owner_id END AS id
  FROM home_shares WHERE share_id = $1 AND $2 IN (owner_id, guest_id)`, [text(params, 'shareId'), id])).rows[0]?.id;
const byActivity = async (tx, id, params) => (await tx.query(`SELECT o.account_id AS id FROM shared_activity_members m
  JOIN shared_activity_members o USING (activity_id) WHERE m.activity_id = $1 AND m.account_id = $2 AND o.account_id <> $2`,
[text(params, 'activityId'), id])).rows[0]?.id;

const byTransfer = async (tx, id, params) =>
  (await tx.query('SELECT to_id AS id FROM player_transfers WHERE transfer_id = $1 AND from_id = $2', [text(params, 'transferId'), id])).rows[0]?.id;

/** Every action that changes something of another player's, and how to find that player. */
const PARTNER = {
  'friend.invite': byName, 'friend.remove': byName, 'friend.answer': byRequest, 'friend.cancel': byRequest,
  'player.block': byName,
  'home.share': byName, 'home.share_answer': byShare, 'home.share_update': byShare, 'home.share_end': byShare, 'home.help_rent': byShare,
  'activity.invite': byName, 'activity.answer': byActivity, 'activity.collect': byActivity, 'activity.deliver': byActivity,
  'activity.leave': byActivity,
  'transfer.prepare': byName, 'transfer.confirm': byTransfer,
};

/** The locks for one action: the player's, and the other player's when there is one. */
export async function lockForAction(tx, id, kind, params) {
  const other = await PARTNER[kind]?.(tx, id, params);
  await lockPlayers(tx, other && other !== id ? [id, other] : [id]);
}
