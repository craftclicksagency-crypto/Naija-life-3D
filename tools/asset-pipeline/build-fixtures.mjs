// Run from the repository root: node tools/asset-pipeline/build-fixtures.mjs
//
// The kitchen and bathroom fittings of the homes (owner, 22 Dec 2026: "add kitchen and bathroom to the homes"). Free
// libraries have no toilet, washbasin, shower, fridge or kitchen sink (Poly Haven has none), so these are original models made
// here in code by the project: shapes from three.js geometry (turned profiles for the ceramics, boxes and tubes), plain
// materials, no textures. No third party has any right in them.
// Each becomes apps/client/public/models/furniture/<id>.glb (metres, standing on y = 0, centred on x = z = 0, its front
// toward +z, as the furniture), and apps/client/public/models/furniture/ORIGINAL.json records them with their size.
import fs from 'node:fs';
import * as THREE from 'three';
import { Document, NodeIO } from '@gltf-transform/core';
import { getBounds } from '@gltf-transform/functions';

const OUT = 'apps/client/public/models/furniture';
const MAT = {
  ceramic: { c: [0.95, 0.95, 0.94], r: 0.18, m: 0 },
  chrome: { c: [0.82, 0.84, 0.87], r: 0.25, m: 0.25 }, // the rooms have no environment to reflect: a full metal renders black
  steel: { c: [0.7, 0.71, 0.73], r: 0.35, m: 0.25 },
  dark: { c: [0.08, 0.08, 0.09], r: 0.5, m: 0 },
  glass: { c: [0.75, 0.88, 0.95, 0.28], r: 0.05, m: 0 },
  fridge: { c: [0.9, 0.9, 0.9], r: 0.35, m: 0.2 },
  wood: { c: [0.46, 0.3, 0.18], r: 0.6, m: 0 },
  granite: { c: [0.16, 0.16, 0.17], r: 0.3, m: 0 },
  seat: { c: [0.98, 0.98, 0.97], r: 0.25, m: 0 },
  canvasA: { c: [0.86, 0.32, 0.12], r: 0.85, m: 0 }, // a market stall's canopy: orange and cream stripes
  canvasB: { c: [0.93, 0.86, 0.68], r: 0.85, m: 0 },
  pole: { c: [0.35, 0.36, 0.38], r: 0.5, m: 0.2 },
  mattress: { c: [0.55, 0.72, 0.74], r: 0.7, m: 0 },
  sheet: { c: [0.96, 0.96, 0.95], r: 0.8, m: 0 },
  curtain: { c: [0.6, 0.76, 0.82], r: 0.85, m: 0 },
};

/** A part: three.js geometry, material key, position, rotation (x, y, z), scale. */
const part = (geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) => ({ geo, mat, pos, rot, scale });
const box = (w, h, d, mat, x, y, z) => part(new THREE.BoxGeometry(w, h, d), mat, [x, y + h / 2, z]);
const cyl = (r, h, mat, x, y, z, rot = [0, 0, 0], seg = 20) => part(new THREE.CylinderGeometry(r, r, h, seg), mat, [x, y, z], rot);
/** A turned shape from a profile of [radius, height] points (bottom to top). */
const lathe = (pts, mat, pos, scale = [1, 1, 1], seg = 28) => part(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg), mat, pos, [0, 0, 0], scale);

/** A market stall's striped canopy on four poles: w wide (x), d deep (z), the front (+z) higher than the back. */
function canopy(w, d, hf, hb) {
  const parts = [], n = 6, slope = Math.atan2(hf - hb, d), len = Math.hypot(d, hf - hb) + 0.1;
  for (const [x, z, h] of [[-w / 2, -d / 2, hb], [w / 2, -d / 2, hb], [-w / 2, d / 2, hf], [w / 2, d / 2, hf]]) parts.push(cyl(0.025, h, 'pole', x, h / 2, z, [0, 0, 0], 10));
  for (let i = 0; i < n; i++) parts.push(part(new THREE.BoxGeometry(w / n + 0.12 / n, 0.02, len), i % 2 ? 'canvasB' : 'canvasA', [-w / 2 - 0.06 + (w + 0.12) * (i + 0.5) / n, (hf + hb) / 2 + 0.02, 0], [-slope, 0, 0]));
  for (let i = 0; i < n; i++) parts.push(box((w + 0.12) / n, 0.18, 0.01, i % 2 ? 'canvasB' : 'canvasA', -w / 2 - 0.06 + (w + 0.12) * (i + 0.5) / n, hf - 0.14, d / 2 + 0.06));
  return parts;
}

