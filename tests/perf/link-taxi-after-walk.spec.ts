import { ensureTestAccount, advanceCreator, startCharacterCreation } from '../character-creation';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';

/**
 * Ride-hailing across the Estate Link after walking across it both ways (the order of wuse2-play.spec.ts §16):
 * walk from Wuse II into Abuja Estate, start a walking route there, walk back into Wuse II, then take a taxi to
 * Iya Bisi's Kitchen in the estate. The taxi must carry the passenger across the link, arrive, and charge once,
 * and cross the gate exactly once (16 Dec 2026: the gate distance jumped at the bend, so the estate handed the
 * passenger straight back to Wuse II, on foot, and the ride was refunded; unit test: tests/geo/estate-link.test.ts).
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/link-taxi-after-walk.spec.ts --project=desktop --project=mobile
 * LINK_CPU_THROTTLE=4 runs the ride on a 4× slower CPU (as on a loaded machine or a phone).
 * Output: test-results/perf/link-taxi-after-walk-<project>.json: a frame trace around each area switch, and every
 * seat change with its call stack; -walkback.json when the walk back did not cross (with a collision probe).
 */
type W = Record<string, any>;
const ev = <T,>(page: Page, fn: (w: W) => T) => page.evaluate((src) => (0, eval)(`(${src})`)(window), fn.toString()) as Promise<T>;
const place = (page: Page, p: { x: number; z: number }) => page.evaluate((q) => (window as W).__naijaTest.setup.placePlayerWorld(q.x, (window as W).__physics.getGroundHeight(q.x, q.z), q.z), p);

test.use({ actionTimeout: 15_000 });

