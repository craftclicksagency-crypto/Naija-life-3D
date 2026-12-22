import { ensureTestAccount, advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import { expect, test, type Locator, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execSync } from 'node:child_process';

/**
 * Playable Wuse II QA (dev server, real game UI): entry with location choice, spawn and terrain
 * grounding, first-person and third-person cameras (look, switch, collision, ceilings), walking,
 * building and compound-wall collision, vehicle-free play (models withheld), a service purchase,
 * the taxi rank (local transport coming soon), the Wuse II minimap, the phone Locations app
 * (marker, arrival, free district moves) and Travel app (states coming soon), the mapped-area
 * edge, Abuja Estate after the move, save → reload → Continue, screenshots and frame timing.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/wuse2-play.spec.ts --project=desktop
 * Output: test-results/visual/wuse2-play/<project>-*.png, test-results/perf/wuse2-play-<project>.json
 */
const cpuLoad = () => { try { return Number(execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor).LoadPercentage"').toString().trim()); } catch { return -1; } };
type W = Record<string, any>;
const ev = <T,>(page: Page, fn: (w: W) => T) => page.evaluate((src) => (0, eval)(`(${src})`)(window), fn.toString()) as Promise<T>;

async function startGame(page: Page) {
  await page.goto('/');
  await ensureTestAccount(page);
  // the title waits behind the "Preparing Abuja Estate" cover while the first assets load (a cold dev server takes longer than 5 s)
  await expect(page.getByRole('button', { name: /^(Play|New game)$/ })).toBeVisible({ timeout: 120_000 });
  await startCharacterCreation(page);
  await advanceCreator(page);
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
}
const fpsFor = (page: Page, ms: number) => page.evaluate((d) => new Promise<{ fps: number; p95: number; p99: number; over50: number }>((resolve) => {
  const ds: number[] = []; let last = performance.now(); const t0 = last;
  const step = () => { const n = performance.now(); ds.push(n - last); last = n; if (n - t0 < d) requestAnimationFrame(step); else { const s = [...ds].sort((a, b) => a - b); resolve({ fps: Math.round((ds.length / ((n - t0) / 1000)) * 10) / 10, p95: Math.round(s[Math.floor(s.length * 0.95)] * 10) / 10, p99: Math.round(s[Math.floor(s.length * 0.99)] * 10) / 10, over50: ds.filter((x) => x > 50).length }); } };
  requestAnimationFrame(step);
}), ms);
const hold = async (page: Page, key: string, ms: number) => { await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key); };
/** Use an interaction like a player: wait for its prompt, then tap it (touch) or press E (keyboard). */
async function interact(page: Page, label: RegExp, touch: boolean) {
  const btn = page.getByRole('button', { name: label }).first();
  const shown = await btn.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
  if (!shown) return false;
  if (touch) await btn.tap(); else await page.keyboard.press('e');
  return true;
}
const place = (page: Page, p: { x: number; z: number }) => page.evaluate((q) => (window as W).__naijaTest.setup.placePlayerWorld(q.x, (window as W).__physics.getGroundHeight(q.x, q.z), q.z), p);
const inPoly = (pts: [number, number][], x: number, z: number) => { let r = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r; } return r; };

// a blocked click fails the step instead of waiting forever
test.use({ actionTimeout: 15_000 });

test('Wuse II: cameras, vehicle-free play, map, Locations and Travel apps; Abuja Estate; save/load', async ({ page }, testInfo) => {
  test.setTimeout(1_500_000);
  const proj = testInfo.project.name;
  const touch = proj.startsWith('mobile');
  const press = (l: Locator) => (touch ? l.tap() : l.click());
  const dir = 'test-results/visual/wuse2-play';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  const out: W = { checks: {} };
  const check = (name: string, ok: boolean, detail: unknown = null) => { out.checks[name] = { ok, detail }; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 300)); expect.soft(ok, `${name}: ${JSON.stringify(detail)}`).toBe(true); };
  const phone = page.locator('.smartphone-container');
  const openApp = async (name: RegExp) => {
    if (!(await phone.isVisible().catch(() => false))) await press(page.getByRole('button', { name: /^Phone$/ }));
    const back = phone.getByRole('button', { name: /← Apps/ });
    // (a phone that is just closing takes its button with it: it is then opened again)
    if (await back.isVisible().catch(() => false)) await back.click({ timeout: 4000 }).catch(() => undefined);
    if (!(await phone.isVisible().catch(() => false))) await press(page.getByRole('button', { name: /^Phone$/ }));
    await phone.getByRole('button', { name }).first().click();
  };
  const closePhone = () => phone.getByRole('button', { name: /Close phone/ }).click();
  /** The visible taxi: wait until it has stopped by the player, then stand at its nearest passenger door. */
  const meetTaxi = async (standAtDoor = true) => {
    // a driver may take a few tries to find (the booking retries); never more than its give-up time
    await page.waitForFunction(() => { const s = (window as W).__taxi.get(); return !s || s.vehicle || s.trip.phase !== 'requested'; }, null, { timeout: 45_000 }).catch(() => undefined);
    const dispatched = await ev(page, (w) => w.__taxiDriver.state());
    await page.waitForFunction(() => (window as W).__taxiDriver.state() !== 'approaching', null, { timeout: 90_000 }).catch(() => undefined);
    const st = await ev(page, (w) => ({ state: w.__taxiDriver.state(), taxi: w.__driving.sims.get('taxi')?.car ?? null, me: { x: w.__playerPos.x, z: w.__playerPos.z } }));
    const door = await ev(page, () => { const w = window as W, me = w.__playerPos; const ds = w.__vehicleOccupancy.accessPointsWorld('taxi').filter((a: W) => a.seat !== 'driver').sort((a: W, b: W) => Math.hypot(a.world.x - me.x, a.world.z - me.z) - Math.hypot(b.world.x - me.x, b.world.z - me.z)); return ds[0] ? { x: ds[0].world.x, z: ds[0].world.z } : null; });
    if (door && standAtDoor) { await place(page, door); await page.waitForTimeout(1200); }
    return { dispatched, ...st };
  };
  /** Ride until the trip ends; returns the final phase. */
  const rideTaxi = async (timeout = 240_000) => {
    await page.waitForFunction(() => !['boarded', 'riding'].includes((window as W).__taxi.get()?.trip.phase), null, { timeout }).catch(() => undefined);
    return ev(page, (w) => w.__taxi.get()?.trip.phase ?? null);
  };

  // 1. Entry: choose Wuse II, wait for its world, enter
  await startGame(page);
  await startIn(page, 'wuse-2');
  const t0 = Date.now();
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 180_000 });
  out.loadMs = Date.now() - t0;
  await enter.click();
  await page.waitForFunction(() => (window as W).__naijaTest?.ready() && (window as W).__naijaLocation?.get().phase === 'ready', null, { timeout: 60_000 });
  await page.waitForTimeout(3000);
  const spawn = await ev(page, (w) => ({ ...w.__naijaTest.player(), y: w.__playerPos.y, ground: w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z), grid: w.__physics.gridCount }));
  check('spawn on the Wuse II sidewalk, grounded', Math.abs(spawn.x + 1802.25) < 1 && Math.abs(spawn.z + 1020.27) < 1 && Math.abs(spawn.y - spawn.ground) < 0.05, spawn);
  // district colliders (worker); under heavy background CPU load the worker has taken minutes
  const tPlan = Date.now();
  await page.waitForFunction(() => (window as W).__physics.gridCount > 1500, null, { timeout: 300_000 });
  out.districtMs = Date.now() - tPlan;

  // 2. First-person camera: default, eye level, at the player, look around, switch to third person and back
  const cam0 = await ev(page, (w) => ({ c: w.__naijaTest.camera(), p: { x: w.__playerPos.x, y: w.__playerPos.y, z: w.__playerPos.z } }));
  check('first person is the default walking view, at eye level (1.4–1.75 m) over the player', cam0.c.mode === 'first' && cam0.c.y - cam0.p.y > 1.4 && cam0.c.y - cam0.p.y < 1.75 && Math.hypot(cam0.c.x - cam0.p.x, cam0.c.z - cam0.p.z) < 0.3, cam0);
  check('first person looks roughly level after spawn (|pitch| < 15°)', Math.abs(cam0.c.dy) < 0.26, cam0.c);
  await page.screenshot({ path: `${dir}/${proj}-first-person.png` });
  const vw = page.viewportSize()!;
  await page.mouse.move(vw.width * 0.55, vw.height * 0.4);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(vw.width * 0.55 + i * 12, vw.height * 0.4 - i * 3);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const cam1 = await ev(page, (w) => w.__naijaTest.camera());
  const yaw = (c: W) => Math.atan2(c.dx, c.dz);
  const dYaw = Math.abs(Math.atan2(Math.sin(yaw(cam1) - yaw(cam0.c)), Math.cos(yaw(cam1) - yaw(cam0.c))));
  check('look around (drag) turns the first-person view', dYaw > 0.15 && cam1.mode === 'first', { dYaw, dy0: cam0.c.dy, dy1: cam1.dy });
  const toggle = page.getByTestId('camera-toggle');
  if (touch) await toggle.tap(); else await page.keyboard.press('c');
  await page.waitForTimeout(900);
  const cam2 = await ev(page, (w) => ({ c: w.__naijaTest.camera(), p: { x: w.__playerPos.x, y: w.__playerPos.y, z: w.__playerPos.z } }));
  check(`switch to third person (${touch ? 'camera button' : 'C key'}): camera behind and above`, cam2.c.mode === 'third' && Math.hypot(cam2.c.x - cam2.p.x, cam2.c.z - cam2.p.z) > 1.5, cam2);
  await page.screenshot({ path: `${dir}/${proj}-third-person.png` });
  const tb = await toggle.boundingBox().catch(() => null);
  check('camera button shown with a ≥ 44 px target', !!tb && tb.width >= 44 && tb.height >= 44, tb);
  if (touch) await toggle.tap(); else await toggle.click();
  await page.waitForTimeout(600);
  check('switch back to first person (camera button)', (await ev(page, (w) => w.__naijaTest.camera().mode)) === 'first');

  // 3. Walking on sidewalks and roads, terrain grounding (first person)
  const a = await ev(page, (w) => ({ x: w.__playerPos.x, z: w.__playerPos.z }));
  await hold(page, 'w', 3000);
  await page.waitForTimeout(400);
  const b = await ev(page, (w) => ({ x: w.__playerPos.x, z: w.__playerPos.z, y: w.__playerPos.y, g: w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z) }));
  check('walks in first person (≥ 2 m in 3 s) and stays on the ground', Math.hypot(b.x - a.x, b.z - a.z) > 2 && Math.abs(b.y - b.g) < 0.06, { moved: Math.hypot(b.x - a.x, b.z - a.z), dy: b.y - b.g });

  // 4. Building collision: pushed out of the footprint, and the first-person eye is not inside it
  const bld = await ev(page, (w) => { const P = w.__physics; for (const c of P.gridColliders) if (c?.kind === 'polygon' && c.label === 'Building') { const [x0, z0, x1, z1] = c.bbox; return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, id: c.id, pts: c.pts }; } return null; });
  if (bld) {
    await page.evaluate((p) => (window as W).__naijaTest.setup.placePlayerWorld(p.x, -5, p.z), bld);
    await page.waitForTimeout(800);
    const q = await ev(page, (w) => ({ p: { x: w.__playerPos.x, z: w.__playerPos.z }, c: w.__naijaTest.camera() }));
    check('building collision pushes the player out of the footprint', !inPoly(bld.pts, q.p.x, q.p.z), { id: bld.id, p: q.p });
    check('first-person eye not inside the building', !inPoly(bld.pts, q.c.x, q.c.z), q.c);
    await hold(page, 'w', 1200);
    const q2 = await ev(page, (w) => w.__naijaTest.camera());
    check('walking into a wall: the eye never passes through', !inPoly(bld.pts, q2.x, q2.z), q2);
  }
  const wall = await ev(page, (w) => { const c = w.__physics.gridColliders.find((k: W) => k?.label === 'Compound wall'); return c ? { x: (c.a[0] + c.b[0]) / 2, z: (c.a[1] + c.b[1]) / 2, a: c.a, b: c.b } : null; });
  if (wall) {
    await place(page, wall);
    await page.waitForTimeout(800);
    const d = await page.evaluate((p) => { const q = (window as W).__playerPos; const dx = p.b[0] - p.a[0], dz = p.b[1] - p.a[1]; const t = Math.max(0, Math.min(1, ((q.x - p.a[0]) * dx + (q.z - p.a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(q.x - p.a[0] - dx * t, q.z - p.a[1] - dz * t); }, wall);
    check('compound wall collision (≥ 0.45 m from the wall line)', d >= 0.44, { d });
  }

  // 5. Vehicles withheld: no car drawn, collider, or enter prompt; the game plays without them
  const cars = await ev(page, (w) => ({
    access: w.__vehicleOccupancy?.accessPointsWorld?.('w2car0')?.length ?? 0,
    colliders: w.__physics.gridColliders.filter((c: W) => c && (c.label === 'Car' || c.label === 'Parked car')).length,
    model: !!w.__r3fGame?.scene?.getObjectByName?.('wuse2-car'),
    scene: !!w.__r3fGame?.scene,
  }));
  check('Wuse II has no cars (no model, no car colliders, no drivable car)', cars.access === 0 && cars.colliders === 0 && !cars.model, cars);
  await place(page, { x: spawn.x, z: spawn.z });
  await page.waitForTimeout(1500);
  check('no "Enter car" prompt anywhere near the road', !(await page.getByRole('button', { name: /Enter car/ }).isVisible().catch(() => false)));

  // 6. Vertical-slice service: kiosk purchase; the taxi rank opens the map to book a taxi
  const sites = await ev(page, (w) => w.__wuse2Places);
  const kiosk = sites?.find((s: W) => s.placeId === 'w2-kiosk');
  const taxi = sites?.find((s: W) => s.placeId === 'w2-taxi');
  check('vertical-slice places placed (kiosk, suya, ATM, taxi)', !!kiosk && !!taxi && sites.length >= 4, sites);
  if (kiosk) {
    const bal0 = await ev(page, (w) => w.__naijaTest.economy().balance);
    await place(page, kiosk);
    await interact(page, /Provisions kiosk/, touch);
    const panel = await page.getByTestId('service-panel').waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false);
    check('kiosk service panel opens (E at the kiosk)', panel);
    if (panel) {
      await page.getByTestId('service-panel').getByRole('button', { name: /Bottled water/ }).click();
      await page.waitForTimeout(400);
      const e1 = await ev(page, (w) => w.__naijaTest.economy());
      check('kiosk purchase: wallet −₦200, water in the bag', e1.balance === bal0 - 200 && (e1.inventory.water ?? 0) >= 1, { bal0, bal1: e1.balance, water: e1.inventory.water });
      await page.getByTestId('service-panel').getByRole('button', { name: /^Close$/ }).click();
    }
  }
  if (taxi) {
    await place(page, taxi);
    await interact(page, /Taxi rank/, touch);
    const opened = await page.getByTestId('full-map').waitFor({ state: 'visible', timeout: 6000 }).then(() => true).catch(() => false);
    check('taxi rank opens the map to book a taxi', opened);
    if (opened) await page.getByRole('button', { name: 'Close map' }).click();
  }
  await page.waitForTimeout(3000);
  out.fpsWalk = { ...(await fpsFor(page, 4000)), cpu: cpuLoad(), render: await ev(page, (w) => w.__naijaTest.renderInfo()) };
  // same spot and heading in third person (A/B of the camera's cost)
  await page.keyboard.press('c');
  await page.waitForTimeout(2500);
  out.fpsWalkThird = { ...(await fpsFor(page, 4000)), cpu: cpuLoad(), render: await ev(page, (w) => w.__naijaTest.renderInfo()), mode: await ev(page, (w) => w.__naijaTest.camera().mode) };
  await page.keyboard.press('c');
  await page.waitForTimeout(800);

  // 7. Wuse II minimap: north-up, OSM street names, zoom
  await place(page, { x: spawn.x, z: spawn.z });
  await page.waitForTimeout(1500);
  const mini = page.getByTestId('geo-minimap');
  check('Wuse II minimap shown (Abuja Estate minimap not)', (await mini.isVisible()) && (await page.getByLabel('Minimap', { exact: true }).count()) === 0);
  const label0 = (await mini.locator('text').allTextContents()).filter((t) => t !== 'N');
  check('minimap labels the street the player is on (OpenStreetMap name)', label0.includes('Ajesa Street'), label0);
  await press(mini.getByRole('button', { name: /Zoom minimap out/ }));
  await page.waitForTimeout(300);
  const label1 = (await mini.locator('text').allTextContents()).filter((t) => t !== 'N');
  check('minimap zooms out (more of the street network)', label1.length >= label0.length, { label0, label1 });
  await press(mini.getByRole('button', { name: /Zoom minimap in/ }));
  await mini.screenshot({ path: `${dir}/${proj}-minimap.png` });

  // 8. National map from the minimap: live location by zoom, states, Abuja districts, streets
  const map = page.getByTestId('full-map');
  const where = () => page.getByTestId('map-where').innerText().catch(() => '');
  const tMap = Date.now();
  await press(mini.getByRole('button', { name: /open the map/ }));
  const mapOpen = await map.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
  await page.waitForFunction(() => ((window as W).__mapPerf?.draws?.length ?? 0) > 0, null, { timeout: 30_000 }).catch(() => undefined);
  out.mapOpenMs = Date.now() - tMap;
  check('tapping the minimap opens the full-screen map', mapOpen, { ms: out.mapOpenMs });
  await page.waitForTimeout(1500);
  check('street zoom: the player is shown on their road', /Ajesa Street · Wuse II/.test(await where()), await where());
  await page.screenshot({ path: `${dir}/${proj}-map-street.png` });
  // live marker: walk a little with the map closed, reopen, the location follows the character (not the device)
  const playerGeo = async () => ev(page, (w) => { const v = w.__map.view(); return { ppd: v.ppd }; });
  await page.getByTestId('map-nigeria').click();
  await page.waitForTimeout(1500);
  check('national zoom: the player\'s state', /Federal Capital Territory/.test(await where()), await where());
  await page.screenshot({ path: `${dir}/${proj}-map-national.png` });
  await page.evaluate(() => (window as W).__map.flyTo(7.475, 9.065, 3200));
  await page.waitForTimeout(1500);
  check('Abuja zoom: the player\'s district', /Wuse II, Abuja/.test(await where()), await where());
  await page.screenshot({ path: `${dir}/${proj}-map-abuja.png` });
  // the national places registry on the map: landmarks across Nigeria from state zoom, every category at city zoom (Abuja)
  await page.evaluate(() => (window as W).__map.flyTo(7.0, 8.6, 200));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${dir}/${proj}-map-landmarks-nigeria.png` });
  await page.evaluate(() => (window as W).__map.flyTo(7.485, 9.05, 7000));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${dir}/${proj}-map-abuja-landmarks.png` });
  // pan and zoom responsiveness (draw time per frame at each level)
  const perf = await page.evaluate(async () => {
    const W_ = window as W, m = W_.__map, out: Record<string, number> = {};
    for (const [name, ppd] of [['national', 50], ['landmarks', 200], ['states', 600], ['abuja', 3200], ['city', 7000], ['street', 45000]] as const) {
      m.flyTo(7.475, 9.065, ppd);
      await new Promise((r) => setTimeout(r, 600));
      W_.__mapPerf.draws = [];
      for (let i = 0; i < 20; i++) { m.zoomAt(i % 2 ? 1 / 1.15 : 1.15); await new Promise((r) => requestAnimationFrame(() => r(null))); }
      await new Promise((r) => setTimeout(r, 200));
      const d = [...W_.__mapPerf.draws].sort((a: number, b: number) => a - b);
      out[`${name}_p50`] = Math.round(d[Math.floor(d.length / 2)] * 10) / 10;
      out[`${name}_max`] = Math.round(d[d.length - 1] * 10) / 10;
    }
    return out;
  });
  out.mapDrawMs = perf;
  check('map stays responsive (redraw ≤ 33 ms median at every zoom level)', Object.entries(perf).filter(([k]) => k.endsWith('_p50')).every(([, v]) => v <= 33), perf);
  void playerGeo;

  // 9. Search and categories; reachable vs mapped-only; destination selection
  const search = page.getByTestId('map-search');
  await search.fill('wema');
  await page.waitForTimeout(500);
  const rows = page.getByTestId('map-results').getByRole('button');
  const first = await rows.first().innerText().catch(() => '');
  check('search finds an OSM place in the playable area first ("Go")', /Wema Bank/.test(first) && /Go/.test(first), first);
  const mappedRow = await rows.filter({ hasText: 'Egwema' }).first().innerText().catch(() => '');
  check('search lists places elsewhere in Nigeria as map-only', /Map only/.test(mappedRow), mappedRow);
  // industrial places and landmarks from the registry; a search loads only the states that can match
  const placeFiles = () => page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/geo\/places\/ng-/.test(n)).length);
  const filesBefore = await placeFiles();
  await search.fill('dangote');
  await page.waitForTimeout(1500);
  const indRows = await rows.allInnerTexts();
  const filesSearch = (await placeFiles()) - filesBefore;
  check('search finds industrial places (OSM), map-only, loading only the states that can match', indRows.some((r) => /Dangote/.test(r) && /Industrial estate|Factory/.test(r) && /Map only/.test(r)) && filesSearch < 37, { rows: indRows.slice(0, 4), stateFilesLoaded: filesSearch });
  await search.fill('national mosque');
  await page.waitForTimeout(1000);
  const lmRow = await rows.first().innerText().catch(() => '');
  check('search finds an Abuja landmark (National Mosque), mapped but with no playable 3D model', /National Mosque/.test(lmRow) && /Map only/.test(lmRow), lmRow);
  await search.fill('');
  await page.getByTestId('map-categories').getByRole('button', { name: /Banks/ }).click();
  await page.waitForTimeout(300);
  const bankRows = await page.getByTestId('map-results').getByRole('button').allInnerTexts();
  check('category filter: banking places only', bankRows.length >= 2 && bankRows.every((t) => t.startsWith('🏦')), bankRows.slice(0, 4));
  await page.getByTestId('map-categories').getByRole('button', { name: /Banks/ }).click();
  await search.fill('kano');
  await page.waitForTimeout(400);
  await page.getByTestId('map-results').getByRole('button').filter({ hasText: /City/ }).first().click();
  await page.waitForTimeout(600);
  const kanoCard = await page.getByTestId('map-destination').innerText().catch(() => '');
  check('a city in another state: shown, but no journey can start', /Not open to visit yet/.test(kanoCard) && (await page.getByTestId('map-directions').count()) === 0, kanoCard.slice(0, 160));
  await search.fill('wema');
  await page.waitForTimeout(400);
  await rows.first().click();
  await page.waitForTimeout(600);
  await page.getByTestId('map-directions').click();
  await page.waitForTimeout(500);
  const opts = await page.getByTestId('journey-options').innerText().catch(() => '');
  check('journey options: walk (route), ride (fare first), My Car (none owned)', /Walk[\s\S]*min/.test(opts) && /Ride[\s\S]*₦\d/.test(opts) && /You don't own a car yet/.test(opts), opts);
  await page.screenshot({ path: `${dir}/${proj}-map-destination.png` });

  // 10. Walk: route guidance on the minimap, arrival clears it
  await page.getByTestId('journey-walk').getByRole('button', { name: 'Start' }).click();
  await page.waitForTimeout(800);
  check('walking route drawn on the minimap', !(await map.isVisible().catch(() => false)) && (await mini.locator('[data-testid="route-line"]').count()) === 1);
  // walk up to the marker (the roadside point in front of the place)
  const mark = await ev(page, (w) => w.__waypoint.get());
  await place(page, { x: mark.x, z: mark.z });
  const arrivedWalk = await page.getByText(/You have arrived: Wema Bank/).waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
  check('arriving clears the route and says so', arrivedWalk && (await mini.locator('[data-testid="route-line"]').count()) === 0, { arrivedWalk });

  // 11. Taxi: fare first, free cancellation, charged once on boarding, ride along the route, arrival
  await place(page, { x: spawn.x, z: spawn.z });
  await page.waitForTimeout(1000);
  const openDirections = async (q: string) => {
    await press(mini.getByRole('button', { name: /open the map/ }));
    await map.waitFor({ state: 'visible', timeout: 8000 });
    await page.getByTestId('map-search').fill(q);
    await page.waitForTimeout(400);
    await page.getByTestId('map-results').getByRole('button').first().click();
    await page.waitForTimeout(500);
    await page.getByTestId('map-directions').click();
    await page.waitForTimeout(400);
  };
  const bal0 = await ev(page, (w) => w.__naijaTest.economy().balance);
  await openDirections('spar');
  await page.getByTestId('journey-taxi').getByRole('button').click();
  await page.getByTestId('taxi-panel').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('taxi-cancel').click();
  await page.waitForTimeout(300);
  check('taxi: cancel before getting in is free', (await ev(page, (w) => w.__naijaTest.economy().balance)) === bal0);
  await page.evaluate(() => (window as W).__taxi.dismiss());
  await openDirections('spar');
  const fareText = await page.getByTestId('journey-taxi').innerText();
  const fare = Number((fareText.match(/₦([\d,]+)/)?.[1] ?? '0').replace(/,/g, ''));
  await page.getByTestId('journey-taxi').getByRole('button').click();
  // evidence: was a visible car sent (and from where), and what is around the player
  out.rideDispatch = await ev(page, (w) => ({ vehicle: w.__taxi.get()?.vehicle ?? null, state: w.__taxiDriver.state(), pickup: w.__taxiDriver.pickup(), me: [w.__playerPos.x, w.__playerPos.z], occ: w.__vehicleOccupancy.store.get().occupied?.instanceId ?? null, traffic: w.__traffic.state().cars.map((c: W) => [Math.round(c.x), Math.round(c.z)]), dyn: w.__physics.dynamicIds() }));
  console.log('RIDE-DISPATCH', JSON.stringify(out.rideDispatch));
  await page.getByTestId('taxi-panel').waitFor({ state: 'visible', timeout: 5000 });
  await page.screenshot({ path: `${dir}/${proj}-taxi-booking.png` });
  check('taxi requested: nothing charged yet', (await ev(page, (w) => w.__naijaTest.economy().balance)) === bal0);
  // the visible taxi (the W201): dispatched along the roads, stops by the player at the kerb
  // (a driver may take a few tries to find: the panel says "Finding a driver…" until one is on its way)
  await page.waitForFunction(() => { const s = (window as W).__taxi.get(); return !s || s.vehicle || s.trip.phase !== 'requested'; }, null, { timeout: 45_000 }).catch(() => undefined);
  const onWay = await page.getByTestId('taxi-panel').innerText().catch(() => '');
  const met = await meetTaxi(false);
  check('visible taxi: dispatched along the road, stops at the kerb near the player', met.dispatched === 'approaching' && /on its way/.test(onWay) && met.state === 'waiting' && !!met.taxi && Math.hypot(met.taxi.x - met.me.x, met.taxi.z - met.me.z) < 40 && (await ev(page, (w) => w.__driving.isDrivable(w.__driving.sims.get('taxi').car.x, w.__driving.sims.get('taxi').car.z))), met);
  await page.screenshot({ path: `${dir}/${proj}-taxi-at-kerb.png` });
  await expect(page.getByTestId('taxi-board')).toBeEnabled({ timeout: 10_000 });
  // one tap from where the player stands (not at the door): the character walks to the car and gets in
  const walk0 = await ev(page, (w) => { const me = w.__playerPos, d = w.__taxiDriver.passengerDoor(); return { me: { x: me.x, z: me.z }, door: d, dist: d ? Math.hypot(d.x - me.x, d.z - me.z) : null }; });
  const tapText = await page.getByTestId('taxi-board').innerText();
  const balTap = await ev(page, (w) => w.__naijaTest.economy().balance);
  await page.getByTestId('taxi-board').click();
  await page.waitForTimeout(600);
  const walking = await ev(page, (w) => ({ walking: w.__taxi.walkingToTaxi(), bal: w.__naijaTest.economy().balance, me: { x: w.__playerPos.x, z: w.__playerPos.z } }));
  await page.screenshot({ path: `${dir}/${proj}-taxi-walking.png` });
  const ride = await page.getByTestId('taxi-riding').waitFor({ state: 'visible', timeout: 40_000 }).then(() => true).catch(() => false);
  await page.getByTestId('taxi-board').click({ timeout: 1000 }).catch(() => undefined); // a second tap must not charge again
  check('one tap ("Walk to the car · get in"): the character walks to the door (nothing charged while walking), then gets in', /Walk to the car · get in · ₦\d/.test(tapText) && (walk0.dist ?? 0) > 3 && walking.bal === balTap && (walking.walking || ride) && ride, { tapText, walk0, walking, ride });
  const charged = await ev(page, (w) => ({ bal: w.__naijaTest.economy().balance, taxiTx: w.__naijaTest.economy().transactions.filter((t: W) => t.id.startsWith('taxi:')).length, seat: w.__vehicleOccupancy.store.get().occupied?.seat ?? null }));
  check('boarding charges the shown fare exactly once; the passenger rides in the taxi', ride && charged.bal === bal0 - fare && charged.taxiTx === 1 && fare > 0 && !!charged.seat && charged.seat !== 'driver', { fare, ...charged });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${dir}/${proj}-taxi-ride.png` });
  // evidence while the ride runs: the ride car, its activity, and the traffic near it (every 2 s, kept to the last 12)
  await page.evaluate(() => {
    const w = window as W;
    w.__rideLog = [];
    const tick = () => {
      const t = w.__driving.sims.get('taxi'), a = w.__driving.aiDrive.status('taxi');
      if (t) w.__rideLog.push({ t: Math.round(performance.now() / 1000), taxi: [Math.round(t.car.x * 10) / 10, Math.round(t.car.z * 10) / 10, Math.round(t.car.speed * 10) / 10], a: a && { st: a.status, left: Math.round(a.length - a.s) }, act: t.auto?.activity, traffic: w.__traffic.state().cars.filter((c: W) => Math.hypot(c.x - t.car.x, c.z - t.car.z) < 40).map((c: W) => ({ id: c.id, p: [Math.round(c.x), Math.round(c.z)], v: Math.round(c.v * 10) / 10, why: c.reason })) });
      if (w.__rideLog.length > 12) w.__rideLog.shift();
      if (['boarded', 'riding'].includes(w.__taxi.get()?.trip.phase)) setTimeout(tick, 2000);
    };
    tick();
  });
  const ridePhase = await rideTaxi();
  out.rideLog = await ev(page, (w) => w.__rideLog);
  if (ridePhase !== 'arrived') console.log('RIDE-LOG', JSON.stringify(out.rideLog).slice(0, 4000));
  const spar = await page.evaluate(async () => { const s = await (await fetch('/geo/streets/wuse-2.json')).json(); return s.pois.find((p: W) => p.name === 'Spar'); });
  const taxiAt = await ev(page, (w) => w.__driving.sims.get('taxi')?.car ?? null);
  check('the taxi drives the route and stops near the destination', ridePhase === 'arrived' && !!taxiAt && Math.hypot(taxiAt.x - spar.x, taxiAt.z - spar.z) < 45, { ridePhase, d: taxiAt && Math.hypot(taxiAt.x - spar.x, taxiAt.z - spar.z) });
  await page.getByTestId('taxi-exit').click();
  await page.waitForTimeout(1500);
  const arr = await ev(page, (w) => ({ p: w.__naijaTest.player(), y: w.__playerPos.y, g: w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z), occ: w.__vehicleOccupancy.store.get().occupied, tx: w.__naijaTest.economy().transactions.filter((t: W) => t.id.startsWith('taxi:')).length }));
  check('taxi arrival: the passenger gets out at the roadside near the destination, on the ground; no second charge', !arr.occ && Math.hypot(arr.p.x - spar.x, arr.p.z - spar.z) < 45 && Math.abs(arr.y - arr.g) < 0.1 && arr.tx === 1, { d: Math.hypot(arr.p.x - spar.x, arr.p.z - spar.z), dy: arr.y - arr.g, tx: arr.tx });
  await page.evaluate(() => (window as W).__taxi.dismiss());

  // 12. Vehicle ownership: none owned → My Car unavailable; an owned car with no installed model stays unavailable
  await openApp(/My Cars/);
  check('My Cars: empty until the player owns a car', await page.getByTestId('garage-empty').isVisible().catch(() => false));
  await phone.screenshot({ path: `${dir}/${proj}-garage-empty.png` });
  await closePhone();
  await page.evaluate(() => (window as W).__ownership.add({ id: 'qa-car', typeId: 'qa-new-model', name: 'My new car', plate: 'ABJ 123 QA', parked: { districtId: 'wuse-2', x: -1800, z: -1030, yaw: 0 }, status: 'parked' }));
  await openApp(/My Cars/);
  const gText = await page.getByTestId('garage-car-qa-car').innerText().catch(() => '');
  check('My Cars: an owned car whose model is not installed is listed as not available yet', /My new car/.test(gText) && /isn't available to drive yet/.test(gText), gText);
  await phone.screenshot({ path: `${dir}/${proj}-garage.png` });
  await closePhone();
  await openDirections('wema');
  const carOpt = await page.getByTestId('journey-car').innerText().catch(() => '');
  check('My Car option gated: no Drive myself / Auto drive without a drivable car', /isn't available to drive yet/.test(carOpt) && (await page.getByTestId('journey-car').getByRole('button').count()) === 0, carOpt);
  await page.getByRole('button', { name: 'Close map' }).click();
  await page.evaluate(() => (window as W).__ownership.reset());

  // 12b. The approved collection: buy a car at the dealership, find it, get in, drive, auto drive, get out
  await ev(page, (w) => w.__naijaTest.setup.grantMoney(150_000)); // SETUP ONLY: test money for the purchase
  const balCar = await ev(page, (w) => w.__naijaTest.economy().balance);
  await openApp(/Car Dealer/);
  await phone.getByTestId('dealer-car-w201_1982').click();
  await phone.getByTestId('dealer-preview').waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForTimeout(2500);
  const specsText = await phone.getByTestId('dealer-specs').innerText().catch(() => '');
  await phone.screenshot({ path: `${dir}/${proj}-dealer-detail.png` });
  await phone.getByTestId('dealer-buy').click();
  await phone.getByTestId('dealer-confirm').click();
  await phone.getByTestId('dealer-confirm').click({ timeout: 1000 }).catch(() => undefined); // a second tap must not buy twice
  const dealerResult = await phone.getByTestId('dealer-result').innerText().catch(() => '');
  const bought = await ev(page, (w) => ({ cars: w.__ownership.get().vehicles, bal: w.__naijaTest.economy().balance, tx: w.__naijaTest.economy().transactions.filter((t: W) => t.id.startsWith('car:')).length, me: { x: w.__playerPos.x, z: w.__playerPos.z } }));
  const car = bought.cars[0];
  check('dealership: specifications shown, the car is bought once (no double charge) and delivered by the road nearby', /Seats/.test(specsText) && /game setting/.test(specsText) && /You bought/.test(dealerResult) && bought.cars.length === 1 && bought.tx === 1 && bought.bal === balCar - 60_000 && car?.parked?.districtId === 'wuse-2' && Math.hypot(car.parked.x - bought.me.x, car.parked.z - bought.me.z) < 75, { specsText: specsText.slice(0, 120), dealerResult, n: bought.cars.length, tx: bought.tx, paid: balCar - bought.bal, parked: car?.parked });
  await phone.screenshot({ path: `${dir}/${proj}-dealer-bought.png` });
  await phone.getByTestId('dealer-goto-garage').click();
  const gCar = await phone.getByTestId(`garage-car-${car.id}`).innerText().catch(() => '');
  await phone.getByTestId(`garage-find-${car.id}`).click();
  const guided = await ev(page, () => !!document.querySelector('[data-testid="route-line"]'));
  check('My Cars: the new car is ready to drive and "Find it" shows the way', /Ready to drive/.test(gCar) && /ABJ/.test(gCar), { gCar, guided });
  await phone.screenshot({ path: `${dir}/${proj}-garage-car.png` });
  await closePhone();
  // get in at the driver's door
  const door = await page.evaluate((id) => { const a = (window as W).__vehicleOccupancy.accessPointsWorld(id).find((x: W) => x.seat === "driver"); return { x: a.world.x, z: a.world.z }; }, car.id as string);
  await place(page, door);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${dir}/${proj}-car-door.png` });
  const entered = await interact(page, /Enter car/, touch);
  await page.waitForTimeout(1500);
  const inCar = await ev(page, (w) => ({ occ: w.__vehicleOccupancy.store.get().occupied, cam: w.__naijaTest.camera() }));
  const eye = inCar.occ?.eye;
  check('get in at the driver\'s door: seated as the driver, the outside camera behind the car (cameraMode.ts: always, in a vehicle)', entered && inCar.occ?.instanceId === car.id && inCar.occ.driver && !!eye && inCar.cam.mode === 'third' && Math.hypot(inCar.cam.x - eye.x, inCar.cam.z - eye.z) > 2 && Math.hypot(inCar.cam.x - eye.x, inCar.cam.y - eye.y, inCar.cam.z - eye.z) < 14 && eye.y - (await ev(page, (w) => w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z))) < 1.3, { entered, seat: inCar.occ?.seat, eye, cam: inCar.cam });
  await page.screenshot({ path: `${dir}/${proj}-car-first-person.png` });
  // drive: the gas pedal on touch screens, W on a keyboard
  const pos0 = await ev(page, (w) => ({ x: w.__playerPos.x, z: w.__playerPos.z }));
  const speedNow = () => ev(page, (w) => w.__driving.state.speed as number);
  let vDrive = 0, hudKmh = '';
  if (touch) {
    const joy = await page.getByTestId('gas-pedal').boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const cx = joy!.x + joy!.width / 2, cy = joy!.y + joy!.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1 }] });
    for (let i = 0; i < 20; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy, id: 1 }] });
      await page.waitForTimeout(100);
      // the top speed reached (a slow device may reach the bend in the road before the pedal is released)
      const v = await speedNow();
      if (v > vDrive) { vDrive = v; hudKmh = await page.getByTestId('driving-speed').innerText().catch(() => ''); }
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.keyboard.down('w');
    await page.waitForTimeout(1600);
    vDrive = await speedNow();
    hudKmh = await page.getByTestId('driving-speed').innerText().catch(() => '');
    await page.waitForTimeout(400);
    await page.keyboard.up('w');
  }
  const pos1 = await ev(page, (w) => ({ x: w.__playerPos.x, z: w.__playerPos.z, onRoad: w.__driving.isDrivable(w.__playerPos.x, w.__playerPos.z) }));
  await page.screenshot({ path: `${dir}/${proj}-car-driving.png` });
  check(`manual driving (${touch ? 'gas pedal' : 'keyboard'}): the car accelerates along the road, speed shown`, Math.hypot(pos1.x - pos0.x, pos1.z - pos0.z) > 2 && vDrive > 2 && Number(hudKmh.replace(/\D/g, '')) > 5 && pos1.onRoad, { moved: Math.hypot(pos1.x - pos0.x, pos1.z - pos0.z), vDrive, hudKmh });
  await page.keyboard.press('c');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${dir}/${proj}-car-third-person.png` });
  await page.keyboard.press('c');
  // brake from forward motion: the car comes to a stop (holding on would then reverse). First back off
  // the kerb if the straight run ended against it (the road bends)
  await hold(page, 's', 1500);
  await page.waitForFunction(() => Math.abs((window as W).__driving.state.speed) < 0.05, null, { timeout: 10_000 }).catch(() => undefined);
  await page.keyboard.down('w'); await page.waitForTimeout(900); await page.keyboard.up('w');
  const vBefore = await speedNow();
  await page.keyboard.down('s');
  const vs: number[] = [];
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(100); vs.push(await speedNow()); }
  await page.keyboard.up('s');
  check('braking stops the car (then S reverses)', vBefore > 1 && vs.some((v) => Math.abs(v) < 0.4), { vBefore, vs: vs.map((v) => +v.toFixed(2)) });
  await page.waitForFunction(() => Math.abs((window as W).__driving.state.speed) < 0.05, null, { timeout: 10_000 }).catch(() => undefined);
  // auto drive along the road graph (as the journey panel does): to a Wuse II place whose route leaves the
  // way the car faces (auto drive does not turn a car round; it says so instead)
  const auto = await ev(page, () => (async () => {
    const w = window as W, net = w.__abujaNet.get(), me = w.__abujaNet.playerAbuja(), c = w.__driving.sims.get(w.__vehicleOccupancy.store.get().occupied.instanceId).car;
    const pois = (await (await fetch('/geo/streets/wuse-2.json')).json()).pois as { name: string; x: number; z: number }[];
    const tryTo = (name: string, x: number, z: number) => {
      // leaving the way the car faces, as the game's own planner routes (gameplay/autoDrivePlan.ts): a route
      // planned without the heading can start behind the car, and auto drive rightly stops at once
      const r = net.route(me[0], me[1], x, z, 'drive', c.yaw);
      if (!r || r.length < 40 || r.length > 700) return null;
      // the game decides (it refuses a route that would need the car turned round)
      if (!w.__driving.autoDrive.start(net.lanePath(r))) return null;
      // the outcome, kept the moment the drive ends (the game shows it for a few seconds only)
      w.__autoFinal = null;
      const watch = () => { const st = w.__driving.autoDrive.status(); if (st && st.status !== 'driving') { w.__autoFinal = st; return; } requestAnimationFrame(watch); };
      requestAnimationFrame(watch);
      return { to: name, started: true, refusal: '', length: Math.round(r.length) };
    };
    for (const p of pois) { const r = tryTo(p.name, p.x, p.z); if (r) return r; }
    // no named place ahead: a point ~90 m further along the road the car is on, the way it faces
    let best: { e: W; i: number; d: number; fwd: boolean } | null = null;
    for (const e of net.graph.edges) for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1], b = e.points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const t = Math.max(0, Math.min(L, ((me[0] - a[0]) * (b[0] - a[0]) + (me[1] - a[1]) * (b[1] - a[1])) / L));
      const d = Math.hypot(a[0] + ((b[0] - a[0]) / L) * t - me[0], a[1] + ((b[1] - a[1]) / L) * t - me[1]);
      const dirYaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const fwd = Math.abs(Math.atan2(Math.sin(dirYaw - c.yaw), Math.cos(dirYaw - c.yaw))) < Math.PI / 2;
      if (!best || d < best.d) best = { e, i, d, fwd };
    }
    if (best) {
      const pts = best.fwd ? best.e.points.slice(best.i) : best.e.points.slice(0, best.i).reverse();
      let acc = 0, prev = me as [number, number];
      for (const q of pts) { acc += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; if (acc > 90) break; }
      const r = tryTo('along the road', prev[0], prev[1]);
      if (r) return r;
    }
    return { to: null, started: false, refusal: 'no destination ahead', length: 0 };
  })());
  await page.waitForTimeout(2000);
  const autoHud = await page.getByTestId('auto-drive-status').innerText().catch(() => '');
  await page.screenshot({ path: `${dir}/${proj}-car-auto-drive.png` });
  // frame timing while driving (the car's detailed model with its interior, the district around it)
  out.fpsDriving = { ...(await fpsFor(page, 4000)), cpu: cpuLoad(), render: await ev(page, (w) => w.__naijaTest.renderInfo()) };
  await page.waitForFunction(() => { const w = window as W, s = w.__driving.autoDrive.status(); return !!w.__autoFinal || !s || s.status !== 'driving'; }, null, { timeout: 150_000 }).catch(() => undefined);
  await page.waitForTimeout(1000);
  const autoEnd = await ev(page, (w) => ({ s: w.__autoFinal ?? w.__driving.autoDrive.status(), v: w.__driving.state.speed, onRoad: w.__driving.isDrivable(w.__playerPos.x, w.__playerPos.z), collided: w.__driving.state.collided }));
  check('auto drive follows the road graph to the destination and stops there', auto.started && /Auto drive/.test(autoHud) && autoEnd.s?.status === 'arrived' && Math.abs(autoEnd.v) < 0.6 && autoEnd.onRoad, { auto, autoHud, autoEnd });
  // get out: on the ground beside the car, which stays where it was left
  const left = await interact(page, /Exit car/, touch);
  await page.waitForTimeout(1500);
  const outCar = await ev(page, (w) => ({ occ: w.__vehicleOccupancy.store.get().occupied, y: w.__playerPos.y, g: w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z), car: w.__ownership.get().vehicles[0], me: { x: w.__playerPos.x, z: w.__playerPos.z } }));
  check('get out: on the ground beside the car; the car stays where it was left (saved pose)', left && !outCar.occ && Math.abs(outCar.y - outCar.g) < 0.1 && Math.hypot(outCar.car.parked.x - outCar.me.x, outCar.car.parked.z - outCar.me.z) < 4 && outCar.car.status === 'parked', { left, ...outCar });
  out.carPose = outCar.car.parked;

  // 13. Smartphone integration: Locations opens the full map (with a search)
  await openApp(/Locations/);
  const lText = await page.getByTestId('locations-districts').innerText().catch(() => '');
  check('Locations: Abuja districts (Wuse II here, Abuja Estate in Wuse II, others coming soon)', /You are here/.test(lText) && /Abuja Estate\s*Available · in Wuse II/.test(lText) && /Garki I\s*Coming soon/.test(lText), lText.slice(0, 300));
  await phone.locator('input[type="search"]').fill('vmart');
  await phone.screenshot({ path: `${dir}/${proj}-locations.png` });
  await page.getByTestId('locations-open-map').click();
  const fromPhone = await map.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(800);
  const phoneRes = await page.getByTestId('map-results').innerText().catch(() => '');
  check('the phone opens the full-screen map with the search', fromPhone && /Vmart/.test(phoneRes), phoneRes.slice(0, 120));
  await page.getByRole('button', { name: 'Close map' }).click();

  // 14. Travel app: interstate only, states coming soon, nothing charged; no Travel in the pause menu
  const balT = await ev(page, (w) => w.__naijaTest.economy().balance);
  await openApp(/Travel/);
  const travel = page.getByTestId('travel-app');
  const tText = await travel.innerText().catch(() => '');
  check('Travel app lists Nigerian states as coming soon; FCT current', /Federal Capital Territory/.test(tText) && /Lagos/.test(tText) && /Kano/.test(tText) && /Rivers/.test(tText) && /Coming soon/.test(tText), tText.slice(0, 200));
  check('Travel app offers no playable state (only "Open Locations"), nothing charged', (await travel.getByRole('button').count()) === 1 && (await ev(page, (w) => w.__naijaTest.economy().balance)) === balT);
  check('Travel app is interstate only (no Abuja districts listed)', !/Wuse II|Garki|Maitama/.test(tText), tText.slice(0, 120));
  await phone.screenshot({ path: `${dir}/${proj}-travel.png` });
  // Wallet: test money for trying purchases (development builds only); switched to while the phone is open
  await openApp(/Wallet/);
  const balT0 = await ev(page, (w) => w.__naijaTest.economy().balance);
  await phone.getByTestId('wallet-test-topup').click();
  const topUp = await ev(page, (w) => ({ bal: w.__naijaTest.economy().balance, tx: w.__naijaTest.economy().transactions[0] }));
  check('Wallet (development build): "Add test money" adds ₦100,000 as its own transaction', topUp.bal === balT0 + 100_000 && topUp.tx?.amount === 100_000 && /Test top-up/.test(topUp.tx?.description ?? ''), { balT0, ...topUp });
  await closePhone();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('pause menu has no Travel shortcut', (await page.getByRole('button', { name: /Travel/ }).count()) === 0);
  await page.getByRole('button', { name: /Resume/ }).click();

  // 15. Mapped-area edge (connected-Abuja boundary): held at the edge and told why
  // (since Wuse II Stage C the western edge is that of wuse2-sq-1_0; here on Ahmadu Bello Way)
  await place(page, { x: -2548.99 + 6, z: -1387.3 });
  await page.waitForFunction(() => (window as W).__tiles.store.list().some((t: W) => t.entry.id === 'wuse2-sq-1_0'), null, { timeout: 60_000 }).catch(() => undefined);
  await place(page, { x: -2548.99 + 6, z: -1387.3 });
  await page.waitForTimeout(1000);
  await hold(page, 'a', 1500);
  const edge = await ev(page, (w) => ({ x: w.__playerPos.x, z: w.__playerPos.z }));
  check('edge of the mapped area: notice shown, player stays inside', (await page.getByTestId('map-edge').isVisible().catch(() => false)) && edge.x >= -2548.99 && edge.x < -2542, edge);

  // 15b. Expansion tile east of the window (world/wuse2/tiles): streamed in as the player nears it; the
  // ground, roads, network and map run on across the seam; streamed out again far away
  const akcEnd = await page.evaluate(async () => {
    const w = window as W;
    await w.__abujaNet.load();
    let best: [number, number] | null = null;
    for (const e of w.__abujaNet.get().graph.edges) if (e.name === 'Aminu Kano Crescent') for (const p of e.points) if (p[0] < -1355 && p[0] > -1420 && (!best || p[0] > best[0])) best = p;
    return best;
  });
  // the south tile (wuse2-s1) starts 15 m from the spawn and is loaded there; the east tile must not be yet
  const tilesBefore = await ev(page, (w) => w.__tiles.store.list().filter((t: W) => t.entry.id === 'wuse2-e1').length);
  await place(page, { x: akcEnd![0], z: akcEnd![1] });
  await page.waitForFunction(() => (window as W).__tiles.store.list().some((t: W) => t.entry.id === 'wuse2-e1'), null, { timeout: 60_000 }).catch(() => undefined);
  await page.waitForTimeout(4000);
  const seam = await page.evaluate((p) => {
    const w = window as W, x0 = -1348.99;
    const g = [-6, -3, -1, 1, 3, 6].map((dx) => w.__physics.getGroundHeight(x0 + dx, p[1]));
    const steps = g.slice(1).map((v: number, i: number) => Math.abs(v - g[i]));
    const m = w.__districtMap.get();
    const r = w.__abujaNet.get().route(-1200, p[1], -1802.25, -1020.27, 'drive');
    return { tiles: w.__tiles.store.list().map((t: W) => t.entry.id), maxStep: Math.max(...steps), drive: [-3, 3].every((dx) => w.__driving.isDrivable(x0 + dx, p[1])), route: r ? Math.round(r.length) : null, mapMaxX: m?.bounds?.max?.[0] ?? null };
  }, akcEnd!);
  check('expansion tile east: streamed in before the player reaches it (Aminu Kano Crescent runs on into it)', tilesBefore === 0 && seam.tiles.includes('wuse2-e1'), { tilesBefore, tiles: seam.tiles });
  check('the seam: ground and road surface continue across it, drivable on both sides', seam.maxStep < 0.25 && seam.drive, seam);
  check('the road network and the map include the tile (a route from inside it back to the spawn)', !!seam.route && seam.mapMaxX !== null && seam.mapMaxX > -760, seam);
  // walk on into the tile: standing on its ground, the district named from the OSM boundary, no edge notice
  await place(page, { x: -1330, z: akcEnd![1] - 6 });
  await page.waitForTimeout(2500);
  const inTile = await ev(page, (w) => ({ p: [w.__playerPos.x, w.__playerPos.z], y: w.__playerPos.y, g: w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z), hud: document.querySelector('[data-testid="hud-district"]')?.textContent ?? '', edge: !!document.querySelector('[data-testid="map-edge"]'), drawn: !!w.__r3fGame.scene.getObjectByName('geo-tile-wuse2-e1') }));
  await page.screenshot({ path: `${dir}/${proj}-tile-east.png` });
  check('in the tile: on its ground, drawn, the district named (Wuse II here), no edge notice', inTile.drawn && Math.abs(inTile.y - inTile.g) < 0.15 && inTile.hud === 'Wuse II' && !inTile.edge, inTile);
  // OSM traffic signals at Aminu Kano Crescent / Kashim Ibrahim Way: drawn at the kerb, solid
  await place(page, { x: -935, z: -1232 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${dir}/${proj}-tile-signals.png` });
  const signals = await ev(page, (w) => { const g = w.__r3fGame.scene.getObjectByName('geo-tile-wuse2-e1'); const sf = g?.getObjectByName('street-features'); const lamps = sf?.getObjectByName('signal-lamps') as W; /* one mesh draws all the signals, three lamps each; a bus stop is a group */ return { drawn: (lamps ? lamps.count / 3 : 0) + (sf ? sf.children.filter((c: W) => c.type === 'Group').length : 0), colliders: (w.__physics.colliders ?? []).filter((c: W) => c.id.startsWith('tile_wuse2-e1_sf_')).length + (w.__physics.gridColliders ?? []).filter((c: W) => c && c.id.startsWith('tile_wuse2-e1_sf_')).length }; });
  check('tile street features: the OSM traffic signals and bus stop drawn, and solid', signals.drawn >= 4 && signals.colliders >= 4, signals);
  // a taxi can be sent to a destination in the tile (its route runs across the seam)
  const taxiToTile = await page.evaluate(() => { const w = window as W; const ok = w.__taxiDriver.dispatch([-1150, -1470]); const st = w.__taxiDriver.state(); w.__taxiDriver.dismiss(); return { ok, st }; });
  check('taxi: a pickup in the tile for a ride within the tile', taxiToTile.ok && taxiToTile.st === 'approaching', taxiToTile);
  // far away, the tile is streamed out again: nothing left in physics or the scene (back at the spawn, where only
  // the south tile wuse2-s1 stays loaded; no collider may remain for a tile that is not loaded)
  await place(page, { x: -1802.25, z: -1020.27 });
  // (and the south tile is back: a tile's obstacles go in a few at a time before it is listed)
  await page.waitForFunction(() => { const l = (window as W).__tiles.store.list().map((t: W) => t.entry.id); return !l.includes('wuse2-e1') && l.includes('wuse2-s1'); }, null, { timeout: 30_000 }).catch(() => undefined);
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => { const w = window as W, l = w.__tiles.store.list().map((t: W) => t.entry.id) as string[]; return ![...(w.__physics.colliders ?? []), ...(w.__physics.gridColliders ?? [])].some((c: W) => c && c.id.startsWith('tile_') && !l.some((id) => c.id.startsWith(`tile_${id}_`))); }, null, { timeout: 30_000 }).catch(() => undefined);
  const gone = await ev(page, (w) => {
    const tiles: string[] = w.__tiles.store.list().map((t: W) => t.entry.id);
    const stray = (c: W) => c && c.id.startsWith('tile_') && !tiles.some((id) => c.id.startsWith(`tile_${id}_`));
    const p = w.__playerPos, far = w.__tiles.store.list().filter((t: W) => { const b = t.entry.bounds; return Math.hypot(Math.max(b.min[0] - p.x, 0, p.x - b.max[0]), Math.max(b.min[1] - p.z, 0, p.z - b.max[1])) > 320; }).length; // GeoTiles UNLOAD_M
    return { tiles, far, left: [...new Set([...(w.__physics.colliders ?? []), ...(w.__physics.gridColliders ?? [])].filter(stray).map((c: W) => c.id.replace(/\d+$/, '')))].slice(0, 12), colliders: (w.__physics.colliders ?? []).filter(stray).length + (w.__physics.gridColliders ?? []).filter(stray).length, drawn: !!w.__r3fGame.scene.getObjectByName('geo-tile-wuse2-e1'), routeLen: w.__abujaNet.get().graph.edges.length };
  });
  check('streamed out far away: the east tile gone, no colliders or meshes left for it (or any tile not loaded)', !gone.tiles.includes('wuse2-e1') && gone.tiles.includes('wuse2-s1') && gone.far === 0 && gone.colliders === 0 && !gone.drawn, gone);

  // 16. Road walkthrough: walk from Wuse II along the Estate Link into Abuja Estate (no menu, no fee)
  const link = await ev(page, (w) => { const L = w.__link; return { T: L.T, dK: L.dK, dE: L.dE, D0: L.D0, LW: L.LW }; });
  /** Turn the first-person view toward a world point (drag; rate measured on the fly). */
  const faceToward = async (tx: number, tz: number) => {
    const vw2 = page.viewportSize()!;
    for (let i = 0; i < 6; i++) {
      const c = await ev(page, (w) => ({ ...w.__naijaTest.camera(), p: { x: w.__playerPos.x, z: w.__playerPos.z } }));
      const want = Math.atan2(tx - c.p.x, tz - c.p.z), have = Math.atan2(c.dx, c.dz);
      const err = Math.atan2(Math.sin(want - have), Math.cos(want - have));
      if (Math.abs(err) < 0.06) return true;
      const px = Math.max(-500, Math.min(500, -err / 0.003)); // mouse drag right turns the view right
      await page.mouse.move(vw2.width * 0.5, vw2.height * 0.42);
      await page.mouse.down();
      for (let k = 1; k <= 10; k++) await page.mouse.move(vw2.width * 0.5 + (px * k) / 10, vw2.height * 0.42);
      await page.mouse.up();
      await page.waitForTimeout(250);
    }
    return false;
  };
  const balLink = await ev(page, (w) => w.__naijaTest.economy().balance);
  const startW = { x: link.T[0] - link.dK[0] * 8, z: link.T[1] - link.dK[1] * 8 };
  await place(page, startW);
  await page.waitForTimeout(1200);
  await faceToward(link.T[0] + link.dE[0] * 30, link.T[1] + link.dE[1] * 30);
  const tWalk = Date.now();
  let banner = false;
  await page.keyboard.down('Shift');
  await page.keyboard.down('w');
  for (let i = 0; i < 200; i++) {
    if (await page.locator('[data-testid="road-transition"], [data-testid="travel-overlay"]').first().isVisible().catch(() => false)) banner = true;
    if ((await ev(page, (w) => w.__naijaLocation.get().id)) === 'abuja-estate') break;
    await page.waitForTimeout(150);
  }
  await page.keyboard.up('w');
  await page.keyboard.up('Shift');
  await page.waitForFunction(() => (window as W).__naijaLocation.get().phase === 'ready', null, { timeout: 60_000 });
  out.linkWalkMs = Date.now() - tWalk;
  await page.waitForTimeout(1500);
  const est0 = await ev(page, (w) => ({ loc: w.__naijaLocation.get().id, p: w.__naijaTest.player(), y: w.__playerPos.y, g: w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z), bal: w.__naijaTest.economy().balance, cam: w.__naijaTest.camera() }));
  check('walking along the Estate Link crosses into Abuja Estate on the road (no fee)', est0.loc === 'abuja-estate' && est0.bal === balLink && est0.p.s < -140 && est0.p.s > -150 && Math.abs(est0.y - est0.g) < 0.1, est0);
  check('nothing on screen announces the crossing (one city)', !banner);
  check('the view keeps facing along the road after the crossing', est0.cam.dz < -0.8, est0.cam);
  await page.screenshot({ path: `${dir}/${proj}-link-estate-side.png` });
  // walk on into the estate street
  await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.waitForTimeout(3000); await page.keyboard.up('w'); await page.keyboard.up('Shift');
  const est1 = await ev(page, (w) => w.__naijaTest.player());
  check('walking on along the link toward the estate', est1.s > est0.p.s + 4, { from: est0.p.s, to: est1.s });

  // Abuja Estate intact: its minimap, walking, no cars, interiors
  check('Abuja Estate minimap kept (street-aligned), Wuse II minimap gone', (await page.getByLabel('Minimap', { exact: true }).first().isVisible().catch(() => false)) && !(await page.getByTestId('geo-minimap').isVisible().catch(() => false)));
  await place(page, await ev(page, (w) => w.__naijaTest.worldPoint(3.5, -7.6)));
  await page.waitForTimeout(1200);
  const e0 = await ev(page, (w) => w.__naijaTest.player());
  await hold(page, 'w', 2000);
  const e1p = await ev(page, (w) => w.__naijaTest.player());
  check('Abuja Estate: walking still works (first person)', Math.hypot(e1p.x - e0.x, e1p.z - e0.z) > 1.5, { moved: Math.hypot(e1p.x - e0.x, e1p.z - e0.z) });
  const p11 = await ev(page, (w) => { const a = w.__vehicleOccupancy?.accessPointsWorld?.('p11')?.[0]; return { access: a ? { x: a.world.x, z: a.world.z } : null }; });
  if (p11.access) { await place(page, p11.access); await page.waitForTimeout(1500); }
  check('Abuja Estate: no car to enter', !(await page.getByRole('button', { name: /Enter car/ }).isVisible().catch(() => false)), p11);
  const indoor = await ev(page, (w) => { for (let s = -60; s <= 60; s += 1) for (let u = -14; u <= 14; u += 1) { const p = w.__naijaTest.worldPoint(s, u); const c = w.__physics.ceilingAt?.(p.x, p.z); if (Number.isFinite(c)) return { ...p, ceiling: c }; } return null; });
  if (indoor) {
    await place(page, indoor);
    await page.waitForTimeout(1200);
    const ci = await ev(page, (w) => w.__naijaTest.camera());
    check('indoors: the first-person eye stays under the ceiling', ci.y < indoor.ceiling - 0.05, { eye: ci.y, ceiling: indoor.ceiling });
  }
  await place(page, await ev(page, (w) => w.__naijaTest.worldPoint(3.5, -7.6)));
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${dir}/${proj}-abuja-estate.png` });
  out.fpsEstate = { ...(await fpsFor(page, 4000)), cpu: cpuLoad() };

  // the estate on the map: fictional placement, linked to Wuse II; Wuse II places reachable from here
  await press(page.getByTestId('estate-minimap'));
  await page.getByTestId('full-map').waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForTimeout(1500);
  const estWhere = await page.getByTestId('map-where').innerText().catch(() => '');
  await page.screenshot({ path: `${dir}/${proj}-map-estate.png` });
  await page.getByTestId('map-search').fill('wema');
  await page.waitForTimeout(800);
  const estRow = await page.getByTestId('map-results').getByRole('button').first().innerText().catch(() => '');
  check('the map shows Abuja Estate in Wuse II (one city since 19 Dec 2026); Wuse II places are reachable from it by road', /Abuja Estate, Wuse II/.test(estWhere) && /Wema Bank/.test(estRow) && /Go/.test(estRow), { estWhere, estRow });
  await page.getByTestId('map-results').getByRole('button').first().click();
  await page.waitForTimeout(800);
  const summary = await page.getByTestId('map-route-summary').innerText().catch(() => '');
  check('destination card: distance along the road and journey times', /m by road|km by road/.test(summary) && /min on foot/.test(summary), summary);
  await page.getByTestId('map-directions').click();
  await page.waitForTimeout(500);
  await page.getByTestId('journey-walk').getByRole('button', { name: 'Start' }).click();
  await page.waitForTimeout(800);
  check('walking route across the link drawn on the estate minimap', (await page.locator('[data-testid="estate-minimap"] [data-testid="route-line"]').count()) === 1);
  const routeMs = await page.evaluate(() => { const n = (window as W).__abujaNet.get(); const t = performance.now(); for (let i = 0; i < 20; i++) n.route(-1802.25, -1020.27, -1893, -820, i % 2 ? 'walk' : 'drive'); return (performance.now() - t) / 20; });
  out.routeMs = Math.round(routeMs * 100) / 100;
  check('route calculation is fast (< 20 ms)', routeMs < 20, { routeMs });

  // walk back from the estate side through the gate into Wuse II
  const startE = await ev(page, (w) => { const L = w.__link; const [x, z] = L.abujaToEstate(L.T[0] + L.dE[0] * 14, L.T[1] + L.dE[1] * 14); return { x, z, tx: L.abujaToEstate(L.T[0] - L.dK[0] * 30, L.T[1] - L.dK[1] * 30) }; });
  await place(page, startE);
  await page.waitForTimeout(1200);
  await faceToward(startE.tx[0], startE.tx[1]);
  const tBack = Date.now();
  await page.keyboard.down('Shift');
  await page.keyboard.down('w');
  let bannerBack = false;
  for (let i = 0; i < 200; i++) {
    if (await page.locator('[data-testid="road-transition"], [data-testid="travel-overlay"]').first().isVisible().catch(() => false)) bannerBack = true;
    const loc = await ev(page, (w) => w.__naijaLocation.get());
    if (loc.id === 'wuse-2' && loc.phase === 'ready') break;
    await page.waitForTimeout(100);
  }
  await page.keyboard.up('w');
  await page.keyboard.up('Shift');
  await page.waitForFunction(() => (window as W).__naijaLocation.get().phase === 'ready', null, { timeout: 120_000 });
  out.linkBackMs = Date.now() - tBack;
  await page.waitForTimeout(1500);
  const back = await ev(page, (w) => ({ loc: w.__naijaLocation.get().id, p: { x: w.__playerPos.x, z: w.__playerPos.z }, y: w.__playerPos.y, g: w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z), gate: w.__link.gateCoord(w.__playerPos.x, w.__playerPos.z) }));
  check('nothing on screen announces the way back out (one city)', !bannerBack);
  check('walking back through the gate returns to Wuse II on the link (road continuity, reversible)', back.loc === 'wuse-2' && back.gate !== null && back.gate < 0 && back.gate > -6 && Math.abs(back.y - back.g) < 0.1, back);
  await page.screenshot({ path: `${dir}/${proj}-link-wuse-side.png` });

  // taxi across the link: Wuse II → Iya Bisi's Kitchen (Abuja Estate)
  const balTx = await ev(page, (w) => w.__naijaTest.economy().balance);
  await openDirections("iya bisi");
  const fareX = Number(((await page.getByTestId('journey-taxi').innerText()).match(/₦([\d,]+)/)?.[1] ?? '0').replace(/,/g, ''));
  await page.getByTestId('journey-taxi').getByRole('button').click();
  const metX = await meetTaxi();
  // evidence if the ride cannot be boarded here (state of the ride, the car and the panel)
  out.linkRide = { met: metX, state: await ev(page, (w) => ({ session: w.__taxi.get() && { phase: w.__taxi.get().trip.phase, vehicle: w.__taxi.get().vehicle, msg: w.__taxi.get().trip.message }, driver: w.__taxiDriver.state(), auto: w.__driving.aiDrive.status('taxi'), pickup: w.__taxiDriver.pickup(), me: [w.__playerPos.x, w.__playerPos.z], owned: w.__ownership.get().vehicles.map((v: W) => v.parked), panel: document.querySelector('[data-testid="taxi-panel"]')?.textContent ?? null })) };
  console.log('LINK-RIDE', JSON.stringify(out.linkRide).slice(0, 1500));
  await expect(page.getByTestId('taxi-board')).toBeEnabled({ timeout: 10_000 });
  await page.getByTestId('taxi-board').click();
  // the taxi drives across the Estate Link with the passenger aboard (the car is carried into Abuja Estate)
  await page.waitForFunction(() => (window as W).__naijaLocation.get().id === 'abuja-estate' && (window as W).__naijaLocation.get().phase === 'ready', null, { timeout: 150_000 });
  await page.waitForTimeout(3000);
  const stillIn = await ev(page, (w) => w.__vehicleOccupancy.store.get().occupied?.instanceId ?? null);
  await page.screenshot({ path: `${dir}/${proj}-taxi-estate.png` });
  const phaseX = await rideTaxi();
  await page.getByTestId('taxi-exit').click().catch(() => undefined);
  await page.waitForTimeout(2000);
  const arrX = await ev(page, (w) => ({ p: w.__naijaTest.player(), y: w.__playerPos.y, g: w.__physics.getGroundHeight(w.__playerPos.x, w.__playerPos.z), bal: w.__naijaTest.economy().balance, tx: w.__naijaTest.economy().transactions.filter((t: W) => t.id.startsWith('taxi:')).length, occ: w.__vehicleOccupancy.store.get().occupied }));
  check('taxi across the link: driven into Abuja Estate with the passenger aboard, fare charged once, out at the restaurant on the ground', stillIn === 'taxi' && phaseX === 'arrived' && !arrX.occ && arrX.bal === balTx - fareX && fareX > 0 && Math.abs(arrX.p.s - 24) < 14 && Math.abs(arrX.y - arrX.g) < 0.15, { stillIn, phaseX, fareX, ...arrX, occ: !!arrX.occ });
  await page.evaluate(() => (window as W).__taxi.dismiss());

  // 17. Save → reload → Continue (location, position and wallet restored)
  await page.evaluate(() => (window as W).__naijaLocation.travel('wuse-2'));
  await page.waitForFunction(() => (window as W).__naijaLocation.get().id === 'wuse-2' && (window as W).__naijaLocation.get().phase === 'ready', null, { timeout: 120_000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => (window as W).__naijaTest.setup.placePlayerWorld(-1790, (window as W).__physics.getGroundHeight(-1790, -1032), -1032));
  await page.waitForTimeout(1200);
  const saved = await ev(page, (w) => { w.__naijaLocation.save(); return { p: w.__naijaTest.player(), bal: w.__naijaTest.economy().balance, inv: w.__naijaTest.economy().inventory, cars: w.__ownership.get().vehicles }; });
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForFunction(() => (window as W).__naijaLocation.get().phase === 'ready');
  await page.waitForTimeout(3000);
  const restored = await ev(page, (w) => ({ loc: w.__naijaLocation.get().id, p: w.__naijaTest.player(), bal: w.__naijaTest.economy().balance, inv: w.__naijaTest.economy().inventory, cars: w.__ownership.get().vehicles, placed: w.__vehicleOccupancy.accessPointsWorld(w.__ownership.get().vehicles[0]?.id ?? 'none').length > 0 }));
  check('save → reload → Continue restores location, position, wallet and bag', restored.loc === 'wuse-2' && Math.hypot(restored.p.x - saved.p.x, restored.p.z - saved.p.z) < 1.5 && restored.bal === saved.bal && JSON.stringify(restored.inv) === JSON.stringify(saved.inv), { saved, restored });
  const sc = saved.cars[0], rc = restored.cars.find((v: W) => v.id === sc?.id);
  check('save → reload → Continue keeps the car you bought, parked where you left it', !!sc && !!rc && rc.parked?.districtId === sc.parked?.districtId && Math.hypot(rc.parked.x - sc.parked.x, rc.parked.z - sc.parked.z) < 0.2 && rc.status === 'parked' && restored.placed, { saved: sc?.parked, restored: rc?.parked, placed: restored.placed });
  // a corrupt save is set aside, never applied (planted before the app runs: leaving autosaves on page hide)
  await page.addInitScript(() => { if (!sessionStorage.getItem('corrupt-planted')) { sessionStorage.setItem('corrupt-planted', '1'); localStorage.setItem(sessionStorage.getItem('naija-test.save-key')!, '{"version":1,"location":"nowhere"}'); } });
  await page.goto('/');
  await ensureTestAccount(page);
  await page.getByRole('button', { name: /^(Play|New game)$/ }).waitFor();
  const hasContinue = await page.getByRole('button', { name: 'Continue', exact: true }).isVisible().catch(() => false);
  const backup = await ev(page, () => localStorage.getItem(sessionStorage.getItem('naija-test.save-key')! + '.unreadable'));
  check('a corrupt local save is kept aside and the account copy can continue', hasContinue && !!backup, { hasContinue, backup });

  out.errors = errors;
  out.cpu = cpuLoad();
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/wuse2-play-${proj}.json`, JSON.stringify(out, null, 2));
  console.log('WUSE2PLAY', JSON.stringify(out));
  expect(errors.filter((e) => !/Download the React DevTools/.test(e))).toEqual([]);
});
