// Run from the repository root: node tools/asset-pipeline/build-estate.mjs [id …]
//
// The owner's uploaded buildings and street props (assets/models/, single-mesh Meshy exports, not shipped) →
// game files in apps/client/public/models/.
//
// Owner decision, 16 Dec 2026: the buildings go in "as I gave you": their own proportions (one uniform scale,
// applied in the game, never stretched to a plot), no doorway or gate cut into them, and their quality kept.
// So each building is written twice:
//   buildings/hq/<id>.glb  close-up copy: up to HQ_TRIANGLES triangles, base colour at up to 2048 px
//   buildings/<id>.glb     light copy for distance and for phones on Low graphics: FAR_TRIANGLES, 1024 px
// Both keep the model's own axes and units (front = +Z), recentred so x and z are centred and the base sits at
// y = 0. Meshes are meshopt-compressed (decoded by useGLTF). The originals are only read.
import fs from 'node:fs';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier as opt } from 'meshoptimizer';
import sharp from 'sharp';

const HQ_TRIANGLES = 250_000;
const FAR_TRIANGLES = 24_000;

const SOURCES = {
  buildings: {
    Buildings: 'offices', Clinic: 'clinic', Corner: 'market', General: 'hospital', Autumn: 'hearth',
    model_generate: 'villa', Modern_Farmhouse: 'farmhouse', Modern_Haven: 'haven', red_house: 'red-house',
    Tama: 'apartments', 'Store Building': 'store', Supermarket: 'supermarket',
  },
  props: { Bench: 'bench', Convenience: 'counter', Dust: 'bin', Green_Wheelie: 'wheelie' },
  vehicles: { Golf: 'golf-cart' },
  // 16 Dec 2026: the owner's model of the real Abuja City Gate (Meshy AI Pro). Owner decision: it appears only in the
  // arrival opening (roadmap Phase 02), never placed in the playable world, because the real gate stands on the airport road.
  landmarks: { 'Abuja Gate': 'abuja-city-gate' },
  // 18 Dec 2026: the owner's restaurant upload (Meshy AI Pro) is a furnished open kitchen (wood-clad kitchen unit,
  // range hood, sink, fridge, island with four bar stools), not a building exterior. It stands inside Iya Bisi's
  // Kitchen as the restaurant's own kitchen (world/buildings/restaurant.ts KITCHEN).
  interiors: { Restaurant: 'restaurant-kitchen' },
};
/** Per folder: [subfolder, triangles, texture px] for each copy written. */
const COPIES = {
  buildings: [['hq/', HQ_TRIANGLES, 2048], ['', FAR_TRIANGLES, 1024]],
  // The shop counter with its goods is seen up close inside the shops: keep it whole.
  props: [['', 5000, 512]],
  vehicles: [['', 24000, 1024]],
  // Seen from a passing car in the opening: the light copy keeps more triangles than a building's so the thin cables
  // and the map of Nigeria keep their shape.
  landmarks: [['hq/', HQ_TRIANGLES, 2048], ['', 40_000, 1024]],
  // Always seen from a few metres inside the room: the light copy (phones on Low) keeps more triangles than a
  // building's so the stools, the hood and the produce on the island keep their shape.
  interiors: [['hq/', HQ_TRIANGLES, 2048], ['', 60_000, 1024]],
};
const PROP_OVERRIDES = { counter: [['', 20000, 2048]] };

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
await opt.ready;
await MeshoptEncoder.ready;
const only = process.argv.slice(2);
const report = [];