const FIXTURES = {
  // a market stall's canopy, over a table 2.4 m long (the market's stalls, 22 Dec 2026)
  market_canopy: canopy(2.6, 1.5, 2.35, 2.05),
  // a hospital bed: steel frame on castors, the head raised, mattress, sheet, pillow, side rails (the head at -z)
  hospital_bed: [
    ...[[-0.42, -0.95], [0.42, -0.95], [-0.42, 0.95], [0.42, 0.95]].flatMap(([x, z]) => [cyl(0.02, 0.4, 'pole', x, 0.26, z, [0, 0, 0], 10), cyl(0.05, 0.03, 'dark', x, 0.05, z, [0, 0, Math.PI / 2], 12)]),
    box(0.92, 0.06, 2.0, 'steel', 0, 0.45, 0),
    box(0.88, 0.14, 1.3, 'mattress', 0, 0.51, 0.33),
    part(new THREE.BoxGeometry(0.88, 0.14, 0.72), 'mattress', [0, 0.7, -0.62], [0.45, 0, 0]),
    box(0.9, 0.03, 1.2, 'sheet', 0, 0.65, 0.38),
    part(new THREE.BoxGeometry(0.55, 0.1, 0.32), 'sheet', [0, 0.92, -0.78], [0.45, 0, 0]),
    box(0.94, 0.55, 0.04, 'steel', 0, 0.48, -1.02),
    box(0.94, 0.35, 0.04, 'steel', 0, 0.48, 1.02),
    ...[-1, 1].flatMap((s) => [box(0.02, 0.02, 0.9, 'chrome', s * 0.46, 0.8, -0.35), box(0.02, 0.02, 0.9, 'chrome', s * 0.46, 0.68, -0.35), box(0.02, 0.28, 0.02, 'chrome', s * 0.46, 0.52, -0.78), box(0.02, 0.28, 0.02, 'chrome', s * 0.46, 0.52, 0.08)]),
  ],
  // a privacy screen between beds: a curtain on a steel frame with feet
  privacy_screen: [
    ...[-0.9, 0.9].flatMap((x) => [cyl(0.015, 1.8, 'pole', x, 0.92, 0, [0, 0, 0], 10), box(0.05, 0.03, 0.45, 'pole', x, 0, 0)]),
    cyl(0.015, 1.8, 'pole', 0, 1.82, 0, [0, 0, Math.PI / 2], 10),
    box(1.76, 1.45, 0.015, 'curtain', 0, 0.35, 0),
  ],

  // a close-coupled toilet: pedestal, oval bowl and seat, cistern against the wall (-z)
  toilet: [
    lathe([[0.1, 0], [0.12, 0.05], [0.11, 0.2], [0.15, 0.3], [0.19, 0.38], [0.2, 0.4], [0.17, 0.41], [0.13, 0.33]], 'ceramic', [0, 0, 0.06], [1, 1, 1.35]),
    lathe([[0.17, 0], [0.2, 0.01], [0.205, 0.025], [0.17, 0.03], [0.14, 0.02]], 'seat', [0, 0.4, 0.06], [1, 1, 1.35]),
    box(0.4, 0.38, 0.18, 'ceramic', 0, 0.4, -0.24),
    box(0.42, 0.03, 0.2, 'ceramic', 0, 0.78, -0.24),
    box(0.36, 0.06, 0.12, 'ceramic', 0, 0.36, -0.17),
    cyl(0.018, 0.02, 'chrome', 0, 0.82, -0.24),
  ],
  // a pedestal washbasin with a pillar tap
  washbasin: [
    lathe([[0.1, 0], [0.085, 0.05], [0.07, 0.4], [0.08, 0.6], [0.12, 0.72]], 'ceramic', [0, 0, -0.04]),
    lathe([[0.12, 0], [0.24, 0.1], [0.27, 0.15], [0.28, 0.16], [0.25, 0.165], [0.21, 0.12], [0.1, 0.05], [0.03, 0.04]], 'ceramic', [0, 0.72, 0], [1, 1, 0.8]),
    box(0.56, 0.05, 0.1, 'ceramic', 0, 0.83, -0.17),
    cyl(0.018, 0.12, 'chrome', 0, 0.94, -0.17),
    cyl(0.012, 0.11, 'chrome', 0, 0.995, -0.12, [Math.PI / 2, 0, 0]),
    cyl(0.03, 0.02, 'chrome', 0, 1.01, -0.17),
  ],
  // a corner shower: tray, two glass sides (open at its front, +z), riser and head on the back wall
  shower: [
    box(0.9, 0.08, 0.9, 'ceramic', 0, 0, 0),
    cyl(0.04, 0.005, 'steel', 0, 0.083, 0),
    box(0.01, 1.9, 0.9, 'glass', 0.445, 0.08, 0),
    box(0.45, 1.9, 0.01, 'glass', 0.22, 0.08, 0.445),
    box(0.04, 1.9, 0.04, 'chrome', 0.445, 0.08, 0.445),
    cyl(0.012, 1.1, 'chrome', -0.2, 1.4, -0.43),
    cyl(0.012, 0.22, 'chrome', -0.2, 1.95, -0.33, [Math.PI / 2, 0, 0]),
    cyl(0.09, 0.02, 'chrome', -0.2, 1.93, -0.22),
    cyl(0.03, 0.06, 'chrome', -0.2, 1.1, -0.42, [Math.PI / 2, 0, 0]),
  ],
  // a two-door fridge freezer with handles
  fridge: [
    box(0.68, 1.8, 0.64, 'fridge', 0, 0.02, -0.02),
    box(0.66, 0.012, 0.02, 'dark', 0, 1.24, 0.305),
    box(0.68, 0.02, 0.6, 'dark', 0, 0, -0.02),
    cyl(0.012, 0.4, 'steel', -0.28, 1.0, 0.33),
    cyl(0.012, 0.3, 'steel', -0.28, 1.45, 0.33),
  ],
  // a sink unit: wooden cupboard, dark worktop, steel bowl and a swan-neck tap
  kitchen_sink: [
    box(0.8, 0.84, 0.58, 'wood', 0, 0, -0.01),
    box(0.82, 0.04, 0.62, 'granite', 0, 0.84, 0),
    box(0.56, 0.006, 0.4, 'steel', 0, 0.88, 0.02),
    box(0.5, 0.004, 0.34, 'dark', 0, 0.884, 0.02),
    box(0.015, 0.14, 0.02, 'steel', -0.06, 0.55, 0.29),
    box(0.015, 0.14, 0.02, 'steel', 0.06, 0.55, 0.29),
    box(0.004, 0.8, 0.005, 'dark', 0, 0.02, 0.282),
    cyl(0.018, 0.32, 'chrome', 0, 1.04, -0.24),
    cyl(0.012, 0.18, 'chrome', 0, 1.2, -0.16, [Math.PI / 2, 0, 0]),
    cyl(0.012, 0.06, 'chrome', 0, 1.17, -0.08),
  ],
  // a worktop unit to match the sink (drawers and a cupboard)
  kitchen_counter: [
    box(0.8, 0.84, 0.58, 'wood', 0, 0, -0.01),
    box(0.82, 0.04, 0.62, 'granite', 0, 0.84, 0),
    box(0.78, 0.008, 0.005, 'dark', 0, 0.66, 0.282),
    box(0.004, 0.62, 0.005, 'dark', 0, 0.02, 0.282),
    box(0.14, 0.015, 0.02, 'steel', 0, 0.74, 0.29),
    box(0.015, 0.14, 0.02, 'steel', -0.06, 0.4, 0.29),
    box(0.015, 0.14, 0.02, 'steel', 0.06, 0.4, 0.29),
  ],
};

