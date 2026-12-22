import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import { advanceCreator, ensureTestAccount, startCharacterCreation } from '../character-creation';
import { TouchDriver, centre, econ, hooks, player, sum } from '../mobile/helpers';

/**
 * H03 (18 Dec 2026): a new player walks into New Dawn Community from the access lane, buys in Mama Chidi's shop and Iya
 * Bisi's Kitchen, and uses the starter home (lights, storage), with the keyboard on desktop and the touch joystick on a
 * phone. Then the lanes between the rooms are walked, and a car is not needed for any of it.
 *
 * Test-only shortcuts (not gameplay): the player is set down on the lane's turning circle (the drive there is H02's test;
 * a new player starting here is stage H05), and once on the main street for the walk through the lanes.
 * PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/h03-new-dawn-community.spec.ts --project=desktop
 */
test.use({ actionTimeout: 15_000 });
const X0 = -594.3, Z0 = 1333.7;
/** Building centres (communityPlan.ts): shop, kitchen, home. */
const SHOP = [X0 + 118.5 + 3.25, Z0 + 37], KITCHEN = [X0 + 118.5 + 4.7, Z0 + 48], HOME = [X0 + 118.5 + 4.4, Z0 + 62.5];
const plot = (x: number, z: number): [number, number] => [X0 + x, Z0 + z];
const inB = (b: number[], x: number, z: number): [number, number] => [b[0] + x, b[1] + z];