for (const [folder, files] of Object.entries(SOURCES)) {
  const dir = 'assets/models/' + folder;
  for (const [match, id] of Object.entries(files)) {
    if (only.length && !only.includes(id)) continue;
    const input = fs.readdirSync(dir).find((f) => f.includes(match));
    const root = (await io.read(dir + '/' + input)).getRoot();
    if (root.listMeshes().length !== 1 || root.listSkins().length) throw Error('expected one static mesh: ' + input);
    const p = root.listMeshes()[0].listPrimitives()[0];
    const pos = p.getAttribute('POSITION').getArray();
    const uv = p.getAttribute('TEXCOORD_0').getArray();
    const indices = new Uint32Array(p.getIndices().getArray());
    // Bounds of the source, for recentring (x, z centred; base at y = 0).
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) for (let j = 0; j < 3; j++) { min[j] = Math.min(min[j], pos[i + j]); max[j] = Math.max(max[j], pos[i + j]); }
    const shift = [-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2];
    const sourceImage = p.getMaterial().getBaseColorTexture().getImage();
    const sourceSize = (await sharp(sourceImage).metadata()).width;

    for (const [sub, triangles, px] of PROP_OVERRIDES[id] ?? COPIES[folder]) {
      const target = Math.min(triangles, indices.length / 3);
      let idx = indices;
      if (target < indices.length / 3) {
        // Error bound: tighter for the close-up copy so the silhouette and texture seams hold.
        const error = triangles >= 100_000 ? 0.004 : 0.1;
        [idx] = opt.simplifyWithAttributes(indices, pos, 3, uv, 2, [0.07, 0.07], null, target * 3, error, triangles >= 100_000 ? [] : ['Prune']);
      }
      const [remap, count] = opt.compactMesh(idx);
      const doc = new Document();
      const buffer = doc.createBuffer();
      const acc = (array, type) => doc.createAccessor().setBuffer(buffer).setArray(array).setType(type);
      const prim = doc.createPrimitive();
      prim.setIndices(acc(count < 65536 ? new Uint16Array(idx) : new Uint32Array(idx), 'SCALAR'));
      for (const attr of ['POSITION', 'TEXCOORD_0', 'NORMAL']) {
        const a = p.getAttribute(attr);
        if (!a) continue;
        const array = a.getArray(), n = a.getElementSize();
        const result = new Float32Array(count * n);
        for (let i = 0; i < remap.length; i++) {
          if (remap[i] >= count) continue;
          for (let j = 0; j < n; j++) result[remap[i] * n + j] = array[i * n + j] + (attr === 'POSITION' ? shift[j] : 0);
        }
        prim.setAttribute(attr, acc(result, a.getType()));
      }
      const size = Math.min(px, sourceSize);
      const texture = await sharp(sourceImage).resize(size, size, { fit: 'inside' }).webp({ quality: px >= 2048 ? 90 : 86 }).toBuffer();
      doc.createExtension(EXTTextureWebP).setRequired(true);
      const map = doc.createTexture(id).setImage(new Uint8Array(texture)).setMimeType('image/webp');
      // Double-sided: some Meshy faces are wound inwards.
      prim.setMaterial(doc.createMaterial(id).setBaseColorTexture(map).setMetallicFactor(0).setRoughnessFactor(0.82).setDoubleSided(true));
      doc.createScene().addChild(doc.createNode(id).setMesh(doc.createMesh(id).addPrimitive(prim)));
      await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
      const out = `apps/client/public/models/${folder}/${sub}${id}.glb`;
      fs.mkdirSync(out.replace(/[^/]+$/, ''), { recursive: true });
      await io.write(out, doc);
      const extent = [max[0] - min[0], max[1] - min[1], max[2] - min[2]].map((v) => +v.toFixed(4));
      report.push({ id, out, from: indices.length / 3, triangles: idx.length / 3, texture: size, mb: +(fs.statSync(out).size / 1e6).toFixed(2), extent });
      console.log(out, indices.length / 3, '->', idx.length / 3, 'tris,', size + 'px,', (fs.statSync(out).size / 1e6).toFixed(2), 'MB, extent', extent.join(' x '));
    }
  }
}
// A run for some ids replaces only their entries; the rest of the report is kept.
const reportFile = 'assets/models/build-estate-report.json';
const done = new Set(report.map((r) => r.id));
const kept = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')).filter((r) => !done.has(r.id)) : [];
fs.writeFileSync(reportFile, JSON.stringify([...kept, ...report], null, 1));
