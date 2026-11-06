import { expect, test } from '@playwright/test';

/**
 * GEO-3B.2 sample-review controls and performance display: clicks every building and view button,
 * the near-detail and resolution switches, and checks the camera moves, the switches take effect
 * and the display shows live numbers.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-review-panel.spec.ts
 */
test('sample-review controls and performance display', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoBuildings?.texturesReady, null, { timeout: 180_000 });
  const panel = page.getByTestId('geo-sample-review');
  const cam = () => page.evaluate(() => { const c = (window as any).__geoCamera(); return [Math.round(c.x), Math.round(c.z)]; });
  const seen = new Set<string>();
  for (const name of ['House', 'Plaza', 'Commercial', 'Retail', 'Unknown height']) {
    await panel.getByRole('button', { name, exact: true }).click();
    await page.waitForTimeout(400);
    await expect(panel.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    for (const view of ['Street level', 'Three-quarter', 'Close-up']) {
      await panel.getByRole('button', { name: view }).click();
      await page.waitForTimeout(300);
      seen.add(`${name}/${view}:${(await cam()).join(',')}`);
    }
  }
  // 5 buildings x 3 views = 15 distinct camera positions.
  expect(new Set([...seen].map((s) => s.split(':')[1])).size).toBe(15);
  await panel.getByRole('button', { name: 'All five' }).click();
  // Near detail switch.
  await expect(panel.getByRole('button', { name: /Near detail: ON/ })).toBeVisible();
  await panel.getByRole('button', { name: /Near detail/ }).click();
  await expect(panel.getByRole('button', { name: /Near detail: OFF/ })).toBeVisible();
  await panel.getByRole('button', { name: /Near detail/ }).click();
  await expect(panel.getByRole('button', { name: /Near detail: ON/ })).toBeVisible();
  // Resolution switch changes the renderer pixel ratio.
  const pr0 = await page.evaluate(() => (window as any).__geoHud.pixelRatio);
  await panel.getByRole('button', { name: /Resolution 100%/ }).click();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => (window as any).__geoHud.pixelRatio)).toBeCloseTo(pr0 * 0.75, 2);
  await panel.getByRole('button', { name: /Resolution 75%/ }).click();
  // Performance display: live numbers.
  await page.waitForTimeout(6000);
  const hud = page.getByTestId('geo-perf-hud');
  await expect(hud).toContainText('fps');
  await expect(hud).toContainText('p95');
  await expect(hud).toContainText('p99');
  await expect(hud).toContainText('draw calls');
  const h = await page.evaluate(() => ({ ...(window as any).__geoHud }));
  expect(h.fps).toBeGreaterThan(5);
  expect(h.windowS).toBeGreaterThan(4);
  expect(h.drawCalls).toBeGreaterThan(5);
  // Hide / show the display.
  await panel.getByRole('button', { name: 'Hide FPS' }).click();
  await expect(hud).toHaveCount(0);
  await panel.getByRole('button', { name: 'Show FPS' }).click();
  await expect(page.getByTestId('geo-perf-hud')).toBeVisible();
  console.log('PANEL ok', JSON.stringify({ positions: seen.size, hud: { fps: h.fps.toFixed(1), p95: h.p95Ms.toFixed(1), calls: h.drawCalls } }));
});
