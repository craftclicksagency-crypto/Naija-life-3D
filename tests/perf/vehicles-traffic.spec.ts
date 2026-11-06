import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';

/**
 * Vehicles in the running game (Wuse II and its east tile), as a player meets them:
 *  A. AI traffic: spawns out of the way (never next to the player), follows the lanes on the carriageway,
 *     never overlaps another car, keeps moving (time-sequenced positions are saved as evidence).
 *  B. Traffic signals: a car on a signal's approach stops before the line on red and goes on green; the
 *     junction's roads are never green together.
 *  C. The ride (the game's ride-hailing service): an unbranded W201 with no roof sign arrives with a seated
 *     driver (head under the roof, hands on the wheel); the car, plate and driver are shown; the player gets in
 *     at the passenger door (E or the on-screen prompt), the car waits until they are seated, they are drawn in
 *     their seat, the ride is charged once, and at the end they get out onto the ground beside the car.
 *  D. The horn: H on a keyboard, the Horn button on touch screens; only the driver has one.
 * Test-only shortcuts (named, not gameplay): test money (setup.grantMoney), standing the player at a spot
 * (placePlayerWorld), and a traffic car placed on a signal's approach (traffic.spawnForTest).
 * PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/vehicles-traffic.spec.ts --project=desktop
 */
type W = Record<string, any>;
const ev = <T,>(page: Page, fn: (w: W) => T) => page.evaluate((src) => (0, eval)(`(${src})`)(window), fn.toString()) as Promise<T>;
const place = (page: Page, p: { x: number; z: number }, yaw = 0) => page.evaluate(([q, y]) => (window as W).__naijaTest.setup.placePlayerWorld(q.x, (window as W).__physics.getGroundHeight(q.x, q.z), q.z, y), [p, yaw] as const);

test.use({ actionTimeout: 15_000 });