test('a new player walks in, enters the home and uses both shops', async ({ page, browserName }, info) => {
  test.setTimeout(1_500_000);
  const proj = info.project.name, touch = proj.startsWith('mobile'), dir = 'test-results/visual/h03-community';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  const out: Record<string, unknown> = {};
  const check = (name: string, ok: boolean, detail: unknown = null) => { out[name] = { ok, detail }; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(detail)?.slice(0, 400)); fs.writeFileSync(`${dir}/${proj}-results.json`, JSON.stringify(out, null, 1)); expect.soft(ok, `${name}: ${JSON.stringify(detail)}`).toBe(true); };
  const shot = (name: string) => page.screenshot({ path: `${dir}/${proj}-${name}.png`, timeout: 60_000 }).catch((e) => console.log('no screenshot', name, String(e).slice(0, 80)));
  const press = async (b: ReturnType<Page['locator']>) => (touch ? b.tap() : b.click());

  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('naija-life-3d.cameraMode', 'third'); });
  await page.goto('/');
  await page.getByRole('button').first().waitFor({ state: 'visible', timeout: 240_000 });
  await ensureTestAccount(page); // reloads the page
  await page.getByRole('button', { name: /^(Play|New game)$/ }).waitFor({ state: 'visible', timeout: 240_000 });
  await startCharacterCreation(page);
  await advanceCreator(page);
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  // (22 Dec 2026) no startIn('wuse-2') any more: New Dawn is inside Wuse II since the one-city change, and that travel sent a new
  // player to the far Wuse II spawn, 2.7 km from the plot, so the set-down below never arrived. A new game now starts here.
  await expect(page.getByRole('button', { name: /Enter World/ })).toBeEnabled({ timeout: 240_000 });
  await page.getByRole('button', { name: /Enter World/ }).click();
  type W = Record<string, any>;
  await page.waitForFunction(() => { const w = window as unknown as W; return w.__naijaTest?.ready() && w.__naijaLocation?.get().phase === 'ready'; }, null, { timeout: 120_000 });
  await page.waitForTimeout(3000);
  // a new game wakes in the rented room with the first-run hints (Phase 02); close them as a player would
  const hints = page.getByTestId('first-run-hints-close');
  if (await hints.isVisible()) await press(hints);

  // set down on the plot's edge; once its two sections are in, stand on the real ground
  const put = async (x: number, z: number, yaw: number) => {
    await page.evaluate(([X, Z, Y]) => (window as unknown as W).__naijaTest.setup.placePlayerWorldFacing(X, -30.9, Z, Y), [x, z, yaw] as const);
    await page.waitForFunction(() => { const t = (window as unknown as W).__tiles.store; return t.has('wuse2-sq2_4') && t.has('wuse2-sq2_5'); }, null, { timeout: 120_000 });
    await page.waitForTimeout(1500);
    await page.evaluate(([X, Z, Y]) => (window as unknown as W).__naijaTest.setup.placePlayerWorldFacing(X, -30.9, Z, Y), [x, z, yaw] as const);
    await page.waitForTimeout(1000);
  };
  const driver = touch ? await TouchDriver.create(page, browserName) : null;
  /** Walk to a world point with the real controls, steering by where the camera looks. */
  const walk = async (points: [number, number][], tol = 0.45) => {
    for (const [tx, tz] of points) {
      const held = new Set<string>(), c = touch ? await centre(page.getByTestId('joystick')) : null;
      let best = Infinity, bestAt = Date.now(), started = false;
      try {
        while (true) {
          const [p, b] = await Promise.all([player(page), hooks<{ fx: number; fz: number; rx: number; rz: number }>(page, 'cameraBasis')]);
          const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
          if (d < tol) break;
          if (d < best - 0.2) { best = d; bestAt = Date.now(); }
          else if (Date.now() - bestAt > 12_000) throw new Error(`blocked ${d.toFixed(2)} m from (${(tx - X0).toFixed(1)}, ${(tz - Z0).toFixed(1)}) on the plot, at (${(p.x - X0).toFixed(1)}, ${(p.z - Z0).toFixed(1)})`);
          const f = (dx * b.fx + dz * b.fz) / d, r = (dx * b.rx + dz * b.rz) / d;
          if (driver && c) {
            if (!started) { await driver.start(7, c.x, c.y); started = true; }
            const k = Math.min(1, d / 1.2 + 0.35) * 46;
            await driver.move(7, c.x + r * k, c.y - f * k);
          } else {
            const want = new Set([f > 0.38 ? 'w' : f < -0.38 ? 's' : '', r > 0.38 ? 'd' : r < -0.38 ? 'a' : ''].filter(Boolean));
            for (const k of [...held]) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
            for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
          }
          await page.waitForTimeout(50);
        }
      } finally { if (driver && started) await driver.end(7); for (const k of held) await page.keyboard.up(k); await page.waitForTimeout(200); }
    }
  };
  const use = async (id: string) => { const b = page.getByTestId(`interact-${id}`); await expect(b, `the ${id} prompt`).toBeVisible(); await press(b); };
  const sheet = page.locator('.sheet-backdrop[role=dialog]');
  const button = (name: RegExp | string, exact = false) => sheet.getByRole('button', { name, exact });
  const place = () => page.getByTestId('hud-district').innerText();
  /** Feet on the ground the physics gives, inside a room's floor. */
  const feet = () => page.evaluate(() => { const w = window as unknown as W, p = w.__playerPos; return +(p.y - w.__physics.getGroundHeight(p.x, p.z)).toFixed(3); });

  // ---- in from the road
  await put(...plot(150, 8), -Math.PI / 2);
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__naijaTest.perf.countByPrefix('new-dawn-community').objects), { timeout: 60_000 }).toBe(1);
  await page.waitForTimeout(3000);
  await shot('1-from-the-lane');
  await walk([plot(138, 8), plot(112, 9)], 0.8);
  check('the HUD names the community', (await place()).includes('New Dawn Community'), await place());
  await shot('2-main-street');
  await walk([plot(112, 38.8)], 0.6);

  // ---- Mama Chidi's shop
  const start = await econ(page);
  await walk([inB(SHOP, -4.4, 1.8), inB(SHOP, -2.2, 1.75), inB(SHOP, -0.75, 1.35)], 0.4);
  await page.waitForTimeout(2500);
  check('shop: inside, on its floor', /Mama Chidi/.test(await place()) && Math.abs(await feet()) < 0.1, { place: await place(), feet: await feet() });
  await shot('3-mama-chidi');
  await use('shelf_snacks');
  await press(button('Add to basket'));
  await press(button('Close').first());
  await walk([inB(SHOP, -0.85, -0.6), inB(SHOP, -0.85, -2.3)], 0.4);
  await use('shop_counter');
  await press(button(/^Pay ₦/));
  await press(button(/Confirm & pay/));
  await expect(sheet.getByRole('status')).toContainText('Paid');
  await shot('4-shop-receipt');
  const bought = await econ(page);
  check('shop: paid once, item in the bag, basket empty', sum(bought.inventory) === sum(start.inventory) + 1 && sum(bought.basket) === 0 && bought.balance < start.balance, { before: start.balance, after: bought.balance });
  await press(button('Close').first());
  await walk([inB(SHOP, -0.85, -0.6), inB(SHOP, -1.2, 1.7), inB(SHOP, -2.6, 1.75), inB(SHOP, -5, 1.8)], 0.4);

  // ---- Iya Bisi's Kitchen
  await walk([inB(KITCHEN, -6, -2.4), inB(KITCHEN, -3.8, -2.4), inB(KITCHEN, -1, -2.6)], 0.4);
  await page.waitForTimeout(4000);
  check('kitchen: inside, on its floor', /Iya Bisi/.test(await place()) && Math.abs(await feet()) < 0.1, { place: await place(), feet: await feet() });
  await shot('5-iya-bisi');
  await use('restaurant_counter');
  for (let i = 0; i < 2; i++) await press(button('More Zobo (large)'));
  await press(button('Review order'));
  await press(button(/Confirm & pay/));
  await expect(sheet.getByRole('status')).toContainText('added to your Bag');
  await press(button('Done'));
  const ate = await econ(page);
  check('kitchen: two zobo in the bag, paid', ate.inventory.r_zobo === 2 && ate.balance < bought.balance, { before: bought.balance, after: ate.balance });
  await walk([inB(KITCHEN, -3.8, -2.4), inB(KITCHEN, -6, -2.4)], 0.4);

  // ---- home: since 22 Dec 2026 a new player rents the slum room, so No. 12 is rented first (SETUP: the housing rules, charged)
  if ((await econ(page)).home.ownerId === '') {
    const r = await page.evaluate(() => (window as unknown as { __naijaTest: { setup: { takeHome: (h: string, t: string) => { ok: boolean } } } }).__naijaTest.setup.takeHome('no12', 'rent'));
    check('home: rented through the housing rules', r.ok, r);
  }
  await walk([inB(HOME, -6, -1.4)], 0.5);
  await shot('6-home-front');
  await walk([inB(HOME, -4.2, -1.4), inB(HOME, -3.2, -0.6)], 0.35);
  await page.waitForTimeout(2500);
  check('home: inside, on its floor', /your home/.test(await place()) && Math.abs(await feet()) < 0.1, { place: await place(), feet: await feet() });
  const lights = (await econ(page)).home.lightsOn;
  await use('home_lights');
  await expect.poll(async () => (await econ(page)).home.lightsOn).toBe(!lights);
  await shot('7-home');
  await walk([inB(HOME, -0.9, -1.2), inB(HOME, 1.5, -1.2), inB(HOME, 2.7, 0)], 0.35);
  await use('home_storage');
  await press(button('Store', true).first());
  await expect.poll(async () => sum((await econ(page)).home.storage)).toBeGreaterThan(0);
  await shot('8-storage');
  check('home: lights and storage work', true, { storage: (await econ(page)).home.storage });
  await press(button('Close').first());
  await walk([inB(HOME, 1.5, -1.2), inB(HOME, -0.9, -1.2), inB(HOME, -3.4, -1.4), inB(HOME, -6, -1.4)], 0.35);

  // ---- the lanes between the rooms
  await walk([plot(111, 64), plot(84, 64), plot(56, 64), plot(56, 50)], 0.8);
  await page.waitForTimeout(1500);
  await shot('9-rooms');
  await walk([plot(56, 31)], 0.8);
  await shot('10-north-lane');
  const render = await hooks(page, 'renderInfo'), fps = await hooks<number>(page, 'fps', 5000);
  check('walked through the rooms by the lanes', true, { render, fpsOnThisPC: Math.round(fps) });

  // ---- the map
  await put(...plot(112, 60), Math.PI / 2);
  await page.getByRole('button', { name: /open the map/ }).first().click();
  await page.getByTestId('full-map').waitFor({ state: 'visible' });
  await page.getByTestId('map-locate').click();
  await page.waitForTimeout(2000);
  await shot('11-map');
  check('no page errors', errors.length === 0, errors.slice(0, 5));
});
