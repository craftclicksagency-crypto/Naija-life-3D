import { UploadedTrees } from '../UploadedTrees';
import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { XZ } from './geo/buildingKit';
import { furnitureLamps } from './geo/furnitureLamps';
import { addLamps } from '../../engine/sky/nightLights';
import { makeGroundY, type TerrainGrid } from './geo/siteFns';
import type { DistrictEnv } from './geo/district';
import type { DistrictMeshes, MeshArrays } from './geo/districtMeshes';
import { markShadowsDirty, markShadowsDirtySoon } from './geo/shadowDirty';

/**
 * Wuse II district environment (dev viewer only): street furniture and vegetation on every kerbed
 * street except Ajesa (drawn by the approved GEO-3C.1/3C.2 components), residential compounds,
 * commercial frontages, parking and parked vehicles, planned by geo/district.ts in a worker.
 *
 * Integrated-GPU budget:
 *  - 100 m cells. Cells within NEAR m (3D distance to the cell box) draw their full-detail meshes
 *    (props and ground details in one mesh: 1 draw call per cell, frustum-culled); all other cells are drawn
 *    by ONE district-wide far mesh per material (simplified trees, walls, vehicles, columns), whose
 *    near cells are collapsed in the vertex shader (per-vertex cell tag, uniform mask).
 *  - One shared MeshStandardMaterial program for all props: vertex colours plus per-vertex
 *    roughness/metalness; the vegetation leaf pattern on foliage vertices only; opaque throughout.
 *  - Layer toggles (furniture, vegetation, compounds, commercial, vehicles) are a uniform mask in
 *    the same shader (no rebuild, no extra draw calls); shadows: near props only.
 *  - Evidence view: everything purple (ARTISTIC); sign names green (VERIFIED).
 * Hooks: window.__geoDistrict (stats, cost), window.__geoDistrictLook(view).
 */
export { LAYERS, type LayerName } from './geo/districtMeshes';
import { joinMeshes, LAYERS, MAX_CELLS, PROP_SCALE, type LayerName } from './geo/districtMeshes';
/** Cells whose box is within NEAR m (3D) draw full detail; all others come from the far mesh. */
const NEAR = 75;

// ---- per-instance material: vertex colour, per-vertex roughness/metalness, leaf pattern, masks, evidence
type DistrictUniforms = {
  uLayerHide: { value: Float32Array };
  uCellHide: { value: Float32Array };
  uEvidence: { value: number };
};
// tag = layer + 8 × leaf + 16 × ground + 32 × cell. Ground details get a depth bias of 0.07 % of
// their distance toward the camera (in place of polygon offset, so they share the props mesh).
const MASK_VERT = [
  'int vTag = int(aProp.z + 0.5);',
  'if (((vTag / 16) - (vTag / 32) * 2) == 1) { vec4 mvB = mvPosition; mvB.xyz *= 0.9993; gl_Position = projectionMatrix * mvB; }',
  'if (uLayerHide[vTag - (vTag / 8) * 8] > 0.5 || uCellHide[vTag / 32] > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
].join('\n');
// shadow pass: ground details cast no shadow (as before, when they were a separate mesh)
const MASK_DEPTH = MASK_VERT + "\nif (((vTag / 16) - (vTag / 32) * 2) == 1) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);";
function propMaterial(ground: boolean, uniforms: DistrictUniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...(ground ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}) });
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aProp;\nvarying vec3 vProp;\nvarying vec3 vVegW;\nuniform float uLayerHide[8];\nuniform float uCellHide[128];')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\nvVegW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvProp = vec3(aProp.xy * ${(1 / PROP_SCALE).toFixed(6)}, mod(floor((aProp.z + 0.5) / 8.0), 2.0));`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + MASK_VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vProp;\nvarying vec3 vVegW;\nuniform float uEvidence;')
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        'vec3 q = vVegW * vec3(6.3, 7.9, 5.6);',
        'float vn = sin(q.x + 2.1 * sin(q.y * 1.3 + q.z)) * sin(q.z * 1.1 + 1.7 * sin(q.x * 0.9 - q.y)) + 0.5 * sin(q.y * 2.3 + q.x * 1.7 - q.z * 2.1);',
        'float vfade = 1.0 - smoothstep(25.0, 70.0, length(vVegW - cameraPosition));',
        'diffuseColor.rgb *= 1.0 + vProp.z * vfade * 0.22 * vn;',
        'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.26, 0.11, 0.91), uEvidence);',
      ].join('\n'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vProp.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vProp.y;');
  };
  m.customProgramCacheKey = () => 'geo-district-v3';
  return m;
}
function depthMaterial(uniforms: DistrictUniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aProp;\nuniform float uLayerHide[8];\nuniform float uCellHide[128];')
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + MASK_DEPTH);
  };
  m.customProgramCacheKey = () => 'geo-district-depth-v2';
  return m;
}

