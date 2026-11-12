import { expect, test } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';

/**
 * Memory of the Wuse II world and its east expansion tile (measurement only; dev build, which exposes the
 * renderer and the test hooks). Three states, each measured after a forced garbage collection:
 *   1. at the spawn (Wuse II only);
 *   2. beside the east tile's signalised junction (the tile streamed in);
 *   3. back at the spawn, after the tile unloaded.
 * Per state: JS heap (used), renderer counters (geometries, textures, programs, draw calls, triangles in
 * view), and the GPU geometry bytes and triangles of everything in the scene (in view or not), grouped by the
 * scene's top-level parts, so the cost of the tile and any leak after unloading can be seen.
 * Memory and counts do not depend on CPU load; the CPU load is recorded anyway.
 * PERF_LABEL names the output: test-results/perf/tile-memory-<label>.json.
 *   PERF_TARGET=dev PERF_LABEL=before npx playwright test -c playwright.perf.config.ts tests/perf/tile-memory.spec.ts --project=desktop
 */
type W = Record<string, any>;
const LABEL = process.env.PERF_LABEL ?? 'run';
const cpuLoad = () => { try { return Number(execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor).LoadPercentage"').toString().trim()); } catch { return -1; } };

/** Scene totals and a breakdown by named top-level part (in the page). */
function sceneReport() {
  const w = window as unknown as W;
  const gl = w.__r3fGame.gl, scene = w.__r3fGame.scene;
  const seen = new Set<string>();
  const parts = new Map<string, { meshes: number; geometries: number; bytes: number; triangles: number; instances: number }>();
  // the part a mesh belongs to: the outermost named ancestor below the scene (or "unnamed")
  const partOf = (o: W) => { let name = 'unnamed', n = o; while (n && n.parent && n.parent !== scene) { if (n.name) name = n.name; n = n.parent; } if (n && n.name) name = n.name; return name.replace(/[_-][0-9a-f]{6,}$/i, '').slice(0, 40); };
  let bytes = 0, tris = 0;
  scene.traverse((o: W) => {
    if (!o.isMesh && !o.isInstancedMesh && !o.isLine && !o.isPoints) return;
    const g = o.geometry;
    if (!g) return;
    const k = partOf(o);
    const p = parts.get(k) ?? { meshes: 0, geometries: 0, bytes: 0, triangles: 0, instances: 0 };
    p.meshes++;
    const count = o.isInstancedMesh ? o.count : 1;
    const t = ((g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3) * count;
    p.triangles += t; tris += t;
    p.instances += o.isInstancedMesh ? count : 0;
    if (!seen.has(g.uuid)) {
      seen.add(g.uuid);
      let b = g.index ? g.index.array.byteLength : 0;
      for (const a of Object.values(g.attributes) as W[]) b += a.array?.byteLength ?? 0;
      p.geometries++; p.bytes += b; bytes += b;
    }
    parts.set(k, p);
  });
  const top = [...parts.entries()].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 14).map(([name, p]) => ({ name, MB: +(p.bytes / 1048576).toFixed(1), geometries: p.geometries, meshes: p.meshes, ktris: Math.round(p.triangles / 1000), instances: p.instances }));
  const info = gl.info;
  const mem = (performance as unknown as W).memory;
  return {
    heapMB: mem ? +(mem.usedJSHeapSize / 1048576).toFixed(0) : null,
    renderer: { geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length ?? null, calls: info.render.calls, ktrianglesInView: Math.round(info.render.triangles / 1000) },
    scene: { geometryMB: +(bytes / 1048576).toFixed(1), uniqueGeometries: seen.size, ktriangles: Math.round(tris / 1000) },
    physics: { gridColliders: w.__physics.gridCount },
    tiles: w.__tiles?.loaded?.() ?? null,
    top,
  };
}

test('memory: Wuse II alone, with the east tile, and after it unloads', async ({ page }) => {
  test.setTimeout(2_400_000);
  fs.mkdirSync('test-results/perf', { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const gc = async () => { await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(500); await cdp.send('HeapProfiler.collectGarbage'); };
  /** District environment geometry (meshes carrying aProp): total, and the part inside the east tile. */
  const district = () => page.evaluate(() => {
    const seen = new Set<string>(); let all = 0, tile = 0;
    (window as W).__r3fGame.scene.traverse((o: W) => {
      const g = o.geometry;
      if (!o.isMesh || !g?.attributes?.aProp || seen.has(g.uuid)) return;
      seen.add(g.uuid);
      let b = 0; for (const a of Object.values(g.attributes) as W[]) b += a.array.byteLength;
      all += b;
      for (let n = o; n; n = n.parent) if (/^tile-wuse/.test(n.name)) { tile += b; break; }
    });
    return { MB: +(all / 1048576).toFixed(1), tileMB: +(tile / 1048576).toFixed(1) };
  });
  const measure = async (state: string, needTile = false) => {
    // the district environment is built in a worker (minutes under load): wait for it to be in the scene
    await page.waitForFunction((t) => { let base = false, tile = false; (window as W).__r3fGame.scene.traverse((o: W) => { if (o.name === 'district-far') { let inTile = false; for (let n = o; n; n = n.parent) if (/^tile-wuse/.test(n.name)) inTile = true; if (inTile) tile = true; else base = true; } }); return base && (!t || tile); }, needTile, { timeout: 600_000, polling: 2000 });
    // the world streams in for a while (district detail, building cells): wait until its geometry has stopped
    // changing for 8 s (at most 3 minutes), or an early measurement reads as growth later
    let last = -1, stableSince = Date.now();
    const t0 = Date.now();
    while (Date.now() - t0 < 180_000) {
      const now = await page.evaluate(() => { let b = 0; const seen = new Set<string>(); (window as W).__r3fGame.scene.traverse((o: W) => { const g = o.geometry; if (!o.isMesh || !g || seen.has(g.uuid)) return; seen.add(g.uuid); for (const a of Object.values(g.attributes) as W[]) b += a.array.byteLength; }); return b; });
      if (now !== last) { last = now; stableSince = Date.now(); } else if (Date.now() - stableSince > 8000) break;
      await page.waitForTimeout(1000);
    }
    await gc();
    const r = await page.evaluate(sceneReport);
    console.log(`MEM ${state}: heap ${r.heapMB} MB · scene geometry ${r.scene.geometryMB} MB in ${r.scene.uniqueGeometries} geometries · ${r.scene.ktriangles}k tris · renderer ${JSON.stringify(r.renderer)} · colliders ${r.physics.gridColliders}`);
    const d = await district();
    console.log(`MEM ${state}: district environment ${d.MB} MB (east tile ${d.tileMB} MB)`);
    return { state, cpu: cpuLoad(), district: d, ...r };
  };
  const place = (x: number, z: number) => page.evaluate(([px, pz]) => (window as W).__naijaTest.setup.placePlayerWorld(px, (window as W).__physics.getGroundHeight(px, pz), pz, 0), [x, z]);

  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await page.getByText('I confirm I am 18 or older').waitFor({ timeout: 180_000 });
  await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  await page.getByRole('button', { name: /Continue to Enter World/ }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await page.locator('[data-location="wuse-2"]').click();
  await expect(page.getByRole('button', { name: /Enter World/ })).toBeEnabled({ timeout: 240_000 });
  await page.getByRole('button', { name: /Enter World/ }).click();
  await page.waitForFunction(() => (window as W).__naijaTest?.ready() && (window as W).__naijaLocation?.get().phase === 'ready', null, { timeout: 120_000 });

  const out: W = { label: LABEL, at: new Date().toISOString(), states: [] };
  out.states.push(await measure('1 spawn, Wuse II only'));
  // to the east tile's signalised junction: the first placement is clamped while the tile streams in; place again
  await place(-1000, -1262);
  await page.waitForFunction(() => (window as W).__signals.junctions().length > 0, null, { timeout: 120_000 }).catch(() => undefined);
  await place(-1000, -1262);
  out.states.push(await measure('2 east tile loaded', true));
  // back to the spawn: the tile unloads (beyond its unload distance)
  await place(-1802.25, -1020.27);
  await page.waitForFunction(() => (window as W).__signals.junctions().length === 0, null, { timeout: 120_000 }).catch(() => undefined);
  out.states.push(await measure('3 back at spawn, tile unloaded'));

  const [a, b, c] = out.states;
  out.summary = {
    districtMB: out.states.map((s: W) => s.district.MB), districtTileMB: b.district.tileMB,
    tileCostHeapMB: b.heapMB - a.heapMB, tileCostGeometryMB: +(b.scene.geometryMB - a.scene.geometryMB).toFixed(1),
    leftAfterUnloadHeapMB: c.heapMB - a.heapMB, leftAfterUnloadGeometryMB: +(c.scene.geometryMB - a.scene.geometryMB).toFixed(1),
    leftAfterUnloadRendererGeometries: c.renderer.geometries - a.renderer.geometries, leftAfterUnloadTextures: c.renderer.textures - a.renderer.textures,
    cpu: out.states.map((s: W) => s.cpu),
  };
  console.log('MEM summary', JSON.stringify(out.summary));
  fs.writeFileSync(`test-results/perf/tile-memory-${LABEL}.json`, JSON.stringify(out, null, 1));
});
