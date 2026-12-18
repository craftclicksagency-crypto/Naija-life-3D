import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { enterWorld } from '../../tests/mobile/helpers';

/**
 * Level switching of vehicles in the real game, recorded after every rendered frame (scene.onAfterRender, so world
 * matrices are those just drawn). Per car and frame: the level shown (userData.lod; none on the two-level path), the
 * selector's own inputs (userData.lodDebug: distance, projected pixels, wanted level, car position; development builds
 * only), the visible meshes and where they are, and — when nothing is visible — which objects are hidden and whether
 * an ancestor is (React Suspense hides with visible = false). Analyse with lodframes.cjs.
 * QUERY adds URL parameters (e.g. ?fleetLods=off). Output: EVIDENCE/<OUTDIR>/<project>/frames.json and screenshots.
 */
const EVIDENCE = process.env.EVIDENCE ?? path.join(__dirname, '../../.local/evidence/f082b2');
const SECONDS = Number(process.env.SECONDS ?? 45);
test('levels in the game, every frame', async ({ page }, info) => {
  test.setTimeout(600_000);
  const dir = path.join(EVIDENCE, process.env.OUTDIR ?? 'game', info.project.name);
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  // a loaded machine can take well over the helper's 20 s to reach the title screen: wait for it here first
  await page.goto('/' + (process.env.QUERY ?? ''));
  // the guest build asks the player's age once (GameLauncher); answer as an adult
  const gate = page.getByRole('heading', { name: 'How old are you?' }), play = page.getByRole('button', { name: /^(Play|New game)$/ });
  await gate.or(play).first().waitFor({ timeout: 180_000 });
  if (await gate.isVisible()) { await page.getByLabel('Age').fill('25'); await page.getByRole('button', { name: 'Continue', exact: true }).click(); }
  await play.waitFor({ timeout: 180_000 });
  await enterWorld(page, { reload: false });
  await page.waitForFunction(() => !!(window as any).__r3fGame, null, { timeout: 120_000 });
  await page.waitForTimeout(6000);
  await page.evaluate(() => {
    const st = (window as any).__r3fGame;
    const rec: unknown[] = ((window as any).__lodRec = []);
    const prev = st.scene.onAfterRender;
    const c = st.camera.position;
    st.scene.onAfterRender = (...a: unknown[]) => {
      prev?.(...a);
      const cars: unknown[] = [];
      st.scene.traverse((o: any) => {
        if (typeof o.name !== 'string' || !o.name.startsWith('fleet-car-')) return;
        const dbg = o.userData.lodDebug;
        let meshes = 0, maxOff = 0, minCam = Infinity;
        o.traverseVisible((m: any) => {
          if (!m.isMesh) return;
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          const p = m.geometry.boundingSphere.center.clone().applyMatrix4(m.matrixWorld);
          meshes++;
          if (dbg) maxOff = Math.max(maxOff, Math.hypot(p.x - dbg.x, p.z - dbg.z));
          minCam = Math.min(minCam, p.distanceTo(c));
        });
        const hidden: string[] = [];
        if (!meshes) o.traverse((h: any) => { if (!h.visible && hidden.length < 4) hidden.push(`hidden ${h.type}:${h.name || '-'}`); });
        // with nothing visible: every mesh in the car (visible or not) and the names under the car's group
        let all = 0; const kids: string[] = [];
        if (!meshes) { o.traverse((m: any) => { if (m.isMesh) all++; }); o.traverse((k: any) => { if (k !== o && kids.length < 6 && k.name) kids.push(k.name); }); hidden.push(`meshes:${all}`, ...kids); }
        let up = o.parent, anc = 0;
        while (up) { if (!up.visible) anc++; up = up.parent; }
        cars.push([o.name.slice(10), o.userData.lod ?? null, dbg ? +dbg.d.toFixed(1) : null, dbg ? +dbg.px.toFixed(1) : null, dbg ? dbg.want : null, meshes, +maxOff.toFixed(2), +minCam.toFixed(1), hidden.join(' '), anc, o.userData.type ?? null]);
      });
      rec.push([Math.round(performance.now()), st.size.height, cars]);
    };
  });
  for (let i = 0; i < SECONDS; i++) {
    if (i % 15 === 0) await page.screenshot({ path: path.join(dir, `game-${i}s.png`) });
    await page.waitForTimeout(1000);
  }
  const rec = await page.evaluate(() => (window as any).__lodRec);
  fs.writeFileSync(path.join(dir, 'frames.json'), JSON.stringify({ errors, query: process.env.QUERY ?? '', columns: ['ms', 'viewHeight', 'cars: key, shown, d, px, want, visibleMeshes, maxOffMetres, nearestMeshToCamera, hiddenObjects, hiddenAncestors, type'], frames: rec }));
  console.log(info.project.name, 'frames', rec.length, 'errors', errors.length);
});
