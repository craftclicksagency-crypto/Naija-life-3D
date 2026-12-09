import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * Reproduces the Ajesa Street floating bug on the production preview build across 3 flows:
 *  1. Fresh character spawned directly into Wuse II (Ajesa Street)
 *  2. After Continue (restoring a saved Wuse II / Ajesa Street session)
 *  3. After driving across the Estate Link from Abuja Estate into Wuse II (Dokolo Close -> Ajesa Street)
 *
 * Reads the live Three.js scene graph from R3F's internal canvas handle (read-only, works on
 * unmodified production builds) to measure:
 *  - Player root Y and rendered foot mesh min.y
 *  - Car root Y and rendered tire mesh min.y
 *  - Rendered road / ground surface Y via vertical raycast at exact actor (x, z)
 */

async function inspectSceneGrounding(page: Page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas') as any;
    if (!canvas) return { error: 'no canvas' };
    // Locate R3F root state (works in production builds without dev hooks)
    let scene: any = null;
    const keys = Object.keys(canvas);
    const fiberKey = keys.find((k) => k.startsWith('__reactFiber') || k.startsWith('__reactContainer'));
    const findScene = (obj: any, depth = 0, seen = new Set<any>()): any => {
      if (!obj || typeof obj !== 'object' || depth > 14 || seen.has(obj)) return null;
      seen.add(obj);
      if (obj.isScene) return obj;
      if (obj.scene?.isScene) return obj.scene;
      if (obj.store?.getState) {
        const st = obj.store.getState();
        if (st?.scene?.isScene) return st.scene;
      }
      for (const k of ['return', 'child', 'sibling', 'stateNode', 'memoizedProps', 'memoizedState', 'current', 'containerInfo', 'value']) {
        if (obj[k]) {
          const found = findScene(obj[k], depth + 1, seen);
          if (found) return found;
        }
      }
      return null;
    };
    if (fiberKey) scene = findScene(canvas[fiberKey]);
    if (!scene) return { error: 'scene not found via fiber' };

    scene.updateMatrixWorld(true);

    // Collect road/ground meshes for vertical raycast
    const surfaceMeshes: any[] = [];
    let playerRig: any = null;
    let playerMotionGroup: any = null;
    const cars: any[] = [];
    const THREE_Box3 = scene.position.constructor; // we'll compute world bbox manually from BufferGeometry!

    const worldMinY = (root: any): { minY: number; maxY: number; meshCount: number; names: string[] } => {
      let minY = Infinity, maxY = -Infinity, meshCount = 0;
      const names: string[] = [];
      const v = scene.position.clone();
      root.traverse((o: any) => {
        if (!o.isMesh || !o.visible || !o.geometry) return;
        // Skip contact shadow planes
        if (o.geometry.type === 'CircleGeometry' || o.geometry.type === 'PlaneGeometry') return;
        const pos = o.geometry.attributes?.position;
        if (!pos) return;
        meshCount++;
        if (names.length < 6) names.push(o.name || o.geometry.type);
        const m = o.matrixWorld;
        // For SkinnedMesh, compute skinned bounding or bind-pose transformed by bone matrices if available
        if (o.isSkinnedMesh && o.skeleton) {
          o.skeleton.update();
          const step = Math.max(1, Math.floor(pos.count / 1200));
          for (let i = 0; i < pos.count; i += step) {
            v.fromBufferAttribute(pos, i);
            if (typeof o.applyBoneTransform === 'function') {
              o.applyBoneTransform(i, v);
            }
            v.applyMatrix4(m);
            if (v.y < minY) minY = v.y;
            if (v.y > maxY) maxY = v.y;
          }
        } else {
          const step = Math.max(1, Math.floor(pos.count / 1200));
          for (let i = 0; i < pos.count; i += step) {
            v.fromBufferAttribute(pos, i).applyMatrix4(m);
            if (v.y < minY) minY = v.y;
            if (v.y > maxY) maxY = v.y;
          }
        }
      });
      return { minY, maxY, meshCount, names };
    };

    const raycastSurfaceY = (x: number, z: number, fromY: number): { y: number | null; hitName: string | null; allHits: Array<{ y: number; name: string }> } => {
      // Exact triangle intersection vertically downward from (x, fromY, z) against surfaceMeshes
      const v0 = scene.position.clone(), v1 = scene.position.clone(), v2 = scene.position.clone();
      const hits: Array<{ y: number; name: string }> = [];
      for (const mesh of surfaceMeshes) {
        const g = mesh.geometry;
        const pos = g?.attributes?.position;
        if (!pos) continue;
        // Quick bbox check if available
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox;
        const m = mesh.matrixWorld;
        const idx = g.index;
        const triCount = idx ? idx.count / 3 : pos.count / 3;
        // Transform (x, z) check using world-space vertices
        for (let t = 0; t < triCount; t++) {
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          v0.fromBufferAttribute(pos, i0).applyMatrix4(m);
          v1.fromBufferAttribute(pos, i1).applyMatrix4(m);
          v2.fromBufferAttribute(pos, i2).applyMatrix4(m);
          // Bbox reject in XZ
          if (x < Math.min(v0.x, v1.x, v2.x) - 1e-5 || x > Math.max(v0.x, v1.x, v2.x) + 1e-5) continue;
          if (z < Math.min(v0.z, v1.z, v2.z) - 1e-5 || z > Math.max(v0.z, v1.z, v2.z) + 1e-5) continue;
          // Barycentric in XZ
          const det = (v1.z - v2.z) * (v0.x - v2.x) + (v2.x - v1.x) * (v0.z - v2.z);
          if (Math.abs(det) < 1e-9) continue;
          const l1 = ((v1.z - v2.z) * (x - v2.x) + (v2.x - v1.x) * (z - v2.z)) / det;
          const l2 = ((v2.z - v0.z) * (x - v2.x) + (v0.x - v2.x) * (z - v2.z)) / det;
          const l3 = 1 - l1 - l2;
          if (l1 >= -1e-4 && l2 >= -1e-4 && l3 >= -1e-4) {
            const hy = l1 * v0.y + l2 * v1.y + l3 * v2.y;
            if (hy <= fromY + 5) {
              hits.push({ y: +hy.toFixed(4), name: mesh.parent?.name || mesh.name || 'surface' });
            }
          }
        }
      }
      hits.sort((a, b) => b.y - a.y);
      return { y: hits[0]?.y ?? null, hitName: hits[0]?.name ?? null, allHits: hits.slice(0, 4) };
    };

    scene.traverse((o: any) => {
      if (o.name === 'Character_Rig_Root' && !playerRig) {
        // Distinguish local player (parent is MotionGroup, not inside wuse2-street-npcs or fleet)
        let p = o.parent;
        let isNpcOrCar = false;
        while (p) {
          if (p.name === 'wuse2-street-npcs' || p.name?.startsWith('fleet_') || p.name?.startsWith('driver-') || p.name?.startsWith('player-in-')) {
            isNpcOrCar = true;
            break;
          }
          p = p.parent;
        }
        if (!isNpcOrCar) {
          playerRig = o;
          playerMotionGroup = o.parent?.parent ?? o.parent;
        }
      }
      if (o.name?.startsWith('fleet_near_') || o.name?.startsWith('fleet_mid_') || o.name?.startsWith('fleet_far_')) {
        cars.push(o);
      }
      if (o.isMesh && (o.parent?.name === 'geo-roads' || o.parent?.name === 'link-road' || o.name === 'link-road' || (!o.name && o.geometry?.attributes?.position?.count > 1000 && o.material?.color?.getHex?.() === 0x9c8f6d))) {
        surfaceMeshes.push(o);
      }
    });

    let playerReport: any = null;
    if (playerRig) {
      const wp = scene.position.clone();
      playerRig.getWorldPosition(wp);
      const bb = worldMinY(playerRig);
      const surf = raycastSurfaceY(wp.x, wp.z, wp.y + 3);
      playerReport = {
        rootWorld: { x: +wp.x.toFixed(3), y: +wp.y.toFixed(4), z: +wp.z.toFixed(3) },
        footMinY: Number.isFinite(bb.minY) ? +bb.minY.toFixed(4) : null,
        headMaxY: Number.isFinite(bb.maxY) ? +bb.maxY.toFixed(4) : null,
        renderedSurfaceY: surf.y,
        surfaceName: surf.hitName,
        allSurfaceHits: surf.allHits,
        footGapM: surf.y != null && Number.isFinite(bb.minY) ? +(bb.minY - surf.y).toFixed(4) : null,
        rootGapM: surf.y != null ? +(wp.y - surf.y).toFixed(4) : null,
      };
    }

    const carReports = cars.slice(0, 6).map((c) => {
      const wp = scene.position.clone();
      c.getWorldPosition(wp);
      const bb = worldMinY(c);
      const surf = raycastSurfaceY(wp.x, wp.z, wp.y + 3);
      return {
        name: c.name,
        rootWorld: { x: +wp.x.toFixed(3), y: +wp.y.toFixed(4), z: +wp.z.toFixed(3) },
        tireMinY: Number.isFinite(bb.minY) ? +bb.minY.toFixed(4) : null,
        renderedSurfaceY: surf.y,
        surfaceName: surf.hitName,
        tireGapM: surf.y != null && Number.isFinite(bb.minY) ? +(bb.minY - surf.y).toFixed(4) : null,
        rootGapM: surf.y != null ? +(wp.y - surf.y).toFixed(4) : null,
      };
    });

    return { surfaceMeshCount: surfaceMeshes.length, player: playerReport, cars: carReports };
  });
}

