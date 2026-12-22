/**
 * Tips and paid services on the server (INT-02): fixed prices from priceList.mjs, and whatever was bought recorded in the
 * same transaction (player_entitlements), so money and result can never part. Runs inside the game action's transaction.
 *
 * Clout and heat here are the server's own. The client also changes them for things that cost nothing (docs/
 * INT02_UNIFIED_ECONOMY_PLAN.md, "Standing"); until those move over, they gate only what a player may SPEND on.
 */
import { randomUUID } from 'node:crypto';
import { RequestError } from '../accounts.mjs';
import { receipt } from './ownership.mjs';
import { addStanding, standingOf } from './standing.mjs';
import { Rejection, postWallet } from './wallet.mjs';
import { requireRomance } from './social.mjs';
import { DATE_CLOUT, GENRES, GROUND_TAX, HEIR_CLOUT, LICENCE_CLOUT, LICENCE_MAX_HEAT, LICENCE_PRICE, MAX_HEIRS, PROMOTION, RALLY, RANSOM, RECRUIT,
  SPONSORED_POST, STUDIO, TIPS, TIP_AMOUNT, VIP_TABLE, WEAPONS, WEDDING } from './priceList.mjs';
import { ruleOf } from './rules.mjs';
import { COMPANIONS } from '../../client/src/gameplay/romanceCore.ts';

const text = (params, key) => (typeof params[key] === 'string' ? params[key] : '');
/** A name the player types: 1 to `max` characters, no control characters. */
function typed(params, key, max = 40) {
  const value = text(params, key).trim();
  if (!value || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) throw new RequestError(400, `${key} is 1 to ${max} characters.`);
  return value;
}
const holds = async (tx, id, entitlementId) =>
  (await tx.query('SELECT 1 FROM player_entitlements WHERE account_id = $1 AND entitlement_id = $2', [id, entitlementId])).rows.length > 0;
const countOf = async (tx, id, kind) =>
  (await tx.query('SELECT count(*)::int AS n FROM player_entitlements WHERE account_id = $1 AND kind = $2', [id, kind])).rows[0].n;
export async function grant(tx, id, entitlementId, kind, data = {}) {
  await tx.query('INSERT INTO player_entitlements(account_id, entitlement_id, kind, data) VALUES ($1, $2, $3, $4::jsonb)', [id, entitlementId, kind, JSON.stringify(data)]);
}

/** tip.give { recipientId }: ₦1,000 to someone the game knows. */
export async function giveTip(tx, id, params, actionId) {
  const recipientId = text(params, 'recipientId');
  if (!Object.hasOwn(TIPS, recipientId)) throw new Rejection('unknown_recipient', 'There is nobody there to tip.');
  const { phrase, clout } = TIPS[recipientId];
  const paid = await postWallet(tx, id, { id: 'tx_' + actionId, amount: -TIP_AMOUNT, description: 'Cash tip for ' + phrase, metadata: { recipientId } });
  const receiptId = await receipt(tx, id, paid.transactionId, { kind: 'tip', recipientId, amount: TIP_AMOUNT });
  return { recipientId, amount: TIP_AMOUNT, receiptId, standing: await addStanding(tx, id, { clout }) };
}

/**
 * Each service: checks, then { price, description, standing?, grant?, once? }. `once` is a fixed ledger id for what can
 * be bought only one time.
 */