test('traffic, signals, the ride with its driver and boarding, horns', async ({ page }, testInfo) => {
  test.setTimeout(1_800_000);
  const proj = testInfo.project.name;
  const touch = proj.startsWith('mobile');
  const dir = 'test-results/visual/vehicles';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  const out: W = { checks: {} };
  const check = (name: string, ok: boolean, detail: unknown = null) => { out.checks[name] = { ok, detail }; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 400)); expect.soft(ok, `${name}: ${JSON.stringify(detail)}`).toBe(true); };
  const shotFails: string[] = [];
  /** A screenshot as evidence; a slow frame under load is recorded, not a test failure of the game. */
  const shot = async (name: string) => { await page.screenshot({ path: `${dir}/${proj}-${name}.png`, timeout: 60_000 }).catch((e) => shotFails.push(`${name}: ${String(e).slice(0, 80)}`)); };
  const save = () => fs.writeFileSync(`${dir}/${proj}-results.json`, JSON.stringify(out, null, 1));
  const phone = page.locator('.smartphone-container');
  const directions = async (q: string) => {
    if (await page.getByTestId('full-map').isVisible().catch(() => false)) await page.getByRole('button', { name: 'Close map' }).click().catch(() => undefined);
    await page.getByRole('button', { name: /open the map/ }).first().click();
    await page.getByTestId('full-map').waitFor({ state: 'visible', timeout: 10_000 });
    await page.getByTestId('map-search').fill(q);
    await page.waitForTimeout(1200);
    await page.getByTestId('map-results').getByRole('button').first().click({ timeout: 30_000 });
    await page.waitForTimeout(500);
    await page.getByTestId('map-directions').click();
    await page.waitForTimeout(500);
  };
  const interact = async (label: RegExp) => {
    const btn = page.getByRole('button', { name: label }).first();
    const shown = await btn.waitFor({ state: 'visible', timeout: 10_000 }).then(() => true).catch(() => false);
    if (!shown) return false;
    if (touch) await btn.tap(); else await page.keyboard.press('e');
    return true;
  };

  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('naija-life-3d.cameraMode', 'third'); });
  await page.goto('/');
  await page.getByText('I confirm I am 18 or older').waitFor({ timeout: 180_000 });
  await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  await page.getByRole('button', { name: /Continue to Enter World/ }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await page.locator('[data-location="wuse-2"]').click();
  await expect(page.getByRole('button', { name: /Enter World/ })).toBeEnabled({ timeout: 240_000 });
  await page.getByRole('button', { name: /Enter World/ }).click();
  await page.waitForFunction(() => (window as W).__naijaTest?.ready() && (window as W).__naijaLocation?.get().phase === 'ready', null, { timeout: 120_000 });
  await page.waitForTimeout(3000);

  // ---- A. traffic
  // where each car is first seen, relative to the player; then positions every 0.25 s for 20 s
  await page.evaluate(() => {
    const w = window as W;
    const seen: Record<string, number> = {};
    w.__spawnSeen = seen;
    const tick = () => { const me = w.__playerPos; for (const c of w.__traffic.state().cars) if (!(c.id in seen)) seen[c.id] = Math.hypot(c.x - me.x, c.z - me.z); w.__spawnTick = setTimeout(tick, 100); };
    tick();
  });
  await page.waitForFunction(() => (window as W).__traffic.state().cars.length >= 3, null, { timeout: 90_000 }).catch(() => undefined);
  const samples = await page.evaluate(async () => {
    const w = window as W, rows: W[] = [];
    for (let i = 0; i < 80; i++) {
      const t = performance.now();
      for (const c of w.__traffic.state().cars) {
        const f = w.__fleet.spec(c.type).collision;
        rows.push({ t: Math.round(t), id: c.id, x: +c.x.toFixed(2), z: +c.z.toFixed(2), yaw: +c.yaw.toFixed(3), v: +c.v.toFixed(2), reason: c.reason, drivable: w.__driving.isDrivable(c.x, c.z), l: f.length, w: f.width });
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return rows;
  });
  fs.writeFileSync(`${dir}/${proj}-traffic-positions.json`, JSON.stringify(samples));
  const ids = [...new Set(samples.map((r) => r.id))];
  const onRoad = samples.filter((r) => r.drivable).length / Math.max(1, samples.length);
  // overlaps between cars at the same instant (oriented boxes, separating axes)
  const corners = (r: W) => { const f = [Math.sin(r.yaw), Math.cos(r.yaw)], s = [f[1], -f[0]]; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [r.x + (s[0] * i * r.w) / 2 + (f[0] * j * r.l) / 2, r.z + (s[1] * i * r.w) / 2 + (f[1] * j * r.l) / 2]); };
  const overlap = (a: W, b: W) => { const A = corners(a), B = corners(b); return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((y) => { const ax = Math.sin(y), az = Math.cos(y); const pa = A.map(([x, z]) => x * ax + z * az), pb = B.map(([x, z]) => x * ax + z * az); return Math.max(...pa) > Math.min(...pb) + 0.05 && Math.max(...pb) > Math.min(...pa) + 0.05; }); };
  let overlaps = 0;
  const byT = new Map<number, W[]>();
  for (const r of samples) byT.set(r.t, [...(byT.get(r.t) ?? []), r]);
  for (const rs of byT.values()) for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (overlap(rs[i], rs[j])) overlaps++;
  const travelled = ids.map((id) => { const rs = samples.filter((r) => r.id === id); let d = 0; for (let i = 1; i < rs.length; i++) d += Math.hypot(rs[i].x - rs[i - 1].x, rs[i].z - rs[i - 1].z); return { id, d: Math.round(d), maxV: Math.max(...rs.map((r) => r.v)) }; });
  const spawnD = await ev(page, (w) => w.__spawnSeen) as Record<string, number>;
  check('traffic: a few cars spawn, never close to the player (≥ 60 m when first seen)', ids.length >= 3 && Object.values(spawnD).every((d) => d >= 60), { cars: ids.length, spawnD });
  check('traffic: cars stay on the carriageway (lane following) and never overlap', onRoad >= 0.99 && overlaps === 0, { onRoad, overlaps, samples: samples.length });
  check('traffic: cars move (time-sequenced positions saved), at city speeds', travelled.filter((t) => t.d > 20).length >= Math.min(2, ids.length) && travelled.every((t) => t.maxV <= 11), travelled);
  // a moving traffic car, seen from the pavement ahead of it
  const view = await ev(page, (w) => { const c = w.__traffic.state().cars.filter((x: W) => x.v > 3).sort((a: W, b: W) => Math.hypot(a.x - w.__playerPos.x, a.z - w.__playerPos.z) - Math.hypot(b.x - w.__playerPos.x, b.z - w.__playerPos.z))[0]; if (!c) return null; const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); return { x: c.x + fx * 26 - fz * 7, z: c.z + fz * 26 + fx * 7, yaw: c.yaw + Math.PI + 0.25 }; });
  if (view) { await place(page, view, view.yaw); await page.waitForTimeout(2200); await shot('5-moving-traffic'); }
  save();

  // ---- B. signals at the mapped junction (east tile: Aminu Kano Crescent / Kashim Ibrahim Way)
  await place(page, { x: -1000, z: -1262 }, Math.PI / 2);
  await page.waitForFunction(() => (window as W).__signals.junctions().length > 0, null, { timeout: 120_000 }).catch(() => undefined);
  // the first placement is clamped to the loaded area while the tile streams in: place again once it has
  await place(page, { x: -1000, z: -1262 }, Math.PI / 2);
  await page.waitForTimeout(2000);
  out.nearJunction = await ev(page, (w) => Math.hypot(w.__playerPos.x + 1000, w.__playerPos.z + 1262));
  const sig = await page.evaluate(async () => {
    const w = window as W;
    const j = w.__signals.junctions()[0];
    if (!j) return null;
    const now = () => performance.now() / 1000;
    // never two roads green (or green and amber) at the same moment, over a full cycle
    let conflict = 0;
    for (let t = 0; t < 46; t += 0.25) { const a = j.phases.map((r: string) => w.__signals.aspect(j, j.heads.find((h: W) => h.road === r), now() + t)); if (a.filter((x: string) => x !== 'red').length > 1) conflict++; }
    // a head whose red lasts at least 12 s more: put a car 45 m before it on its approach
    for (let wait = 0; wait < 60; wait++) {
      for (const h of j.heads) {
        let red = 0;
        for (let t = 0; t < 14; t += 0.5) if (w.__signals.aspect(j, h, now() + t) === 'red') red += 0.5; else break;
        if (red < 13.5) continue;
        const ix = j.centre[0] - h.x, iz = j.centre[1] - h.z, s = Math.sign(h.dir[0] * ix + h.dir[1] * iz) || 1;
        const hx = h.dir[0] * s, hz = h.dir[1] * s;
        const yaw = Math.atan2(hx, hz);
        const id = w.__traffic.spawnForTest(h.x - hx * 45, h.z - hz * 45, yaw, 'w201_1982', 7);
        if (id) return { conflict, id, head: { id: h.id, x: h.x, z: h.z, hx, hz }, yaw };
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    return { conflict, id: null };
  });
  check('signals: the junction registered from the mapped heads; its roads are never green together', !!sig && sig.conflict === 0, sig);
  if (sig?.id) {
    // stand where the stop line and the car can both be seen
    await place(page, { x: sig.head.x - sig.head.hx * 30 - sig.head.hz * 8, z: sig.head.z - sig.head.hz * 30 + sig.head.hx * 8 }, sig.yaw + 0.25);
    const red = await page.evaluate(async ({ id, head }) => {
      const w = window as W;
      let minAlong = Infinity, stopped = false, reason = '';
      for (let i = 0; i < 60; i++) {
        const c = w.__traffic.state().cars.find((x: W) => x.id === id);
        if (!c) break;
        const f = w.__fleet.spec(c.type).collision.length / 2;
        const along = (head.x - (c.x + Math.sin(c.yaw) * f)) * head.hx + (head.z - (c.z + Math.cos(c.yaw) * f)) * head.hz;
        const j = w.__signals.junctions()[0], h = j.heads.find((x: W) => x.id === head.id);
        const aspect = w.__signals.aspect(j, h);
        if (aspect === 'red') minAlong = Math.min(minAlong, along);
        if (aspect === 'red' && c.v < 0.1 && along > -0.5 && along < 6) { stopped = true; reason = c.reason; break; }
        await new Promise((r) => setTimeout(r, 250));
      }
      return { minAlong, stopped, reason };
    }, sig);
    await page.waitForTimeout(600);
    await shot('6-waiting-at-red');
    check('signals: a car on the approach stops before the stop line at red', red.stopped && red.minAlong >= -0.5 && red.reason === 'signal', red);
    const green = await page.evaluate(async ({ id, head }) => {
      const w = window as W;
      for (let i = 0; i < 160; i++) {
        const c = w.__traffic.state().cars.find((x: W) => x.id === id);
        if (!c) return { went: false, gone: true };
        const j = w.__signals.junctions()[0], h = j.heads.find((x: W) => x.id === head.id);
        const aspect = w.__signals.aspect(j, h);
        const along = (head.x - c.x) * head.hx + (head.z - c.z) * head.hz;
        if (along < -3) return { went: true, aspectWhenCrossed: aspect, v: c.v };
        await new Promise((r) => setTimeout(r, 250));
      }
      return { went: false };
    }, sig);
    await page.waitForTimeout(300);
    await shot('7-proceeding-on-green');
    check('signals: the waiting car goes on when its light turns green', green.went && green.aspectWhenCrossed !== 'red', green);
  }
  save();

  // ---- C. the ride
  await place(page, { x: -1802.25, z: -1020.27 }, Math.PI);
  await page.waitForTimeout(3000);
  const bal0 = await ev(page, (w) => w.__naijaTest.economy().balance);
  await directions('spar');
  const opt = await page.getByTestId('journey-taxi').innerText().catch(() => '');
  await page.getByTestId('journey-taxi').getByRole('button').click();
  await page.getByTestId('taxi-panel').waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForFunction(() => (window as W).__taxiDriver.state() !== 'approaching', null, { timeout: 120_000 }).catch(() => undefined);
  await page.waitForTimeout(1500);
  const panel = await page.getByTestId('taxi-panel').innerText().catch(() => '');
  const car = await ev(page, (w) => {
    const sc = w.__r3fGame.scene, g = sc.getObjectByName('fleet-car-taxi');
    let marks = false; g?.traverse((o: W) => { if (o.name === 'taxi-marks') marks = true; });
    const t = w.__driving.sims.get('taxi')?.car, me = w.__playerPos;
    return { type: w.__driving.sims.get('taxi')?.spec ? w.__taxi.get()?.ride : null, marks, state: w.__taxiDriver.state(), d: t ? Math.hypot(t.x - me.x, t.z - me.z) : null, hasCar: !!g };
  });
  check('ride: Ride option with the fare first; a W201 arrives with no roof sign or stripes, stops near (not on) the player', /Ride/.test(opt) && /₦\d/.test(opt) && car.hasCar && !car.marks && car.state === 'waiting' && car.d !== null && car.d > 3 && car.d < 45, { opt: opt.slice(0, 80), ...car });
  check('ride: the car, its in-game plate and the fictional driver are shown', /Mercedes-Benz W201/.test(panel) && /GME \d{3} [A-Z]{2}/.test(panel) && /driver [A-Z][a-z]+ [A-Z]\./.test(panel), panel);
  // look at the arriving car from the kerb, then the driver through the window
  const look = await ev(page, (w) => { const t = w.__driving.sims.get('taxi').car; const me = w.__playerPos; return { yaw: Math.atan2(t.x - me.x, t.z - me.z) }; });
  await place(page, await ev(page, (w) => ({ x: w.__playerPos.x, z: w.__playerPos.z })), look.yaw);
  await page.waitForTimeout(1500);
  await shot('1-ride-arriving');
  const driver = await ev(page, (w) => {
    const f = w.__seated?.get('driver-taxi');
    if (!f) return null;
    const h = f.holder, carObj = h.parent;
    carObj.updateMatrixWorld(true);
    const inv = carObj.matrixWorld.clone().invert();
    const V = h.position.constructor;
    const loc = (o: W) => { const v = new V(); o.getWorldPosition(v); v.applyMatrix4(inv); return v; };
    const b = f.rig.bones;
    const head = loc(b.get('HeadTop_End') ?? b.get('Head')), hips = loc(b.get('Hips')), foot = loc(b.get('LeftFoot')), lh = loc(b.get('LeftHand')), rh = loc(b.get('RightHand'));
    const spec = w.__fleet.spec('w201_1982');
    const sw = spec.steeringWheel.centre;
    return { headTop: +head.y.toFixed(2), roof: spec.size.height, hipsY: +hips.y.toFixed(2), footY: +foot.y.toFixed(2), handToWheel: +Math.max(Math.hypot(lh.x - sw[0], lh.y - sw[1], lh.z - sw[2]), Math.hypot(rh.x - sw[0], rh.y - sw[1], rh.z - sw[2])).toFixed(2), driverSide: +hips.x.toFixed(2), seatX: spec.seats[0].local[0] };
  });
  check('ride: a driver sits in the driver\'s seat (left-hand drive), head under the roof, feet on the floor, hands at the wheel', !!driver && driver.headTop < driver.roof - 0.05 && driver.footY > 0.1 && driver.hipsY > 0.2 && driver.handToWheel < 0.32 && Math.abs(driver.driverSide - driver.seatX) < 0.08 && driver.seatX > 0, driver);
  const door = await ev(page, (w) => { const me = w.__playerPos; const d = w.__vehicleOccupancy.accessPointsWorld('taxi').filter((a: W) => a.seat !== 'driver').sort((a: W, b: W) => Math.hypot(a.world.x - me.x, a.world.z - me.z) - Math.hypot(b.world.x - me.x, b.world.z - me.z))[0]; const t = w.__driving.sims.get('taxi').car; return { x: d.world.x, z: d.world.z, yaw: Math.atan2(t.x - d.world.x, t.z - d.world.z) }; });
  await place(page, door, door.yaw); // TEST SHORTCUT: standing at the passenger door
  await page.waitForTimeout(1500);
  await shot('2-ride-driver-seated');
  // the car's speed sampled in the page through the whole boarding transition (not after a slow screenshot)
  await page.evaluate(() => {
    const w = window as W;
    w.__boardLog = { maxV: 0, frames: 0, seat: null as string | null, figure: false };
    const tick = () => {
      const occ = w.__vehicleOccupancy.store.get().occupied;
      if (occ) { w.__boardLog.seat = occ.seat; w.__boardLog.frames++; w.__boardLog.maxV = Math.max(w.__boardLog.maxV, Math.abs(w.__driving.sims.get('taxi')?.car.speed ?? 0)); w.__boardLog.figure ||= !!w.__seated?.has('player-in-taxi'); }
      if (!occ || performance.now() - (occ.enteredAt ?? 0) < 850) requestAnimationFrame(tick); else w.__boardLog.done = true;
    };
    requestAnimationFrame(tick);
  });
  const got = await interact(/Get in · pay/);
  const t0 = Date.now();
  await page.waitForTimeout(250);
  await shot('3-player-boarding');
  await page.waitForFunction(() => (window as W).__boardLog.done, null, { timeout: 15_000 }).catch(() => undefined);
  const during = await ev(page, (w) => ({ v: w.__boardLog.maxV, frames: w.__boardLog.frames, occ: w.__boardLog.seat, entering: w.__boardLog.figure }));
  await page.waitForTimeout(2600);
  const seated = await ev(page, (w) => {
    const f = w.__seated?.get('player-in-taxi');
    let inside = null;
    if (f) { const h = f.holder, carObj = h.parent; carObj.updateMatrixWorld(true); const inv = carObj.matrixWorld.clone().invert(); const V = h.position.constructor; const v = new V(); f.rig.bones.get('Hips').getWorldPosition(v); v.applyMatrix4(inv); const spec = w.__fleet.spec('w201_1982'); inside = Math.abs(v.x) < spec.size.width / 2 - 0.15 && Math.abs(v.z) < spec.size.length / 2 && v.y > 0.2 && v.y < 0.8; }
    return { seat: w.__vehicleOccupancy.store.get().occupied?.seat ?? null, figure: !!f, inside, bal: w.__naijaTest.economy().balance, tx: w.__naijaTest.economy().transactions.filter((t: W) => t.id.startsWith('taxi:')).length, moving: Math.abs(w.__driving.sims.get('taxi')?.car.speed ?? 0) };
  });
  check('ride: boarding at the passenger door; the car does not move until the passenger is seated', got && during.frames > 0 && during.occ !== null && during.occ !== 'driver' && during.v < 0.05, { got, during, ms: Date.now() - t0 });
  check('ride: the player is drawn in their (rear) seat inside the car; charged the fare once', seated.figure && seated.inside === true && /rear/.test(seated.seat ?? '') && seated.tx === 1 && seated.bal < bal0, seated);
  await page.waitForTimeout(3000);
  const orbit = async (dx: number) => { if (touch) return; await page.mouse.move(640, 360); await page.mouse.down(); await page.mouse.move(640 + dx, 360, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(600); };
  await orbit(330);
  await shot('4-player-seated-riding');
  check('ride: the passenger cannot drive it (no driving HUD, no horn)', !(await page.getByTestId('driving-hud').isVisible().catch(() => false)) && (await ev(page, (w) => w.__playerHorn.press())) === false);
  await page.waitForFunction(() => !['boarded', 'riding'].includes((window as W).__taxi.get()?.trip.phase), null, { timeout: 300_000 }).catch(() => undefined);
  await page.waitForTimeout(800);
  const receipt = await page.getByTestId('ride-receipt').innerText().catch(() => '');
  await orbit(330);
  await shot('8-ride-completed');
  // where the car stood when the passenger got out (it then drives off)
  const carAtExit = await ev(page, (w) => { const t = w.__driving.sims.get('taxi')?.car; return t ? { x: t.x, z: t.z } : null; });
  await page.getByTestId('taxi-exit').click().catch(() => undefined);
  await page.waitForTimeout(1500);
  const after = await page.evaluate((c) => { const w = window as W, t = c, me = w.__playerPos; return { occ: !!w.__vehicleOccupancy.store.get().occupied, dy: me.y - w.__physics.getGroundHeight(me.x, me.z), dCar: t ? Math.hypot(t.x - me.x, t.z - me.z) : null, tx: w.__naijaTest.economy().transactions.filter((x: W) => x.id.startsWith('taxi:')).length, phase: w.__taxi.get()?.trip.phase }; }, carAtExit);
  check('ride: completed with a receipt; the player gets out onto the ground beside the car; no second charge', /Trip complete/.test(receipt) && /RIDE-/.test(receipt) && !after.occ && Math.abs(after.dy) < 0.1 && (after.dCar === null || after.dCar < 4) && after.tx === 1, { receipt, ...after });
  await shot('9-ride-got-out');
  await page.evaluate(() => (window as W).__taxi.dismiss());
  save();

  // ---- D. the horn: in your own car (bought at the dealer), as the driver
  await ev(page, (w) => w.__naijaTest.setup.grantMoney(150_000)); // TEST SETUP: money for the car
  if (!(await phone.isVisible().catch(() => false))) await page.getByRole('button', { name: /^Phone$/ }).click();
  await phone.getByRole('button', { name: /Car Dealer/ }).first().click();
  await phone.getByTestId('dealer-car-w201_1982').click();
  await phone.getByTestId('dealer-buy').click();
  await phone.getByTestId('dealer-confirm').click();
  await phone.getByRole('button', { name: /Close phone/ }).click();
  const mine = await ev(page, (w) => w.__ownership.get().vehicles[0]);
  const dd = await page.evaluate((id) => { const a = (window as W).__vehicleOccupancy.accessPointsWorld(id).find((x: W) => x.seat === 'driver'); return { x: a.world.x, z: a.world.z }; }, mine.id as string);
  await place(page, dd);
  await page.waitForTimeout(1500);
  await interact(/Enter car/);
  await page.waitForTimeout(1800);
  const h0 = await ev(page, (w) => w.__playerHorn.state().presses);
  if (touch) {
    const b = page.getByTestId('horn-button');
    await b.waitFor({ state: 'visible', timeout: 8000 });
    const box = await b.boundingBox();
    await b.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    await page.waitForTimeout(400);
    const mid = await ev(page, (w) => w.__playerHorn.state());
    await b.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    const end = await ev(page, (w) => w.__playerHorn.state());
    check('horn: the touch Horn button sounds the horn while held and stops on release', mid.presses === h0 + 1 && mid.sounding && !end.sounding && !!box && box.width >= 44, { h0, mid, end, box });
  } else {
    await page.keyboard.down('h');
    await page.waitForTimeout(400);
    const mid = await ev(page, (w) => w.__playerHorn.state());
    await page.keyboard.up('h');
    await page.waitForTimeout(150);
    const end = await ev(page, (w) => w.__playerHorn.state());
    // holding H does not repeat: one press, one horn
    await page.keyboard.down('h'); await page.waitForTimeout(700); await page.keyboard.up('h');
    const again = await ev(page, (w) => w.__playerHorn.state());
    check('horn: H sounds the horn while held, stops on release, one horn per press', mid.presses === h0 + 1 && mid.sounding && !end.sounding && again.presses === h0 + 2, { h0, mid, end, again });
  }
  await page.keyboard.press('e').catch(() => undefined);
  out.screenshotFailures = shotFails;
  check('no page errors', errors.length === 0, errors.slice(0, 5));
  save();
});
