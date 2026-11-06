import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';

/**
 * Vehicle diagnostics (measurement, then checks): while a car drives in Wuse II, and while the taxi comes
 * to the player, every frame records the drawn car against the ground and its own parts:
 *  - wheel contact: the bottom of each wheel (hub height minus radius, from the measured spec, placed with
 *    the drawn car's pose) against the ground under it: > 0 floats, < 0 sinks;
 *  - jumps: the body's height change from one frame to the next;
 *  - wheels attached: each drawn wheel node's world position against its measured hub on the drawn body;
 *  - visible: a frame in which the car has no visible mesh in the scene (LOD switch, unload);
 *  - car-car overlap: the taxi's footprint against parked or driven cars.
 * Results: test-results/vehicle-diag/<label>-<project>.json (PERF_LABEL).
 * PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/vehicle-diag.spec.ts --project=desktop
 */
type W = Record<string, any>;
const ev = <T,>(page: Page, fn: (w: W) => T) => page.evaluate((src) => (0, eval)(`(${src})`)(window), fn.toString()) as Promise<T>;
const place = (page: Page, p: { x: number; z: number }) => page.evaluate((q) => (window as W).__naijaTest.setup.placePlayerWorld(q.x, (window as W).__physics.getGroundHeight(q.x, q.z), q.z), p);

