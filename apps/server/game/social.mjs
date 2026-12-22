/**
 * Social life and households on the server (roadmap M5, interface I-13; docs/SOCIAL_BUSINESS_SERVER_M5.md): profiles,
 * friends, blocks, mutes, reports, relationships with non-player characters, and sharing a home with a friend.
 *
 * Rules (MAC M5):
 *  - other players see only a player's public name (their username), never their full name, age, location or email;
 *  - an account whose age is not known makes no connection with any player (no friends, shared homes or activities)
 *    until its age is established (owner, 22 Dec 2026); an adult and a player under 18 never connect; romance
 *    needs an adult player who is not in family-safe mode;
 *  - declining anything (a friend, a neighbour, a companion) costs nothing: no money, reputation, job or achievement
 *    reads these records;
 *  - a block cancels everything pending between the two players, ends their friendship and home sharing, and stops
 *    every invitation both ways;
 *  - sharing a home grants each permission explicitly; all are off by default.
 * Every function runs inside a game action's transaction (actions.mjs), after the actor's lock. Work that changes two
 * players runs with both players' locks held (locks.mjs).
 */
import { randomUUID } from 'node:crypto';
import { RequestError } from '../accounts.mjs';
import { HOMES } from './ownershipCatalogue.mjs';
import { receipt } from './ownership.mjs';
import { requireLocks } from './locks.mjs';
import { Rejection, postWallet } from './wallet.mjs';
import { NEIGHBOUR_ROSTER } from '../../client/src/gameplay/housing.ts';
import { COMPANIONS } from '../../client/src/gameplay/romanceCore.ts';

export const ADULT_AGE = 18;
export const REPORT_CATEGORIES = Object.freeze(['harassment', 'cheating', 'offensive_name', 'unsafe_for_minors', 'spam', 'other']);
/** Non-player characters the player can befriend or date: the game's own lists (housing.ts, romanceCore.ts). */
export const NPCS = Object.freeze(Object.fromEntries([
  ...NEIGHBOUR_ROSTER.map((n) => [n.id, 'neighbour']),
  ...COMPANIONS.map((c) => [c.id, 'companion']),
]));

const text = (params, key) => (typeof params[key] === 'string' ? params[key] : '');
export const ageCategory = (age) => (Number.isInteger(age) ? (age >= ADULT_AGE ? 'adult' : 'minor') : 'unknown');
const sameAgeGroup = (a, b) => ageCategory(a) === ageCategory(b);

async function profile(tx, accountId) {
  const { rows: [p] } = await tx.query(`SELECT a.id, a.username, a.age, coalesce(p.family_safe, false) AS family_safe,
      coalesce(p.discoverable, true) AS discoverable, coalesce(p.friend_requests, 'anyone') AS friend_requests
    FROM accounts a LEFT JOIN player_social_settings p ON p.account_id = a.id WHERE a.id = $1 AND a.deleted_at IS NULL`, [accountId]);
  return p;
}

/** Another player by public name, as the actor may address them. */
async function otherPlayer(tx, actorId, params) {
  const username = text(params, 'username');
  if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) throw new RequestError(400, 'Name a player by their username.');
  const { rows: [row] } = await tx.query('SELECT id FROM accounts WHERE lower(username) = lower($1) AND deleted_at IS NULL', [username]);
  if (!row || row.id === actorId) throw new Rejection('no_such_player', 'There is no other player with that name.');
  return profile(tx, row.id);
}

const blockedBetween = async (tx, a, b) =>
  (await tx.query('SELECT 1 FROM player_blocks WHERE (account_id = $1 AND blocked_id = $2) OR (account_id = $2 AND blocked_id = $1)', [a, b])).rows.length > 0;
export const areFriends = async (tx, a, b) =>
  (await tx.query('SELECT 1 FROM player_friends WHERE account_id = $1 AND friend_id = $2', [a, b])).rows.length > 0;

/** The checks every invitation between two players passes: not blocked, same age group. */
export async function mayInvite(tx, me, other) {
  if (await blockedBetween(tx, me.id, other.id)) throw new Rejection('blocked', 'You cannot invite this player.');
  // unknown age first: such an account connects with nobody, adult or minor, until its age is set
  if (ageCategory(me.age) === 'unknown') throw new Rejection('age_unknown', 'Set your age before connecting with other players.');
  if (ageCategory(other.age) === 'unknown') throw new Rejection('age_unknown', 'This player cannot connect yet.');
  if (!sameAgeGroup(me.age, other.age)) throw new Rejection('age_group', 'Adults and players under 18 cannot invite each other.');
}

