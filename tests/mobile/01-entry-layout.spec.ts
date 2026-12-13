import { expect, test } from '@playwright/test';
import { ensureTestAccount } from '../character-creation';
import { auditLayout, enterWorld, hooks, snap } from './helpers';

/**
 * Checklist 1 and 12: Title screen → character creation → Enter World through
 * the visible UI with touch taps, auditing each screen's layout on the way (no horizontal
 * overflow, clipped or overlapping controls, touch targets ≥ 44 px).
 */
test('entry flow and screen layouts', async ({ page }, testInfo) => {
  await page.goto('/');
  await ensureTestAccount(page);
  const play = page.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeVisible();
  expect(await auditLayout(page), 'title screen').toEqual([]);
  await expect(page.locator('canvas')).toHaveCount(1);
  await play.tap();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /^Next/ }).tap();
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

test('a child character uses the same title and save flow', async ({ page }) => {
  await page.goto('/');
  await ensureTestAccount(page);
  await page.getByRole('button', { name: 'Play', exact: true }).tap();
  await page.getByRole('button', { name: 'Next', exact: true }).tap();
  await page.getByRole('button', { name: 'Tobi (9)', exact: true }).tap();
  await page.getByRole('button', { name: 'Next', exact: true }).tap();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await page.getByRole('button', { name: /Continue to Enter World/ }).tap();
  await page.getByRole('button', { name: /Enter World/ }).tap({ timeout: 90_000 });
  await page.getByRole('button', { name: 'Menu', exact: true }).tap();
  await page.getByRole('button', { name: 'Save and leave' }).tap();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem(sessionStorage.getItem('naija-test.save-key')!)!));
  expect(saved.appearance?.assetId).toBe('boy9');
  await page.getByRole('button', { name: 'Continue', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
});
