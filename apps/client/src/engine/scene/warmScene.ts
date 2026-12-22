import * as THREE from 'three';
import type { Job } from '../timeSlice';

/** What a program depends on besides its material (three.js builds another one when any of these differs). */
const variant = (o: THREE.Mesh, m: THREE.Material) => [
  m.uuid, (o as THREE.InstancedMesh).isInstancedMesh === true, (o as unknown as THREE.SkinnedMesh).isSkinnedMesh === true,
  !!(o as THREE.InstancedMesh).instanceColor, o.receiveShadow, !!o.geometry?.morphAttributes?.position,
].join();

/**
 * Sends a texture to the GPU ahead of its first drawing, one per drawn frame: a 1536 px tree picture takes a Galaxy S7
 * about 135 ms, and four in the same frame froze it for half a second.
 */
let turn: Promise<unknown> = Promise.resolve();
export function uploadInTurn(gl: THREE.WebGLRenderer, texture: THREE.Texture): Promise<void> {
  const mine = turn.then(() => new Promise<void>((done) => {
    const go = () => { clearTimeout(late); cancelAnimationFrame(f); gl.initTexture(texture); done(); };
    const f = requestAnimationFrame(go), late = setTimeout(go, 100); // a hidden page draws no frames
  }));
  turn = mine.catch(() => undefined);
  return mine;
}

/**
 * Builds the shaders of everything standing in the scene, pausing between them. three.js otherwise builds each one when
 * it first comes into view, and the phone then waits for all of them in the same frame (4 to 7 right after Continue).
 * Nothing is drawn or changed here: the same programs are only made earlier.
 */
export function* warmPrograms(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Job<number> {
  const todo: { mesh: THREE.Mesh; materials: THREE.Material[] }[] = [], seen = new Set<string>();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.material) return;
    const fresh = [mesh.material].flat().filter((m) => { const k = variant(mesh, m); return !seen.has(k) && !!seen.add(k); });
    if (fresh.length) todo.push({ mesh, materials: fresh });
  });
  yield;
  let built = 0;
  for (const { mesh, materials } of todo) {
    if (!mesh.parent) continue; // left the scene while this waited
    const before = gl.info.programs?.length ?? 0;
    // the object alone, without its children (each has its own turn), lit as the scene lights it
    const children = mesh.children; mesh.children = [];
    try { gl.compile(mesh, camera, scene); } finally { mesh.children = children; }
    // the first use of a program waits for the GPU to finish it: wait here, one at a time
    for (const m of materials) (gl.properties.get(m) as { currentProgram?: { getUniforms(): unknown } }).currentProgram?.getUniforms();
    built += (gl.info.programs?.length ?? 0) - before;
    yield;
  }
  return built;
}

/**
 * Makes compileAsync outlive what it waits for. Three's own asks each material for its program every 10 ms; when a section
 * is removed in the meantime its materials have none, the check throws inside a timer, and the promise never settles: whoever
 * awaits it (the loading of buildings and sections) would stop there. A material that is gone needs no waiting for.
 */
export function compileOutlivesRemoval(gl: THREE.WebGLRenderer) {
  gl.compileAsync = (scene, camera, target = null) => {
    const waiting = new Set<THREE.Material>(gl.compile(scene, camera, target) as unknown as Set<THREE.Material>);
    return new Promise((resolve) => {
      const check = () => {
        for (const m of waiting) {
          const program = (gl.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram;
          if (!program || program.isReady()) waiting.delete(m);
        }
        if (waiting.size) setTimeout(check, 10); else resolve(scene);
      };
      if (gl.extensions.has('KHR_parallel_shader_compile')) check(); else setTimeout(check, 10);
    });
  };
}
