import { test } from '@playwright/test';
import fs from 'node:fs';

/**
 * District environment: fixed camera views for a before/after visual comparison, and the size and value
 * ranges of its vertex data (dev viewer ?geoGreybox, which draws the same GeoDistrict as the game).
 * Screenshots: test-results/visual/district/<label>-<view>.png; data: test-results/perf/district-data-<label>.json.
 *   PERF_TARGET=dev PERF_LABEL=before npx playwright test -c playwright.perf.config.ts tests/perf/district-look.spec.ts --project=desktop
 */
type W = Record<string, any>;
const LABEL = process.env.PERF_LABEL ?? 'run';
const VIEWS = ['overview', 'main-road', 'residential', 'furniture', 'vegetation', 'commercial', 'gates', 'junction'];

test('district environment: views and vertex data', async ({ page }) => {
  test.setTimeout(900_000);
  fs.mkdirSync('test-results/visual/district', { recursive: true });
  fs.mkdirSync('test-results/perf', { recursive: true });
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => typeof (window as W).__geoDistrictLook === 'function' && (window as W).__geoDistrict?.cells > 0, null, { timeout: 600_000 });
  await page.waitForTimeout(5000);
  // vertex data of every district mesh (they carry the aProp attribute)
  const data = await page.evaluate(() => {
    const w = window as W, seen = new Set<string>();
    const r: W = { geometries: 0, vertices: 0, bytes: {} as Record<string, number>, types: {} as Record<string, string>, range: {} as Record<string, [number, number]> };
    const visit = (o: W) => {
      if (!o.isMesh || !o.geometry?.attributes?.aProp) return;
      const g = o.geometry;
      if (seen.has(g.uuid)) return;
      seen.add(g.uuid);
      r.geometries++;
      r.vertices += g.attributes.position.count;
      for (const [k, a] of Object.entries(g.attributes) as [string, W][]) {
        r.bytes[k] = (r.bytes[k] ?? 0) + a.array.byteLength;
        r.types[k] = `${a.array.constructor.name}${a.normalized ? ' normalized' : ''}`;
        const rg = r.range[k] ?? [Infinity, -Infinity];
        const arr = a.array, n = a.itemSize;
        for (let i = 0; i < arr.length; i++) { const v = a.normalized ? a.getComponent ? a.getComponent(Math.floor(i / n), i % n) : arr[i] : arr[i]; if (v < rg[0]) rg[0] = v; if (v > rg[1]) rg[1] = v; }
        r.range[k] = rg;
      }
      // per component of aProp
      const p = g.attributes.aProp;
      for (let c = 0; c < 3; c++) { const key = `aProp.${'xyz'[c]}`; const rg = r.range[key] ?? [Infinity, -Infinity]; for (let i = 0; i < p.count; i++) { const v = p.getComponent ? p.getComponent(i, c) : p.array[i * 3 + c]; if (v < rg[0]) rg[0] = v; if (v > rg[1]) rg[1] = v; } r.range[key] = rg; }
    };
    for (const m of w.__geoDistrict.meshes() as W[]) visit(m);
    r.MB = +(Object.values(r.bytes as Record<string, number>).reduce((a, b) => a + b, 0) / 1048576).toFixed(1);
    r.heapMB = (performance as unknown as W).memory ? +((performance as unknown as W).memory.usedJSHeapSize / 1048576).toFixed(0) : null;
    return r;
  });
  console.log('DISTRICT', JSON.stringify(data));
  fs.writeFileSync(`test-results/perf/district-data-${LABEL}.json`, JSON.stringify(data, null, 1));
  for (const v of VIEWS) {
    await page.evaluate((view) => (window as W).__geoDistrictLook(view), v);
    await page.waitForTimeout(3500);
    await page.screenshot({ path: `test-results/visual/district/${LABEL}-${v}.png`, timeout: 60_000 });
  }
});