// ---- profile ----

export async function setProfile(tx, id, params) {
  const allowed = ['familySafe', 'discoverable', 'friendRequests'];
  if (Object.keys(params).some((k) => !allowed.includes(k))) throw new RequestError(400, 'Profile settings are familySafe, discoverable and friendRequests.');
  const p = await profile(tx, id);
  const next = {
    familySafe: params.familySafe ?? p.family_safe,
    discoverable: params.discoverable ?? p.discoverable,
    friendRequests: params.friendRequests ?? p.friend_requests,
  };
  if (typeof next.familySafe !== 'boolean' || typeof next.discoverable !== 'boolean' || !['anyone', 'nobody'].includes(next.friendRequests)) {
    throw new RequestError(400, 'familySafe and discoverable are true or false; friendRequests is anyone or nobody.');
  }
  await tx.query(`INSERT INTO player_social_settings(account_id, family_safe, discoverable, friend_requests) VALUES ($1, $2, $3, $4)
    ON CONFLICT (account_id) DO UPDATE SET family_safe = $2, discoverable = $3, friend_requests = $4, updated_at = clock_timestamp()`,
  [id, next.familySafe, next.discoverable, next.friendRequests]);
  return next;
}

// ---- friends ----

export async function inviteFriend(tx, id, params) {
  const me = await profile(tx, id);
  const other = await otherPlayer(tx, id, params);
  requireLocks(tx, id, other.id);
  await mayInvite(tx, me, other);
  if (await areFriends(tx, id, other.id)) throw new Rejection('already_friends', 'You are already friends.');
  const { rows: [open] } = await tx.query(`SELECT request_id, from_id FROM player_friend_requests WHERE status = 'pending'
    AND least(from_id, to_id) = least($1, $2) AND greatest(from_id, to_id) = greatest($1, $2) FOR UPDATE`, [id, other.id]);
  if (open?.from_id === id) throw new Rejection('already_invited', 'Your request is waiting for an answer.');
  if (open) return answerRequest(tx, id, { requestId: open.request_id, accept: true }); // they asked you first: accepted
  if (other.friend_requests === 'nobody') throw new Rejection('not_accepting', 'This player is not taking friend requests.');
  const requestId = 'fr_' + randomUUID();
  await tx.query(`INSERT INTO player_friend_requests(request_id, from_id, to_id, status) VALUES ($1, $2, $3, 'pending')`, [requestId, id, other.id]);
  return { requestId, status: 'pending', to: other.username };
}

export async function answerRequest(tx, id, params) {
  const requestId = text(params, 'requestId');
  if (typeof params.accept !== 'boolean') throw new RequestError(400, 'Answer a friend request with accept true or false.');
  const { rows: [r] } = await tx.query(`SELECT * FROM player_friend_requests WHERE request_id = $1 AND to_id = $2`, [requestId, id]);
  if (!r) throw new Rejection('no_such_request', 'That friend request is not for you.');
  requireLocks(tx, id, r.from_id);
  const { rows: [fresh] } = await tx.query('SELECT status FROM player_friend_requests WHERE request_id = $1 FOR UPDATE', [requestId]);
  if (fresh.status !== 'pending') throw new Rejection('request_closed', 'That friend request is no longer open.');
  if (params.accept) await mayInvite(tx, await profile(tx, id), await profile(tx, r.from_id));
  const status = params.accept ? 'accepted' : 'declined';
  await tx.query(`UPDATE player_friend_requests SET status = $2, decided_at = clock_timestamp() WHERE request_id = $1`, [requestId, status]);
  if (params.accept) {
    await tx.query(`INSERT INTO player_friends(account_id, friend_id) VALUES ($1, $2), ($2, $1) ON CONFLICT DO NOTHING`, [id, r.from_id]);
  }
  return { requestId, status };
}

export async function cancelRequest(tx, id, params) {
  const requestId = text(params, 'requestId');
  const { rows: [r] } = await tx.query(`SELECT to_id FROM player_friend_requests WHERE request_id = $1 AND from_id = $2`, [requestId, id]);
  if (!r) throw new Rejection('no_such_request', 'That friend request is not yours.');
  requireLocks(tx, id, r.to_id);
  const { rowCount } = await tx.query(`UPDATE player_friend_requests SET status = 'cancelled', decided_at = clock_timestamp()
    WHERE request_id = $1 AND status = 'pending'`, [requestId]);
  if (!rowCount) throw new Rejection('request_closed', 'That friend request is no longer open.');
  return { requestId, status: 'cancelled' };
}

