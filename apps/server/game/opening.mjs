/**
 * Brings a balance and belongings from a save into the server's records (INT-02): for existing accounts by the operator's
 * tool (tools/reconcile/post-opening-balances.mjs, D1), for a guest by guest.convert (guest.mjs, D2). Once per account
 * (wallet_openings). A car or property gets its own charge, matched by the opening entry, so the ledger adds up and
 * every deed has the payment it needs. It never switches the account to the server's wallet.
 */
import { randomUUID } from 'node:crypto';
import { CAR_PRICES, PROPERTIES, gameDay, newPlate } from './ownershipCatalogue.mjs';
import { deed, startHomes } from './ownership.mjs';
import { digestOf, songsOf } from './provenance.mjs';
import { grant } from './services.mjs';
import { addToBag } from './shop.mjs';
import { setStanding } from './standing.mjs';
import { GENRES, MAX_HEIRS } from './priceList.mjs';
import { lockWallet, postWallet } from './wallet.mjs';

const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const word = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max) : null);

/** Whether the account already has money or an origin of its own on the server. */
export async function hasActivity(tx, id) {
  return (await tx.query(`SELECT 1 FROM wallet_transactions WHERE account_id = $1 AND id <> 'tx_starter_' || $1::text
    UNION ALL SELECT 1 FROM player_origins WHERE account_id = $1`, [id])).rows.length > 0;
}

export async function reviewOpening(tx, id, save, audit) {
  await tx.query(`INSERT INTO wallet_openings(account_id, source, status, save_digest, found, verified, flags)
    VALUES ($1, 'save', 'review', $2, $3, $4, $5::jsonb)`, [id, digestOf(save), audit.found, audit.verified, JSON.stringify(audit.flags)]);
}