/** Half-float attribute over the worker's own array (three's Float16BufferAttribute copies it). */
const halfFloats = (a: Uint16Array, n: number) => { const t = new THREE.Float16BufferAttribute(0, n); t.array = a as typeof t.array; (t as { count: number }).count = a.length / n; return t; };

interface Props {
  show: boolean; evidence: boolean; layers: Record<LayerName, boolean>; terrain: TerrainGrid; boutique: XZ;
  /** An expansion tile's precomputed plan (fetched by the worker); Wuse II's is bundled. */
  planUrl?: string;
  /** Called once with the plan (the playable world registers its colliders from it). */
  onPlan?: (env: DistrictEnv) => void;
  /** Build the parked-vehicle meshes (false while vehicle models are withheld: saves build time). */
  buildVehicles?: boolean;
}

export const GeoDistrict: React.FC<Props> = ({ show, evidence, layers, terrain, boutique, onPlan, buildVehicles = true, planUrl }) => {
  const [plan, setPlan] = useState<{ env: DistrictEnv; stats: Record<string, unknown>; ms: number; meshes: DistrictMeshes } | null>(null);
  const [planEnv, setPlanEnv] = useState<DistrictEnv | null>(null);
  useEffect(() => {
    const w = new Worker(new URL('./geo/district.worker.ts', import.meta.url), { type: 'module' });
    let first: { env: DistrictEnv; stats: Record<string, unknown> } | null = null;
    // the plan arrives first (colliders now), the meshes when built
    w.onmessage = (e) => {
      if (e.data.kind === 'env') { first = e.data; setPlanEnv(e.data.env); return; }
      if (first) setPlan({ env: first.env, stats: first.stats, ms: e.data.ms, meshes: e.data.meshes });
      w.terminate();
    };
    w.onerror = (e) => console.error('district worker failed:', e.message || e);
    w.onmessageerror = () => console.error('district worker: unreadable message');
    w.postMessage({ type: 'plan', terrain, vehicles: buildVehicles, planUrl });
    return () => w.terminate();
  }, []);
  const gy = useMemo(() => makeGroundY(terrain), [terrain]);
  useEffect(() => { if (planEnv && onPlan) onPlan(planEnv); }, [planEnv, onPlan]);
  useEffect(() => (planEnv ? addLamps(furnitureLamps(planEnv.streets.flatMap((s) => s.furniture.lights))) : undefined), [planEnv]);
  const uniforms = useMemo<DistrictUniforms>(() => ({
    uLayerHide: { value: new Float32Array(8) },
    uCellHide: { value: new Float32Array(MAX_CELLS) },
    uEvidence: { value: 0 },
  }), []);
  const assets = useMemo(() => {
    if (!plan) return null;
    const t0 = performance.now();
    const env = plan.env;
    const nx = plan.meshes.nx;
    uniforms.uCellHide.value.fill(0);
    // compact vertex format (geo/districtMeshes.ts): Int8 normalised normals, Float16 colours, Uint16 aProp
    const toGeo = (a: MeshArrays) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(a.nor, 3, true)); g.setAttribute('color', halfFloats(a.col, 3)); g.setAttribute('aProp', new THREE.BufferAttribute(a.prop, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; };
    // props and ground details of a cell in ONE mesh (ground bit + depth bias in the shader): 1 draw call per near cell
    const mat = propMaterial(false, uniforms), gmat = mat, depth = depthMaterial(uniforms);
    const cells: { cell: number; box: THREE.Box3; props: THREE.Mesh; ground: THREE.Mesh; tris: number }[] = [];
    for (const c of plan.meshes.cells) {
      const props = new THREE.Mesh(toGeo(joinMeshes(c.props, c.ground)), mat), ground = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      props.castShadow = true; props.receiveShadow = true; props.customDepthMaterial = depth;
      props.name = `district-near-${c.cell}`; ground.name = `district-ground-${c.cell}`;
      const box = new THREE.Box3(new THREE.Vector3(...c.box[0]), new THREE.Vector3(...c.box[1]));
      props.visible = ground.visible = false;
      cells.push({ cell: c.cell, box, props, ground, tris: (c.props.pos.length + c.ground.pos.length) / 9 });
    }
    const far = new THREE.Mesh(toGeo(joinMeshes(plan.meshes.far, plan.meshes.farGround)), mat), farGround = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    far.receiveShadow = true; far.name = 'district-far'; farGround.name = 'district-far-ground'; farGround.visible = false;
    const signs = env.streets.flatMap((st) => st.furniture.signs);
    // signs: one merged mesh with a canvas atlas of the OSM names (VERIFIED text)
    const signMesh = buildSigns(signs);
    const tris = { near: cells.reduce((t, c) => t + c.tris, 0), far: (plan.meshes.far.pos.length + plan.meshes.farGround.pos.length) / 9, signs: (signMesh.geometry.attributes.position.count / 3) | 0 };
    return { trees: env.streets.flatMap(st => st.veg.trees), cells, far, farGround, signMesh, mat, gmat, depth, tris, buildMs: performance.now() - t0 + plan.meshes.ms, nx, nearState: [] as boolean[] };
  }, [plan, terrain, gy, uniforms]);
  useEffect(() => () => {
    if (!assets) return;
    for (const c of assets.cells) { c.props.geometry.dispose(); c.ground.geometry.dispose(); }
    assets.far.geometry.dispose(); assets.farGround.geometry.dispose(); assets.signMesh.geometry.dispose();
    assets.mat.dispose(); assets.depth.dispose();
    (assets.signMesh.userData.map as THREE.Texture | undefined)?.dispose();
    (assets.signMesh.material as THREE.Material).dispose();
  }, [assets]);
  // layer toggles and evidence: uniforms (no rebuild)
  useEffect(() => {
    for (const [k, i] of Object.entries(LAYERS)) uniforms.uLayerHide.value[i] = layers[k as LayerName] ? 0 : 1;
    uniforms.uEvidence.value = evidence ? 1 : 0;
    if (assets) { assets.signMesh.visible = layers.furniture; (assets.signMesh.material as THREE.MeshStandardMaterial).color.set(evidence ? '#22a05a' : '#ffffff'); (assets.signMesh.material as THREE.MeshStandardMaterial).map = evidence ? null : (assets.signMesh.userData.map as THREE.Texture); (assets.signMesh.material as THREE.MeshStandardMaterial).needsUpdate = true; }
    markShadowsDirty();
  }, [layers, evidence, assets, uniforms]);
  useEffect(() => { markShadowsDirty(); }, [show, assets]);
  // per-cell distance detail
  // near/far state lives on the mesh set: a rebuilt set (StrictMode, hot reload) starts with every cell undecided
  useFrame(({ camera }) => {
    if (!assets) return;
    let changed = false;
    for (const c of assets.cells) {
      const isNear = c.box.distanceToPoint(camera.position) < NEAR;
      if (assets.nearState[c.cell] !== isNear) { assets.nearState[c.cell] = isNear; c.props.visible = c.ground.visible = isNear; uniforms.uCellHide.value[c.cell] = isNear ? 1 : 0; changed = true; }
    }
    if (changed) markShadowsDirtySoon();
  });
  const { camera } = useThree();
  const controls = useThree((st) => st.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  useEffect(() => {
    if (!plan || !assets) return;
    const env = plan.env;
    const w = (import.meta.env?.DEV ? window : {}) as unknown as { __geoDistrict: unknown; __geoDistrictLook: (v: string) => void };
    w.__geoDistrict = { stats: plan.stats, planMs: Math.round(plan.ms), buildMs: Math.round(assets.buildMs), triangles: assets.tris, cells: assets.cells.length, drawCalls: { perNearCell: 1, far: 1, signs: 1 }, meshes: () => [...assets.cells.map((c) => c.props), assets.far], streets: env.streets.map((s) => ({ name: s.name, osmId: s.osmId, profile: s.profile, length: Math.round(s.length), lights: s.furniture.lights.length, poles: s.furniture.poles.length, trees: s.veg.trees.length })), skipped: env.skipped.length, truth: 'ARTISTIC positions; sign names VERIFIED' };
    const look = (pos: THREE.Vector3, tgt: THREE.Vector3) => { camera.position.copy(pos); camera.lookAt(tgt); if (controls) { controls.target.copy(tgt); controls.update(); } };
    const eye = (p: XZ, from: XZ, h = 1.7, back = 14, tgtH = 1.5) => { const dx = from[0] - p[0], dz = from[1] - p[1], L = Math.hypot(dx, dz) || 1; const c: XZ = [p[0] + (dx / L) * back, p[1] + (dz / L) * back]; look(new THREE.Vector3(c[0], gy(c[0], c[1]) + h, c[1]), new THREE.Vector3(p[0], gy(p[0], p[1]) + tgtH, p[1])); };
    const roadPt = (p: XZ) => { let best: XZ = p, d = Infinity; for (const s of env.streets) for (const l of s.furniture.lights) { const q = Math.hypot(l.x - p[0], l.z - p[1]); if (q < d) { d = q; best = [l.x, l.z]; } } return best; };
    const streetView = (name: string, k = 0.3) => {
      const st = env.streets.filter((s) => s.name === name).sort((a, b) => b.length - a.length)[0] ?? env.streets[0];
      const L = st.furniture.lights[Math.floor(st.furniture.lights.length * k)] ?? st.furniture.lights[0];
      const d: XZ = [Math.sin(L.yaw), Math.cos(L.yaw)]; // toward the road
      const p: XZ = [L.x + d[0] * 4.5, L.z + d[1] * 4.5], al: XZ = [-d[1], d[0]];
      look(new THREE.Vector3(p[0], gy(p[0], p[1]) + 1.7, p[1]), new THREE.Vector3(p[0] + al[0] * 40, gy(p[0], p[1]) + 3, p[1] + al[1] * 40));
    };
    (w as unknown as { __geoDistrictDebug: unknown }).__geoDistrictDebug = { state: () => ({ cam: camera.position.toArray().map((x) => Math.round(x)), boxes: assets.cells.slice(0, 3).map((c) => [c.cell, c.box.min.toArray().map(Math.round), c.box.max.toArray().map(Math.round), Math.round(c.box.distanceToPoint(camera.position))]), near: assets.cells.filter((c) => c.props.visible).map((c) => c.cell), hidden: Array.from(uniforms.uCellHide.value).map((x, i) => (x ? i : -1)).filter((i) => i >= 0) }), far: (on: boolean) => { assets.far.visible = on; assets.farGround.visible = on; } };
    // Street-level flight through the district (QA): along the surfaced centrelines at 1.9 m,
    // 9 m/s, looking 15 m ahead; resolves with every frame time.
    (w as unknown as { __geoDistrictFly: (maxM?: number) => Promise<number[]> }).__geoDistrictFly = (maxM = 900) => {
      const runs = [...env.streets].sort((a, b) => b.length - a.length);
      const path: XZ[] = [];
      let total = 0;
      for (const st of runs) {
        if (total > maxM) break;
        const pts = st.points;
        const L = pts.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
        if (L < 120) continue;
        path.push(...pts); total += L;
        path.push([NaN, NaN]); // jump between streets
      }
      const segs: { a: XZ; b: XZ; L: number }[] = [];
      for (let i = 1; i < path.length; i++) if (!Number.isNaN(path[i][0]) && !Number.isNaN(path[i - 1][0])) segs.push({ a: path[i - 1], b: path[i], L: Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]) });
      const len = segs.reduce((t, s) => t + s.L, 0);
      const at = (d: number): XZ => { for (const s of segs) { if (d <= s.L) { const f = d / s.L; return [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1] + (s.b[1] - s.a[1]) * f]; } d -= s.L; } const e = segs[segs.length - 1].b; return e; };
      return new Promise((resolve) => {
        const dts: number[] = [];
        let d = 0, last = performance.now();
        const step = () => {
          const now = performance.now(), dt = now - last; last = now; dts.push(dt);
          d += 9 * Math.min(dt, 100) / 1000;
          const p = at(d), q = at(Math.min(len, d + 15));
          camera.position.set(p[0], gy(p[0], p[1]) + 1.9, p[1]);
          camera.lookAt(q[0], gy(q[0], q[1]) + 1.6, q[1]);
          if (controls) controls.target.set(q[0], gy(q[0], q[1]) + 1.6, q[1]);
          if (d < len) requestAnimationFrame(step); else resolve(dts);
        };
        requestAnimationFrame(step);
      });
    };
    w.__geoDistrictLook = (v: string) => {
      if (v === 'overview') { const c: XZ = [-1650, -1300]; look(new THREE.Vector3(c[0] - 260, 260, c[1] + 300), new THREE.Vector3(c[0], 0, c[1])); }
      else if (v === 'main-road') streetView('Aminu Kano Crescent', 0.4);
      else if (v === 'residential') streetView('Monrovia Street', 0.5);
      else if (v === 'residential-2') streetView('Kade Street', 0.5);
      else if (v === 'furniture') streetView('Malabo Street', 0.5);
      else if (v === 'vegetation') { const st = [...env.streets].sort((a, b) => b.veg.trees.length / b.length - a.veg.trees.length / a.length)[0]; const t = st.veg.trees[Math.floor(st.veg.trees.length / 2)]; eye([t.x, t.z], roadPt([t.x, t.z]), 1.7, 16, 4); }
      else if (v === 'commercial' || v === 'parking') {
        const f = [...env.frontages].sort((a, b) => (v === 'parking' ? b.bays.length - a.bays.length : (b.canopy ? 1 : 0) + b.planters.length - ((a.canopy ? 1 : 0) + a.planters.length)))[0];
        const c: XZ = [(f.paved[0][0] + f.paved[1][0]) / 2, (f.paved[0][1] + f.paved[1][1]) / 2], o: XZ = [(f.paved[2][0] + f.paved[3][0]) / 2, (f.paved[2][1] + f.paved[3][1]) / 2];
        eye(c, o, v === 'parking' ? 6 : 1.7, f.depth + (v === 'parking' ? 10 : 8), 1.5);
      } else if (v === 'gates' || v === 'gates-2') {
        const gs = env.compounds.filter((c) => c.gate && c.apron).sort((a, b) => a.osmId - b.osmId);
        const c = gs[v === 'gates' ? Math.floor(gs.length / 3) : Math.floor((gs.length * 2) / 3)];
        const g = c.gate!;
        const from: XZ = [g.centre[0] + g.out[0] * 9 + g.along[0] * 4, g.centre[1] + g.out[1] * 9 + g.along[1] * 4];
        look(new THREE.Vector3(from[0], gy(from[0], from[1]) + 1.7, from[1]), new THREE.Vector3(g.centre[0], gy(g.centre[0], g.centre[1]) + 1.4, g.centre[1]));
      } else if (v === 'junction') {
        const all = env.streets.flatMap((x) => x.furniture.signs); const s = all[Math.floor(all.length / 2)];
        if (s) look(new THREE.Vector3(s.x + Math.sin(s.yaw) * 10 + Math.cos(s.yaw) * 4, s.y + 2, s.z + Math.cos(s.yaw) * 10 - Math.sin(s.yaw) * 4), new THREE.Vector3(s.x, s.y + 2, s.z));
      } else if (v === 'boutique') { const gl = ((import.meta.env?.DEV ? window : {}) as unknown as { __geoLook?: (i: number, m: string) => void }).__geoLook; if (gl) gl(248402647, 'threequarter'); else eye(boutique, [boutique[0] + 30, boutique[1] + 30], 1.7, 40, 6); }
    };
    return () => { delete (w as Partial<typeof w>).__geoDistrictLook; };
  }, [plan, assets, camera, controls, gy, boutique]);
  if (!show || !assets) return null;
  return (
    <group name="wuse2-district-environment">
      {layers.vegetation && <UploadedTrees sites={assets.trees} />}
      {assets.cells.map((c) => <primitive key={c.cell} object={c.props} />)}
      <primitive object={assets.far} />
      <primitive object={assets.signMesh} />
    </group>
  );
};

