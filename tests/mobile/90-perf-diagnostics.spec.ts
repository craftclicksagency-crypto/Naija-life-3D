import { expect, test } from '@playwright/test';
import { enterWorld, hooks } from './helpers';

/**
 * DIAGNOSTIC (not an acceptance test): where does frame time go near the detailed cars?
 * Measures emulation FPS and renderer counters at spawn and beside the parked cars, then
 * repeats with the near models hidden and with the shadow pass paused, to attribute cost
 * before any quality change is considered. Emulation FPS on a desktop GPU is not phone FPS.
 * Runs on one Chromium project only.
 */
type Info = { calls: number; triangles: number; geometries: number; textures: number };

test('perf diagnostics near detailed cars', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-390x844', 'diagnostic runs on one project');
  testInfo.annotations.push({ type: 'setup', description: 'SETUP ONLY: player placed with setup.placePlayerAt; objects hidden / shadows paused with perf.* diagnostics' });
  await enterWorld(page);
  test.skip(!(await hooks<boolean>(page, 'vehiclesAvailable')), 'no car models to measure: the old vehicle models are withdrawn by product decision');
  const sample = async (label: string) => {
    await page.waitForTimeout(1500);
    const fps = await hooks<number>(page, 'fps', 4000);
    const info = await hooks<Info>(page, 'renderInfo');
    const row = `${label}: ${fps.toFixed(1)} fps · ${info.calls} draw calls · ${(info.triangles / 1000).toFixed(0)}k tris · ${info.geometries} geometries · ${info.textures} textures`;
    testInfo.annotations.push({ type: 'perf', description: row });
    console.log('PERF', row);
    return { fps, ...info };
  };

  await sample('spawn');
  const a = (await hooks<{ s: number; u: number }[]>(page, 'vehicleAccess', 'p11'))[0];
  await hooks(page, 'setup.placePlayerAt', a.s, a.u + 0.6);
  await expect.poll(() => hooks<{ objects: number }>(page, 'perf.countByPrefix', 'vehicle_near_').then((c) => c.objects), { timeout: 60_000 }).toBeGreaterThan(0);
  const near = await hooks<{ objects: number; meshes: number; triangles: number; materials: number }>(page, 'perf.countByPrefix', 'vehicle_near_');
  testInfo.annotations.push({ type: 'perf', description: `near models shown: ${near.objects} cars, ${near.meshes} meshes, ${(near.triangles / 1000).toFixed(0)}k tris, ${near.materials} materials` });
  console.log('PERF near', JSON.stringify(near));
  console.log('PERF pixelRatio', await hooks<number>(page, 'perf.pixelRatio'));

  await sample('beside cars (all on)');
  await hooks(page, 'perf.setVisibleByPrefix', 'vehicle_near_', false);
  await sample('beside cars, near models hidden');
  await hooks(page, 'perf.setVisibleByPrefix', 'vehicle_near_', true);
  await hooks(page, 'perf.setShadows', false);
  await sample('beside cars, shadow pass paused');
  await hooks(page, 'perf.setShadows', true);
  await sample('beside cars (all on, again)');
});
