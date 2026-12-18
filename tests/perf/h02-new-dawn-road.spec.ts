import { advanceCreator, ensureTestAccount, startCharacterCreation } from '../character-creation';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import { LANE_END, LANE_JUNCTION, LANE_NAME } from '../../apps/client/src/world/link/newDawnLane';

/**
 * H02 (18 Dec 2026): the round trip to New Dawn Community's plot, driven in the running game. The player's own car drives
 * itself (the game's auto drive) from Wuse II to the end of the fictional access lane, turns round, and drives back by the
 * legal way (south on Herbert Macaulay Way, Samuel Ademulegun Avenue, then north). Position, speed, surface and loaded
 * section are sampled about twice a second.
 *
 * Test-only shortcuts (not gameplay): test money, standing the player at the car door, and starting the journey by the
 * game's own journey functions (localTransport.ts) instead of tapping the map: the lane's end is not a listed place yet.
 * PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/h02-new-dawn-road.spec.ts --project=desktop
 */
type W = Record<string, any>;
const ev = <T,>(page: Page, fn: (w: W) => T) => page.evaluate((src) => (0, eval)(`(${src})`)(window), fn.toString()) as Promise<T>;
test.use({ actionTimeout: 15_000 });

test('the round trip to the New Dawn plot, driven both ways', async ({ page }, info) => {
  test.setTimeout(3_000_000);
  const proj = info.project.name, touch = proj.startsWith('mobile'), dir = 'test-results/visual/h02-road';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  const out: W = { checks: {} };
  const check = (name: string, ok: boolean, detail: unknown = null) => { out.checks[name] = { ok, detail }; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(detail)?.slice(0, 400)); expect.soft(ok, `${name}: ${JSON.stringify(detail)}`).toBe(true); };
  const shot = (name: string) => page.screenshot({ path: `${dir}/${proj}-${name}.png`, timeout: 60_000 }).catch((e) => console.log('no screenshot', name, String(e).slice(0, 80)));

  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('naija-life-3d.cameraMode', 'third'); });
  await page.goto('/');
  // a fresh dev server compiles the app on its first load, which can take longer than one action's timeout
  await page.getByRole('button').first().waitFor({ state: 'visible', timeout: 240_000 });
  // signing up reloads the page, so the title screen is waited for after that, not before
  await ensureTestAccount(page);
  await page.getByRole('button', { name: /^(Play|New game)$/ }).waitFor({ state: 'visible', timeout: 240_000 });
  await startCharacterCreation(page);
  await advanceCreator(page);
  await page.getByRole('button', { name: /Continue to Enter World/ }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await page.locator('[data-location="wuse-2"]').click();
  await expect(page.getByRole('button', { name: /Enter World/ })).toBeEnabled({ timeout: 240_000 });
  await page.getByRole('button', { name: /Enter World/ }).click();
  await page.waitForFunction(() => (window as W).__naijaTest?.ready() && (window as W).__naijaLocation?.get().phase === 'ready', null, { timeout: 120_000 });
  await page.waitForTimeout(3000);

  // a car of the player's own, from the dealership app
  await ev(page, (w) => w.__naijaTest.setup.grantMoney(150_000));
  const phone = page.locator('.smartphone-container');
  await page.getByRole('button', { name: /^Phone$/ }).click();
  await phone.getByRole('button', { name: /Car Dealer/ }).first().click();
  await phone.getByTestId('dealer-car-w201_1982').click();
  await phone.getByTestId('dealer-buy').click();
  await phone.getByTestId('dealer-confirm').click();
  await page.waitForTimeout(1500);
  await phone.getByRole('button', { name: /Close phone/ }).click();
  await page.waitForTimeout(2000);
  const carId = await ev(page, (w) => w.__ownership.get().vehicles[0]?.id as string);
  await page.evaluate((id) => { const w = window as W, a = w.__vehicleOccupancy.accessPointsWorld(id).find((x: W) => x.seat === 'driver'); w.__naijaTest.setup.placePlayerWorld(a.world.x, 0, a.world.z); }, carId);
  await page.waitForTimeout(1500);
  if (touch) await page.getByRole('button', { name: /drive|enter|get in/i }).first().tap(); else await page.keyboard.press('e');
  await page.waitForTimeout(1500);
  const start = await ev(page, (w) => ({ occ: w.__vehicleOccupancy.store.get().occupied?.instanceId ?? null, x: w.__playerPos.x as number, z: w.__playerPos.z as number }));
  check('in the driver\'s seat', start.occ === carId, start);
  await shot('1-start');

  const go = (x: number, z: number, name: string) => page.evaluate(async ([X, Z, n]) => {
    const lt = await import(/* @vite-ignore */ '/src/gameplay/localTransport.ts' as string);
    await lt.loadJourneyNetwork();
    const o = lt.journeyOptions({ id: 'h02', name: n, category: 'place', reach: 'here', target: { districtId: 'wuse-2', x: X, z: Z } });
    if (!o) return { ok: false, message: 'no journey', length: 0, streets: [] };
    return { ...lt.startCarJourney(o, 'auto'), length: o.taxi.ok ? o.taxi.route.length : 0, streets: o.taxi.ok ? o.taxi.route.streets : [] };
  }, [x, z, name] as const);
  /** Drive to the end; a screenshot when the car first passes each named point. */
  const drive = async (points: { name: string; x: number; z: number; r: number }[], timeout: number) => {
    const t0 = Date.now(), rows: W[] = [], left = [...points];
    let end: W | null = null;
    while (Date.now() - t0 < timeout) {
      const s = await ev(page, (w) => { const p = w.__playerPos, c = w.__naijaTest.camera(); return { x: p.x, z: p.z, y: p.y, g: w.__physics.getGroundHeight(p.x, p.z), v: w.__driving.state.speed, d: w.__driving.isDrivable(p.x, p.z), a: w.__driving.autoDrive.status(), occ: !!w.__vehicleOccupancy.store.get().occupied, tile: w.__tiles.tileAt(p.x, p.z)?.entry.id ?? 'window', cam: c.y }; }) as W;
      rows.push({ t: Date.now() - t0, ...s });
      const i = left.findIndex((q) => Math.hypot(q.x - s.x, q.z - s.z) < q.r);
      if (i >= 0) await shot(left.splice(i, 1)[0].name);
      if (s.a && s.a.status !== 'driving') { end = s; break; }
      await page.waitForTimeout(450);
    }
    const tiles = [...new Set(rows.map((r) => r.tile))];
    let dist = 0; for (let i = 1; i < rows.length; i++) dist += Math.hypot(rows[i].x - rows[i - 1].x, rows[i].z - rows[i - 1].z);
    const heights = rows.map((r) => r.y - r.g).sort((a, b) => a - b);
    fs.writeFileSync(`${dir}/${proj}-${points[0].name}-samples.json`, JSON.stringify(rows));
    return { end, tiles, distM: Math.round(dist), seconds: Math.round((Date.now() - t0) / 1000), offRoad: rows.filter((r) => !r.d).length, samples: rows.length, heightRange: [+heights[0].toFixed(2), +heights[heights.length - 1].toFixed(2)], maxV: Math.max(...rows.map((r) => r.v)), passed: points.length - left.length };
  };

  // ---- in
  const a = await go(LANE_END[0], LANE_END[1], 'New Dawn plot');
  check('in: the journey starts and ends on the access lane', a.ok && a.streets.at(-1) === LANE_NAME, a);
  expect(a.ok, 'nothing to drive if the journey in does not start').toBe(true);
  const inn = await drive([{ name: '2-herbert-macaulay-in', x: -560, z: 1060, r: 25 }, { name: '3-lane-mouth', x: LANE_JUNCTION[0] - 8, z: LANE_JUNCTION[1] - 22, r: 14 }], 1_200_000);
  const atEnd = await ev(page, (w) => ({ x: w.__playerPos.x as number, z: w.__playerPos.z as number }));
  await page.waitForTimeout(1000);
  await shot('4-lane-end');
  check('in: it arrives at the plot', inn.end?.a?.status === 'arrived' && Math.hypot(atEnd.x - LANE_END[0], atEnd.z - LANE_END[1]) < 20, { ...inn, end: inn.end?.a });
  check('in: always on a road surface, at road height', inn.offRoad === 0 && inn.heightRange[1] - inn.heightRange[0] < 1, { offRoad: inn.offRoad, samples: inn.samples, heightRange: inn.heightRange });

  // ---- the map, with the lane drawn as fictional
  await page.getByRole('button', { name: /open the map/ }).first().click();
  await page.getByTestId('full-map').waitFor({ state: 'visible', timeout: 10_000 });
  await page.getByTestId('map-locate').click();
  await page.waitForTimeout(2000);
  await shot('5-map-at-plot');
  await page.getByRole('button', { name: 'Close map' }).click();
  await page.waitForTimeout(7000); // the finished drive's status clears

  // ---- out
  const b = await go(start.x, start.z, 'Wuse II');
  check('out: the journey starts by the legal way north', b.ok && b.streets.includes('Samuel Ademulegun Avenue'), b);
  expect(b.ok, 'nothing to drive if the journey out does not start').toBe(true);
  const outw = await drive([{ name: '6-herbert-macaulay-south', x: -330, z: 1475, r: 30 }, { name: '7-section-3-5', x: -100, z: 1600, r: 120 }], 1_500_000);
  const home = await ev(page, (w) => ({ x: w.__playerPos.x as number, z: w.__playerPos.z as number }));
  await shot('8-back-in-wuse2');
  check('out: it gets back to where it started', outw.end?.a?.status === 'arrived' && Math.hypot(home.x - start.x, home.z - start.z) < 40, { ...outw, end: outw.end?.a, home, start });
  check('out: through both new sections', outw.tiles.includes('wuse2-sq2_5') && outw.tiles.includes('wuse2-sq3_5'), outw.tiles);
  check('out: always on a road surface, at road height', outw.offRoad === 0 && outw.heightRange[1] - outw.heightRange[0] < 1, { offRoad: outw.offRoad, samples: outw.samples, heightRange: outw.heightRange });
  check('no page errors', errors.length === 0, errors.slice(0, 5));
  fs.writeFileSync(`${dir}/${proj}-results.json`, JSON.stringify({ ...out, in: inn, out: outw }, null, 1));
});