/** Ends what two players share: friendship, open requests, home shares and invitations to activities. */
async function separate(tx, a, b) {
  await tx.query('DELETE FROM player_friends WHERE (account_id = $1 AND friend_id = $2) OR (account_id = $2 AND friend_id = $1)', [a, b]);
  await tx.query(`UPDATE player_friend_requests SET status = 'cancelled', decided_at = clock_timestamp() WHERE status = 'pending'
    AND least(from_id, to_id) = least($1, $2) AND greatest(from_id, to_id) = greatest($1, $2)`, [a, b]);
  await tx.query('DELETE FROM home_shares WHERE (owner_id = $1 AND guest_id = $2) OR (owner_id = $2 AND guest_id = $1)', [a, b]);
  // an invitation not yet taken up is withdrawn; an activity already under way continues, each player for themself
  await tx.query(`UPDATE shared_activities s SET status = 'cancelled', updated_at = clock_timestamp() WHERE s.status = 'invited'
    AND EXISTS (SELECT 1 FROM shared_activity_members m WHERE m.activity_id = s.activity_id AND m.account_id = $1)
    AND EXISTS (SELECT 1 FROM shared_activity_members m WHERE m.activity_id = s.activity_id AND m.account_id = $2)`, [a, b]);
}

export async function unfriend(tx, id, params) {
  const other = await otherPlayer(tx, id, params);
  requireLocks(tx, id, other.id);
  if (!(await areFriends(tx, id, other.id))) throw new Rejection('not_friends', 'You are not friends.');
  await separate(tx, id, other.id);
  return { username: other.username, friends: false };
}

