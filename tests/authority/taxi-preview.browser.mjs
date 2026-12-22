// Real Chromium + Vite + the isolated preview server. No game fixtures,
// mocked requests or wallet/position injections.
import { test } from 'node:test';
import { once } from 'node:events';
import { expect, chromium } from '@playwright/test';
import { createServer } from 'vite';
import { disposableSchema, previewProcess } from '../../apps/server/authority/preview.mjs';

test('mobile taxi preview: observe movement and resume the same pickup before cancellation', {timeout:90000}, async t => {
  process.env.NAIJA_ACCOUNT_DB = ':memory:';
  const fixture = await disposableSchema();
  const child = previewProcess(fixture.url);
  let browser, vite;
  t.after(async () => {
    if (child.exitCode === null && !child.signalCode) {
      const exit = once(child,'exit');
      child.kill();
      await exit;
    }
    await Promise.all([browser?.close(),vite?.close(),fixture.close()]);
  });
  const [ready] = await Promise.race([
    once(child.stdout,'data'),
    once(child,'exit').then(() => { throw Error('Preview did not start'); }),
  ]);
  const port = /localhost:(\d+)/.exec(ready.toString())?.[1];
  if (!port) throw Error('Unknown preview port');
  vite = await createServer({root:'apps/client',define:{'import.meta.env.VITE_TAXI_PREVIEW_PORT':JSON.stringify(port)},
    server:{host:'127.0.0.1',port:5173,strictPort:true}});
  await vite.listen();
  browser = await chromium.launch({channel:process.env.PW_CHANNEL ?? 'chrome'});
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const errors = [];
  page.on('pageerror',e => errors.push(e.message));
  await page.goto('http://127.0.0.1:5173/?taxiAuthority',{waitUntil:'domcontentloaded'});
  const click = name => page.getByRole('button',{name}).click({timeout:20000});
  await click('Create test account');
  await click('Get fare estimate');
  await click(/Dispatch test taxi/);
  const tracker = page.locator('.taxi-preview');
  await expect(tracker).toContainText('w201_1982');
  const revision = page.locator('dt:text-is("Revision") + dd');
  await expect(revision).toHaveText(/^[1-9]\d*$/,{timeout:12000});
  const first = Number(await revision.innerText());
  await click('Sign out');
  await click('Sign in & resume');
  await expect(tracker).toContainText('w201_1982');
  expect(Number(await revision.innerText())).toBeGreaterThanOrEqual(first);
  await expect(tracker).toContainText('waiting',{timeout:50000});
  await click('Cancel pickup');
  await expect(tracker).toContainText('Not dispatched');
  await expect(tracker).toContainText('₦25,000');
  expect((await fixture.db.pool.query('SELECT leg FROM taxi_motion')).rows).toEqual([{leg:'closed'}]);
  expect((await fixture.db.pool.query('SELECT 1 FROM taxi_settlements')).rowCount).toBe(0);
  expect(errors).toEqual([]);
});
