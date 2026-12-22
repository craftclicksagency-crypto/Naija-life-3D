import { advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';

/**
 * A real journey through the connected Abuja areas, in both directions, as a player makes it (the
 * phone, the map, the car and the taxi; keyboard on desktop):
 *
 *  A. Abuja Estate → Wuse II: buy a car → get in → drive it → Auto Drive to a Wuse II place along the
 *     Estate Link → arrive → park and get out → save and Continue → book a taxi back into the estate →
 *     ride it to the end → open the map: it shows where the player is.
 *  B. And back: a taxi from the estate to Wuse II, near the parked car → get in → Auto Drive to the
 *     estate's restaurant across the link → arrive → park and get out → save and Continue → the map.
 *
 * Test-only shortcuts, named here so they are not mistaken for gameplay: test money for the car
 * (setup.grantMoney), standing the player at a car or taxi door (placePlayerWorld) instead of walking to
 * it. Everything else goes through the game's own UI and systems.
 * PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/abuja-journey.spec.ts --project=desktop
 */
type W = Record<string, any>;
const ev = <T,>(page: Page, fn: (w: W) => T) => page.evaluate((src) => (0, eval)(`(${src})`)(window), fn.toString()) as Promise<T>;
const place = (page: Page, p: { x: number; z: number }) => page.evaluate((q) => (window as W).__naijaTest.setup.placePlayerWorld(q.x, (window as W).__physics.getGroundHeight(q.x, q.z), q.z), p);

test.use({ actionTimeout: 15_000 });

test('a journey both ways: car with auto drive across the Estate Link, save and continue, taxi, map', async ({ page }) => {
  test.setTimeout(2_400_000);
  const dir = 'test-results/visual/abuja-journey';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  const out: W = { checks: {} };
  const check = (name: string, ok: boolean, detail: unknown = null) => { out.checks[name] = { ok, detail }; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 400)); expect.soft(ok, `${name}: ${JSON.stringify(detail)}`).toBe(true); };
  const phone = page.locator('.smartphone-container');
  const openApp = async (name: RegExp) => {
    if (!(await phone.isVisible().catch(() => false))) await page.getByRole('button', { name: /^Phone$/ }).click();
    const back = phone.getByRole('button', { name: /← Apps/ });
    if (await back.isVisible().catch(() => false)) await back.click();
    await phone.getByRole('button', { name }).first().click();
  };
  const closePhone = () => phone.getByRole('button', { name: /Close phone/ }).click();
  const ready = (id: string) => page.waitForFunction((loc) => (window as W).__naijaLocation?.get().id === loc && (window as W).__naijaLocation.get().phase === 'ready', id, { timeout: 240_000 });
  /** The full map from the minimap (either area), searched and opened on the first result's directions. */
  const directions = async (q: string) => {
    await page.getByRole('button', { name: /open the map/ }).first().click();
    await page.getByTestId('full-map').waitFor({ state: 'visible', timeout: 10_000 });
    await page.getByTestId('map-search').fill(q);
    await page.waitForTimeout(500);
    await page.getByTestId('map-results').getByRole('button').first().click();
    await page.waitForTimeout(500);
    await page.getByTestId('map-directions').click();
    await page.waitForTimeout(500);
  };
  const autoDriveTo = async (q: string) => {
    await directions(q);
    await page.getByTestId('journey-car').getByRole('button').click();
    await page.getByRole('button', { name: 'Auto drive', exact: true }).click();
    await page.waitForTimeout(800);
    // started: the map closes and auto drive is driving; refused: the map stays open with the reason
    const status = await ev(page, (w) => w.__driving.autoDrive.status());
    const msg = (await page.getByTestId('full-map').isVisible().catch(() => false)) ? await page.getByTestId('journey-options').innerText().catch(() => '') : '';
    if (msg) await page.getByRole('button', { name: 'Close map' }).click().catch(() => undefined);
    return { started: status?.status === 'driving', note: status?.note ?? '', refused: msg.split(String.fromCharCode(10)).at(-1) ?? '' };
  };
  /** Wait for auto drive to end (it may carry the car across the link into the other area). */
  const autoDriveEnd = async (timeout = 600_000) => {
    const t0 = Date.now();
    let last: W | null = null, areas = new Set<string>(), idle = 0;
    while (Date.now() - t0 < timeout) {
      const s = await ev(page, (w) => ({ a: w.__driving.autoDrive.status(), loc: w.__naijaLocation.get().id, phase: w.__naijaLocation.get().phase, occ: !!w.__vehicleOccupancy.store.get().occupied, v: w.__driving.state.speed }));
      areas.add(s.loc);
      if (s.phase === 'ready' && s.a && s.a.status !== 'driving') { last = s; break; }
      // no status for a while, stopped and seated (crossing the link the car is handed over and re-seated, with no status for a moment)
      if (s.phase === 'ready' && !s.a && s.occ && Math.abs(s.v) < 0.05) { idle += 1; if (idle >= 8) { last = s; break; } } else idle = 0;
      last = s;
      await page.waitForTimeout(1000);
    }
    return { ...last, areas: [...areas], ms: Date.now() - t0 };
  };
  const exitCar = async () => { await page.keyboard.press('e'); await page.waitForTimeout(1500); return ev(page, (w) => ({ occ: !!w.__vehicleOccupancy.store.get().occupied, y: w.__playerPos.y, g: w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z), loc: w.__naijaLocation.get().id, car: w.__ownership.get().vehicles[0] ?? null })); };
  const saveAndContinue = async () => {
    const saved = await ev(page, (w) => { w.__naijaLocation.save(); return { loc: w.__naijaLocation.get().id, p: w.__naijaTest.player(), bal: w.__naijaTest.economy().balance, car: w.__ownership.get().vehicles[0] ?? null }; });
    await page.goto('/');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await ready(saved.loc);
    await page.waitForTimeout(3000);
    const restored = await ev(page, (w) => ({ loc: w.__naijaLocation.get().id, p: w.__naijaTest.player(), bal: w.__naijaTest.economy().balance, car: w.__ownership.get().vehicles[0] ?? null }));
    return { saved, restored };
  };
  /** Book a taxi on the map, meet it at the kerb, get in and ride to the end. */
  const taxiTo = async (q: string) => {
    await directions(q);
    await page.getByTestId('journey-taxi').getByRole('button').click();
    await page.getByTestId('taxi-panel').waitFor({ state: 'visible', timeout: 8000 });
    const bal0 = await ev(page, (w) => w.__naijaTest.economy().balance);
    // a driver may take a few tries to find (the booking retries, then cancels free of charge)
    await page.waitForFunction(() => { const s = (window as W).__taxi.get(); return !s || s.vehicle || s.trip.phase !== 'requested'; }, null, { timeout: 45_000 }).catch(() => undefined);
    await page.waitForFunction(() => (window as W).__taxiDriver.state() !== 'approaching', null, { timeout: 120_000 }).catch(() => undefined);
    const visible = await ev(page, (w) => ({ state: w.__taxiDriver.state(), vehicle: !!w.__taxi.get()?.vehicle }));
    if (visible.vehicle) {
      const door = await ev(page, () => { const w = window as W, me = w.__playerPos; const ds = w.__vehicleOccupancy.accessPointsWorld('taxi').filter((a: W) => a.seat !== 'driver').sort((a: W, b: W) => Math.hypot(a.world.x - me.x, a.world.z - me.z) - Math.hypot(b.world.x - me.x, b.world.z - me.z)); return ds[0] ? { x: ds[0].world.x, z: ds[0].world.z } : null; });
      if (door) { await place(page, door); await page.waitForTimeout(1500); }
    }
    // no car came: there is nothing to get into (the booking was cancelled, free)
    if (visible.vehicle) await page.getByTestId('taxi-board').click({ timeout: 20_000 });
    const fare = (await ev(page, (w) => w.__naijaTest.economy().balance)) - bal0;
    const t0 = Date.now();
    // a taxi that stands still for two minutes is stuck
    for (let still = 0, at = ''; Date.now() - t0 < 600_000 && still < 24; ) {
      const r = await ev(page, (w) => ({ phase: w.__taxi.get()?.trip.phase, p: w.__playerPos.x.toFixed(0) + ',' + w.__playerPos.z.toFixed(0), loc: w.__naijaLocation.get().id, a: w.__driving.autoDrive.status()?.progress ?? null }));
      if (!['requested', 'boarded', 'riding'].includes(r.phase)) break;
      still = r.p === at ? still + 1 : 0; at = r.p;
      if (Math.round((Date.now() - t0) / 5000) % 12 === 0) console.log('  riding', Math.round((Date.now() - t0) / 1000), 's', JSON.stringify(r));
      await page.waitForTimeout(5000);
    }
    const end = await ev(page, (w) => ({ phase: w.__taxi.get()?.trip.phase ?? null, loc: w.__naijaLocation.get().id, occ: w.__vehicleOccupancy.store.get().occupied?.instanceId ?? null, bal: w.__naijaTest.economy().balance }));
    if (end.occ === 'taxi') { await page.getByTestId('taxi-exit').click().catch(() => undefined); await page.waitForTimeout(1500); }
    const after = await ev(page, (w) => ({ occ: !!w.__vehicleOccupancy.store.get().occupied, y: w.__playerPos.y, g: w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z), bal: w.__naijaTest.economy().balance, tx: w.__naijaTest.economy().transactions.filter((t: W) => t.category === 'taxi' || /taxi/i.test(t.description ?? '')).length }));
    await page.evaluate(() => (window as W).__taxi.dismiss());
    return { visible, fare: -fare, ms: Date.now() - t0, ...end, after };
  };
  /**
   * Open the map: the "you are here" line, and its locate button centres on the player at the true position, in the
   * estate as on any street: the estate is part of Wuse II and drawn in its place.
   */
  const mapShowsPlayer = async () => {
    await page.getByRole('button', { name: /open the map/ }).first().click();
    await page.getByTestId('full-map').waitFor({ state: 'visible', timeout: 10_000 });
    await page.waitForTimeout(800);
    const where = await page.getByTestId('map-where').innerText().catch(() => '');
    await page.getByTestId('map-locate').click();
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const w = window as W;
      const v = w.__map.view(), pa = w.__abujaNet.playerAbuja();
      // NL-WUSE2-TM near its origin (lat 9.072, lon 7.484): metres → degrees (within a few metres here)
      const lon = 7.484 + pa[0] / (111_320 * Math.cos((9.072 * Math.PI) / 180)), lat = 9.072 - pa[1] / 110_574;
      const mercY = (la: number) => Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360)) * (180 / Math.PI);
      return { dLonM: (v.cx - lon) * 111_320 * Math.cos((lat * Math.PI) / 180), dLatM: (v.cy - mercY(lat)) * 110_574 * Math.cos((lat * Math.PI) / 180) };
    });
    await page.screenshot({ path: `${dir}/map-${Date.now()}.png` });
    await page.getByRole('button', { name: 'Close map' }).click().catch(() => undefined);
    return { where, offM: Math.round(Math.hypot(r.dLonM, r.dLatM)) };
  };

  // ---- start in Abuja Estate
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await startCharacterCreation(page);
  await advanceCreator(page);
  await page.getByRole('button', { name: /Continue to Enter World/ }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await startIn(page, 'abuja-estate');
  await expect(page.getByRole('button', { name: /Enter World/ })).toBeEnabled({ timeout: 240_000 });
  await page.getByRole('button', { name: /Enter World/ }).click();
  await ready('abuja-estate');
  await page.waitForTimeout(3000);
  check('A1. in Abuja Estate', (await ev(page, (w) => w.__naijaLocation.get().id)) === 'abuja-estate');

  // A2. buy a car at the dealership (phone): delivered by the road nearby
  await ev(page, (w) => w.__naijaTest.setup.grantMoney(150_000)); // TEST SETUP: money for the car
  await openApp(/Car Dealer/);
  await phone.getByTestId('dealer-car-w201_1982').click();
  await phone.getByTestId('dealer-buy').click();
  await phone.getByTestId('dealer-confirm').click();
  const bought = await phone.getByTestId('dealer-result').innerText().catch(() => '');
  await closePhone();
  const car = await ev(page, (w) => w.__ownership.get().vehicles[0] ?? null);
  check('A2. car bought and delivered in the estate', /You bought/.test(bought) && car?.parked?.districtId === 'abuja-estate', { bought, parked: car?.parked });
  await page.waitForTimeout(2000);

  // A3. get in (standing at the driver's door), A4. drive it
  const door = await page.evaluate((id) => { const a = (window as W).__vehicleOccupancy.accessPointsWorld(id).find((x: W) => x.seat === 'driver'); return { x: a.world.x, z: a.world.z }; }, car.id as string);
  await place(page, door); // TEST SHORTCUT: standing at the door instead of walking to it
  await page.waitForTimeout(1500);
  await page.keyboard.press('e');
  await page.waitForTimeout(1500);
  const seated = await ev(page, (w) => w.__vehicleOccupancy.store.get().occupied?.instanceId ?? null);
  check('A3. in the driver\'s seat', seated === car.id, { seated });
  const p0 = await ev(page, (w) => ({ x: w.__playerPos.x, z: w.__playerPos.z }));
  await page.keyboard.down('w'); await page.waitForTimeout(1500);
  const vMax = await ev(page, (w) => w.__driving.state.speed);
  await page.keyboard.up('w');
  await page.keyboard.down('s'); await page.waitForTimeout(1500); await page.keyboard.up('s');
  await page.waitForFunction(() => Math.abs((window as W).__driving.state.speed) < 0.05, null, { timeout: 15_000 }).catch(() => undefined);
  const p1 = await ev(page, (w) => ({ x: w.__playerPos.x, z: w.__playerPos.z }));
  check('A4. manual driving: it moves and stops', vMax > 1.5 && Math.hypot(p1.x - p0.x, p1.z - p0.z) > 1, { vMax, moved: Math.hypot(p1.x - p0.x, p1.z - p0.z) });

  // A5. auto drive to a Wuse II place (Spar) from the map: A6. across the Estate Link into Wuse II, A7. arrive
  const msgA = await autoDriveTo('spar');
  const endA = await autoDriveEnd();
  await page.screenshot({ path: `${dir}/A-auto-drive-end.png` });
  const atA = await ev(page, (w) => ({ loc: w.__naijaLocation.get().id, p: { x: w.__playerPos.x, z: w.__playerPos.z } }));
  const spar = await page.evaluate(async () => (await (await fetch('/geo/streets/wuse-2.json')).json()).pois.find((p: W) => p.name === 'Spar'));
  check('A5. auto drive starts from the map (route set, the car drives itself)', msgA.started, msgA);
  check('A6. the car is carried across the Estate Link into Wuse II with the driver aboard', endA.areas.includes('abuja-estate') && endA.areas.includes('wuse-2') && endA.loc === 'wuse-2' && endA.occ, endA);
  check('A7. it arrives at the destination and stops', endA.a?.status === 'arrived' && Math.hypot(atA.p.x - spar.x, atA.p.z - spar.z) < 60, { status: endA.a?.status, message: endA.a?.message, d: Math.round(Math.hypot(atA.p.x - spar.x, atA.p.z - spar.z)) });

  // A8. park and get out
  const outA = await exitCar();
  check('A8. parked and out: on the ground beside it, the car saved where it stands', !outA.occ && Math.abs(outA.y - outA.g) < 0.15 && outA.car?.parked?.districtId === 'wuse-2', outA);

  // A9. save and Continue
  const scA = await saveAndContinue();
  check('A9. save → Continue: same place, wallet and car', scA.restored.loc === scA.saved.loc && Math.hypot(scA.restored.p.x - scA.saved.p.x, scA.restored.p.z - scA.saved.p.z) < 1.5 && scA.restored.bal === scA.saved.bal && scA.restored.car?.parked?.districtId === 'wuse-2', scA);

  // A10. a taxi back into the estate (its restaurant), A11. ridden to the end
  const txA = await taxiTo('iya bisi');
  await page.screenshot({ path: `${dir}/A-taxi-end.png` });
  check('A10. taxi booked on the map and boarded, fare charged once', txA.fare > 0 && txA.after.bal === txA.bal, { fare: txA.fare, visible: txA.visible });
  check('A11. the taxi ride ends in Abuja Estate, the passenger out on the ground', txA.phase === 'arrived' && txA.loc === 'abuja-estate' && !txA.after.occ && Math.abs(txA.after.y - txA.after.g) < 0.15, txA);

  // A12. the map shows where the player is
  const mapA = await mapShowsPlayer();
  check('A12. the map: "you are here" in Abuja Estate, centred on the player', /Abuja Estate/.test(mapA.where) && mapA.offM < 60, mapA);

  // ---- B. and back: a taxi to Wuse II near the parked car, then the car home across the link
  const txB = await taxiTo('spar');
  check('B1. taxi from the estate into Wuse II (across the link), passenger out on the ground', txB.phase === 'arrived' && txB.loc === 'wuse-2' && !txB.after.occ && Math.abs(txB.after.y - txB.after.g) < 0.15 && txB.fare > 0, txB);
  const carB = await ev(page, (w) => w.__ownership.get().vehicles[0]);
  const doorB = await page.evaluate((id) => { const a = (window as W).__vehicleOccupancy.accessPointsWorld(id).find((x: W) => x.seat === 'driver'); return a ? { x: a.world.x, z: a.world.z } : null; }, carB.id as string);
  check('B2. the parked car is where it was left', !!doorB && carB.parked?.districtId === 'wuse-2', { parked: carB.parked });
  if (doorB) await place(page, doorB); // TEST SHORTCUT: at the door
  await page.waitForTimeout(1500);
  await page.keyboard.press('e');
  await page.waitForTimeout(1500);
  const seatedB = await ev(page, (w) => w.__vehicleOccupancy.store.get().occupied?.instanceId ?? null);
  check('B3. in the driver\'s seat again', seatedB === carB.id, { seatedB });
  const msgB = await autoDriveTo('iya bisi');
  const endB = await autoDriveEnd();
  await page.screenshot({ path: `${dir}/B-auto-drive-end.png` });
  check('B4. auto drive home: from Wuse II across the link into Abuja Estate, arrives', msgB.started && endB.areas.includes('wuse-2') && endB.loc === 'abuja-estate' && endB.a?.status === 'arrived', { msgB, ...endB });
  const outB = await exitCar();
  check('B5. parked and out in the estate', !outB.occ && Math.abs(outB.y - outB.g) < 0.15 && outB.car?.parked?.districtId === 'abuja-estate', outB);
  const scB = await saveAndContinue();
  check('B6. save → Continue in the estate', scB.restored.loc === 'abuja-estate' && Math.hypot(scB.restored.p.x - scB.saved.p.x, scB.restored.p.z - scB.saved.p.z) < 1.5 && scB.restored.car?.parked?.districtId === 'abuja-estate', scB);
  const mapB = await mapShowsPlayer();
  check('B7. the map shows the player in the estate, centred on the player', /Abuja Estate/.test(mapB.where) && mapB.offM < 60, mapB);

  check('no page errors during the journey', errors.length === 0, errors.slice(0, 5));
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync('test-results/perf/abuja-journey.json', JSON.stringify(out, null, 2));
});
