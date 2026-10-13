import { expect, test } from '@playwright/test';
import { auditLayout, enterWorld, hooks, snap } from './helpers';

/**
 * Checklist 1 and 12: Welcome → age checkbox → character creation → Enter World through
 * the visible UI with touch taps, auditing each screen's layout on the way (no horizontal
 * overflow, clipped or overlapping controls, touch targets ≥ 44 px).
 */
test('entry flow and screen layouts', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Play Demo/ })).toBeVisible();
  expect(await auditLayout(page), 'welcome').toEqual([]);

  // The collapsed demo-account panel opens: its controls must be touch-sized too.
  await page.locator('details.demo-account summary').tap();
  expect(await auditLayout(page), 'welcome, demo account open').toEqual([]);
  await page.locator('details.demo-account summary').tap();

  await page.getByText('I confirm I am 18 or older').tap();
  await expect(page.getByRole('checkbox').first()).toBeChecked();
  await page.getByRole('button', { name: /Play Demo/ }).tap();
  await expect(page.getByRole('button', { name: /Continue to Enter World/ })).toBeVisible();
  await snap(page, testInfo, 'character-creation');
  expect(await auditLayout(page), 'character creation').toEqual([]);

  await page.getByRole('button', { name: /Continue to Enter World/ }).tap();
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  expect(await auditLayout(page), 'world entry').toEqual([]);
  await enter.tap();
  await page.waitForFunction(() => (window as unknown as { __naijaTest?: { ready: () => boolean } }).__naijaTest?.ready(), null, { timeout: 60_000 });
  await expect(page.getByTestId('joystick')).toBeVisible();
  await page.waitForTimeout(1500);
  await snap(page, testInfo, 'in-world-hud');
  expect(await auditLayout(page), 'in-world HUD').toEqual([]);

  const webgl = await page.evaluate(() => !!document.querySelector('canvas')?.getContext('webgl2'));
  expect(webgl, 'WebGL2 canvas').toBe(true);
  const fps = await hooks<number>(page, 'fps', 2000);
  testInfo.annotations.push({ type: 'emulation-fps', description: `${fps.toFixed(1)} at spawn (desktop GPU emulation; not phone FPS)` });
});

test('enterWorld helper reaches the world', async ({ page }) => {
  await enterWorld(page);
  const p = await hooks<{ s: number; u: number }>(page, 'player');
  expect(p.s).toBeCloseTo(3.5, 0);
});
