import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { classify, type KitBuilding, type XZ } from './geo/buildingKit';
import type { TerrainGrid } from './geo/siteFns';
import { planVegetation, vegInputFrom, type VegetationPlan } from './geo/vegetation';
import { ajesaFurniturePlan } from './GeoStreetFurniture';
import { markShadowsDirty, markShadowsDirtySoon } from './geo/shadowDirty';

/**
 * GEO-3C.2 sample (dev viewer only, AJESA STREET ONLY, awaiting approval): street trees, palms,
 * shrubs, low hedges and grass patches placed by rule (geo/vegetation.ts). Every placement is
 * ARTISTIC (purple in the Evidence view): OSM maps no vegetation here.
 *
 * Integrated-GPU budget: opaque low-poly crowns (clumps of displaced icosahedra with baked
 * vertex-colour shading: darker underside and interior, lighter sunlit top), no alpha leaf cards,
 * so no transparency sorting and no overdraw from layered cards. One shared Lambert material.
 * Every tree is built from its own seed (branching, clump layout, density, trunk proportions) and
 * merged into street chunks of ~100 m: a near version (full) and a far version (~10 % of the
 * triangles), switched per chunk by distance; chunks give frustum culling. Only near chunks cast
 * shadows. Test hooks: window.__geoVegetation (summary), window.__geoVegLook(view).
 */
const STREET = 'Ajesa Street';
const NEAR = 130, CHUNK = 100;

import { Builder, buildFarTree, buildShrub, buildTree, hash3, tint } from './geo/treeMeshes';
export { Builder, buildFarTree, buildShrub, buildTree, hash3, lin, tint } from './geo/treeMeshes';

/**
 * One shared material for all vegetation: MeshStandardMaterial (so it gets the same sky light as
 * the buildings), fully rough and non-metallic, plus a cheap procedural leaf pattern (a few sines of
 * the world position, no texture) on green surfaces only, faded out with distance so it never
 * shimmers. Opaque: no alpha test, no blending.
 */
function foliageMaterial(ground: boolean) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, ...(ground ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}) });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vVegW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvVegW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vVegW;').replace('#include <color_fragment>', [
      '#include <color_fragment>',
      'float vegLeaf = step(diffuseColor.r * 1.12, diffuseColor.g);',
      'vec3 q = vVegW * vec3(6.3, 7.9, 5.6);',
      'float vn = sin(q.x + 2.1 * sin(q.y * 1.3 + q.z)) * sin(q.z * 1.1 + 1.7 * sin(q.x * 0.9 - q.y)) + 0.5 * sin(q.y * 2.3 + q.x * 1.7 - q.z * 2.1);',
      'float vfade = 1.0 - smoothstep(25.0, 70.0, length(vVegW - cameraPosition));',
      'diffuseColor.rgb *= 1.0 + vegLeaf * vfade * 0.22 * vn;',
    ].join('\n'));
  };
  m.customProgramCacheKey = () => 'geo-veg-v1';
  return m;
}

interface Props {
  show: boolean;
  evidence: boolean;
  buildings: KitBuilding[];
  roads: { name: string | null; points: XZ[] }[];
  terrain: TerrainGrid;
  roadLayers: Record<string, { pos: number[]; idx: number[] }>;
}

/** The Ajesa vegetation plan from the furniture plan's context (same street, junctions and buildings). */
export function ajesaVegetationPlan(args: Omit<Props, 'show' | 'evidence'>): { veg: VegetationPlan; ms: number; furniture: ReturnType<typeof ajesaFurniturePlan> } {
  const f = ajesaFurniturePlan(args);
  const t0 = performance.now();
  const byId = new Map(args.buildings.map((b) => [b.osmId, b]));
  const veg = planVegetation(vegInputFrom({
    name: STREET, points: f.road.points, widthM: 7, junctionIndices: f.junctions.map((j) => j.index),
    near: f.near.map((n) => ({ ...n, archetype: classify(byId.get(n.osmId)!).archetype })),
    furniture: f.p, groundY: f.groundY, onLayer: f.onLayer,
  }));
  return { veg, ms: performance.now() - t0, furniture: f };
}