/** Street-name signs (post + two blades, OSM names), merged with one canvas atlas: as GEO-3C.1. */
function buildSigns(signs: { x: number; y: number; z: number; yaw: number; names: [string, string]; crossYaw: number | null }[]) {
  const names = [...new Set(signs.flatMap((s) => s.names))];
  const ROW = 128, CW = 640;
  const canvas = document.createElement('canvas');
  canvas.width = CW; canvas.height = ROW * Math.max(1, names.length) + 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8e959a'; ctx.fillRect(0, 0, CW, canvas.height);
  names.forEach((n, i) => {
    const y = i * ROW;
    ctx.fillStyle = '#1d6a3a'; ctx.fillRect(0, y, CW, ROW);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.strokeRect(9, y + 9, CW - 18, ROW - 18);
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let size = 64;
    ctx.font = `700 ${size}px Arial, Helvetica, sans-serif`;
    while (ctx.measureText(n.toUpperCase()).width > CW - 70 && size > 30) { size -= 2; ctx.font = `700 ${size}px Arial, Helvetica, sans-serif`; }
    ctx.fillText(n.toUpperCase(), CW / 2, y + ROW / 2 + 3);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const quad = (pts: THREE.Vector3[], n: THREE.Vector3, u: [number, number][]) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(pts[k].x, pts[k].y, pts[k].z); nor.push(n.x, n.y, n.z); uv.push(...u[k]); } };
  const grey: [number, number][] = [[0.1, 0.005], [0.9, 0.005], [0.9, 0.02], [0.1, 0.02]];
  const boxS = (base: THREE.Vector3, yaw: number, cy: number, sx: number, sy: number, sz: number, uf: [number, number][], uo: [number, number][]) => {
    const rot = new THREE.Matrix4().makeRotationY(yaw);
    const P = (x: number, y: number, z: number) => new THREE.Vector3(x, cy + y, z).applyMatrix4(rot).add(base);
    const N = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(rot).normalize();
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    quad([P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz)], N(0, 0, 1), uf);
    quad([P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz)], N(0, 0, -1), uf);
    quad([P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz)], N(1, 0, 0), uo);
    quad([P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz)], N(-1, 0, 0), uo);
    quad([P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz)], N(0, 1, 0), uo);
  };
  const POST = 2.45, BW = 1.25, BH = 0.25, BT = 0.025;
  for (const sg of signs) {
    const base = new THREE.Vector3(sg.x, sg.y, sg.z);
    boxS(base, sg.yaw, POST / 2, 0.07, POST, 0.07, grey, grey);
    boxS(base, sg.yaw, POST + 0.02, 0.1, 0.04, 0.1, grey, grey);
    sg.names.forEach((n, i) => {
      const row = names.indexOf(n), v0 = 1 - ((row + 1) * ROW) / canvas.height + 0.004, v1 = 1 - (row * ROW) / canvas.height - 0.004;
      const yaw = i === 0 ? sg.yaw : sg.crossYaw != null ? sg.crossYaw + Math.PI / 2 : sg.yaw + Math.PI / 2;
      boxS(base, yaw, POST + 0.04 + BH / 2 + i * (BH + 0.03), BW, BH, BT, [[0, v0], [1, v0], [1, v1], [0, v1]], [[0.02, v1 - 0.01], [0.03, v1 - 0.01], [0.03, v1 - 0.005], [0.02, v1 - 0.005]]);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.2 }));
  m.castShadow = true; m.name = 'district-signs';
  m.userData.map = tex;
  return m;
}