const SERVICES = {
  vip_table: async () => ({ price: VIP_TABLE.price, description: 'VIP Champagne Table', standing: { clout: VIP_TABLE.clout } }),
  sponsored_post: async () => ({ price: SPONSORED_POST.price, description: 'Sponsored post on NaijaGist', standing: { clout: SPONSORED_POST.clout } }),
  crew_recruit: async (tx, id, params) => {
    const name = typed(params, 'name');
    const role = text(params, 'role');
    if (!['Driver', 'Bodyguard', 'Enforcer', 'Fixer', 'Campaign Manager', 'Lookout'].includes(role)) throw new RequestError(400, 'Choose a crew role.');
    return { price: RECRUIT.price, description: `Recruited ${name} (${role})`, standing: { clout: RECRUIT.clout },
      grant: ['crew:' + randomUUID(), 'crew', { name, role, skill: 75 + ((name.length * 7) % 21) }] };
  },
  campaign_rally: async () => ({ price: RALLY.price, description: 'Campaign rally', standing: { clout: RALLY.clout, approval: RALLY.approval } }),
  firearm_licence: async (tx, id) => {
    if (await holds(tx, id, 'firearm_licence')) throw new Rejection('already_owned', 'You already hold a firearm licence.');
    const { heat } = await standingOf(tx, id);
    if (heat >= LICENCE_MAX_HEAT) throw new Rejection('heat_too_high', `Street Heat must be under ${LICENCE_MAX_HEAT}% for a licence.`, { heat });
    return { price: LICENCE_PRICE, description: 'Firearm licence', standing: { clout: LICENCE_CLOUT }, once: 'tx_firearm_licence', grant: ['firearm_licence', 'licence', {}] };
  },
  weapon: async (tx, id, params) => {
    const weaponId = text(params, 'weaponId');
    if (!Object.hasOwn(WEAPONS, weaponId)) throw new Rejection('not_for_sale', 'That weapon is not for sale.');
    const w = WEAPONS[weaponId];
    if (await holds(tx, id, 'weapon:' + weaponId)) throw new Rejection('already_owned', `You already own the ${w.name}.`);
    if (w.licence && !(await holds(tx, id, 'firearm_licence'))) throw new Rejection('licence_needed', `The ${w.name} needs a firearm licence.`);
    return { price: w.price, description: w.name, once: 'tx_weapon_' + weaponId, grant: ['weapon:' + weaponId, 'weapon', {}] };
  },
  date: async (tx, id, params) => {
    const c = COMPANIONS.find((x) => x.id === text(params, 'companionId'));
    if (!c) throw new Rejection('no_such_person', 'That person is not in the game.');
    await requireRomance(tx, id);
    const { clout } = await standingOf(tx, id);
    if (clout < c.cloutRequired) throw new Rejection('clout_too_low', `${c.name} only links up with ${c.cloutRequired}+ Clout.`, { clout, needed: c.cloutRequired });
    return { price: c.dateCost, description: 'Night out with ' + c.name, standing: { clout: DATE_CLOUT } };
  },
  wedding: async (tx, id, params) => {
    await requireRomance(tx, id);
    if (await holds(tx, id, 'marriage')) throw new Rejection('already_owned', 'You are already married.');
    const partner = typed(params, 'partnerName'), family = typed(params, 'familyName');
    return { price: WEDDING.price, description: 'Owambe wedding', standing: { clout: WEDDING.clout }, once: 'tx_wedding',
      grant: ['marriage', 'marriage', { partner, family: `The ${family} Dynasty` }] };
  },
  // the server decides the ransom: half once there is a child in the family (romanceCore.ts familyProtectionMultiplier)
  ransom: async (tx, id) => ({ price: (await countOf(tx, id, 'heir')) > 0 ? RANSOM / 2 : RANSOM, description: 'Ransom' }),
  ground_tax: async () => ({ price: GROUND_TAX, description: 'Ground tax' }),
};
export const SERVICE_IDS = Object.freeze(Object.keys(SERVICES));

/** service.buy { serviceId, ... } */
export async function buyService(tx, id, params, actionId) {
  const serviceId = text(params, 'serviceId');
  if (!Object.hasOwn(SERVICES, serviceId)) throw new Rejection('unknown_service', 'That service is not offered.');
  if (['price', 'amount', 'cost'].some((k) => k in params)) throw new RequestError(400, 'The server sets the price.');
  const s = await SERVICES[serviceId](tx, id, params);
  const paid = await postWallet(tx, id, { id: s.once ?? 'tx_' + actionId, amount: -s.price, description: s.description, metadata: { serviceId } });
  if (s.grant) await grant(tx, id, ...s.grant);
  const standing = s.standing ? await addStanding(tx, id, s.standing) : await standingOf(tx, id);
  const receiptId = await receipt(tx, id, paid.transactionId, { kind: 'service', serviceId, description: s.description, price: s.price });
  return { serviceId, price: s.price, ...(s.grant ? { entitlementId: s.grant[0], ...s.grant[2] } : {}), receiptId, standing };
}

/** family.add { name }: a child in a married family. Free; it halves a later ransom, so the server keeps it. */
export async function addHeir(tx, id, params) {
  if (!(await holds(tx, id, 'marriage'))) throw new Rejection('not_married', 'Get married first to grow your family.');
  if (await countOf(tx, id, 'heir') >= MAX_HEIRS) throw new Rejection('family_full', 'Your family is full.');
  const name = typed(params, 'name');
  const entitlementId = 'heir:' + randomUUID();
  await grant(tx, id, entitlementId, 'heir', { name });
  return { entitlementId, name, standing: await addStanding(tx, id, { clout: HEIR_CLOUT }) };
}

// ---- music (game money only; the real-money upload stays closed) ----