/** Sets the wallet to `amount` and brings the goods. The caller holds the player's lock and has checked everything. */
export async function openFromSave(tx, id, save, audit, { source, amount, withGoods, decision = null }) {
  const g = audit.goods;
  const cars = withGoods ? g.cars : [], properties = withGoods ? g.properties : [];
  const paidFor = cars.reduce((n, c) => n + CAR_PRICES[c.typeId], 0) + properties.reduce((n, p) => n + PROPERTIES[p].price, 0);
  const wallet = await lockWallet(tx, id);
  const change = amount + paidFor - wallet.balance;
  const guest = source === 'guest';
  if (change !== 0) {
    await postWallet(tx, id, { id: (guest ? 'tx_guest_' : 'tx_opening_') + id, amount: change, description: guest ? 'Brought from guest play' : 'Opening balance',
      metadata: { source, balance: amount, goods: paidFor } });
  }
  for (const [i, c] of cars.entries()) {
    const paid = await postWallet(tx, id, { id: `tx_opening_car_${i + 1}`, amount: -CAR_PRICES[c.typeId], description: 'Already yours: ' + c.typeId, metadata: { typeId: c.typeId, source } });
    const ownershipId = await deed(tx, id, null, 'vehicle', c.typeId);
    const p = c.parked;
    const parked = p && ['abuja-estate', 'wuse-2'].includes(p.districtId) && [p.x, p.z, p.yaw].every(Number.isFinite) && Math.abs(p.x) < 10000 && Math.abs(p.z) < 10000
      ? JSON.stringify({ districtId: p.districtId, x: p.x, z: p.z, yaw: p.yaw }) : null;
    await tx.query(`INSERT INTO player_vehicles(account_id, ownership_id, type_id, plate, price, transaction_id, parked) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [id, ownershipId, c.typeId, c.plate ?? newPlate(i + 1), CAR_PRICES[c.typeId], paid.transactionId, parked]);
  }
  for (const listingId of properties) {
    const { label, price } = PROPERTIES[listingId];
    const paid = await postWallet(tx, id, { id: 'tx_property_' + listingId, amount: -price, description: 'Already yours: ' + label, metadata: { listingId, source } });
    const ownershipId = await deed(tx, id, 'property:' + listingId, 'property', label);
    await tx.query('INSERT INTO player_properties(account_id, listing_id, ownership_id, price, transaction_id) VALUES ($1, $2, $3, $4, $5)', [id, listingId, ownershipId, price, paid.transactionId]);
  }
  if (withGoods) await bringRest(tx, id, save, g, { guest });
  await tx.query(`INSERT INTO wallet_openings(account_id, source, status, save_digest, found, verified, posted, flags, decision, posted_at)
      VALUES ($1, $2, 'posted', $3, $4, $5, $6, $7::jsonb, $8, clock_timestamp())
    ON CONFLICT (account_id) DO UPDATE SET status = 'posted', posted = $6, decision = $8, posted_at = clock_timestamp() WHERE wallet_openings.status = 'review'`,
  [id, source, digestOf(save), audit.found, audit.verified, amount, JSON.stringify(audit.flags), decision]);
  return lockWallet(tx, id);
}

async function bringRest(tx, id, save, g, { guest }) {
  const e = save.economy;
  for (const [itemId, n] of g.bag) await addToBag(tx, id, itemId, n);
  for (const outfitId of g.clothes) await tx.query(`INSERT INTO player_items(account_id, location, item_id, quantity) VALUES ($1, 'wardrobe', $2, 1) ON CONFLICT DO NOTHING`, [id, outfitId]);
  // the game clock and the homes, unless the server already knows them
  const sky = save.sky;
  const tenancies = list(e.housing?.tenancies);
  const minute = Number.isInteger(sky?.day) && sky.day >= 1 && Number.isFinite(sky.minute) ? (sky.day - 1) * 1440 + Math.max(0, Math.min(1439, Math.floor(sky.minute)))
    : (Math.max(1, ...tenancies.map((t) => (Number.isInteger(t.since) ? t.since : 1))) - 1) * 1440;
  await tx.query('INSERT INTO player_clock(account_id, game_minute) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, minute]);
  const { rows: [clock] } = await tx.query('SELECT game_minute FROM player_clock WHERE account_id = $1', [id]);
  await startHomes(tx, id, gameDay(Number(clock.game_minute)), e);
  const held = new Set((await tx.query('SELECT home_id FROM player_homes WHERE account_id = $1', [id])).rows.map((r) => r.home_id));
  for (const [homeId, items] of [['no12', g.no12], ['slum_room', g.room]]) {
    for (const [itemId, n] of items) {
      if (!held.has(homeId)) await addToBag(tx, id, itemId, n);
      else await tx.query(`INSERT INTO player_home_items(account_id, home_id, item_id, quantity) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, [id, homeId, itemId, n]);
    }
  }
  if (g.licence) await grant(tx, id, 'firearm_licence', 'licence');
  for (const w of g.weapons) await grant(tx, id, 'weapon:' + w, 'weapon');
  for (const m of list(save.missions?.crew?.members).slice(0, 50)) {
    if (word(m.name, 40)) await grant(tx, id, 'crew:' + randomUUID(), 'crew', { name: word(m.name, 40), role: word(m.role, 40) ?? 'Driver', skill: Number.isFinite(m.skill) ? Math.max(0, Math.min(100, Math.round(m.skill))) : 75 });
  }
  if (word(save.romance?.spouseName, 40)) {
    await grant(tx, id, 'marriage', 'marriage', { partner: word(save.romance.spouseName, 40), family: word(save.romance.familyName, 60) ?? '' });
    for (const name of (Array.isArray(save.romance.children) ? save.romance.children : []).slice(0, MAX_HEIRS)) if (word(name, 40)) await grant(tx, id, 'heir:' + randomUUID(), 'heir', { name: word(name, 40) });
  }
  // unclaimed royalties are money: a guest's stay behind, or they would pass the cap (D2)
  for (const t of songsOf(save).slice(0, 200)) {
    const whole = (v) => (Number.isSafeInteger(v) && v > 0 ? v : 0);
    await tx.query(`INSERT INTO player_tracks(track_id, account_id, title, artist, genre, streams, unclaimed, promoted_at) VALUES ($1, $2, $3, $4, $5, $6, $7, clock_timestamp())`,
      ['trk_' + randomUUID(), id, word(t.title, 60) ?? 'Untitled', word(t.artist, 60) ?? 'Unknown', GENRES.includes(t.genre) ? t.genre : GENRES[0], whole(t.streams), guest ? 0 : whole(t.royaltiesUnclaimed)]);
  }
  await setStanding(tx, id, { clout: Number.isFinite(e.clout) ? e.clout : undefined, heat: Number.isFinite(e.streetHeat) ? e.streetHeat : undefined });
}
