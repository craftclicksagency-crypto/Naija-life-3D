import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAID_UPLOADS_CLOSED, createNaijaBeatsStore, type BeatsEnv } from '../../apps/client/src/gameplay/naijaBeatsCore.ts';

function makeTestEnv() {
  let wallet = 25000;
  let clout = 100;
  const gists: Array<{ headline: string; body: string; tag: string; cloutDelta?: number }> = [];
  const ledger: Array<{ kind: 'debit' | 'credit'; description: string; amount: number }> = [];
  let playedCount = 0;

  const env: BeatsEnv = {
    payFromWallet: (_id, _name, description, amount) => {
      if (amount > wallet) return { ok: false, message: 'Insufficient funds' };
      wallet -= amount;
      ledger.push({ kind: 'debit', description, amount });
      return { ok: true };
    },
    creditWallet: (_id, _name, description, amount) => {
      wallet += amount;
      ledger.push({ kind: 'credit', description, amount });
      return { ok: true };
    },
    addClout: (amount) => {
      clout += amount;
      return clout;
    },
    postGist: (input) => {
      gists.push(input);
    },
    playTrackAudio: () => {
      playedCount++;
    },
    stopTrackAudio: () => {},
  };

  return {
    env,
    getWallet: () => wallet,
    getClout: () => clout,
    gists,
    ledger,
    getPlayedCount: () => playedCount,
  };
}

test('publishRealArtistSong rejects with PAYMENT_REQUIRED when payment is not verified', () => {
  const ctx = makeTestEnv();
  const store = createNaijaBeatsStore(ctx.env);

  const res = store.publishRealArtistSong({
    title: 'Unpaid Anthem',
    artist: 'No Pay',
    genre: 'afrobeats',
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.reason, 'PAYMENT_REQUIRED');
  }
  assert.equal(ctx.getClout(), 100);
  assert.equal(ctx.gists.length, 0);
});

test('no payment is ever verified without the game server: no made-up reference, no receipt, no song, no clout', () => {
  const ctx = makeTestEnv();
  const store = createNaijaBeatsStore(ctx.env);
  const quote = store.createRealUploadQuote('billboard-25k');

  const plain = store.verifyRealArtistPayment(quote.quoteId, 'card');
  assert.deepEqual(plain, { ok: false, message: PAID_UPLOADS_CLOSED });
  // A reference handed over by the page is not proof either
  const forged = (store.verifyRealArtistPayment as (...a: unknown[]) => { ok: boolean })(quote.quoteId, 'card', 'PSK-NL3D-FORGED');
  assert.equal(forged.ok, false);
  const pub = store.publishRealArtistSong({ title: 'Forged', artist: 'X', genre: 'afrobeats', verifiedReceiptRef: 'PSK-NL3D-FORGED' });
  assert.equal(pub.ok, false);
  assert.equal(ctx.getClout(), 100);
  assert.equal(ctx.getWallet(), 25000);
  assert.equal(ctx.gists.length, 0);
});

test('the game itself wires no payment confirmation and no checkout while real-money payments are off', () => {
  for (const f of ['gameplay/naijaBeats.ts', 'ui/phone/NaijaBeatsApp.tsx']) {
    const src = readFileSync(new URL('../../apps/client/src/' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /serverConfirmedPayment|PaystackPop|verifyRealArtistPayment|Payment Verified/, f);
  }
});

test('a payment the server refuses, or a reference it already used, gives no receipt', () => {
  const ctx = makeTestEnv();
  let answer: { ref: string } | null = null;
  const store = createNaijaBeatsStore({ ...ctx.env, serverConfirmedPayment: () => answer });
  const quote = store.createRealUploadQuote('standard-10k');
  assert.equal(store.verifyRealArtistPayment(quote.quoteId, 'card').ok, false);
  answer = { ref: 'SRV-1' };
  assert.equal(store.verifyRealArtistPayment(quote.quoteId, 'card').ok, true);
  assert.equal(store.verifyRealArtistPayment(quote.quoteId, 'card').ok, false, 'one receipt per payment');
});

test('a server-confirmed payment + publishRealArtistSong puts billboard-25k at #1, awards +150 Clout, and posts Gist', () => {
  const ctx = makeTestEnv();
  const store = createNaijaBeatsStore({ ...ctx.env, serverConfirmedPayment: (q) => ({ ref: 'SRV-' + q.quoteId }) });

  const quote = store.createRealUploadQuote('billboard-25k');
  assert.equal(quote.feeNaira, 25000);
  assert.equal(quote.feeKobo, 2500000);

  const verified = store.verifyRealArtistPayment(quote.quoteId, 'card');
  assert.equal(verified.ok, true);
  if (!verified.ok) return;

  const pub = store.publishRealArtistSong({
    title: 'Maitama Anthem',
    artist: 'Wizzy Abuja',
    genre: 'afrobeats',
    verifiedReceiptRef: verified.receipt.ref,
  });
  assert.equal(pub.ok, true);
  if (pub.ok) {
    assert.equal(pub.cloutAdded, 150);
  }
  assert.equal(ctx.getClout(), 250);
  assert.equal(store.topTrack().title, 'Maitama Anthem');
  assert.equal(store.topTrack().source, 'real-upload');
  assert.equal(ctx.gists.length, 1);
  assert.ok(ctx.gists[0].headline.includes('Maitama Anthem'));

  // Reusing the same receipt is rejected
  const replay = store.publishRealArtistSong({
    title: 'Replay Track',
    artist: 'Wizzy Abuja',
    genre: 'afrobeats',
    verifiedReceiptRef: verified.receipt.ref,
  });
  assert.equal(replay.ok, false);
  if (!replay.ok) assert.equal(replay.reason, 'PAYMENT_REQUIRED');
});

test('generateAiSong deducts ₦2,500, awards +35 Clout, and promoteTrack + claimRoyalties credits Wallet', () => {
  const ctx = makeTestEnv();
  const store = createNaijaBeatsStore(ctx.env);

  const ai = store.generateAiSong({
    title: 'Abuja Nights',
    artist: 'DJ AI',
    prompt: 'Log drums and neon lights',
    genre: 'amapiano',
    bpm: 112,
  });
  assert.equal(ai.ok, true);
  if (!ai.ok) return;

  assert.equal(ctx.getWallet(), 22500);
  assert.equal(ctx.getClout(), 135);
  assert.equal(ai.track.source, 'ai-studio');

  const promo = store.promoteTrack(ai.track.id);
  assert.equal(promo.ok, true);
  assert.equal(ctx.getWallet(), 21500); // -1000 promo
  assert.equal(ctx.getClout(), 155); // +20 clout

  const unclaimedBefore = store.totalUnclaimedRoyalties();
  assert.equal(unclaimedBefore, 600 + 3500);

  const claim = store.claimRoyalties();
  assert.equal(claim.ok, true);
  if (claim.ok) {
    assert.equal(claim.amount, 4100);
  }
  assert.equal(ctx.getWallet(), 21500 + 4100);
  assert.equal(store.totalUnclaimedRoyalties(), 0);
  assert.ok(ctx.ledger.some((l) => l.kind === 'credit' && l.description === 'NaijaBeats Streaming Royalties' && l.amount === 4100));
});

