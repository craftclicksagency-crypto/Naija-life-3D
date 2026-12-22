/**
 * Facade kit 1 (Meshy, owner's account, 22 Dec 2026) → game assets for the WLD-20 buildings.
 *
 * The Meshy pieces are heavy (about 700 000 triangles and three 4K maps for a flat wall). The game uses them two ways:
 *  - FACE pieces (walls, windows, doors, shop fronts, fences, parapets, roofs): their front is rendered head-on, lit
 *    evenly, into one texture atlas (public/models/kit/facade-atlas.webp + facade-atlas.json). Buildings drawn from OSM
 *    footprints are dressed with these faces, one 3 m bay per tile, so a whole street costs one texture.
 *  - PROP pieces (water tank, AC units, dish, gates, gatehouse, generator house, stair, balconies, canopy, signboard):
 *    simplified to a phone budget with meshoptimizer (attribute-aware, as build-low-models.mjs), textures to 1024 px
 *    WebP, into public/models/kit/<id>.glb.
 * Sources in assets/source/meshy/facade-kit-1 are only read.
 *
 * Usage: node tools/asset-pipeline/build-facade-kit.mjs [faces|props]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = path.join(ROOT, 'assets/source/meshy/facade-kit-1');
const OUT = path.join(ROOT, 'apps/client/public/models/kit');
fs.mkdirSync(OUT, { recursive: true });
const what = process.argv[2];

/** Face pieces, in atlas order (4 × 4 slots of 512 px). */
export const FACES = ['wall-plaster', 'wall-block-painted', 'wall-tile-clad', 'wall-window-barred', 'wall-window-louvre', 'wall-window-sliding', 'wall-door-steel', 'wall-shopfront', 'bay-glass', 'bay-awning', 'fence-block', 'fence-razor', 'parapet-deco', 'roof-hip-aluminium', 'roof-gable-red', 'roof-flat-parapet'];
/** Prop pieces and their triangle budgets. */
const PROPS = { 'water-tank': 3000, 'ac-units': 1500, 'satellite-dish': 800, 'gate-sliding': 2500, 'gate-pedestrian': 1200, gatehouse: 3000, 'generator-house': 3000, 'stair-external': 2500, 'balcony-concrete': 2500, 'balcony-steel': 2500, 'canopy-entrance': 2500, 'signboard-blank': 600, 'corner-plaster': 400, 'corner-tile': 400 };
const have = (id) => fs.existsSync(path.join(SRC, `${id}.glb`));

// ------------------------------------------------------------------------------------------------ props
if (!what || what === 'props') {
  await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  for (const [id, budget] of Object.entries(PROPS)) {
    if (!have(id)) { console.log(`prop ${id}: no source yet`); continue; }
    const doc = await io.read(path.join(SRC, `${id}.glb`));
    const tris = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((a, p) => a + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    const before = tris();
    await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, budget / before), error: 0.02, lockBorder: false }), dedup(), prune(),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }));
    const file = path.join(OUT, `${id}.glb`);
    await io.write(file, doc);
    console.log(`prop ${id}: ${Math.round(before)} → ${Math.round(tris())} triangles, ${(fs.statSync(file).size / 1e6).toFixed(2)} MB`);
  }
}

// ------------------------------------------------------------------------------------------------ faces (rendered in a browser)
if (!what || what === 'faces') {
  const ids = FACES.filter(have);
  if (ids.length) {
    const { createServer } = await import('vite');
    const { chromium } = await import('@playwright/test');
    const page0 = path.join(ROOT, 'tools/asset-pipeline/kitbake');
    const server = await createServer({ root: page0, configFile: false, logLevel: 'error', server: { port: 5193, strictPort: true, fs: { allow: [ROOT] } } });
    await server.listen();
    const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'] });
    const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
    page.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text()); });
    await page.goto('http://localhost:5193/');
    await page.waitForFunction(() => window.bakeReady === true, null, { timeout: 60_000 });
    const tiles = [];
    for (const id of ids) {
      const url = `/@fs/${path.join(SRC, `${id}.glb`).replaceAll('\\', '/')}`;
      const res = await page.evaluate(([u, f]) => window.bake(u, f), [url, id.startsWith('roof-hip') || id.startsWith('roof-gable') ? 'y' : 'z']);
      const png = Buffer.from(res.png.split(',')[1], 'base64');
      fs.writeFileSync(path.join(SRC, `${id}.face.png`), png);
      tiles.push({ id, png, size: res.size });
      console.log(`face ${id}: front ${res.size.map((v) => v.toFixed(2)).join(' × ')} (model units), looking ${res.axis}`);
    }
    await browser.close();
    await server.close();
    // the atlas: 4 × 4 slots of 512 px
    const S = 512, N = 4;
    const composite = await Promise.all(tiles.map(async (t, i) => ({ input: await sharp(t.png).resize(S, S, { fit: 'fill' }).toBuffer(), left: (i % N) * S, top: Math.floor(i / N) * S })));
    await sharp({ create: { width: S * N, height: S * N, channels: 3, background: '#8a8378' } }).composite(composite).webp({ quality: 85 }).toFile(path.join(OUT, 'facade-atlas.webp'));
    fs.writeFileSync(path.join(OUT, 'facade-atlas.json'), JSON.stringify({ note: 'Facade kit 1 faces (Meshy, owner account, 22 Dec 2026), rendered head-on by tools/asset-pipeline/build-facade-kit.mjs. Slot i is column i % 4, row floor(i / 4), from the top left.', grid: N, slots: tiles.map((t, i) => ({ id: t.id, slot: i })) }, null, 1));
    console.log(`atlas: ${tiles.length} faces → ${path.relative(ROOT, path.join(OUT, 'facade-atlas.webp'))} (${(fs.statSync(path.join(OUT, 'facade-atlas.webp')).size / 1e3).toFixed(0)} KB)`);
  }
}
