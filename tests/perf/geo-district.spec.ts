import { expect, test } from '@playwright/test';
import fs from 'node:fs';

/**
 * District styling review: the restored GLB boutique, the house neighbourhood BEFORE (approved
 * GEO-3B.2 look) and AFTER, ordinary and luxury houses, commercial buildings, plazas, offices and
 * the district from above, from fixed camera presets; frame timing at each view; persistence of
 * the look across a reload.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-district.spec.ts
 * Output: test-results/visual/geo-district/<project>-*.png and test-results/perf/geo-district-<project>.json
 */
test('district styling review', async ({ page }, testInfo) => {
  test.setTimeout(1_500_000);
  const proj = testInfo.project.name;
  const dir = 'test-results/visual/geo-district';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  const ready = () => page.waitForFunction(() => (window as any).__geoReady && (window as any).__geoBuildings?.texturesReady && (window as any).__geoBuildings?.glbReady && typeof (window as any).__geoGroupLook === 'function', null, { timeout: 180_000 });
  const hidePanels = () => page.addStyleTag({ content: '[data-testid=geo-district],[data-testid=geo-sample-review],[data-testid=geo-credits]{display:none!important}' });
  const settle = async () => {
    await page.waitForTimeout(1200);
    await page.waitForFunction(() => ((window as any).__geoLod?.pending ?? 0) === 0, null, { timeout: 30_000 });
    await page.waitForTimeout(1000);
  };
  const perf: Record<string, unknown> = {};
  const shot = async (name: string, go: () => Promise<unknown>, timed = false) => {
    await go();
    await settle();
    await page.screenshot({ path: `${dir}/${proj}-${name}.png` });
    if (timed) perf[name] = await page.evaluate(() => (window as any).__geoPerf(2000));
  };
  const look = (id: number, mode: string) => () => page.evaluate(([i, m]) => (window as any).__geoLook(i, m), [id, mode] as const);
  const group = (v: string) => () => page.evaluate((x) => (window as any).__geoGroupLook(x), v);
  const view = (v: string) => () => page.evaluate((x) => (window as any).__geoView(x), v);
  const looksOf = () => page.evaluate(() => (window as any).__geoBuildings.buildings.map((b: any) => [b.osmId, b.wall, b.roof, b.roofForm]));

  // BEFORE: the approved look.
  await page.goto('/?geoGreybox&variation=0');
  await ready();
  await hidePanels();
  await page.evaluate(() => (window as any).__geoSet({ legend: false, labels: false, evidence: false, nearDetail: true }));
  await page.waitForTimeout(3000);
  for (const v of ['overview', 'street', 'street2']) await shot(`before-houses-${v}`, group(v), true);
  await shot('before-district-top', view('top'), true);
  await shot('before-district-oblique', view('oblique'), true);
  await shot('before-boutique-site-threequarter', look(248402647, 'threequarter'), true);

  // AFTER: district styling and the boutique.
  await page.goto('/?geoGreybox');
  await ready();
  await hidePanels();
  await page.evaluate(() => (window as any).__geoSet({ legend: false, labels: false, evidence: false, nearDetail: true }));
  await page.waitForTimeout(3000);
  const first = await looksOf();
  for (const v of ['overview', 'street', 'street2']) await shot(`after-houses-${v}`, group(v), true);
  await shot('after-district-top', view('top'), true);
  await shot('after-district-oblique', view('oblique'), true);
  for (const m of ['street', 'threequarter', 'close', 'detail', 'overhead']) await shot(`after-boutique-${m}`, look(248402647, m), m !== 'detail');
  await shot('after-boutique-distant', look(248402647, 'dist:220'), true);
  const info = await page.evaluate(() => {
    const w = (window as any).__geoBuildings;
    return { families: w.families, buildings: w.buildings, glb: w.glb };
  });
  const fam = (code: number) => info.families.filter((f: any) => f.family === code).map((f: any) => f.osmId);
  const arch = (a: string) => info.buildings.filter((b: any) => b.archetype === a).map((b: any) => b.osmId);
  const ordinary = arch('H').filter((id: number) => !info.families.some((f: any) => f.osmId === id));
  const picks: [string, number[]][] = [
    ['luxury', fam(3).slice(0, 2)], ['ordinary-house', ordinary.slice(0, 2)], ['duplex', fam(4).slice(0, 1)], ['contemporary', fam(10).slice(0, 1)], ['modern-detached', fam(2).slice(0, 1)],
    ['commercial', fam(5).slice(0, 2)], ['plaza-classic', fam(11).slice(0, 1)], ['plaza-stone', fam(12).slice(0, 1)], ['office', arch('O')],
  ];
  for (const [name, ids] of picks) for (const id of ids) await shot(`after-${name}-${id}`, look(id, 'threequarter'), name === 'office');
  // Evidence: styling is ARTISTIC, footprints VERIFIED, heights ESTIMATED.
  await page.evaluate(() => (window as any).__geoSet({ evidence: true }));
  await shot('after-boutique-evidence', look(248402647, 'threequarter'));
  await page.evaluate(() => (window as any).__geoSet({ evidence: false }));
  // Reload: every building keeps its look.
  await page.reload();
  await ready();
  const second = await looksOf();
  expect(second).toEqual(first);
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-district-${proj}.json`, JSON.stringify({ perf, glb: info.glb, picks, errors, persistent: true }, null, 2));
  for (const [k, v] of Object.entries(perf)) { const p = v as any; console.log('DISTRICT', proj, k, 'fps', p.fps, 'p50', p.p50Ms, 'p95', p.p95Ms, 'p99', p.p99Ms, 'calls', p.drawCalls, 'tris', p.triangles); }
  console.log('PICKS', JSON.stringify(picks));
  console.log('GLB', JSON.stringify({ near: info.glb?.reports?.[0]?.triangles, far: info.glb?.farTriangles, ms: info.glb?.ms }));
  expect(errors).toEqual([]);
});
