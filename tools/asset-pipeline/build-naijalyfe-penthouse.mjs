// Run from the repository root: node tools/asset-pipeline/build-naijalyfe-penthouse.mjs ["path/to/NaijaLyfe Penthouse Exterior.glb"]
//
// LOCAL GAME ONLY. "NaijaLyfe Penthouse Exterior.glb" (the owner's upload, 21 Dec 2026) is a Sketchfab export of a SketchUp
// scene, so (as Market El Naija and the hotel) nothing made from it is committed or released: the output goes to
// models/dev-only/buildings (.gitignore; vite.config.ts ships it only in the owner's private test app). The original is only read.
//
// The scene holds more than the building: a 49 x 96 m plinth with its asphalt, a fence, plants and SketchUp's 1.8 m scale figure
// ("Derrick", out on the asphalt at the origin). Kept: every triangle whose three corners lie in the building's own box
// (x 9.1..31.9, z -82.9..-1.7 in the file; every building material lies inside it). Left out: the asphalt, plants, fence and
// figure, and every triangle at or below the plaza the columns stand on (y = 3.0 in the file, measured from a side view): all
// corners within 0.15 m of it or lower, near flat within 0.5 m of it, or sloping down to it (walls and columns are upright).
// That is the plinth, its sloping paving and the sunken level; the game draws its own ground.
// Its untextured materials came out near black (fully metallic with no environment to reflect, black SketchUp edge colour,
// black glass): they are made matt, the edge colour dark grey, the default face colour a plaster white, the glass dark blue-grey.
// The file has no texture coordinates: the walls, roof and floors get them by box projection in metres, and CC0 textures (TEX).
// The model is moved so that the building box's middle is at x = z = 0 and the plaza at y = 0 (22.9 x 81.2 m, 28.5 m high).
// Two copies (about 4.4 k triangles are left, so both are the same mesh; textures 1024 and 512 px):
//  - near: models/dev-only/buildings/hq/naijalyfe-penthouse.glb
//  - far:  models/dev-only/buildings/naijalyfe-penthouse.glb
// and its extent: models/dev-only/buildings/naijalyfe-penthouse.json.
import fs from 'node:fs';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, dequantize, flatten, getBounds, join, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const SRC = process.argv[2] ?? 'assets/models/buildings/NaijaLyfe Penthouse Exterior.glb', DIR = 'apps/client/public/models/dev-only/buildings', ID = 'naijalyfe-penthouse';
const BOX = { x0: 9.1 - 0.3, x1: 31.9 + 0.3, z0: -82.9 - 0.3, z1: -1.7 + 0.3 };
const GROUND = 3.0; // the plaza the columns stand on (its largest flat surface, 1,100 m2, is at y = 3.0)
const DROP = /^(Asphalt|Vegetati|Fencing|Fencin01|Derric\d*|Derrick(_\d+)?)$/;
// textures (owner, 22 Dec 2026: "add texture"): Poly Haven CC0 1k maps (.local/downloads/polyhaven-textures, its get.mjs), by
// material: texture, metres one repeat shows, normal map or not. The model keeps its own colours: a 'grey' texture is made grey
// and bright (mean 0.85) and tinted by the material's colour, so it adds only surface (bricks, grain, panels); the wood and
// tile floors keep their natural colours. Glass, edges and frames stay plain colours.
const TEXDIR = process.env.TEXDIR ?? '../../downloads/polyhaven-textures', MEAN = 0.85;
const STUCCO = { id: 'white_stucco', tile: 2, grey: true }, CONCRETE = { id: 'concrete_wall_004', tile: 2, normal: true, grey: true }, BRICK = { id: 'brick_wall_001', tile: 3, normal: true, grey: true };
const METAL = { id: 'metal_plate', tile: 0.5, normal: true, grey: true }, WOOD = { id: 'wood_floor', tile: 1.7 }, TILES = { id: 'floor_tiles_06', tile: 3 };
const TEX = {
  FrontCol: STUCCO, Cladding: CONCRETE, Concrete: CONCRETE, Concre01: CONCRETE, Concre02: CONCRETE, material_33: CONCRETE, Brick_Tu: BRICK,
  Metal_Ro: METAL, Metal_Al: METAL, Metal_Se: METAL, Metal_Co: METAL, Wood_Flo: WOOD, Tile_Cer: TILES,
};
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const count = (p) => (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3;

const doc = await io.read(SRC), root = doc.getRoot();
await doc.transform(dequantize(), flatten());
let trisIn = 0, dropped = 0, clipped = 0;
for (const n of root.listNodes()) {
  const m = n.getMesh(); if (!m) continue;
  const prims = m.listPrimitives();
  for (const p of prims) trisIn += count(p);
  if (prims.every((p) => DROP.test(p.getMaterial()?.getName() ?? ''))) { dropped += prims.reduce((a, p) => a + count(p), 0); n.setMesh(null); continue; }
  // Derrick's clothes use the SketchUp foreground colour too: whatever stands within 1.5 m of the origin is the figure
  const M = n.getWorldMatrix(), e = [];
  for (const p of prims) {
    const pos = p.getAttribute('POSITION'), idx = p.getIndices();
    const world = (i) => { pos.getElement(i, e); const [x, y, z] = e; return [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]]; };
    const flat = (a, b, c, k) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0]; return Math.abs(ny) > k * Math.hypot(nx, ny, nz); };
    const ia = idx ? Array.from(idx.getArray()) : [...Array(pos.getCount()).keys()], keep = [];
    for (let t = 0; t < ia.length; t += 3) {
      const a = world(ia[t]), b = world(ia[t + 1]), c = world(ia[t + 2]);
      const cx = (a[0] + b[0] + c[0]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
      const inside = (p) => p[0] >= BOX.x0 && p[0] <= BOX.x1 && p[2] >= BOX.z0 && p[2] <= BOX.z1, inBox = inside(a) && inside(b) && inside(c), figure = Math.hypot(cx, cz) < 1.5, top = Math.max(a[1], b[1], c[1]), low = Math.min(a[1], b[1], c[1]), ground = top <= GROUND + 0.15 || (top <= GROUND + 0.5 && flat(a, b, c, 0.8)) || (low <= GROUND + 0.15 && flat(a, b, c, 0.3));
      if (inBox && !figure && !ground) keep.push(ia[t], ia[t + 1], ia[t + 2]); else clipped++;
    }
    const tex = TEX[p.getMaterial()?.getName()];
    if (!tex) {
      const arr = pos.getCount() > 65535 ? new Uint32Array(keep) : new Uint16Array(keep);
      p.setIndices(idx ? idx.setArray(arr) : doc.createAccessor().setType('SCALAR').setArray(arr).setBuffer(root.listBuffers()[0]));
      compactPrimitive(p);
      continue;
    }
    // box projection in world metres: each triangle takes the plane its face mostly looks along (upright faces keep the
    // texture upright); the vertices are unshared here and welded again below
    const nor = p.getAttribute('NORMAL'), P = [], N = [], UV = [], en = [];
    for (let t = 0; t < keep.length; t += 3) {
      const w3 = [world(keep[t]), world(keep[t + 1]), world(keep[t + 2])], [a, b, c] = w3;
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const fn = [Math.abs(u[1] * v[2] - u[2] * v[1]), Math.abs(u[2] * v[0] - u[0] * v[2]), Math.abs(u[0] * v[1] - u[1] * v[0])];
      const axis = fn[1] >= fn[0] && fn[1] >= fn[2] ? 1 : fn[0] >= fn[2] ? 0 : 2;
      for (let k = 0; k < 3; k++) {
        pos.getElement(keep[t + k], e); P.push(e[0], e[1], e[2]);
        if (nor) { nor.getElement(keep[t + k], en); N.push(en[0], en[1], en[2]); }
        const q = w3[k], st = axis === 1 ? [q[0], q[2]] : axis === 0 ? [q[2], -q[1]] : [q[0], -q[1]];
        UV.push(st[0] / tex.tile, st[1] / tex.tile);
      }
    }
    for (const sem of p.listSemantics()) p.setAttribute(sem, null);
    const buf = root.listBuffers()[0];
    p.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(P)).setBuffer(buf));
    if (nor) p.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(N)).setBuffer(buf));
    p.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(UV)).setBuffer(buf));
    p.setIndices(null);
  }
}
// one texture per map, its image set to the size each copy needs just before that copy is written
const textures = new Map();
function texture(id, map, grey = false) {
  const key = id + '/' + map + (grey ? '/grey' : '');
  if (!textures.has(key)) textures.set(key, doc.createTexture(key).setMimeType('image/webp').setImage(new Uint8Array(1)));
  return textures.get(key);
}
async function sized(px) {
  for (const [key, t] of textures) {
    const [id, map, grey] = key.split('/'), file = `${TEXDIR}/${id}/${map}.jpg`;
    let img = sharp(file).resize(px, px, { kernel: 'lanczos3' });
    if (grey) { const mean = (await sharp(file).greyscale().stats()).channels[0].mean / 255; img = img.greyscale().linear(MEAN / mean, 0); }
    t.setImage(new Uint8Array(await img.webp({ quality: 80 }).toBuffer()));
  }
}
for (const m of root.listMaterials()) {
  m.setMetallicFactor(0).setRoughnessFactor(Math.max(0.5, m.getRoughnessFactor()));
  const name = m.getName(), c = m.getBaseColorFactor();
  if (name === 'material_32') m.setBaseColorFactor([0.16, 0.2, 0.26, 1]).setAlphaMode('OPAQUE').setRoughnessFactor(0.25); // black glass
  else if (name === 'Foregrou') m.setBaseColorFactor([0.22, 0.22, 0.23, c[3]]); // SketchUp edge colour (window frames, rails)
  else if (name === 'FrontCol') m.setBaseColorFactor([0.86, 0.85, 0.82, 1]); // SketchUp default face colour: render plaster
  const t = TEX[name];
  if (t) {
    const own = m.getBaseColorFactor(); // the model's colour (after the fixes above)
    m.setBaseColorFactor(t.grey ? [0, 1, 2].map((i) => Math.min(1, own[i] / MEAN)).concat(own[3]) : [1, 1, 1, own[3]]).setBaseColorTexture(texture(t.id, 'Diffuse', t.grey));
    if (t.normal) m.setNormalTexture(texture(t.id, 'nor_gl')).setNormalScale(0.8);
  }
}
for (const x of root.listExtensionsUsed()) if (x instanceof EXTMeshoptCompression || x instanceof KHRMeshQuantization) x.dispose();
doc.createExtension(EXTTextureWebP).setRequired(true);
await sized(64);
await doc.transform(prune(), weld(), dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.MATERIAL] }), join({ keepNamed: false }), prune());
// the building box's middle to x = z = 0 and the plaza to y = 0 (the scene's top node carries the offset)
const scene = root.listScenes()[0], wrap = doc.createNode('Placed');
for (const c of scene.listChildren()) { scene.removeChild(c); wrap.addChild(c); }
scene.addChild(wrap);
wrap.setTranslation([-(BOX.x0 + BOX.x1) / 2, -GROUND, -(BOX.z0 + BOX.z1) / 2]);
const b = getBounds(scene), trisOut = root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((a, p) => a + count(p), 0);
fs.mkdirSync(`${DIR}/hq`, { recursive: true });
await sized(1024); await io.write(`${DIR}/hq/${ID}.glb`, doc); // near
await sized(512); await io.write(`${DIR}/${ID}.glb`, doc); // far
const r1 = (v) => Math.round(v * 10) / 10;
fs.writeFileSync(`${DIR}/${ID}.json`, JSON.stringify({ note: 'Model metres (x, z; y up), building box middle at 0, ground at y = 0.', bounds: { min: b.min.map(r1), max: b.max.map(r1) } }));
console.log(`${ID}: ${Math.round(trisIn)} -> ${Math.round(trisOut)} triangles (left out ${Math.round(dropped)} in dropped parts, ${clipped} outside the building), ${root.listMeshes().reduce((a, m) => a + m.listPrimitives().length, 0)} draws, ${(fs.statSync(`${DIR}/${ID}.glb`).size / 1e6).toFixed(2)} MB`);
console.log('bounds', JSON.stringify({ min: b.min.map(r1), max: b.max.map(r1) }));