/** music.record { title, artist, genre }: a studio session, and the song. */
export async function recordSong(tx, id, params, actionId) {
  const title = typed(params, 'title', 60), artist = typed(params, 'artist', 60), genre = text(params, 'genre');
  if (!GENRES.includes(genre)) throw new RequestError(400, 'Choose a genre.');
  const paid = await postWallet(tx, id, { id: 'tx_' + actionId, amount: -STUDIO.price, description: 'Studio session: ' + title });
  const trackId = 'trk_' + randomUUID();
  await tx.query(`INSERT INTO player_tracks(track_id, account_id, title, artist, genre, streams, unclaimed) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [trackId, id, title, artist, genre, STUDIO.streams, STUDIO.royalties]);
  const receiptId = await receipt(tx, id, paid.transactionId, { kind: 'studio', trackId, title, price: STUDIO.price });
  return { trackId, title, artist, genre, price: STUDIO.price, unclaimed: STUDIO.royalties, receiptId, standing: await addStanding(tx, id, { clout: STUDIO.clout }) };
}

/** music.promote { trackId }: once per song. Promoting the same song for ever is what made endless money on the device. */
export async function promoteSong(tx, id, params, actionId) {
  const { rows: [t] } = await tx.query('SELECT * FROM player_tracks WHERE track_id = $1 AND account_id = $2 FOR UPDATE', [text(params, 'trackId'), id]);
  if (!t) throw new Rejection('no_such_track', 'Only your own songs can be promoted.');
  if (t.promoted_at) throw new Rejection('already_promoted', 'This song has had its promotion.');
  const paid = await postWallet(tx, id, { id: 'tx_promo_' + t.track_id, amount: -PROMOTION.price, description: 'Radio promotion: ' + t.title, metadata: { trackId: t.track_id } });
  await tx.query('UPDATE player_tracks SET streams = streams + $2, unclaimed = unclaimed + $3, promoted_at = clock_timestamp() WHERE track_id = $1',
    [t.track_id, PROMOTION.streams, PROMOTION.royalties]);
  const receiptId = await receipt(tx, id, paid.transactionId, { kind: 'promotion', trackId: t.track_id, price: PROMOTION.price });
  return { trackId: t.track_id, price: PROMOTION.price, unclaimed: Number(t.unclaimed) + PROMOTION.royalties, receiptId, standing: await addStanding(tx, id, { clout: PROMOTION.clout }) };
}

/** music.claim: pays royalties up to the day's limit. What is over the limit stays on the songs. */
export async function claimRoyalties(tx, id, params, actionId) {
  const { rows: tracks } = await tx.query('SELECT track_id, unclaimed FROM player_tracks WHERE account_id = $1 AND unclaimed > 0 ORDER BY created_at, track_id FOR UPDATE', [id]);
  const due = tracks.reduce((n, t) => n + Number(t.unclaimed), 0);
  if (!due) throw new Rejection('nothing_to_claim', 'No royalties yet. Release or promote a song.');
  const most = await ruleOf(tx, 'music.royalties_per_day');
  const { rows: [{ paid: today }] } = await tx.query(`SELECT coalesce(sum(amount), 0)::bigint AS paid FROM paid_activities WHERE account_id = $1 AND activity = 'royalties'
    AND paid_at > clock_timestamp() - make_interval(secs => $2)`, [id, await ruleOf(tx, 'gameday.seconds')]);
  const amount = Math.min(due, most - Number(today));
  if (amount <= 0) throw new Rejection('daily_limit', 'You have taken today\'s royalties. The rest stays on your songs.', { limit: most, waiting: due });
  let left = amount;
  for (const t of tracks) {
    const part = Math.min(left, Number(t.unclaimed));
    if (part > 0) await tx.query('UPDATE player_tracks SET unclaimed = unclaimed - $2 WHERE track_id = $1', [t.track_id, part]);
    left -= part;
  }
  const ref = 'tx_' + actionId;
  const posted = await postWallet(tx, id, { id: ref, amount, description: 'NaijaBeats royalties' });
  await tx.query(`INSERT INTO paid_activities(account_id, activity, ref, amount) VALUES ($1, 'royalties', $2, $3)`, [id, ref, amount]);
  const receiptId = await receipt(tx, id, posted.transactionId, { kind: 'royalties', amount });
  return { amount, waiting: due - amount, receiptId };
}

export async function servicesState(tx, id) {
  const { rows: held } = await tx.query('SELECT entitlement_id, kind, data FROM player_entitlements WHERE account_id = $1 ORDER BY acquired_at, entitlement_id', [id]);
  const { rows: tracks } = await tx.query('SELECT * FROM player_tracks WHERE account_id = $1 ORDER BY created_at DESC LIMIT 50', [id]);
  return {
    standing: await standingOf(tx, id),
    entitlements: held.map((e) => ({ entitlementId: e.entitlement_id, kind: e.kind, ...e.data })),
    songs: tracks.map((t) => ({ trackId: t.track_id, title: t.title, artist: t.artist, genre: t.genre, streams: Number(t.streams), unclaimed: Number(t.unclaimed), promoted: t.promoted_at !== null })),
  };
}