const io = new NodeIO();
const r2 = (v) => Math.round(v * 100) / 100;
const record = [];
for (const [id, parts] of Object.entries(FIXTURES)) {
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(id), mats = {};
  const matOf = (k) => mats[k] ??= (() => {
    const s = MAT[k], m = doc.createMaterial(k).setBaseColorFactor([s.c[0], s.c[1], s.c[2], s.c[3] ?? 1]).setRoughnessFactor(s.r).setMetallicFactor(s.m);
    if ((s.c[3] ?? 1) < 1) m.setAlphaMode('BLEND').setDoubleSided(true);
    return m;
  })();
  const mesh = doc.createMesh(id);
  for (const p of parts) {
    const g = p.geo.clone();
    const M = new THREE.Matrix4().compose(new THREE.Vector3(...p.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rot)), new THREE.Vector3(...p.scale));
    g.applyMatrix4(M);
    if (p.geo.type === 'LatheGeometry') g.computeVertexNormals();
    const idx = g.index ? g.index.array : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i);
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.attributes.position.array)).setBuffer(buf))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.attributes.normal.array)).setBuffer(buf))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)).setBuffer(buf))
      .setMaterial(matOf(p.mat));
    if (p.geo.type === 'LatheGeometry') matOf(p.mat).setDoubleSided(true); // turned shapes are open shells
    mesh.addPrimitive(prim);
  }
  scene.addChild(doc.createNode(id).setMesh(mesh));
  const b = getBounds(scene);
  scene.listChildren()[0].setTranslation([-(b.min[0] + b.max[0]) / 2, -b.min[1], -(b.min[2] + b.max[2]) / 2]);
  const file = `${OUT}/${id}.glb`;
  await io.write(file, doc);
  const nb = getBounds(scene), size = [0, 1, 2].map((i) => r2(nb.max[i] - nb.min[i]));
  record.push({ id, name: id.replace('_', ' '), authors: ['Naija Life 3D project (made in code)'], licence: 'original, owned by the project', source: 'tools/asset-pipeline/build-fixtures.mjs', size, kb: Math.round(fs.statSync(file).size / 1024) });
  console.log(id.padEnd(16), size.join(' x ').padEnd(20), `${Math.round(fs.statSync(file).size / 1024)} KB`);
}
fs.writeFileSync(`${OUT}/ORIGINAL.json`, JSON.stringify({ note: 'Original fittings made in code by the project (tools/asset-pipeline/build-fixtures.mjs); no third-party rights. Size: x, y, z in metres.', assets: record }, null, 1));
