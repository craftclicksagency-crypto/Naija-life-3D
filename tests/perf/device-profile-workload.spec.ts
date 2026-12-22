import { advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import { expect, test } from '@playwright/test';
import fs from 'node:fs';

/**
 * Workload of the original and the low-end graphics, side by side (dev build). Counts what the game asks the GPU to do:
 * draw calls, triangles, texture memory and shader links. It is NOT a performance measurement: it runs on this PC and says
 * nothing about frame rate on a phone. Phone numbers come only from the device recorder (src/perf/DeviceRecorder.tsx).
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/device-profile-workload.spec.ts --project=mobile-landscape
 */
type W = Record<string, any>;
const OUT = 'test-results/perf/device-profile';

function countGl() {
  const w = window as unknown as W;
  const c = (w.__work = { draws: 0, tris: 0, links: 0, last: { draws: 0, tris: 0 }, tex: new Map<WebGLTexture, number>() });
  const P = WebGL2RenderingContext.prototype as W;
  const wrap = (name: string, before: (...a: any[]) => void) => { const f = P[name]; P[name] = function (...a: any[]) { before(...a); return f.apply(this, a); }; };
  const tri = (mode: number, n: number, times = 1) => { c.draws++; if (mode === 4) c.tris += (n / 3) * times; else if (mode === 5) c.tris += (n - 2) * times; };
  wrap('drawElements', (m, n) => tri(m, n)); wrap('drawArrays', (m, _f, n) => tri(m, n));
  wrap('drawElementsInstanced', (m, n, _t, _o, k) => tri(m, n, k)); wrap('drawArraysInstanced', (m, _f, n, k) => tri(m, n, k));
  wrap('linkProgram', () => { c.links++; });
  // texture memory: the storage each live texture asked for (drivers may use more)
  const bound: Record<number, WebGLTexture | null> = {};
  const size = (f: number) => (f === 0x8229 ? 1 : f === 0x822b ? 2 : f === 0x881a ? 8 : f === 0x8814 ? 16 : 4);
  const add = (target: number, bytes: number) => { const t = bound[target >= 0x8515 && target <= 0x851a ? 0x8513 : target]; if (t) c.tex.set(t, (c.tex.get(t) ?? 0) + bytes); };
  wrap('bindTexture', (target, t) => { bound[target] = t; });
  wrap('deleteTexture', (t) => { c.tex.delete(t); });
  wrap('texStorage2D', (target, levels, f, x, y) => add(target, x * y * size(f) * (levels > 1 ? 4 / 3 : 1) * (target === 0x8513 ? 6 : 1)));
  wrap('texStorage3D', (target, levels, f, x, y, z) => add(target, x * y * z * size(f) * (levels > 1 ? 4 / 3 : 1)));
  const frame = () => { if (c.draws) c.last = { draws: c.draws, tris: Math.round(c.tris) }; c.draws = 0; c.tris = 0; requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}

for (const place of ['abuja-estate', 'wuse-2']) for (const profile of ['full', 'low']) {
  test(`${place} · ${profile}`, async ({ page }) => {
    test.setTimeout(900_000);
    fs.mkdirSync(OUT, { recursive: true });
    const errors: string[] = [], failed: string[] = [], light: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && /shader|program|WebGL|THREE/i.test(m.text())) errors.push(m.text().slice(0, 600)); });
    page.on('response', (r) => { const u = new URL(r.url()).pathname; if (u.includes('/models/low/')) light.push(u); if (r.status() >= 400 && /\/models\//.test(u)) failed.push(u); });
    await page.addInitScript(countGl);
    await page.goto('/');
    await page.evaluate((p) => { localStorage.clear(); localStorage.setItem('naija-life-3d.device-profile', p); localStorage.setItem('naija-life-3d.cameraMode', 'third'); }, profile);
    await page.goto('/');
    await startCharacterCreation(page);
    await advanceCreator(page);
    const go = page.getByRole('button', { name: /Continue to Enter World/ });
    await go.scrollIntoViewIfNeeded(); await go.click();
    await startIn(page, place as 'abuja-estate' | 'wuse-2');
    await page.getByRole('button', { name: /Enter World/ }).click({ timeout: 240_000 });
    await page.waitForFunction(() => (window as W).__naijaTest?.ready() && (window as W).__naijaLocation?.get().phase === 'ready', null, { timeout: 240_000 });
    // settled: no new shader or texture for 5 s
    await page.waitForFunction(() => { const w = window as W, k = `${w.__work.links}/${w.__work.tex.size}`; if (w.__seen !== k) { w.__seen = k; w.__since = performance.now(); } return performance.now() - w.__since > 5000; }, null, { timeout: 240_000, polling: 500 });
    const read = () => page.evaluate(() => { const w = window as W; return { ...w.__work.last, links: w.__work.links, textureMB: Math.round([...w.__work.tex.values()].reduce((a: number, b: number) => a + b, 0) / 1048576), textures: w.__work.tex.size, lowClass: document.documentElement.classList.contains('low-end'), canvas: [w.__r3fGame.gl.domElement.width, w.__r3fGame.gl.domElement.height] }; });
    const standing = await read();
    await page.screenshot({ path: `${OUT}/${place}-${profile}.png` });
    // hiding the player (first person, as when boarding a car) must not rebuild shaders on the low-end profile
    await page.getByTestId('camera-toggle').tap();
    await page.waitForTimeout(4000);
    const mode = await page.evaluate(() => (window as W).__naijaTest.camera().mode);
    const firstPerson = await read();
    const row = { place, profile, standing, cameraAfterKey: mode, linksOnFirstPerson: firstPerson.links - standing.links, lightModels: new Set(light).size, failed, errors };
    console.log('WORK', JSON.stringify(row));
    fs.writeFileSync(`${OUT}/${place}-${profile}.json`, JSON.stringify(row, null, 1));
    expect(standing.links, 'shaders were counted').toBeGreaterThan(0); expect(mode).toBe('first');
    expect(errors).toEqual([]); expect(failed).toEqual([]);
    expect(standing.lowClass).toBe(profile === 'low');
    if (profile === 'low') expect(light.length).toBeGreaterThan(0); else expect(light).toEqual([]);
  });
}