/** Installed in the page: samples the listed cars every frame into window.__diag. */
function installSampler() {
  const w = window as W;
  const THREE_V = (x = 0, y = 0, z = 0) => ({ x, y, z });
  const diag = { on: true, rows: [] as W[], keys: [] as string[] };
  w.__diag = diag;
  const scene = () => w.__r3fGame?.scene;
  const visibleMesh = (o: W) => { let any = false; o.traverseVisible((c: W) => { if (c.isMesh) any = true; }); return any; };
  const shown = (o: W) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
  const step = () => {
    if (!diag.on) return;
    const sc = scene();
    for (const key of diag.keys) {
      const g = sc?.getObjectByName(`fleet-car-${key}`);
      if (!g) { diag.rows.push({ key, t: performance.now(), missing: true }); continue; }
      const body = g.getObjectByName(`fleet_near_${key}`) ?? g.getObjectByName(`fleet_far_${key}`);
      const type = w.__driving.sims.get(key)?.spec?.typeId ?? null;
      const row: W = { key, t: performance.now(), visible: shown(g) && visibleMesh(g), level: body?.name.startsWith('fleet_near') ? 'near/mid' : body ? 'far' : 'none' };
      if (body) {
        const pos = body.position, yaw = Math.atan2(2 * (body.quaternion.w * body.quaternion.y), 1 - 2 * body.quaternion.y ** 2);
        row.x = pos.x; row.y = pos.y; row.z = pos.z; row.yaw = yaw;
        const spec = w.__fleet.spec(w.__diag.types[key]);
        if (spec) {
          // the measured hubs placed with the drawn body's full transform (heading, pitch, roll)
          body.updateMatrixWorld(true);
          const V = sc.position.constructor;
          const hubAt = (wh: W) => new V(...wh.hub).applyMatrix4(body.matrixWorld);
          // the car's up and forward in the world (for the tyre's lowest point and the radial offset)
          const e = body.matrixWorld.elements, up = new V(e[4], e[5], e[6]).normalize(), fwd = new V(e[8], e[9], e[10]).normalize();
          row.contact = spec.wheels.map((wh: W) => {
            const h = hubAt(wh), bottom = h.clone().addScaledVector(up, -wh.radius);
            return Math.round((bottom.y - w.__physics.getGroundHeight(bottom.x, bottom.z)) * 1000) / 1000;
          });
          if (body.name.startsWith('fleet_near')) {
            row.wheelOff = spec.wheels.map((wh: W) => {
              const n = body.getObjectByName(`wheel_${wh.id}`);
              if (!n) return null;
              const d = n.getWorldPosition(new V()).sub(hubAt(wh));
              // radial offset only (along the car's length and its up): the pivot may sit a few cm along the axle
              return Math.round(Math.hypot(d.dot(fwd), d.dot(up)) * 1000) / 1000;
            });
          }
        }
      }
      void type; void THREE_V;
      diag.rows.push(row);
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Per-car summary of the sampled frames. */
function summarise(rows: W[]) {
  const by = new Map<string, W[]>();
  for (const r of rows) by.set(r.key, [...(by.get(r.key) ?? []), r]);
  const out: W = {};
  for (const [key, rs] of by) {
    const c = rs.filter((r) => r.contact).flatMap((r) => r.contact as number[]);
    const jumps: number[] = [];
    for (let i = 1; i < rs.length; i++) if (rs[i].y !== undefined && rs[i - 1].y !== undefined) jumps.push(Math.abs(rs[i].y - rs[i - 1].y));
    const yawRates: number[] = [];
    for (let i = 1; i < rs.length; i++) if (rs[i].yaw !== undefined && rs[i - 1].yaw !== undefined) { const d = Math.atan2(Math.sin(rs[i].yaw - rs[i - 1].yaw), Math.cos(rs[i].yaw - rs[i - 1].yaw)); yawRates.push(Math.abs(d) / Math.max(1e-3, (rs[i].t - rs[i - 1].t) / 1000)); }
    const wo = rs.filter((r) => r.wheelOff).flatMap((r) => (r.wheelOff as (number | null)[]).filter((v): v is number => v !== null));
    const sorted = [...c].sort((a, b) => a - b);
    const first = rs.findIndex((r) => r.visible);
    const events: W[] = [];
    for (let i = 1; i < rs.length; i++) {
      const a = rs[i - 1], b = rs[i];
      if (i > first && first >= 0 && (b.visible === false || b.missing) && (a.visible || i === first + 1)) events.push({ i, t: Math.round(b.t), kind: 'not drawn', level: b.level, prev: a.level, x: a.x, z: a.z });
      if (a.y !== undefined && b.y !== undefined && Math.abs(b.y - a.y) > 0.08) events.push({ i, t: Math.round(b.t), kind: 'jump', dy: Math.round((b.y - a.y) * 100) / 100, d: Math.round(Math.hypot(b.x - a.x, b.z - a.z) * 100) / 100, level: b.level, prev: a.level, x: b.x, z: b.z, firstVisible: first });
      if (b.level !== a.level) events.push({ i, t: Math.round(b.t), kind: 'level', from: a.level, to: b.level, visible: b.visible });
    }
    out[key] = {
      frames: rs.length,
      firstVisible: first,
      invisible: first < 0 ? rs.length : rs.slice(first).filter((r) => r.visible === false || r.missing).length,
      events: events.slice(0, 40),
      contactMin: sorted[0] ?? null, contactMax: sorted.at(-1) ?? null,
      contactP05: sorted[Math.floor(sorted.length * 0.05)] ?? null, contactP95: sorted[Math.floor(sorted.length * 0.95)] ?? null,
      floatOver5cm: c.filter((v) => v > 0.05).length / Math.max(1, c.length), sinkOver5cm: c.filter((v) => v < -0.05).length / Math.max(1, c.length),
      maxJump: Math.max(0, ...jumps), jumpsOver3cm: jumps.filter((j) => j > 0.03).length,
      maxYawRate: Math.max(0, ...yawRates),
      wheelOffMax: wo.length ? Math.max(...wo) : null,
      levels: [...new Set(rs.map((r) => r.level))],
    };
  }
  return out;
}

test.use({ actionTimeout: 15_000 });

test('vehicle diagnostics: wheels on the ground, no jumps, wheels attached, always drawn; taxi', async ({ page }, testInfo) => {
  test.setTimeout(1_200_000);
  const proj = testInfo.project.name;
  const label = process.env.PERF_LABEL ?? 'diag';
  const dir = 'test-results/vehicle-diag';
  fs.mkdirSync(dir, { recursive: true });
  const out: W = { checks: {} };
  const check = (name: string, ok: boolean, detail: unknown = null) => { out.checks[name] = { ok, detail }; console.log(ok ? 'PASS' : 'FAIL', name, JSON.stringify(detail)?.slice(0, 500)); expect.soft(ok, `${name}: ${JSON.stringify(detail)}`).toBe(true); };
  const phone = page.locator('.smartphone-container');
  const openApp = async (name: RegExp) => {
    if (!(await phone.isVisible().catch(() => false))) await page.getByRole('button', { name: /^Phone$/ }).click();
    const back = phone.getByRole('button', { name: /← Apps/ });
    if (await back.isVisible().catch(() => false)) await back.click();
    await phone.getByRole('button', { name }).first().click();
  };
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

  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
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
  await page.evaluate(installSampler);

  // the car: bought at the dealer (UI), get in at the driver's door
  await ev(page, (w) => w.__naijaTest.setup.grantMoney(150_000)); // SETUP ONLY
  await openApp(/Car Dealer/);
  await phone.getByTestId('dealer-car-w201_1982').click();
  await phone.getByTestId('dealer-buy').click();
  await phone.getByTestId('dealer-confirm').click();
  await phone.getByRole('button', { name: /Close phone/ }).click();
  const car = await ev(page, (w) => w.__ownership.get().vehicles[0]);
  await page.evaluate((c) => { const w = window as W; w.__diag.keys = [c.id]; w.__diag.types = { [c.id]: c.typeId, taxi: 'w201_1982' }; }, car);
  const door = await page.evaluate((id) => { const a = (window as W).__vehicleOccupancy.accessPointsWorld(id).find((x: W) => x.seat === 'driver'); return { x: a.world.x, z: a.world.z }; }, car.id as string);
  await place(page, door);
  await page.waitForTimeout(2500); // parked: the car at rest
  await page.keyboard.press('e');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${dir}/${label}-${proj}-in-car.png` });

  // auto drive (bends, junctions, terrain): the first destination it accepts from where the car stands
  for (const q of ['wema', 'spar', 'vmart']) {
    if (!(await directions(q).then(() => true).catch(() => false))) continue;
    await page.getByTestId('journey-car').getByRole('button').click();
    await page.getByRole('button', { name: 'Auto drive', exact: true }).click();
    await page.waitForTimeout(1000);
    const started = await ev(page, (w) => w.__driving.autoDrive.status()?.status === 'driving');
    if (await page.getByTestId('full-map').isVisible().catch(() => false)) await page.getByRole('button', { name: 'Close map' }).click().catch(() => undefined);
    out.autoTo = q; out.autoStarted = started;
    if (started) break;
  }
  const t0 = Date.now();
  while (Date.now() - t0 < 150_000) { const a = await ev(page, (w) => w.__driving.autoDrive.status()); if (!a || a.status !== 'driving') break; await page.waitForTimeout(1000); }
  await page.screenshot({ path: `${dir}/${label}-${proj}-auto-end.png` });
  // manual driving: forward, steer, brake, reverse (kerbs and slopes as they come)
  await page.keyboard.down('w'); await page.waitForTimeout(3000);
  await page.keyboard.down('d'); await page.waitForTimeout(1200); await page.keyboard.up('d');
  await page.waitForTimeout(1500);
  await page.keyboard.down('a'); await page.waitForTimeout(1200); await page.keyboard.up('a');
  await page.keyboard.up('w');
  await page.keyboard.down('s'); await page.waitForTimeout(2500); await page.keyboard.up('s');
  await page.screenshot({ path: `${dir}/${label}-${proj}-manual.png` });
  const carRows = await ev(page, (w) => w.__diag.rows.splice(0));
  out.car = summarise(carRows)[car.id];
  fs.writeFileSync(`${dir}/${label}-${proj}.json`, JSON.stringify(out, null, 1));
  await page.keyboard.press('e');
  await page.waitForTimeout(1500);

  // the taxi: booked on the map, sampled on its way and at the kerb
  await page.evaluate(() => { const w = window as W; w.__diag.keys = ['taxi']; });
  await directions('spar');
  await page.getByTestId('journey-taxi').getByRole('button').click();
  await page.getByTestId('taxi-panel').waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForFunction(() => (window as W).__taxiDriver.state() !== 'approaching', null, { timeout: 120_000 }).catch(() => undefined);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${dir}/${label}-${proj}-taxi-kerb.png` });
  const atKerb = await ev(page, (w) => { const t = w.__driving.sims.get('taxi')?.car, me = w.__playerPos, cam = w.__naijaTest.camera(); return { state: w.__taxiDriver.state(), d: t ? Math.hypot(t.x - me.x, t.z - me.z) : null, camToTaxi: t ? Math.hypot(t.x - cam.x, t.z - cam.z) : null }; });
  const taxiRows = await ev(page, (w) => w.__diag.rows.splice(0));
  out.taxi = { ...summarise(taxiRows).taxi, atKerb };
  await page.evaluate(() => (window as W).__taxi.cancel());
  await page.evaluate(() => { (window as W).__diag.on = false; });

  // checks on what was measured (wheel bottoms within 5 cm of the ground in 95 % of frames; no jump over
  // 8 cm in one frame; wheels on their hubs within 2 cm; drawn in every frame)
  for (const [name, s] of [['car', out.car], ['taxi', out.taxi]] as const) {
    if (!s) { check(`${name}: sampled`, false); continue; }
    check(`${name}: wheels on the ground (5-95 % of wheel-frames within ±5 cm)`, s.contactP05 > -0.05 && s.contactP95 < 0.05, s);
    check(`${name}: no sudden height jumps (≤ 8 cm per frame)`, s.maxJump <= 0.08, { maxJump: s.maxJump, n: s.jumpsOver3cm });
    check(`${name}: wheels attached to the body (≤ 2 cm from their hubs)`, s.wheelOffMax === null || s.wheelOffMax <= 0.02, { wheelOffMax: s.wheelOffMax });
    check(`${name}: drawn in every frame (no LOD gap)`, s.invisible === 0, { invisible: s.invisible, frames: s.frames, levels: s.levels });
  }
  fs.writeFileSync(`${dir}/${label}-${proj}.json`, JSON.stringify(out, null, 1));
});
