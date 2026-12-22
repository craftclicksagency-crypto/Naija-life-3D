import { advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import { expect, test } from '@playwright/test';
import fs from 'node:fs';

/**
 * Street lights, trees and traffic lights on the roads of Wuse II (world/wuse2/roadside): pictures by day and night, what each view
 * costs to draw, that the lights never change the number of real lights, and that the signals run. On a build with VITE_ROADSIDE=0
 * (ROADSIDE_OFF=1 here) the same views show the cost without them. Output: test-results/visual/roadside/<project>-<on|off>-*.
 */
type W = Record<string, any>;
const OFF = process.env.ROADSIDE_OFF === '1', LOW = process.env.LOW_PROFILE === '1'; // LOW_PROFILE=1: as on a weak phone (engine/deviceProfile.ts)
const file = JSON.parse(fs.readFileSync('apps/client/public/geo/fictional/roadside.json', 'utf8'));
const signal = (id: number) => Object.values(file.areas as Record<string, { signals: W[] }>).flatMap((a) => a.signals).find((s) => s.osmNode === id)!;
/** Standing on the road, `back` metres before a signal, facing it. */
const before = (s: W, back: number) => ({ x: s.world[0] - s.road.dir[0] * back, z: s.world[1] - s.road.dir[1] * back, yaw: Math.atan2(s.road.dir[0], s.road.dir[1]) });

test('street lights, trees and traffic lights on the roads', async ({ page }, info) => {
  test.setTimeout(900_000);
  const dir = 'test-results/visual/roadside', n = `${info.project.name}-${LOW ? 'low-' : ''}${OFF ? 'off' : 'on'}`; fs.mkdirSync(dir, { recursive: true });
  const bad: string[] = [];
  page.on('pageerror', (e) => bad.push('PAGEERROR ' + String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') bad.push(m.text().slice(0, 250)); });
  await page.goto('/'); await page.evaluate(() => localStorage.clear()); await page.goto(LOW ? '/?deviceProfile=low' : '/');
  await startCharacterCreation(page); await advanceCreator(page);
  await page.getByRole('button', { name: /Continue to Enter World/ }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await startIn(page, 'wuse-2');
  await page.getByRole('button', { name: /Enter World/ }).click({ timeout: 240_000 });
  await page.waitForFunction(() => (window as W).__naijaTest?.ready() && (window as W).__naijaLocation?.get().phase === 'ready', null, { timeout: 240_000 });
  expect(await page.evaluate(() => document.documentElement.classList.contains('low-end')), 'the phone profile asked for').toBe(LOW);
  const own = (id: string) => file.areas[id].signals as W[];
  // along a real residential street: the middle of the longest straight piece in a section
  const tile = JSON.parse(fs.readFileSync('apps/client/public/geo/tiles/wuse2-sq2_2/tile.json', 'utf8')), b = JSON.parse(fs.readFileSync('apps/client/public/geo/tiles/index.json', 'utf8')).tiles.find((t: W) => t.id === 'wuse2-sq2_2').bounds;
  let best = { l: 0, x: 0, z: 0, yaw: 0 };
  for (const q of tile.roads) if (q.highway === 'residential') for (let i = 1; i < q.points.length; i++) {
    const [p0, p1] = [q.points[i - 1], q.points[i]], l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), x = p0[0] + (p1[0] - p0[0]) * 0.2, z = p0[1] + (p1[1] - p0[1]) * 0.2;
    if (l > best.l && x > b.min[0] + 60 && x < b.max[0] - 60 && z > b.min[1] + 60 && z < b.max[1] - 60) best = { l, x, z, yaw: Math.atan2(p1[0] - p0[0], p1[1] - p0[1]) };
  }
  const views = [
    { name: 'junction', ...before(own('wuse2-sq2_2')[0], 24) },
    { name: 'main-road', ...before(own('wuse2-sq1_2')[0], 90) },
    { name: 'residential', x: best.x, z: best.z, yaw: best.yaw },
  ];
  const lights = () => page.evaluate(() => { let k = 0; (window as W).__r3fGame.scene.traverse((o: any) => { if (o.isLight) k++; }); return k; });
  const count = await lights(), cost: W[] = [];
  for (const v of views) {
    await page.evaluate(() => (window as W).__naijaSky.set(11));
    const place = () => page.evaluate((a) => { const w = window as W; w.__naijaTest.setup.placePlayerWorldFacing(a.x, w.__physics.getGroundHeight(a.x, a.z), a.z, a.yaw); }, v);
    // (held there until the section is loaded: without ground the game puts the player back)
    await expect.poll(async () => { await place(); return page.evaluate((a) => !!(window as W).__tiles.tileAt(a.x, a.z), v); }, { timeout: 60_000, intervals: [300] }).toBe(true);
    await page.waitForTimeout(6000); await place(); await page.waitForTimeout(2500);
    for (const [hour, when] of [[11, 'day'], [21.5, 'night']] as const) {
      await page.evaluate((h) => (window as W).__naijaSky.set(h), hour); await page.waitForTimeout(2500);
      await page.screenshot({ path: `${dir}/${n}-${v.name}-${when}.png` });
      // the dearest of a second of frames (a frame that draws the shadows costs more)
      cost.push({ view: v.name, when, ...(await page.evaluate(() => new Promise<W>((done) => {
        const gl = (window as W).__r3fGame.gl, t: number[] = []; let calls = 0, tris = 0, last = performance.now(), k = 0;
        const f = () => { const now = performance.now(); t.push(now - last); last = now; calls = Math.max(calls, gl.info.render.calls); tris = Math.max(tris, gl.info.render.triangles); if (++k < 180) requestAnimationFrame(f); else { t.sort((a, b) => a - b); done({ calls, tris, median: +t[90].toFixed(1), p95: +t[171].toFixed(1) }); } };
        requestAnimationFrame(f);
      }))) });
      expect(await lights(), 'the number of real lights never changes').toBe(count);
    }
  }
  console.log('COST', n, JSON.stringify(cost));
  const drawn = await page.evaluate(() => { const o: W = {}; (window as W).__r3fGame.scene.traverse((m: any) => { if (/^roadside-/.test(m.name) && m.isInstancedMesh) o[m.name] = m.count; }); return o; });
  console.log('DRAWN', n, JSON.stringify(drawn));
  if (!OFF) {
    expect(drawn['roadside-lights']).toBeGreaterThan(0);
    const working = await page.evaluate(() => (window as W).__signals.junctions().filter((j: W) => j.heads.some((h: W) => h.osmNode < 0)).length);
    expect(working, "the game's own signals are loaded").toBeGreaterThan(0);
  } else expect(drawn).toEqual({});
  console.log('BAD', JSON.stringify([...new Set(bad)]));
  expect([...new Set(bad)]).toEqual([]);
});