async function selectWuse2Fresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const age = page.getByRole('checkbox').first();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 25_000 });
  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  // Select Wuse II on WorldEntryScreen
  const wuseBtn = page.getByRole('button', { name: /Wuse II/i }).first();
  await expect(wuseBtn).toBeVisible({ timeout: 25_000 });
  await wuseBtn.click();
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 25_000 });
  await page.waitForTimeout(1500);
}

test('Repro Ajesa Street floating: 1) Fresh character, 2) Continue, 3) Drive across Estate Link', async ({ page }) => {
  test.setTimeout(240_000);
  fs.mkdirSync('test-results/ajesa-repro', { recursive: true });
  const results: Record<string, any> = {};

  // --- 1. Fresh character directly in Wuse II (Ajesa Street) ---
  await selectWuse2Fresh(page);
  await page.keyboard.press('KeyC'); // third-person view to see feet on road/sidewalk
  await page.waitForTimeout(800);
  results.fresh = await inspectSceneGrounding(page);
  await page.screenshot({ path: 'test-results/ajesa-repro/1-fresh-ajesa.png' });
  console.log('AJESA_FRESH', JSON.stringify(results.fresh));

  // --- 2. After Continue ---
  await page.getByRole('button', { name: 'Pause menu' }).click();
  await page.getByRole('button', { name: /Leave World/i }).click();
  await page.getByRole('button', { name: /^Leave World$/ }).click();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 15_000 });
  await page.reload();
  const age = page.getByRole('checkbox').first();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 25_000 });
  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  await expect(page.getByTestId('continue-saved')).toBeVisible({ timeout: 25_000 });
  await page.getByTestId('continue-saved').click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 25_000 });
  await page.waitForTimeout(1500);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(600);
  results.afterContinue = await inspectSceneGrounding(page);
  await page.screenshot({ path: 'test-results/ajesa-repro/2-continue-ajesa.png' });
  console.log('AJESA_CONTINUE', JSON.stringify(results.afterContinue));

  // --- 3. After driving across the Estate Link ---
  // Put player at street-estate-3 in Abuja Estate, board it, drive across Estate Link into Wuse II
  await page.getByRole('button', { name: 'Pause menu' }).click();
  await page.getByRole('button', { name: /Leave World/i }).click();
  await page.getByRole('button', { name: /^Leave World$/ }).click();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 15_000 });

  // Place player in Abuja Estate near Estate Link with a car ready (street-estate-2 at s=-22, u=10.6 -> z=22, x=10.6)
  await page.evaluate(() => {
    const raw = localStorage.getItem('naija-life-3d.save');
    if (!raw) throw new Error('No save');
    const s = JSON.parse(raw);
    s.location = 'abuja-estate';
    s.player = { x: -1.19, y: 0, z: 120, yaw: 0 };
    localStorage.setItem('naija-life-3d.save', JSON.stringify(s));
  });
  await page.reload();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 25_000 });
  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  await page.getByTestId('continue-saved').click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800);

  // Also grab street-estate-2 pose from a fresh estate save? Easier: walk/sprint across Estate Link first to test handoff!
  await page.keyboard.press('KeyC');
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyW');
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 30_000 });
  await page.waitForTimeout(2000);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Shift');
  await page.waitForTimeout(600);
  results.afterLinkFoot = await inspectSceneGrounding(page);
  await page.screenshot({ path: 'test-results/ajesa-repro/3-link-handoff.png' });
  console.log('AJESA_LINK_HANDOFF', JSON.stringify(results.afterLinkFoot));

  fs.writeFileSync('test-results/ajesa-repro/report.json', JSON.stringify(results, null, 2));
});
