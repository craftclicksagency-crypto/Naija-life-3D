/**
 * Prepares a bridge without freezing the game: meshes and textures come from a worker, shader programs are linked by the
 * driver in the background (KHR_parallel_shader_compile, through Three's compileAsync), and textures and meshes go to the
 * GPU one per frame. The kit is handed over only when all of it is ready, so the frame that first draws it does nothing new.
 */
import * as THREE from 'three';
import { KIT_PARTS, type InterchangeContract, type KitPart, type Lod } from './bridgeKit.ts';
import { bridgeMaterials, disposeMaterials, texturesOf, type KitImages, type KitMaterials } from './bridgeMaterials.ts';
import { drawImage, packedBytes, packLevel, TEXTURE_NAMES, type PackedMesh } from './kitData.ts';

export interface LoadedKit {
  levels: { part: KitPart; geometry: THREE.BufferGeometry }[][];
  materials: KitMaterials;
  /** wall-clock milliseconds by step */
  timings: Record<'build' | 'textures' | 'programs' | 'meshes' | 'total', number>;
  worker: boolean;
  meshBytes: number;
  dispose: () => void;
}
interface KitData { levels: PackedMesh[][]; images: KitImages }
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

function inWorker(c: InterchangeContract): Promise<KitData> {
  return new Promise((ok, bad) => {
    const w = new Worker(new URL('./bridgeKit.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { w.terminate(); if (e.data.error) bad(new Error(e.data.error)); else ok({ levels: e.data.levels, images: Object.fromEntries(e.data.images) as KitImages }); };
    w.onerror = (e) => { w.terminate(); bad(new Error(e.message)); };
    w.postMessage(c);
  });
}
/** where the browser has no worker canvas: one step per frame */
async function onMain(c: InterchangeContract): Promise<KitData> {
  const levels: PackedMesh[][] = [], images = {} as KitImages;
  for (const l of [0, 1, 2] as Lod[]) { levels.push(packLevel(c, l)); await frame(); }
  for (const n of TEXTURE_NAMES) { images[n] = drawImage(n, c, document.createElement('canvas')); await frame(); }
  return { levels, images };
}
function toGeometry(m: PackedMesh) {
  const g = new THREE.BufferGeometry(), bytes = (a: Int8Array | Uint8Array) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a, 4), 3, 0, true);
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', bytes(m.normal));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('color', bytes(m.color));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(m.sphere[0], m.sphere[1], m.sphere[2]), m.sphere[3]);
  return g;
}

/** `scene` supplies the lights and environment the programs depend on; nothing is added to it. */
export async function loadBridgeKit(c: InterchangeContract, gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<LoadedKit> {
  const t0 = performance.now(), timings = { build: 0, textures: 0, programs: 0, meshes: 0, total: 0 };
  let last = t0, worker = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
  const lap = (k: keyof typeof timings) => { const n = performance.now(); timings[k] = Math.round(n - last); last = n; };
  const data = worker ? await inWorker(c).catch((e) => { console.warn('bridge kit: no worker, building on the main thread.', e); worker = false; return onMain(c); }) : await onMain(c);
  lap('build');
  const materials = bridgeMaterials(data.images), levels = data.levels.map((l) => l.map((m) => ({ part: m.part, geometry: toGeometry(m) })));
  for (const t of texturesOf(materials)) { await frame(); gl.initTexture(t); }
  lap('textures');
  // the programs depend on whether a mesh receives shadows, so each material is compiled as it will be drawn
  const probe = new THREE.Group();
  for (const p of KIT_PARTS) { const g = levels[0].find((x) => x.part === p); if (g) { const m = new THREE.Mesh(g.geometry, materials[p]); m.receiveShadow = p !== 'glow'; probe.add(m); } }
  await gl.compileAsync(probe, camera, scene);
  // Three reads a program's log and uniforms the first time it is drawn, which waits for the GPU: do it here, one per frame
  const programs = new Set(Object.values(materials).map((m) => (gl.properties.get(m) as { currentProgram?: { getUniforms(): unknown } }).currentProgram));
  for (const p of programs) if (p) { await frame(); p.getUniforms(); }
  lap('programs');
  // a mesh reaches the GPU when it is first drawn: draw each once, into a single pixel off screen
  const target = new THREE.WebGLRenderTarget(1, 1), one = new THREE.Scene(), cam = new THREE.OrthographicCamera(), plain = new THREE.MeshBasicMaterial();
  for (const l of levels) for (const { geometry } of l) {
    await frame();
    const m = new THREE.Mesh(geometry, plain), was = gl.getRenderTarget(); m.frustumCulled = false; one.add(m);
    gl.setRenderTarget(target); gl.render(one, cam); gl.setRenderTarget(was); one.remove(m);
  }
  target.dispose(); plain.dispose(); lap('meshes');
  timings.total = Math.round(performance.now() - t0);
  return {
    levels, materials, timings, worker, meshBytes: data.levels.flat().reduce((n, m) => n + packedBytes(m), 0),
    dispose: () => { for (const l of levels) for (const g of l) g.geometry.dispose(); disposeMaterials(materials); },
  };
}
