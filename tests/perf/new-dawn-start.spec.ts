import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import { advanceCreator, ensureTestAccount, startCharacterCreation } from '../character-creation';
import { TouchDriver, centre, econ, hooks, player } from '../mobile/helpers';

/**
 * 19 Dec 2026: every new player starts in New Dawn Community. A brand-new account goes through the visible screens, stands
 * in front of home, does Mama Chidi's parcel run on foot (keyboard or touch stick), is paid once, saves and continues.
 * Nothing is placed or granted by the test.
 * PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/new-dawn-start.spec.ts
 */
test.use({ actionTimeout: 15_000 });
const X0 = -594.3, Z0 = 1333.7;
const SHOP = [X0 + 118.5 + 3.25, Z0 + 37];
const plot = (x: number, z: number): [number, number] => [X0 + x, Z0 + z];
const inB = (b: number[], x: number, z: number): [number, number] => [b[0] + x, b[1] + z];
type W = Record<string, any>;

test('a new player starts in New Dawn and finishes the first job there', async ({ page, browserName }, info) => {
  test.setTimeout(900_000);
  const proj = info.project.name, touch = proj.startsWith('mobile'), dir = 'test-results/visual/new-dawn-start';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  // console errors are printed (not failed on), so a load failure after the reload shows its cause in the log
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', proj, m.text().slice(0, 300)); });
  const shot = (name: string) => page.screenshot({ path: `${dir}/${proj}-${name}.png`, timeout: 60_000 }).catch((e) => console.log('no screenshot', name, String(e).slice(0, 80)));
  const press = async (b: ReturnType<Page['locator']>) => (touch ? b.tap() : b.click());
  const where = () => page.evaluate(() => { const w = window as unknown as W, p = w.__playerPos; return { loc: w.__naijaLocation.get().id as string, x: p.x as number, y: p.y as number, z: p.z as number, ground: w.__physics.getGroundHeight(p.x, p.z) as number }; });

  const t0 = Date.now();
  await page.goto('/');
  await ensureTestAccount(page); // reloads the page
  await page.getByRole('button', { name: /^(Play|New game)$/ }).waitFor({ state: 'visible', timeout: 240_000 });
  console.log('TITLE', proj, ((Date.now() - t0) / 1000).toFixed(1), 's, with a dev server');
  await startCharacterCreation(page);
  await advanceCreator(page);
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await press(cont);
  await expect(page.getByRole('heading', { name: 'New Dawn Community' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Enter World/ })).toBeEnabled({ timeout: 240_000 });
  await shot('1-arrival');
  await press(page.getByRole('button', { name: /Enter World/ }));
  await page.waitForFunction(() => { const w = window as unknown as W; return w.__naijaTest?.ready() && w.__naijaLocation?.get().phase === 'ready'; }, null, { timeout: 120_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__naijaTest.perf.countByPrefix('new-dawn-community').objects), { timeout: 60_000 }).toBe(1);
  // a new game wakes at home (Phase 02, 22 Dec 2026): lying on the mattress in the rented room, with the first-run hints
  const room = await page.evaluate(async () => {
    const p = await import('/src/world/community/slumRoomPlan.ts' as string);
    const w = (x: number, z: number) => p.roomToWorld(x, z);
    return { inside: w(0, 1.2), door: w(0, p.SLUM_ROOM.hz + 1.6), floor: p.slumRoomFloor.y as number | null };
  });
  await expect.poll(async () => hooks<string | null>(page, 'pose'), { timeout: 30_000 }).toBe('lie');
  const start = await where();
  expect(start.loc).toBe('wuse-2');
  expect(await page.evaluate(async ([x, z]) => (await import('/src/world/community/slumRoomPlan.ts' as string)).inSlumRoom(x, z), [start.x, start.z]), 'waking in the room').toBe(true);
  await expect(page.getByTestId('hud-district')).toContainText('New Dawn Community');
  await expect(page.getByTestId('first-run-hints')).toBeVisible();
  // no origin was picked, so the default (Hustler, shared/origins.ts) set the start: wallet, clout and the wallet history
  // read through the game's own hook: a test's import() of the module can get a separate, untouched copy
  const startEcon = await hooks<{ origin?: string; balance: number; clout: number; streetHeat: number; transactions: { description: string; amount: number }[] }>(page, 'economy');
  expect({ origin: startEcon.origin, balance: startEcon.balance, clout: startEcon.clout, heat: startEcon.streetHeat, tx: startEcon.transactions.map((t: { description: string; amount: number }) => [t.description, t.amount]) })
    .toEqual({ origin: 'hustler', balance: 15000, clout: 150, heat: 0, tx: [['Starting money · Hustler', 15000]] });
  await page.waitForTimeout(4000); // models arrive
  await shot('2-wake');
  await press(page.getByTestId('first-run-hints-close'));
  await expect(page.getByTestId('first-run-hints')).toHaveCount(0);
  await press(page.locator('[data-testid^="interact-home_getup_room-mattress"]'));
  await expect.poll(async () => hooks<string | null>(page, 'pose'), { timeout: 10_000 }).toBe(null);
  await page.waitForTimeout(1500);
  const up = await where();
  expect(Math.abs(up.y - up.ground), 'standing on the room floor').toBeLessThan(0.1);
  await shot('2-start');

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

  // ---- take the job on the phone
  const before = await econ(page);
  await press(page.getByRole('button', { name: 'Phone', exact: true }));
  await press(page.getByRole('button', { name: 'Open Jobs' }));
  await shot('3-jobs');
  const accept = page.getByRole('button', { name: 'Accept job', exact: true });
  await accept.scrollIntoViewIfNeeded();
  await press(accept);
  await page.keyboard.press('Escape');
  if (await page.getByRole('button', { name: 'Accept job' }).or(page.getByText('Cancel job…')).first().isVisible().catch(() => false)) await page.keyboard.press('Escape');
  await expect(page.locator('.hud-job')).toContainText("Mama Chidi's shop");

  // ---- out of the room by its doorway, then collect the parcel at the counter and carry it to the desk
  await walk([[room.inside.x, room.inside.z], [room.door.x, room.door.z]], 0.4);
  await walk([plot(112, 62), plot(112, 38.8)], 0.8);
  await walk([inB(SHOP, -4.4, 1.8), inB(SHOP, -2.2, 1.75), inB(SHOP, -0.75, 1.35), inB(SHOP, -0.85, -0.6), inB(SHOP, -0.85, -2.3)], 0.4);
  await shot('4-counter');
  await press(page.getByTestId('interact-job_collect'));
  await expect(page.locator('.hud-job')).toContainText('parcel desk');
  await walk([inB(SHOP, -0.85, -0.6), inB(SHOP, -1.2, 1.7), inB(SHOP, -2.6, 1.75), inB(SHOP, -5, 1.8)], 0.4);
  await walk([plot(112, 60), plot(112, 90)], 0.8);
  await shot('5-main-street');
  await walk([plot(112, 120), plot(116, 122)], 0.8);
  await shot('6-parcel-desk');
  await press(page.getByTestId('interact-job_deliver_new_dawn'));
  await expect.poll(async () => (await econ(page)).balance).toBe(before.balance + 3500);
  await expect(page.getByTestId('interact-job_deliver_new_dawn')).toHaveCount(0);

  // ---- neighbours, and the lanes
  const people = (await hooks<{ id: string; name: string; y: number; phase: string }[]>(page, 'streetNpcs')).filter((n) => n.id.startsWith('npc_newdawn_'));
  console.log('RESIDENTS', JSON.stringify(people.map((n) => [n.name, n.phase, +n.y.toFixed(2)])));
  expect(people.length).toBeGreaterThanOrEqual(3);
  await walk([plot(112, 98), plot(84, 98), plot(56, 98)], 0.9);
  await shot('7-lane');
  console.log('FPS on this PC', proj, Math.round(await hooks<number>(page, 'fps', 4000)), JSON.stringify(await hooks(page, 'renderInfo')));

  // ---- save, reload, continue in the same place
  const left = await player(page);
  await page.evaluate(() => (window as unknown as W).__naijaLocation.save());
  await page.reload({ waitUntil: 'domcontentloaded' });
  const go = page.getByRole('button', { name: 'Continue', exact: true });
  await go.waitFor({ state: 'visible', timeout: 240_000 });
  await press(go);
  await page.waitForFunction(() => { const w = window as unknown as W; return w.__naijaTest?.ready() && w.__naijaLocation?.get().phase === 'ready'; }, null, { timeout: 120_000 });
  await page.waitForTimeout(2000);
  const back = await where();
  expect(back.loc).toBe('wuse-2');
  expect(Math.hypot(back.x - left.x, back.z - left.z), `back where they saved: left ${JSON.stringify(left)}, back ${JSON.stringify(back)}`).toBeLessThan(1.5);
  expect((await econ(page)).balance).toBe(before.balance + 3500);

  // ---- Reset spawn returns to the community, not to Ajesa Street
  await press(page.getByRole('button', { name: 'Pause menu' }));
  await shot('8-pause');
  await press(page.getByRole('button', { name: /Reset/ }).first());
  await expect.poll(async () => { const p = await where(); return Math.hypot(p.x - (X0 + 109.5), p.z - (Z0 + 64)); }).toBeLessThan(2);
  expect(errors).toEqual([]);
});
