/**
 * INT-03 stage 1, in a real Chrome: the outbox with the browser's own storage, locks, reloads and broken connections, and
 * the game's own status line on a small test page. No game screen is involved, and nothing outside this computer is used.
 *
 *   node --test tools/reconcile/outbox-browser.test.mjs        (OUTBOX_SHOTS=<folder> keeps screenshots)
 */
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createPostgresAccountHandler } from '../../apps/server/accountsPostgres.mjs';
import { createGameHandler } from '../../apps/server/game/actions.mjs';
import { ROOT, closeAll, liteDb, serve, skipLite } from './testkit.mjs';
import { STARTER, player, reconciled } from './economykit.mjs';

const need = createRequire(join(ROOT, 'package.json'));
let chrome = null, bundle, missing = skipLite;
try { if (!missing) chrome = await need('@playwright/test').chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' }); }
catch (error) { missing = 'Chrome could not be started: ' + String(error.message).split('\n')[0]; }

const PAGE = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createOutbox } from './apps/client/src/gameplay/actionOutbox.ts';
import { useServerAction } from './apps/client/src/gameplay/serverPayments.ts';
import { ActionStatusLine } from './apps/client/src/ui/ActionStatus.tsx';
import './apps/client/src/index.css';
const { id, token } = JSON.parse(sessionStorage.getItem('who') ?? localStorage.getItem('who'));
const box = window.box = createOutbox({ server: location.origin, accountId: id, token, storage: localStorage, retryMs: [], timeoutMs: 20000 });
box.start({ window, document, everyMs: 600000 });
function Shop() {
  const { state, run, next, pending, receiptId } = useServerAction(box, 'shop.checkout');
  const all = React.useSyncExternalStore(box.subscribe, box.payments);
  window.state = state;
  return <main style={{ padding: 24, maxWidth: 340 }}>
    <button id="pay" disabled={pending} onClick={() => run({ shopId: 'mama_chidi', lines: { jollof_pack: 1 } })}>Pay 2,000 naira</button>
    <ActionStatusLine state={state} waiting="Asking the server." />
    {state?.status === 'done' && <p id="paid">Paid. Receipt {receiptId}</p>}
    <ul id="old">{all.filter((p) => p.recovered).map((p) => <li key={p.key}>{p.status}</li>)}</ul>
    <button id="next" onClick={next}>New order</button>
  </main>;
}
createRoot(document.getElementById('root')).render(<Shop />);
`;

let db, call, mode = 'answer', held = [];
before(async () => {
  if (missing) return;
  const built = await need('esbuild').build({ stdin: { contents: PAGE, resolveDir: ROOT, loader: 'tsx' }, bundle: true, write: false, outdir: 'out', format: 'iife',
    jsx: 'automatic', define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' }, external: ['*.woff2', '*.woff', '*.ttf', '*.png', '*.jpg', '*.webp', '*.svg'], logLevel: 'silent' });
  bundle = Object.fromEntries(built.outputFiles.map((f) => [f.path.endsWith('.css') ? 'css' : 'js', f.text]));
  db = await liteDb();
  const accounts = createPostgresAccountHandler({ db, starterAllowance: STARTER }), game = createGameHandler({ db });
  call = await serve(Object.assign((req, res, next) => {
    if (req.url === '/') return void res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/css"><div id="root"></div><script src="/js"></script>');
    if (req.url === '/css' || req.url === '/js') return void res.writeHead(200, { 'content-type': req.url === '/css' ? 'text/css' : 'text/javascript' }).end(bundle[req.url.slice(1)] ?? '');
    const run = () => accounts(req, res, () => game(req, res, next));
    if (req.url !== '/api/game/actions') return run();
    if (mode === 'cut') { const end = res.end; res.writeHead = () => res; res.end = () => { res.end = end; req.socket.destroy(); return res; }; return run(); } // it runs, then the line goes dead
    if (mode === 'hold') { // taken in by a slow network, which delivers it later whether or not the page is still there
      const parts = [];
      req.on('data', (d) => parts.push(d)).on('end', () => held.push(() => fetch(call.origin + req.url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: req.headers.authorization }, body: Buffer.concat(parts) }).then((r) => r.json())));
      return;
    }
    run();
  }, { close: accounts.close }));
});
after(async () => { await chrome?.close(); await closeAll(); });

async function open({ width = 390, height = 844 } = {}) {
  const p = await player(call);
  const context = await chrome.newContext({ viewport: { width, height } });
  await context.addInitScript((who) => { localStorage.setItem('who', who); }, JSON.stringify({ id: p.id, token: p.token }));
  const page = await context.newPage();
  await page.goto(call.origin + '/');
  return { p, context, page };
}
const status = (page, s) => page.locator(`[data-testid=action-status][data-status=${s}]`).waitFor({ timeout: 8000 });
const shot = (page, name) => (process.env.OUTBOX_SHOTS ? page.screenshot({ path: join(process.env.OUTBOX_SHOTS, name + '.png') }) : null);

test('the line goes dead after the server charged: not called failed, locked, and true after a reload', { skip: missing }, async () => {
  const { p, page, context } = await open();
  mode = 'cut';
  await page.click('#pay');
  await status(page, 'uncertain');
  const said = await page.locator('[data-testid=action-status]').innerText();
  assert.match(said, /do not pay again/); assert.doesNotMatch(said, /Not paid|Nothing was charged/);
  assert.equal(await page.locator('#pay').isDisabled(), true);
  await shot(page, 'uncertain-390x844');
  mode = 'answer';
  await page.reload();
  await page.locator('#old li').waitFor();
  assert.equal(await page.locator('#old li').innerText(), 'done');
  assert.equal(await p.balance(), STARTER - 2000);
  assert.equal(await page.evaluate(() => window.box.wallet().balance), STARTER - 2000);
  await context.close();
});

test('the page is closed while the request is on its way: cancelled at the next start, and the late request is refused', { skip: missing }, async () => {
  const { p, page, context } = await open();
  mode = 'hold';
  await page.click('#pay');
  await status(page, 'pending');
  await shot(page, 'pending-390x844');
  await page.close();
  mode = 'answer';
  const again = await context.newPage();
  await again.goto(call.origin + '/');
  await again.locator('#old li').waitFor();
  assert.equal(await again.locator('#old li').innerText(), 'rejected');
  assert.equal(held.length, 1);
  const late = await held.pop()();
  assert.deepEqual([late.reason, late.replayed], ['cancelled', true]);
  assert.equal(await p.balance(), STARTER);
  await context.close();
});

test('offline and back; a double tap; a full device; the next order', { skip: missing }, async () => {
  const { p, page, context } = await open({ width: 844, height: 390 });
  await context.setOffline(true);
  await page.click('#pay');
  await status(page, 'uncertain');
  await context.setOffline(false); // the browser's own `online` event
  await page.locator('#paid').waitFor();
  assert.match(await page.locator('#paid').innerText(), /Receipt rcpt_/);
  assert.equal(await p.balance(), STARTER - 2000);
  await page.click('#next');
  await page.evaluate(() => { const b = document.getElementById('pay'); b.click(); b.click(); });
  await page.locator('#paid').waitFor();
  assert.equal(await p.balance(), STARTER - 4000);
  await page.click('#next');
  await page.evaluate(() => { let n = 1 << 20; for (let i = 0; n >= 1; i++) { try { localStorage.setItem('fill' + i, 'x'.repeat(n)); } catch { n >>= 1; } } });
  await page.click('#pay');
  await status(page, 'rejected');
  assert.match(await page.locator('[data-testid=action-status]').innerText(), /was not sent/);
  await shot(page, 'refused-844x390');
  assert.equal(await p.balance(), STARTER - 4000);
  await context.close();
});

test('two tabs of one browser: one payment at a time, through the browser\'s own lock', { skip: missing }, async () => {
  const { p, page, context } = await open();
  const two = await context.newPage();
  await two.goto(call.origin + '/');
  const buy = (t) => t.evaluate(() => window.box.submit('shop.checkout', { shopId: 'mama_chidi', lines: { jollof_pack: 1 } }).then((r) => [r.status, r.reason ?? null]));
  mode = 'cut';
  const first = buy(page);
  const ends = await Promise.all([first, buy(two)]);
  mode = 'answer';
  assert.deepEqual(ends.map(([s]) => s).sort(), ['rejected', 'uncertain']);
  assert.equal(ends.find(([s]) => s === 'rejected')[1], 'busy');
  await two.evaluate(() => window.box.recover());
  assert.equal(await two.evaluate(() => window.box.payments()[0].status), 'done');
  await page.waitForFunction(() => window.box.payments()[0]?.status === 'done'); // told by the other tab
  assert.equal(await p.balance(), STARTER - 2000);
  await reconciled(db);
  await context.close();
});
