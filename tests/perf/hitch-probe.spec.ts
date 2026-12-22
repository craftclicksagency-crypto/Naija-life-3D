import { advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import { expect, test } from '@playwright/test';

/**
 * DIAGNOSTIC: what happens during the long frame when walking forward from spawn?
 * Logs, for every frame over 100 ms: shader programs compiled so far, GPU geometries and
 * textures, which near vehicle models are shown, and the player position. Dev build only.
 */
test('walk hitch probe', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'desktop only');
  test.setTimeout(400_000);
  await page.goto('/');
  await startCharacterCreation(page);
  await advanceCreator(page);
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await startIn(page, 'abuja-estate');
  const enterBtn = page.getByRole('button', { name: /Enter World/ });
  await expect(enterBtn).toBeEnabled({ timeout: 120_000 });
  await enterBtn.click();
  await expect(page.getByRole('button', { name: 'Pause menu' })).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(8000);
  await page.evaluate(() => {
    const w = window as any;
    const gl = w.__r3fGame.gl;
    const log: string[] = [];
    w.__hitch = log;
    let last = performance.now();
    const snap = () => {
      const p = w.__playerPos;
      const scene = w.__r3fGame.scene;
      const near: string[] = [];
      scene.traverse((o: any) => o.name?.startsWith('vehicle_near_') && near.push(o.name.slice(13)));
      return `programs ${gl.info.programs?.length} geo ${gl.info.memory.geometries} tex ${gl.info.memory.textures} near [${near.join(',')}] pos ${p.x.toFixed(1)},${p.z.toFixed(1)}`;
    };
    log.push(`start: ${snap()}`);
    const loop = (t: number) => {
      const dt = t - last;
      last = t;
      if (dt > 100) log.push(`${Math.round(dt)}ms frame: ${snap()}`);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    const res = performance.getEntriesByType('resource').length;
    w.__res0 = res;
  });
  await page.keyboard.down('w');
  await page.waitForTimeout(8000);
  await page.keyboard.up('w');
  await page.waitForTimeout(1000);
  const out = await page.evaluate(() => {
    const w = window as any;
    const res = performance.getEntriesByType('resource').slice(w.__res0).map((r: any) => `${Math.round(r.startTime)} ${r.name.split('/').pop()} ${Math.round(r.duration)}ms`);
    return { log: w.__hitch, loadedDuringWalk: res };
  });
  console.log('HITCH', JSON.stringify(out, null, 1));
});