test('taxi across the Estate Link after walking across it both ways', async ({ page }, testInfo) => {
  test.setTimeout(900_000);
  const proj = testInfo.project.name;
  const touch = proj.startsWith('mobile');
  const dir = 'test-results/visual/link-taxi-after-walk';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  const out: W = { checks: {} };
  const check = (name: string, ok: boolean, detail: unknown = null) => { out.checks[name] = { ok, detail }; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 600)); expect.soft(ok, `${name}: ${JSON.stringify(detail)}`).toBe(true); };

  await page.goto('/');
  await ensureTestAccount(page);
  await expect(page.getByRole('button', { name: /^(Play|New game)$/ })).toBeVisible({ timeout: 120_000 });
  await startCharacterCreation(page);
  await advanceCreator(page);
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  await page.locator('[data-location="wuse-2"]').click();
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 180_000 });
  await enter.click();
  await page.waitForFunction(() => (window as W).__naijaTest?.ready() && (window as W).__naijaLocation?.get().phase === 'ready', null, { timeout: 60_000 });
  await page.waitForFunction(() => (window as W).__physics.gridCount > 1500, null, { timeout: 300_000 });
  await page.waitForTimeout(2000);

  // a frame trace (ring buffer) of the state the Estate Link hand-over depends on
  await page.evaluate(() => {
    const w = window as W;
    const buf: unknown[] = [];
    w.__linkTrace = buf;
    let lastLoc = '';
    const step = () => {
      const loc = w.__naijaLocation.get();
      const occ = w.__vehicleOccupancy.store.get().occupied;
      const t = w.__taxi.get();
      const car = w.__driving.sims.get('taxi')?.car;
      const row = { t: Math.round(performance.now()), loc: `${loc.id}:${loc.phase}`, occ: occ ? `${occ.instanceId}/${occ.seat}` : null, p: [Math.round(w.__playerPos.x * 10) / 10, Math.round(w.__playerPos.z * 10) / 10], gate: loc.id === 'abuja-estate' ? w.__link.gateCoord(...w.__link.estateToAbuja(w.__playerPos.x, w.__playerPos.z)) : w.__link.gateCoord(w.__playerPos.x, w.__playerPos.z), trip: t?.trip.phase ?? null, drv: w.__taxiDriver.state(), car: car ? [Math.round(car.x * 10) / 10, Math.round(car.z * 10) / 10] : null };
      buf.push(row);
      if (buf.length > 400) buf.shift();
      if (row.loc !== lastLoc) { (w.__linkSwitches ??= []).push({ ...row, before: buf.slice(-40, -1) }); lastLoc = row.loc; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  const link = await ev(page, (w) => { const L = w.__link; return { T: L.T, dK: L.dK, dE: L.dE, D0: L.D0, LW: L.LW }; });
  const faceToward = async (tx: number, tz: number) => {
    const vw2 = page.viewportSize()!;
    for (let i = 0; i < 6; i++) {
      const c = await ev(page, (w) => ({ ...w.__naijaTest.camera(), p: { x: w.__playerPos.x, z: w.__playerPos.z } }));
      const want = Math.atan2(tx - c.p.x, tz - c.p.z), have = Math.atan2(c.dx, c.dz);
      const err = Math.atan2(Math.sin(want - have), Math.cos(want - have));
      if (Math.abs(err) < 0.06) return true;
      const px = Math.max(-500, Math.min(500, -err / 0.003));
      await page.mouse.move(vw2.width * 0.5, vw2.height * 0.42);
      await page.mouse.down();
      for (let k = 1; k <= 10; k++) await page.mouse.move(vw2.width * 0.5 + (px * k) / 10, vw2.height * 0.42);
      await page.mouse.up();
      await page.waitForTimeout(250);
    }
    return false;
  };

  // 1. walk from Wuse II along the Estate Link into Abuja Estate
  await place(page, { x: link.D0[0] + link.dK[0] * (link.LW - 22), z: link.D0[1] + link.dK[1] * (link.LW - 22) });
  await page.waitForTimeout(1200);
  await faceToward(link.T[0] + link.dE[0] * 30, link.T[1] + link.dE[1] * 30);
  await page.keyboard.down('Shift'); await page.keyboard.down('w');
  for (let i = 0; i < 200; i++) { if ((await ev(page, (w) => w.__naijaLocation.get().id)) === 'abuja-estate') break; await page.waitForTimeout(150); }
  await page.keyboard.up('w'); await page.keyboard.up('Shift');
  await page.waitForFunction(() => (window as W).__naijaLocation.get().phase === 'ready', null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  const inEstate = await ev(page, (w) => w.__naijaLocation.get().id);
  check('walked into Abuja Estate along the link', inEstate === 'abuja-estate', inEstate);

  // 2. a walking route from the estate to a Wuse II place (the full spec starts one here and never ends it)
  const mini = page.getByTestId('estate-minimap');
  if (touch) await mini.tap(); else await mini.click();
  await page.getByTestId('full-map').waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForTimeout(1000);
  await page.getByTestId('map-search').fill('wema');
  await page.waitForTimeout(800);
  await page.getByTestId('map-results').getByRole('button').first().click();
  await page.waitForTimeout(800);
  await page.getByTestId('map-directions').click();
  await page.waitForTimeout(500);
  await page.getByTestId('journey-walk').getByRole('button', { name: 'Start' }).click();
  await page.waitForTimeout(800);

  // 3. walk back through the gate into Wuse II
  const startE = await ev(page, (w) => { const L = w.__link; const [x, z] = L.abujaToEstate(L.T[0] + L.dE[0] * 14, L.T[1] + L.dE[1] * 14); return { x, z, tx: L.abujaToEstate(L.T[0] - L.dK[0] * 6, L.T[1] - L.dK[1] * 6) }; }); // just past the gate: along the road, not across the bend into its wall
  // SETUP ONLY: stand facing along the road toward the gate (the walk itself is real input)
  await page.evaluate((q) => { const w = window as W; w.__naijaTest.setup.placePlayerWorldFacing(q.x, w.__physics.getGroundHeight(q.x, q.z), q.z, Math.atan2(q.tx[0] - q.x, q.tx[1] - q.z)); }, startE);
  await page.waitForTimeout(1200);
  const faced = await faceToward(startE.tx[0], startE.tx[1]);
  const pre = await ev(page, (w) => ({ p: [w.__playerPos.x, w.__playerPos.z], cam: w.__naijaTest.camera(), map: !!document.querySelector('[data-testid="full-map"]'), active: document.activeElement?.tagName }));
  await page.keyboard.down('Shift'); await page.keyboard.down('w');
  for (let i = 0; i < 200; i++) { const loc = await ev(page, (w) => w.__naijaLocation.get()); if (loc.id === 'wuse-2') break; await page.waitForTimeout(100); }
  await page.keyboard.up('w'); await page.keyboard.up('Shift');
  out.walkBack = { startE, faced, pre, post: await ev(page, (w) => { const L = w.__link, [X, Z] = L.estateToAbuja(w.__playerPos.x, w.__playerPos.z); return { loc: w.__naijaLocation.get(), p: [w.__playerPos.x, w.__playerPos.z], gateIfEstate: L.gateCoord(X, Z), wuseChunk: performance.getEntriesByType('resource').filter((e) => /Wuse2World/.test(e.name)).map((e) => Math.round((e as PerformanceResourceTiming).responseEnd)) }; }) };
  // not across yet: what holds the player (bounds, colliders, ground ahead), and does it cross if given longer?
  if (out.walkBack.post.loc.id !== 'wuse-2') {
    out.walkBack.probe = await page.evaluate((tx) => {
      const w = window as W, ph = w.__physics, me = w.__playerPos;
      const L = Math.hypot(tx[0] - me.x, tx[1] - me.z), ux = (tx[0] - me.x) / L, uz = (tx[1] - me.z) / L;
      const at = (d: number) => { const x = me.x + ux * d, z = me.z + uz * d, g = ph.getGroundHeight(x, z); return { d, x: +x.toFixed(2), z: +z.toFixed(2), g: +g.toFixed(3), inBounds: ph.isInsideBounds(x, z), free: ph.isSpaceFree(x, g, z, 0.35, 1.7), dyn: ph.dynamicLabelAt(x, z, 0.6) }; };
      const loc = (x: number, z: number) => { if (!ph.frame) return [x, z]; const o = { x: 0, z: 0 }; ph.frame.toLocal(x, z, o); return [o.x, o.z]; };
      const [lx, lz] = loc(me.x + ux, me.z + uz);
      const boxes = (ph.colliders as W[]).filter((c) => c.type === 'box' ? Math.hypot(Math.max(c.min.x, Math.min(lx, c.max.x)) - lx, Math.max(c.min.z, Math.min(lz, c.max.z)) - lz) < 1.5 : Math.hypot(c.center.x - lx, c.center.y - lz) < c.radius + 1.5).map((c) => ({ id: c.id, label: c.label, y: c.type === 'box' ? [c.min.y, c.max.y] : [c.minY, c.maxY] }));
      const grid = (ph.gridNear ? ph.gridNear(lx - 1.5, lz - 1.5, lx + 1.5, lz + 1.5, []) : []).map((c: W) => ({ id: c.id, kind: c.kind, label: c.label, y: [c.minY, c.maxY] }));
      const resolve = [0.2, 0.4, 0.6, 1].map((d) => { const q = me.clone(); q.x += ux * d; q.z += uz * d; const x0 = q.x, z0 = q.z; const r = ph.resolveObstacleCollision(q, 0.35, 1.7); return { d, collided: r.collided, pushed: [+(q.x - x0).toFixed(3), +(q.z - z0).toFixed(3)] }; });
      const inExt = (x: number, z: number) => { const [a, b] = loc(x, z); return (ph.boundsExtensions as [number, number][][]).map((poly, i) => { let s = 0; for (let k = 0; k < poly.length; k++) { const p0 = poly[k], p1 = poly[(k + 1) % poly.length]; const c = (p1[0] - p0[0]) * (b - p0[1]) - (p1[1] - p0[1]) * (a - p0[0]); if (Math.abs(c) < 1e-9) continue; if (!s) s = Math.sign(c); else if (Math.sign(c) !== s) return null; } return i; }).filter((i) => i !== null); };
      return { y: me.y, ahead: [0, 0.5, 1, 1.5, 2, 3].map(at), resolve, bounds: ph.worldBounds, frame: !!ph.frame, local: loc(me.x, me.z), extCount: ph.boundsExtensions.length, extAt: [0, 0.5, 1].map((d) => inExt(me.x + ux * d, me.z + uz * d)), boxes, grid, dynIds: ph.dynamicIds() };
    }, startE.tx);
    out.walkBack.camAtStall = await ev(page, (w) => w.__naijaTest.camera());
    // again from 4 m before the gate, facing along the road (SETUP ONLY), so the ride can still be tested
    const near = await ev(page, (w) => { const L = w.__link; const [x, z] = L.abujaToEstate(L.T[0] + L.dE[0] * 4, L.T[1] + L.dE[1] * 4); return { x, z }; });
    await page.evaluate((q) => { const w = window as W; w.__naijaTest.setup.placePlayerWorldFacing(q.x, w.__physics.getGroundHeight(q.x, q.z), q.z, Math.atan2(q.tx[0] - q.x, q.tx[1] - q.z)); }, { ...near, tx: startE.tx });
    await page.waitForTimeout(1200);
    const t0 = Date.now();
    await page.keyboard.down('w');
    out.walkBack.retry = await page.waitForFunction(() => (window as W).__naijaLocation.get().id === 'wuse-2', null, { timeout: 30_000 }).then(() => Date.now() - t0).catch(() => 'never (30 s)');
    await page.keyboard.up('w');
    await page.waitForFunction(() => (window as W).__naijaLocation.get().phase === 'ready', null, { timeout: 120_000 });
    await page.waitForTimeout(1500);
    fs.writeFileSync(`test-results/perf/link-taxi-after-walk-${proj}-walkback.json`, JSON.stringify(out.walkBack, null, 1));
  }
  console.log('WALKBACK', JSON.stringify(out.walkBack));
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/link-taxi-after-walk-${proj}-walkback.json`, JSON.stringify(out.walkBack, null, 1));
  await page.screenshot({ path: `${dir}/${proj}-walk-back.png` });
  await page.waitForFunction(() => (window as W).__naijaLocation.get().phase === 'ready', null, { timeout: 120_000 });
  await page.waitForTimeout(1500);
  const back = await ev(page, (w) => ({ loc: w.__naijaLocation.get().id, p: [w.__playerPos.x, w.__playerPos.z], gate: w.__link.gateCoord(w.__playerPos.x, w.__playerPos.z) }));
  check('walked back into Wuse II on the link', back.loc === 'wuse-2' && back.gate !== null && back.gate < 0, back);

  // 4. taxi from there to Iya Bisi's Kitchen (Abuja Estate)
  const balTx = await ev(page, (w) => w.__naijaTest.economy().balance);
  const txBefore = await ev(page, (w) => w.__naijaTest.economy().transactions.filter((t: W) => t.id.startsWith('taxi:')).length);
  const openMap = page.getByTestId('geo-minimap').getByRole('button', { name: /open the map/ });
  if (touch) await openMap.tap(); else await openMap.click();
  await page.getByTestId('full-map').waitFor({ state: 'visible', timeout: 8000 });
  await page.getByTestId('map-search').fill('iya bisi');
  await page.waitForTimeout(400);
  await page.getByTestId('map-results').getByRole('button').first().click();
  await page.waitForTimeout(500);
  await page.getByTestId('map-directions').click();
  await page.waitForTimeout(400);
  const fare = Number(((await page.getByTestId('journey-taxi').innerText()).match(/₦([\d,]+)/)?.[1] ?? '0').replace(/,/g, ''));
  await page.getByTestId('journey-taxi').getByRole('button').click();
  await page.waitForFunction(() => { const s = (window as W).__taxi.get(); return !s || s.vehicle || s.trip.phase !== 'requested'; }, null, { timeout: 45_000 }).catch(() => undefined);
  await page.waitForFunction(() => (window as W).__taxiDriver.state() !== 'approaching', null, { timeout: 90_000 }).catch(() => undefined);
  const door = await ev(page, () => { const w = window as W, me = w.__playerPos; const ds = w.__vehicleOccupancy.accessPointsWorld('taxi').filter((a: W) => a.seat !== 'driver').sort((a: W, b: W) => Math.hypot(a.world.x - me.x, a.world.z - me.z) - Math.hypot(b.world.x - me.x, b.world.z - me.z)); return ds[0] ? { x: ds[0].world.x, z: ds[0].world.z } : null; });
  if (door) { await place(page, door); await page.waitForTimeout(1200); }
  out.met = await ev(page, (w) => ({ drv: w.__taxiDriver.state(), me: [w.__playerPos.x, w.__playerPos.z], pickup: w.__taxiDriver.pickup(), nav: w.__waypoint?.get?.() ?? null }));
  // evidence: every seat change, with where it was called from
  await page.evaluate(() => {
    const w = window as W, s = w.__vehicleOccupancy.store;
    w.__seatLog = [];
    for (const fn of ['reset', 'exit', 'board', 'enter']) {
      const orig = s[fn];
      // re-seating after the crossing: where would the standing player be pushed by the car's collider (one physics step)?
      const push = () => { if (fn !== 'board' || w.__naijaLocation.get().id !== 'abuja-estate') return null; const L = w.__link, q = w.__playerPos.clone(); const g0 = L.gateCoord(...L.estateToAbuja(q.x, q.z)); const r = w.__physics.resolveObstacleCollision(q, 0.35, 1.7); return { g0, collided: r.collided, gAfter: L.gateCoord(...L.estateToAbuja(q.x, q.z)), moved: Math.hypot(q.x - w.__playerPos.x, q.z - w.__playerPos.z), dyn: w.__physics.dynamicIds().filter((d: string) => /taxi/.test(d)) }; };
      s[fn] = (...a: unknown[]) => { w.__seatLog.push({ fn, t: Math.round(performance.now()), push: push(), loc: w.__naijaLocation.get(), occ: s.get().occupied?.instanceId ?? null, p: [w.__playerPos.x, w.__playerPos.z], stack: (new Error().stack ?? '').split('\n').slice(2, 9).map((l: string) => l.trim().replace(/https?:\/\/localhost:\d+\//, '').replace(/\?[^:]*/, '')) }); return orig.apply(s, a); };
    }
  });
  // LINK_CPU_THROTTLE=n: the ride under a slow CPU (as on a loaded machine or a phone)
  const throttle = Number(process.env.LINK_CPU_THROTTLE ?? 0);
  const cdp = throttle > 1 ? await page.context().newCDPSession(page) : null;
  await expect(page.getByTestId('taxi-board')).toBeEnabled({ timeout: 10_000 });
  if (cdp) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  await page.getByTestId('taxi-board').click();
  await page.waitForTimeout(2500);
  out.boarded = await ev(page, (w) => ({ occ: w.__vehicleOccupancy.store.get().occupied?.instanceId ?? null, trip: w.__taxi.get()?.trip.phase, loc: w.__naijaLocation.get().id }));
  const dump = async () => {
    out.switches = await ev(page, (w) => w.__linkSwitches);
    out.seatLog = await ev(page, (w) => w.__seatLog);
    fs.mkdirSync('test-results/perf', { recursive: true });
    fs.writeFileSync(`test-results/perf/link-taxi-after-walk-${proj}.json`, JSON.stringify(out, null, 2));
  };
  const reached = await page.waitForFunction(() => (window as W).__naijaLocation.get().id === 'abuja-estate' && (window as W).__naijaLocation.get().phase === 'ready', null, { timeout: 150_000 }).then(() => true).catch(() => false);
  if (cdp) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  if (!reached) { await dump(); throw new Error('the taxi never reached Abuja Estate'); }
  await page.waitForTimeout(3000);
  const stillIn = await ev(page, (w) => w.__vehicleOccupancy.store.get().occupied?.instanceId ?? null);
  await page.screenshot({ path: `${dir}/${proj}-taxi-estate.png` });
  await page.waitForFunction(() => !['boarded', 'riding'].includes((window as W).__taxi.get()?.trip.phase), null, { timeout: 240_000 }).catch(() => undefined);
  const phase = await ev(page, (w) => w.__taxi.get()?.trip.phase ?? null);
  await page.screenshot({ path: `${dir}/${proj}-taxi-arrived.png` });
  await page.getByTestId('taxi-exit').click().catch(() => undefined);
  await page.waitForTimeout(2000);
  const arr = await ev(page, (w) => ({ loc: w.__naijaLocation.get().id, p: w.__naijaTest.player(), y: w.__playerPos.y, g: w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z), bal: w.__naijaTest.economy().balance, tx: w.__naijaTest.economy().transactions.filter((t: W) => t.id.startsWith('taxi:')).length, occ: !!w.__vehicleOccupancy.store.get().occupied }));
  await dump();
  check('taxi across the link after walking it both ways: carried into Abuja Estate, arrived, charged once, out on the ground at the restaurant',
    stillIn === 'taxi' && phase === 'arrived' && arr.loc === 'abuja-estate' && !arr.occ && fare > 0 && arr.bal === balTx - fare && arr.tx === txBefore + 1 && Math.abs(arr.p.s - 24) < 14 && Math.abs(arr.y - arr.g) < 0.15,
    { stillIn, phase, fare, balTx, ...arr, txBefore, boarded: out.boarded, met: out.met });
  // the car crossed the gate once: one road hand-over (Wuse II → Abuja Estate), never handed back on the far side
  // (the refunded ride of 16 Dec 2026: the gate distance jumped at the bend and the estate handed the passenger back)
  const handovers = ((out.seatLog ?? []) as W[]).filter((e) => e.fn === 'reset' && e.stack.some((l: string) => /LinkWatcher/.test(l)));
  check('the taxi crosses the gate once: one hand-over into the estate, none back', handovers.length === 1 && handovers[0].loc.id === 'wuse-2',
    handovers.map((e) => ({ from: e.loc.id, p: e.p, occ: e.occ })));
  await page.screenshot({ path: `${dir}/${proj}-out-at-restaurant.png` });
  await dump();
  expect(errors.filter((e) => !/Download the React DevTools/.test(e))).toEqual([]);
});