export const GeoVegetation: React.FC<Props> = ({ show, evidence, buildings, roads, terrain, roadLayers }) => {
  const plan = useMemo(() => ajesaVegetationPlan({ buildings, roads, terrain, roadLayers }), [buildings, roads, terrain, roadLayers]);
  const assets = useMemo(() => {
    const t0 = performance.now();
    const v = plan.veg;
    const mat = foliageMaterial(false), groundMat = foliageMaterial(true);
    const evArt = new THREE.MeshBasicMaterial({ color: '#8c5cf5' });
    // Chunks along the street (by the tree's station s): near (full) and far versions.
    const n = Math.max(1, Math.ceil(Math.max(...v.trees.map((t) => t.s), 1) / CHUNK));
    const chunks: { near: THREE.Mesh; far: THREE.Mesh; box: THREE.Box3; nearTris: number; farTris: number; trees: number }[] = [];
    for (let k = 0; k < n; k++) {
      const trees = v.trees.filter((t) => Math.min(n - 1, Math.floor(t.s / CHUNK)) === k);
      if (!trees.length) continue;
      const Bn = new Builder(), Bf = new Builder();
      for (const t of trees) { buildTree(Bn, t); buildFarTree(Bf, t); }
      const near = new THREE.Mesh(Bn.geometry(), mat), far = new THREE.Mesh(Bf.geometry(), mat);
      near.castShadow = true; near.receiveShadow = true; far.receiveShadow = true;
      near.name = `veg-near-${k}`; far.name = `veg-far-${k}`;
      far.visible = false;
      chunks.push({ near, far, box: near.geometry.boundingBox!.clone(), nearTris: Bn.triangles, farTris: Bf.triangles, trees: trees.length });
    }
    // Ground planting (shrubs, topiaries, hedges, grass patches): one merged mesh, near only.
    const G = new Builder();
    for (const s of v.shrubs) buildShrub(G, s);
    for (const h of v.hedges) {
      const dx = h.b[0] - h.a[0], dz = h.b[2] - h.a[2], L = Math.hypot(dx, dz);
      const g = new THREE.BoxGeometry(L, h.height, h.width, Math.max(2, Math.round(L / 0.6)), 2, 2);
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        if (y > -h.height / 2 + 0.01) { const k = (hash3(x, y, z, h.seed) - 0.5) * 0.1; P.setXYZ(i, x, y + k, z * (1 + k)); }
      }
      g.computeVertexNormals();
      g.translate(0, h.height / 2, 0);
      g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.atan2(dz, dx)).setPosition((h.a[0] + h.b[0]) / 2, Math.min(h.a[1], h.b[1]), (h.a[2] + h.b[2]) / 2));
      const leaf = tint('#465f32', (h.seed % 100) / 100);
      G.add(g, (p, nn) => { const k = (0.58 + 0.3 * Math.max(0, nn.y)) * (0.9 + 0.2 * hash3(p.x * 3, p.y * 3, p.z * 3, h.seed)); return [leaf[0] * k, leaf[1] * k, leaf[2] * k]; });
    }
    const groundTris0 = G.triangles;
    for (const pa of v.patches) {
      const g = new THREE.BufferGeometry();
      const q = pa.points;
      g.setAttribute('position', new THREE.Float32BufferAttribute([...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]], 3));
      g.computeVertexNormals();
      if (g.attributes.normal.getY(0) < 0) { g.setAttribute('position', new THREE.Float32BufferAttribute([...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]], 3)); g.computeVertexNormals(); }
      const c = tint('#6d7547', (pa.seed % 100) / 100); // dry-season grass, muted
      G.add(g, (p) => { const k = 0.85 + 0.25 * hash3(p.x, 0, p.z, pa.seed); return [c[0] * k, c[1] * k, c[2] * k]; });
    }
    const ground = new THREE.Mesh(G.geometry(), groundMat);
    ground.receiveShadow = true; ground.castShadow = true; ground.name = 'veg-ground';
    const tri = {
      treesNear: chunks.reduce((s, c) => s + c.nearTris, 0), treesFar: chunks.reduce((s, c) => s + c.farTris, 0),
      planting: groundTris0, patches: G.triangles - groundTris0,
    };
    const gbox = ground.geometry.boundingBox ?? new THREE.Box3();
    return { chunks, ground, gbox, mat, groundMat, evArt, triangles: tri, buildMs: performance.now() - t0, lod: [] as boolean[] };
  }, [plan]);
  useEffect(() => () => { for (const c of assets.chunks) { c.near.geometry.dispose(); c.far.geometry.dispose(); } assets.ground.geometry.dispose(); }, [assets]);
  useEffect(() => { markShadowsDirty(); }, [show, assets]);
  useEffect(() => {
    for (const c of assets.chunks) { (c.near as THREE.Mesh).material = evidence ? assets.evArt : assets.mat; (c.far as THREE.Mesh).material = evidence ? assets.evArt : assets.mat; }
    (assets.ground as THREE.Mesh).material = evidence ? assets.evArt : assets.groundMat;
  }, [evidence, assets]);
  // Distance detail per chunk (3D distance to the chunk's box): near within NEAR m, far beyond.
  // per-chunk near/far state on the mesh set (a rebuilt set, e.g. StrictMode, starts undecided)
  useFrame(({ camera }) => {
    let changed = false;
    assets.chunks.forEach((c, k) => {
      const near = c.box.distanceToPoint(camera.position) < NEAR;
      if (assets.lod[k] !== near) { assets.lod[k] = near; c.near.visible = near; c.far.visible = !near; changed = true; }
    });
    const g = assets.gbox.distanceToPoint(camera.position) < NEAR - 20;
    if (assets.ground.visible !== g) { assets.ground.visible = g; changed = true; }
    if (changed) markShadowsDirtySoon();
  });
  const { camera } = useThree();
  const controls = useThree((st) => st.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  useEffect(() => {
    const v = plan.veg;
    const w = (import.meta.env?.DEV ? window : {}) as unknown as { __geoVegetation: unknown; __geoVegLook: (view: string) => void };
    const bySpecies: Record<string, number> = {};
    for (const t of v.trees) bySpecies[t.species] = (bySpecies[t.species] ?? 0) + 1;
    w.__geoVegetation = {
      road: STREET, truth: v.truth,
      counts: { trees: v.trees.length, shrubs: v.shrubs.filter((s) => s.kind === 'shrub').length, topiaries: v.shrubs.filter((s) => s.kind === 'topiary').length, hedges: v.hedges.length, patches: v.patches.length },
      bySpecies, zones: { sidewalk: v.trees.filter((t) => t.zone === 'sidewalk').length, frontage: v.trees.filter((t) => t.zone === 'frontage').length },
      triangles: assets.triangles, chunks: assets.chunks.length, drawCallsMax: assets.chunks.length + 1,
      skipped: v.skipped, ms: Math.round(plan.ms), buildMs: Math.round(assets.buildMs),
      trees: v.trees.map((t) => ({ species: t.species, x: +t.x.toFixed(2), z: +t.z.toFixed(2), height: +t.height.toFixed(2), crown: +t.crown.toFixed(2), zone: t.zone })),
    };
    w.__geoVegLook = (view: string) => {
      const pts = plan.furniture.road.points, gy = plan.furniture.groundY;
      let pos: THREE.Vector3, tgt: THREE.Vector3;
      const tree = view.startsWith('tree-') ? v.trees.filter((t) => t.species === view.slice(5)).sort((a, b) => b.crown - a.crown)[0] : null;
      if (tree) {
        // Close-up from the carriageway: the whole tree in frame, eye 1.7 m.
        const c = pts.reduce((m, q) => { const d = Math.hypot(q[0] - tree.x, q[1] - tree.z); return d < m.d ? { d, q } : m; }, { d: Infinity, q: pts[0] }).q;
        const back = Math.max(11, tree.height * 1.6, tree.crown * 3.4), base = Math.atan2(c[1] - tree.z, c[0] - tree.x);
        // First bearing (from the road side, then swinging round) with no other crown in the line of sight.
        const segD = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => { const ex = bx - ax, ez = bz - az; const u = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez))); return Math.hypot(px - ax - u * ex, pz - az - u * ez); };
        let cam: XZ = [tree.x + Math.cos(base) * back, tree.z + Math.sin(base) * back];
        for (const da of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]) {
          const q: XZ = [tree.x + Math.cos(base + da) * back, tree.z + Math.sin(base + da) * back];
          if (!v.trees.some((o) => o !== tree && segD(o.x, o.z, q[0], q[1], tree.x, tree.z) < o.crown + 0.5)) { cam = q; break; }
        }
        pos = new THREE.Vector3(cam[0], gy(cam[0], cam[1]) + 1.7, cam[1]);
        tgt = new THREE.Vector3(tree.x, tree.y + tree.height * 0.5, tree.z);
      } else if (view === 'residential' || view === 'commercial') {
        // A frontage with planting: the hedge (residential) or the topiaries (commercial).
        const it = view === 'residential' ? (v.hedges[Math.floor(v.hedges.length / 2)] ? { x: (v.hedges[Math.floor(v.hedges.length / 2)].a[0] + v.hedges[Math.floor(v.hedges.length / 2)].b[0]) / 2, z: (v.hedges[Math.floor(v.hedges.length / 2)].a[2] + v.hedges[Math.floor(v.hedges.length / 2)].b[2]) / 2 } : v.trees[0]) : (v.shrubs.find((s) => s.kind === 'topiary') ?? v.trees.find((t) => t.species === 'palm') ?? v.trees[0]);
        const c = pts.reduce((m, q) => { const d = Math.hypot(q[0] - it.x, q[1] - it.z); return d < m.d ? { d, q } : m; }, { d: Infinity, q: pts[0] }).q;
        const dx = c[0] - it.x, dz = c[1] - it.z, L = Math.hypot(dx, dz) || 1;
        pos = new THREE.Vector3(it.x + (dx / L) * 13 + (-dz / L) * 6, gy(it.x, it.z) + 1.7, it.z + (dz / L) * 13 + (dx / L) * 6);
        tgt = new THREE.Vector3(it.x, gy(it.x, it.z) + 2.2, it.z);
      } else {
        // street-east, street-west, sign (junction), overhead: the GEO-3C.1 cameras
        ((import.meta.env?.DEV ? window : {}) as unknown as { __geoStreetLook: (x: string) => void }).__geoStreetLook(view);
        if (view === 'sign') {
          // step back from the sign so the corner, the sign and the nearest trees are in frame
          const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
          camera.position.addScaledVector(dir, -9); camera.position.y += 1.5;
          if (controls) controls.update();
        }
        return;
      }
      camera.position.copy(pos); camera.lookAt(tgt);
      if (controls) { controls.target.copy(tgt); controls.update(); }
    };
  }, [plan, assets, camera, controls]);
  if (!show) return null;
  return (
    <group name="geo3c2-vegetation">
      {assets.chunks.map((c) => <React.Fragment key={c.near.name}><primitive object={c.near} /><primitive object={c.far} /></React.Fragment>)}
      <primitive object={assets.ground} />
    </group>
  );
};
