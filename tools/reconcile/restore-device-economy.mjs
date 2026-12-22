/**
 * Going back (INT-02): writes the server's balance and belongings into the account's save, so a player returned to the
 * device's wallet keeps what they have. The save as it was is kept in account_save_backups. The server's records are not
 * changed, except that the account plays with the device's wallet.
 *
 *   DATABASE_URL=... node tools/reconcile/restore-device-economy.mjs --account <id> --dry-run
 *   DATABASE_URL=... node tools/reconcile/restore-device-economy.mjs --account <id> --apply --writers-stopped
 */
import { lockPlayers } from '../../apps/server/game/locks.mjs';
import { settleCredits } from '../../apps/server/game/rentHelp.mjs';
import { GARMENTS } from '../../apps/server/game/priceList.mjs';
import { belongings } from '../../apps/server/game/shop.mjs';
import { servicesState } from '../../apps/server/game/services.mjs';
import { ownershipState } from '../../apps/server/game/ownership.mjs';
import { lockWallet } from '../../apps/server/game/wallet.mjs';
import { songsOf } from '../../apps/server/game/provenance.mjs';
import { GENRE_META } from '../../apps/client/src/gameplay/naijaBeatsCore.ts';
import { DryRun, argOf, orDry, run, withDatabase } from './operator.mjs';

const list = (v) => (Array.isArray(v) ? v : []);

export async function restore(db, id, { dryRun = false } = {}) {
  return orDry(db.transaction(async (tx) => {
    await lockPlayers(tx, [id]);
    const { rows: [r] } = await tx.query(`SELECT coalesce(s.save, l.save) AS save, s.saved_at FROM accounts a LEFT JOIN account_saves s ON s.account_id = a.id
      LEFT JOIN legacy_game_saves l ON l.account_id = a.id WHERE a.id = $1`, [id]);
    if (!r?.save?.economy) throw new Error('That account has no save to write to.');
    await settleCredits(tx, id);
    const { balance } = await lockWallet(tx, id);
    const own = await ownershipState(tx, id), have = await belongings(tx, id), more = await servicesState(tx, id);
    const save = structuredClone(r.save), e = save.economy, now = Date.now();
    const history = list(e.transactions);
    const before = history.reduce((n, t) => n + (t?.recipientId === 'self' ? t.amount : t?.senderId === 'self' ? -t.amount : 0), 0);
    if (balance !== before) {
      const up = balance > before;
      history.unshift({ id: 'tx_server_' + now, senderId: up ? 'server_wallet' : 'self', senderName: up ? 'Server wallet' : 'You', recipientId: up ? 'self' : 'server_wallet',
        recipientName: up ? 'You' : 'Server wallet', amount: Math.abs(balance - before), timestamp: now, description: 'Balance from the server wallet', status: 'completed' });
    }
    Object.assign(e, { balance, transactions: history, inventory: { ...have.bag }, clout: more.standing.clout, streetHeat: more.standing.heat, basket: {} });
    // food already paid for and still on the table is packed, so it is not lost
    for (const [itemId, n] of Object.entries(have.meal?.remaining ?? {})) if (n > 0) e.inventory[itemId] = (e.inventory[itemId] ?? 0) + n;
    e.dineIn = list(e.dineIn).map((o) => (o?.status === 'served' ? { ...o, status: 'packed', remaining: {} } : o));
    const receipts = list(e.outfitReceipts);
    e.outfitReceipts = [...have.wardrobe.filter((o) => !receipts.some((x) => x.outfitId === o)).map((outfitId) => ({ receiptId: 'rcpt_server_' + outfitId, outfitId, outfitName: GARMENTS[outfitId]?.name ?? outfitId,
      price: GARMENTS[outfitId]?.price ?? 0, balanceAfter: balance, timestamp: now, transactionId: 'tx_outfit_' + outfitId })), ...receipts];
    e.home = { ...e.home, storage: { ...have.homes.no12 } };
    if (own.clock) {
      e.housing = { ...e.housing, roomStorage: { ...have.homes.slum_room }, livingIn: own.homes.find((h) => h.livingIn)?.homeId ?? null,
        tenancies: own.homes.map((h) => ({ homeId: h.homeId, tenure: h.tenure, since: h.sinceDay, paidThrough: h.paidThrough ?? 0, overdueSince: h.overdueSince })) };
      e.home.ownerId = own.homes.some((h) => h.homeId === 'no12') ? 'self' : '';
      save.sky = { ...save.sky, day: own.clock.day, minute: own.clock.minute % 1440 };
    }
    save.owned = { version: 1, vehicles: own.vehicles.map((v) => ({ id: v.vehicleId, typeId: v.typeId, name: v.typeId, plate: v.plate, parked: v.parked, status: 'parked' })) };
    save.properties = { owned: own.properties.map((p) => ({ id: p.listingId, price: p.price, boughtAt: now })) };
    const held = (kind) => more.entitlements.filter((x) => x.kind === kind);
    if (save.armory) Object.assign(save.armory, { hasFirearmLicense: held('licence').length > 0, ownedWeapons: held('weapon').map((w) => w.entitlementId.slice(7)) });
    // the server's songs, and any of the save's own that the server never had
    const songs = more.songs.map((s) => ({ id: s.trackId, title: s.title, artist: s.artist, genre: s.genre, bpm: GENRE_META[s.genre].defaultBpm, source: 'ai-studio',
      streams: s.streams, royaltiesUnclaimed: s.unclaimed, isPlayerOwned: true }));
    const same = (a, b) => a.title === b.title && a.artist === b.artist;
    save.music = { ...save.music, playerTracks: [...songs, ...songsOf(save).filter((t) => !songs.some((s) => same(s, t)))] };
    if (save.romance && held('marriage')[0]) Object.assign(save.romance, { spouseName: held('marriage')[0].partner, familyName: held('marriage')[0].family, children: held('heir').map((h) => h.name) });
    if (save.missions?.crew) save.missions.crew.members = held('crew').map((m) => ({ id: m.entitlementId, name: m.name, role: m.role, skill: m.skill }));
    // one save version for the device's game, newer than what it replaces
    save.version = 1;
    save.savedAt = Math.max(now, Number(r.saved_at ?? 0) + 1);
    const result = { accountId: id, balance, vehicles: own.vehicles.length, homes: own.homes.length, properties: own.properties.length, dryRun };
    if (dryRun) throw new DryRun(result);
    await tx.query('INSERT INTO account_save_backups(account_id, save, saved_at) VALUES ($1, $2::jsonb, $3)', [id, JSON.stringify(r.save), r.saved_at ?? null]);
    await tx.query(`INSERT INTO account_saves(account_id, save, saved_at) VALUES ($1, $2::jsonb, $3)
      ON CONFLICT (account_id) DO UPDATE SET save = $2::jsonb, saved_at = $3, updated_at = clock_timestamp()`, [id, JSON.stringify(save), save.savedAt]);
    await tx.query(`UPDATE accounts SET economy_mode = 'device' WHERE id = $1`, [id]);
    return result;
  }));
}

run(import.meta.url, async (argv) => {
  const id = argOf(argv, '--account');
  if (!id || argv.includes('--dry-run') === argv.includes('--apply')) throw new Error('Use --account <id> with exactly one of --dry-run or --apply.');
  if (argv.includes('--apply') && !argv.includes('--writers-stopped')) throw new Error('Stop the game server first, then pass --writers-stopped.');
  return withDatabase((db) => restore(db, id, { dryRun: argv.includes('--dry-run') }));
});
