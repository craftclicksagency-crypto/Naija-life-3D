import { expect, test } from '@playwright/test';
import fs from 'node:fs';

/**
 * Inspection captures of the user-supplied "Niger Life building 001.glb" (dev copy) in the GLB
 * inspector (?geoGreybox&glbInspect): the file as authored from several angles, and every part on
 * a labelled grid. Also checks the loaded model's node, material and texture counts.
 * Output: test-results/visual/glb/<view>.png and test-results/perf/glb-info.json
 */
test('GLB inspection captures', async ({ page }) => {
  test.setTimeout(300_000);
  const dir = 'test-results/visual/glb';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?geoGreybox&glbInspect');
  await page.waitForFunction(() => (window as any).__glbInfo?.nodes?.length > 0, null, { timeout: 120_000 });
  const info = await page.evaluate(() => (window as any).__glbInfo);
  const mats = await page.evaluate(() => {
    const names = new Set<string>();
    for (const n of (window as any).__glbInfo.nodes) for (const m of n.materials) names.add(m);
    return [...names];
  });
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync('test-results/perf/glb-info.json', JSON.stringify({ ...info, materials: mats }, null, 1));
  console.log('GLB nodes', info.nodes.length, 'tris', info.tris, 'size', info.size.map((v: number) => v.toFixed(2)).join(' x '), 'materials', mats.length, mats.join(','));
  expect(info.nodes.length).toBe(31);
  expect(mats.length).toBe(6);
  for (const v of ['oblique', 'front', 'back', 'side', 'top', 'walls']) {
    await page.evaluate((x) => (window as any).__glbView(x), v);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${dir}/layout-${v}.png` });
  }
  // Close-ups of single modules (several share the origin, so each is shown on its own).
  const solo: [string, string[], [number, number, number], [number, number, number]][] = [
    ['ground-walls', ['ground_floor_wall_01', 'ground_floor_wall_02', 'ground_floor_wall_03'], [8.3, 2.2, 7.5], [8.3, 1.5, 0]],
    ['ground-walls-oblique', ['ground_floor_wall_01', 'ground_floor_wall_02', 'ground_floor_wall_03'], [15, 2.5, 4], [8.3, 1.5, 0]],
    ['middle-walls', ['middle_floor_wall_01', 'middle_floor_wall_02', 'middle_floor_wall_03'], [3, 2, 6], [3, 1.5, -2]],
    ['pillar-ground', ['ground_floor_pillar'], [2.2, 2.2, 3], [0, 1.5, 0]],
    ['pillar-ground-back', ['ground_floor_pillar'], [-2.2, 2.2, -3.5], [0, 1.5, -0.3]],
    ['pillar-ground-cv', ['ground_floor_pillar_CV_05m'], [4.8, 3.5, 3], [2.8, 1.5, 0]],
    ['pillar-ground-cv-back', ['ground_floor_pillar_CV_05m'], [0.8, 3.5, -3.5], [2.8, 1.5, 0]],
    ['pillar-ground-cc', ['ground_floor_pillar_CC_05m'], [2, 3.5, 3], [0, 1.5, 0]],
    ['pillar-ground-cc-back', ['ground_floor_pillar_CC_05m'], [-2, 3.5, -3], [0, 1.5, 0]],
    ['pillars-middle-top', ['middle_floor_pillar', 'middle_floor_pillar_CC', 'middle_floor_pillar_CV'], [0, 6, 0.6], [0, 3, 0]],
    ['pillars-middle', ['middle_floor_pillar', 'middle_floor_pillar_CC', 'middle_floor_pillar_CV'], [0.5, 2.8, 3], [0, 1.5, 0]],
    ['trim', ['trimm'], [1.5, 1.6, 3], [0, 0.5, 0]],
    ['trim-pillars', ['top_trim_pillar', 'top_trim_pillar_CV', 'top_trim_pillar_CC'], [1.2, 1.6, 1.2], [-0.1, 0.5, -0.8]],
    ['trim-top', ['trimm'], [0, 3, 0.4], [0, 0.5, 0]],
    ['roof-props', ['satelite', 'air_vent_a', 'air_vent_b', 'air_vent_roof_a', 'air_vent_roof_b', 'Roof_door', 'roof_window_glass', 'small_chimney_round', 'small_chimney_pointy', 'rotating_chimney'], [3, 5, 8], [1.5, 0.5, -1]],
  ];
  for (const [name, names, p, t] of solo) {
    await page.evaluate(([n, pp, tt]) => { (window as any).__glbSolo(n); (window as any).__glbCam(pp, tt); }, [names, p, t] as const);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${dir}/solo-${name}.png` });
  }
  await page.evaluate(() => (window as any).__glbSolo(null));
  await page.evaluate(() => (window as any).__glbMode('parts'));
  await page.waitForTimeout(1500);
  for (const v of ['overview', 'walls', 'props']) {
    await page.evaluate((x) => (window as any).__glbView(x), v);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${dir}/parts-${v}.png` });
  }
  expect(errors).toEqual([]);
});