export async function block(tx, id, params) {
  const other = await otherPlayer(tx, id, params);
  requireLocks(tx, id, other.id);
  await tx.query('INSERT INTO player_blocks(account_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, other.id]);
  await separate(tx, id, other.id);
  return { username: other.username, blocked: true };
}

export async function unblock(tx, id, params) {
  const other = await otherPlayer(tx, id, params);
  const { rowCount } = await tx.query('DELETE FROM player_blocks WHERE account_id = $1 AND blocked_id = $2', [id, other.id]);
  if (!rowCount) throw new Rejection('not_blocked', 'You have not blocked this player.');
  return { username: other.username, blocked: false };
}

export async function mute(tx, id, params, on) {
  const other = await otherPlayer(tx, id, params);
  if (on) await tx.query('INSERT INTO player_mutes(account_id, muted_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, other.id]);
  else await tx.query('DELETE FROM player_mutes WHERE account_id = $1 AND muted_id = $2', [id, other.id]);
  return { username: other.username, muted: on };
}

export async function report(tx, id, params) {
  const other = await otherPlayer(tx, id, params);
  const category = text(params, 'category');
  if (!REPORT_CATEGORIES.includes(category)) throw new RequestError(400, 'Choose a report category: ' + REPORT_CATEGORIES.join(', ') + '.');
  const note = params.note === undefined ? null : text(params, 'note');
  if (note !== null && (note.length < 1 || note.length > 500)) throw new RequestError(400, 'A report note is 1 to 500 characters.');
  const context = params.context ?? {};
  if (!context || typeof context !== 'object' || Array.isArray(context) || JSON.stringify(context).length > 1000) {
    throw new RequestError(400, 'Report context is a small object (where and what).');
  }
  const reportId = 'rep_' + randomUUID();
  await tx.query(`INSERT INTO player_reports(report_id, reporter_id, reported_id, category, context, note) VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [reportId, id, other.id, category, JSON.stringify(context), note]);
  return { reportId, status: 'open' };
}

// ---- non-player characters ----

/**
 * The player's answer to a neighbour ("Be friends?") or a companion. Declining is recorded and nothing else changes.
 * Romance (a companion) needs an adult player not in family-safe mode.
 */
export async function answerNpc(tx, id, params) {
  const npcId = text(params, 'npcId');
  const kind = Object.hasOwn(NPCS, npcId) ? NPCS[npcId] : null;
  if (!kind) throw new Rejection('no_such_person', 'That person is not in the game.');
  const answer = text(params, 'answer');
  const allowed = kind === 'neighbour' ? ['friend', 'declined'] : ['dating', 'declined', 'ended'];
  if (!allowed.includes(answer)) throw new RequestError(400, `Answer with ${allowed.join(' or ')}.`);
  if (kind === 'companion' && answer === 'dating') {
    const me = await profile(tx, id);
    if (ageCategory(me.age) !== 'adult') throw new Rejection('adults_only', 'Dating is for adult players.');
    if (me.family_safe) throw new Rejection('family_safe', 'Family-safe mode is on.');
  }
  const warmth = answer === 'friend' || answer === 'dating' ? 10 : 0;
  const { rows: [row] } = await tx.query(`INSERT INTO npc_relationships(account_id, npc_id, kind, status, familiarity, trust, history)
      VALUES ($1, $2, $3, $4, $5, $5, jsonb_build_array(jsonb_build_object('answer', $4::text, 'at', clock_timestamp())))
    ON CONFLICT (account_id, npc_id) DO UPDATE SET status = $4,
      familiarity = least(100, npc_relationships.familiarity + $5), trust = least(100, npc_relationships.trust + $5),
      history = (CASE WHEN jsonb_array_length(npc_relationships.history) >= 20 THEN npc_relationships.history #- '{0}'
        ELSE npc_relationships.history END) || jsonb_build_array(jsonb_build_object('answer', $4::text, 'at', clock_timestamp())),
      updated_at = clock_timestamp()
    RETURNING status, familiarity, trust`, [id, npcId, kind, answer, warmth]);
  return { npcId, kind, status: row.status, familiarity: row.familiarity, trust: row.trust };
}

// ---- sharing a home ----

const PERMISSIONS = ['enter', 'decorate', 'payRent'];
function permissionsOf(params) {
  const p = params.permissions ?? {};
  if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).some((k) => !PERMISSIONS.includes(k))
      || Object.values(p).some((v) => typeof v !== 'boolean')) {
    throw new RequestError(400, 'Permissions are enter, decorate and payRent, each true or false.');
  }
  return { enter: p.enter === true, decorate: p.decorate === true, payRent: p.payRent === true };
}
const shareView = (s, names = {}) => ({ shareId: s.share_id, homeId: s.home_id, status: s.status,
  owner: names[s.owner_id], guest: names[s.guest_id],
  permissions: { enter: s.can_enter, decorate: s.can_decorate, payRent: s.can_pay_rent } });

/** Invite a friend to a home you rent or own, with the permissions you choose (all off unless given). */
export async function shareHome(tx, id, params) {
  const homeId = text(params, 'homeId');
  const permissions = permissionsOf(params);
  const me = await profile(tx, id);
  const other = await otherPlayer(tx, id, params);
  requireLocks(tx, id, other.id);
  if (!(await tx.query('SELECT 1 FROM player_homes WHERE account_id = $1 AND home_id = $2', [id, homeId])).rows.length) {
    throw new Rejection('not_your_home', 'You can only share a home you rent or own.');
  }
  await mayInvite(tx, me, other);
  if (!(await areFriends(tx, id, other.id))) throw new Rejection('not_friends', 'You can share a home with friends only.');
  const shareId = 'share_' + randomUUID();
  const { rows: [row] } = await tx.query(`INSERT INTO home_shares(share_id, owner_id, home_id, guest_id, status, can_enter, can_decorate, can_pay_rent)
      VALUES ($1, $2, $3, $4, 'invited', $5, $6, $7) ON CONFLICT (owner_id, home_id, guest_id) DO NOTHING RETURNING *`,
  [shareId, id, homeId, other.id, permissions.enter, permissions.decorate, permissions.payRent]);
  if (!row) throw new Rejection('already_shared', 'This home is already shared with that player.');
  return shareView(row, { [id]: me.username, [other.id]: other.username });
}

async function share(tx, shareId) {
  const { rows: [s] } = await tx.query('SELECT * FROM home_shares WHERE share_id = $1', [shareId]);
  return s;
}

export async function answerShare(tx, id, params) {
  const s = await share(tx, text(params, 'shareId'));
  if (!s || s.guest_id !== id) throw new Rejection('no_such_share', 'That invitation is not for you.');
  if (typeof params.accept !== 'boolean') throw new RequestError(400, 'Answer with accept true or false.');
  requireLocks(tx, id, s.owner_id);
  if (s.status !== 'invited') throw new Rejection('share_closed', 'That invitation is no longer open.');
  if (!params.accept) {
    await tx.query('DELETE FROM home_shares WHERE share_id = $1', [s.share_id]);
    return { shareId: s.share_id, status: 'declined' };
  }
  await tx.query(`UPDATE home_shares SET status = 'active', updated_at = clock_timestamp() WHERE share_id = $1`, [s.share_id]);
  return { shareId: s.share_id, status: 'active' };
}

/** The owner changes the permissions; only the owner can. */
export async function updateShare(tx, id, params) {
  const s = await share(tx, text(params, 'shareId'));
  if (!s || s.owner_id !== id) throw new Rejection('not_owner', 'Only the home\'s owner changes its permissions.');
  requireLocks(tx, id, s.guest_id); // a permission taken away applies to every payment after it
  const p = permissionsOf(params);
  await tx.query(`UPDATE home_shares SET can_enter = $2, can_decorate = $3, can_pay_rent = $4, updated_at = clock_timestamp() WHERE share_id = $1`,
    [s.share_id, p.enter, p.decorate, p.payRent]);
  return { shareId: s.share_id, permissions: p };
}

/** The owner revokes, or the guest leaves: either side ends the share at any time. */
export async function endShare(tx, id, params) {
  const s = await share(tx, text(params, 'shareId'));
  if (!s || (s.owner_id !== id && s.guest_id !== id)) throw new Rejection('no_such_share', 'That share is not yours.');
  requireLocks(tx, s.owner_id, s.guest_id);
  await tx.query('DELETE FROM home_shares WHERE share_id = $1', [s.share_id]);
  return { shareId: s.share_id, ended: true, by: s.owner_id === id ? 'owner' : 'guest' };
}

/** What a player may do in another player's home (for the client's door and decorate checks). */
export async function accessTo(tx, id, ownerId, homeId) {
  if (ownerId === id) return { enter: true, decorate: true, payRent: true };
  const { rows: [s] } = await tx.query(`SELECT * FROM home_shares WHERE owner_id = $1 AND home_id = $2 AND guest_id = $3 AND status = 'active'`, [ownerId, homeId, id]);
  return s ? { enter: s.can_enter, decorate: s.can_decorate, payRent: s.can_pay_rent } : { enter: false, decorate: false, payRent: false };
}

/**
 * A guest with the rent permission puts money towards the owner's rent: it moves from the guest's wallet to the
 * owner's in one action (two ledger entries with ids from this action, and a receipt for each), and the owner's next
 * rent step can use it. All the help given towards one week's rent never comes to more than that week's rent: each
 * entry records the tenancy and the day the rent is due, and what is left is counted from them.
 */
export async function helpRent(tx, id, params, actionId) {
  const amount = params.amount;
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000) throw new RequestError(400, 'Help with a whole amount of naira, ₦100 or more.');
  const s = await share(tx, text(params, 'shareId'));
  if (!s || s.guest_id !== id || s.status !== 'active') throw new Rejection('no_such_share', 'You are not living in that home.');
  requireLocks(tx, id, s.owner_id);
  if (!s.can_pay_rent) throw new Rejection('no_permission', 'The owner has not allowed you to help with the rent.');
  const { rows: [home] } = await tx.query(`SELECT tenure, tenancy, paid_through FROM player_homes WHERE account_id = $1 AND home_id = $2`, [s.owner_id, s.home_id]);
  if (home?.tenure !== 'rent') throw new Rejection('no_rent', 'That home has no rent to pay.');
  const { weeklyRent, name } = HOMES[s.home_id];
  const dueDay = home.paid_through + 1;
  // money in only: the owner's own help to someone else can carry the same name (every starter home's tenancy is alike)
  const { rows: [{ given }] } = await tx.query(`SELECT coalesce(sum(amount), 0)::bigint AS given FROM wallet_transactions
    WHERE account_id = $1 AND amount > 0 AND metadata->>'rentHelp' = $2`, [s.owner_id, home.tenancy + ':d' + dueDay]);
  const remaining = weeklyRent - Number(given);
  if (amount > remaining) {
    throw new Rejection('rent_overpaid', remaining > 0 ? `Only ₦${remaining} of this rent is left to pay.` : 'This rent is already covered.',
      { remaining, weeklyRent, dueDay });
  }
  if (amount < Math.min(100, remaining)) throw new RequestError(400, 'Help with ₦100 or more.');
  const [me, owner] = [await profile(tx, id), await profile(tx, s.owner_id)];
  const metadata = { shareId: s.share_id, homeId: s.home_id, dueDay, rentHelp: home.tenancy + ':d' + dueDay };
  const paid = await postWallet(tx, id, { id: `tx_${actionId}_out`, amount: -amount, description: 'Rent help for ' + owner.username, metadata });
  const got = await postWallet(tx, s.owner_id, { id: `tx_${actionId}_in`, amount, description: 'Rent help from ' + me.username, metadata });
  const body = { kind: 'rent_help', homeId: s.home_id, name, amount, dueDay, from: me.username, to: owner.username };
  const receiptId = await receipt(tx, id, paid.transactionId, body);
  await receipt(tx, s.owner_id, got.transactionId, body);
  return { shareId: s.share_id, amount, to: owner.username, dueDay, remaining: remaining - amount, receiptId };
}

// ---- what a player sees ----

/** The player's social page: friends, requests, blocks, mutes, shares and NPC relationships. Public names only. */
export async function socialState(tx, id) {
  const p = await profile(tx, id);
  const names = async (ids) => Object.fromEntries(ids.length ? (await tx.query('SELECT id, username FROM accounts WHERE id = ANY($1)', [ids])).rows.map((r) => [r.id, r.username]) : []);
  const { rows: friends } = await tx.query('SELECT friend_id, since FROM player_friends WHERE account_id = $1 ORDER BY since', [id]);
  const { rows: requests } = await tx.query(`SELECT * FROM player_friend_requests WHERE status = 'pending' AND (from_id = $1 OR to_id = $1) ORDER BY created_at`, [id]);
  const { rows: blocks } = await tx.query('SELECT blocked_id FROM player_blocks WHERE account_id = $1', [id]);
  const { rows: mutes } = await tx.query('SELECT muted_id FROM player_mutes WHERE account_id = $1', [id]);
  const { rows: shares } = await tx.query('SELECT * FROM home_shares WHERE owner_id = $1 OR guest_id = $1 ORDER BY created_at', [id]);
  const { rows: npcs } = await tx.query('SELECT npc_id, kind, status, familiarity, trust FROM npc_relationships WHERE account_id = $1 ORDER BY npc_id', [id]);
  const n = await names([...friends.map((f) => f.friend_id), ...requests.flatMap((r) => [r.from_id, r.to_id]), ...blocks.map((b) => b.blocked_id),
    ...mutes.map((m) => m.muted_id), ...shares.flatMap((s) => [s.owner_id, s.guest_id])]);
  return {
    me: { username: p.username, ageGroup: { adult: 'adult', minor: 'under_18', unknown: 'unknown' }[ageCategory(p.age)], familySafe: p.family_safe,
      discoverable: p.discoverable, friendRequests: p.friend_requests },
    friends: friends.map((f) => ({ username: n[f.friend_id] })),
    requests: {
      incoming: requests.filter((r) => r.to_id === id).map((r) => ({ requestId: r.request_id, from: n[r.from_id] })),
      outgoing: requests.filter((r) => r.from_id === id).map((r) => ({ requestId: r.request_id, to: n[r.to_id] })),
    },
    blocked: blocks.map((b) => n[b.blocked_id]),
    muted: mutes.map((m) => n[m.muted_id]),
    shares: shares.map((s) => shareView(s, n)),
    npcs: npcs.map((r) => ({ npcId: r.npc_id, kind: r.kind, status: r.status, familiarity: r.familiarity, trust: r.trust })),
  };
}

/** Another player's public card: their public name and how they relate to you. Nothing private. */
export async function publicCard(tx, id, username) {
  const { rows: [row] } = await tx.query(`SELECT a.id, a.username, coalesce(p.discoverable, true) AND NOT coalesce(p.family_safe, false) AS visible
    FROM accounts a LEFT JOIN player_social_settings p ON p.account_id = a.id WHERE lower(a.username) = lower($1) AND a.deleted_at IS NULL`, [username]);
  const friends = row ? await areFriends(tx, id, row.id) : false;
  if (!row || row.id === id || (!row.visible && !friends) || (await blockedBetween(tx, id, row.id))) {
    throw new RequestError(404, 'No player by that name.');
  }
  return { username: row.username, friend: friends };
}
