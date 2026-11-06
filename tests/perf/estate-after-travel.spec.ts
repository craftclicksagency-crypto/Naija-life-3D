import { expect, test, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';

/**
 * Abuja Estate frame rate before and after a round trip to Wuse II (same camera, same session):
 * checks that travelling leaves nothing behind that slows the estate (resources, shadow mode,
 * environment). Interleaved: fresh → Wuse II → estate → Wuse II → estate; CPU load recorded.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/estate-after-travel.spec.ts --project=desktop
 */
const cpuLoad = () => { try { return Number(execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor).LoadPercentage"').toString().trim()); } catch { return -1; } };
const fps = (page: Page) => page.evaluate(() => new Promise<{ fps: number; calls: number; tris: number; geos: number; tex: number; shadowAuto: boolean; env: boolean }>((resolve) => {
  const w = window as any; let n = 0; const t0 = performance.now();
  const step = () => { n++; if (performance.now() - t0 < 4000) requestAnimationFrame(step); else { const gl = w.__r3fGame.gl, i = gl.info; resolve({ fps: Math.round((n / ((performance.now() - t0) / 1000)) * 10) / 10, calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, tex: i.memory.textures, shadowAuto: gl.shadowMap.autoUpdate, env: !!w.__r3fGame.scene.environment }); } };
  requestAnimationFrame(step);
}));
const go = async (page: Page, to: string) => { await page.evaluate((t) => (window as any).__naijaLocation.travel(t), to); await page.waitForFunction((t) => (window as any).__naijaLocation.get().id === t && (window as any).__naijaLocation.get().phase === 'ready', to, { timeout: 180_000 }); await page.waitForTimeout(5000); };

test('Abuja Estate after travel', async ({ page }) => {
  test.setTimeout(900_000);
  page.on('console', (m) => { if (/disposed/.test(m.text()) || m.type() === 'error') console.log('CONSOLE', m.type(), m.text().slice(0, 300)); });
  page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 400)));
  await page.goto('/');
  const age = page.getByRole('checkbox').first();
  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await expect(page.getByRole('button', { name: /Enter World/ })).toBeEnabled({ timeout: 120_000 });
  await page.getByRole('button', { name: /Enter World/ }).click();
  await page.waitForFunction(() => (window as any).__naijaTest?.ready(), null, { timeout: 60_000 });
  await page.waitForTimeout(6000);
  const rows: unknown[] = [];
  rows.push({ when: 'fresh', ...(await fps(page)), cpu: cpuLoad() });
  for (let k = 1; k <= 2; k++) {
    await go(page, 'wuse-2');
    rows.push({ when: `wuse-2 #${k}`, ...(await fps(page)), cpu: cpuLoad() });
    await go(page, 'abuja-estate');
    rows.push({ when: `estate after trip #${k}`, ...(await fps(page)), cpu: cpuLoad() });
  }
  for (const r of rows) console.log('ESTATE', JSON.stringify(r));
});
