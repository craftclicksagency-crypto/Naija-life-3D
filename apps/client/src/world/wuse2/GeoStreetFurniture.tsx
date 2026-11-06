import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildMassing, emptyMesh, orient, type KitBuilding, type XZ } from './geo/buildingKit';
import { makeGroundY, makeRoadDistance, type TerrainGrid } from './geo/siteFns';
import { FURNITURE, makeLayerTest, planStreetFurniture, type StreetFurniturePlan } from './geo/streetFurniture';
import { markShadowsDirty, markShadowsDirtySoon } from './geo/shadowDirty';

/**
 * GEO-3C.1 sample (dev viewer only, AJESA STREET ONLY, awaiting approval): solar streetlights,
 * utility poles with overhead wires, street-name signs (OSM names), drain grates and driveway
 * slabs, placed by rule (geo/streetFurniture.ts). Low-poly models with vertex colours and shared
 * materials: 5 draw calls (lights and poles instanced; wires, ground details and signs merged).
 * Wires and ground details are hidden beyond 150 m / 120 m. Evidence view: positions ARTISTIC
 * (purple), sign names VERIFIED (green).
 * Test hooks: window.__geoStreet (plan summary), window.__geoStreetLook(view).
 */
const STREET = 'Ajesa Street';
const WIRE_FAR = 150, GROUND_FAR = 120;

import { box, lin, solarLightGeometry, utilityPoleGeometry, type Col } from './geo/furnitureMeshes';
export { solarLightGeometry, utilityPoleGeometry } from './geo/furnitureMeshes';

/** Driveway slabs in the drain channel's concrete (GEO-3A drain colour #bdb6a8). */
const SLAB: Col = lin('#bdb6a8');

interface Props {
  show: boolean;
  evidence: boolean;
  buildings: KitBuilding[];
  roads: { name: string | null; points: XZ[] }[];
  terrain: TerrainGrid;
  roadLayers: Record<string, { pos: number[]; idx: number[] }>;
}

type PlanArgs = Omit<Props, 'show' | 'evidence'>;
let planCache: { args: PlanArgs; out: ReturnType<typeof computeAjesaPlan> } | null = null;
/** The Ajesa Street furniture plan (shared with GEO-3C.2 vegetation, which keeps clear of it); cached per input. */
export function ajesaFurniturePlan(args: PlanArgs) {
  const c = planCache;
  if (c && c.args.buildings === args.buildings && c.args.roads === args.roads && c.args.terrain === args.terrain && c.args.roadLayers === args.roadLayers) return c.out;
  planCache = { args, out: computeAjesaPlan(args) };
  return planCache.out;
}
function computeAjesaPlan({ buildings, roads, terrain, roadLayers }: PlanArgs) {
  {
    const t0 = performance.now();
    const groundY = makeGroundY(terrain);
    const onLayer = makeLayerTest(roadLayers);
    const road = roads.find((r) => r.name === STREET)!;
    const seg = (p: XZ, a: XZ, b: XZ) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dz); };
    const nearestRoad = (p: XZ) => { let best = { d: Infinity, r: road }; for (const r of roads) for (let k = 1; k < r.points.length; k++) { const d = seg(p, r.points[k - 1], r.points[k]); if (d < best.d) best = { d, r }; } return best.r; };
    // Junction nodes, the other roads' names (OSM) and their direction at the node (for sign blades).
    const junctions = road.points.map((p, i) => {
      const others = roads.filter((r) => r !== road && r.points.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5));
      const withDirs = others.map((r) => {
        const k = r.points.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5);
        const o = r.points[k + 1] ?? r.points[k - 1];
        if (!o) return null;
        const L = Math.hypot(o[0] - p[0], o[1] - p[1]) || 1;
        return [(o[0] - p[0]) / L, (o[1] - p[1]) / L] as XZ;
      });
      return { index: i, with: others.map((r) => r.name), withDirs };
    }).filter((j) => j.with.length);
    const opt = { groundY, roadDistance: makeRoadDistance(roads) };
    const near = buildings.filter((b) => b.footprint.some((q) => road.points.slice(1).some((p, k) => seg(q, road.points[k], p) < 60))).map((b) => {
      const m = buildMassing(b, opt, emptyMesh(), emptyMesh());
      const f = orient(b.footprint), i = m.frontEdge, a = f[i], c = f[(i + 1) % f.length];
      const mid: XZ = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
      return { osmId: b.osmId, footprint: b.footprint, top: b.height == null ? null : m.top, groundY: m.floor0, frontToward: b.height != null && nearestRoad(mid) === road ? mid : null };
    });
    const p = planStreetFurniture({ name: STREET, points: road.points, widthM: 7, junctions, buildings: near, groundY, onLayer });
    const xs = road.points.map((q) => q[0]), zs = road.points.map((q) => q[1]);
    return { p, ms: performance.now() - t0, min: [Math.min(...xs) - 10, Math.min(...zs) - 10] as XZ, max: [Math.max(...xs) + 10, Math.max(...zs) + 10] as XZ, road, junctions, near, groundY, onLayer };
  }
}

export const GeoStreetFurniture: React.FC<Props> = ({ show, evidence, buildings, roads, terrain, roadLayers }) => {
  const plan = useMemo(() => ajesaFurniturePlan({ buildings, roads, terrain, roadLayers }), [buildings, roads, terrain, roadLayers]);

  const assets = useMemo(() => {
    const p: StreetFurniturePlan = plan.p;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
    const inst = (geo: THREE.BufferGeometry, items: { x: number; y: number; z: number; yaw: number }[]) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
      const o = new THREE.Object3D();
      items.forEach((it, k) => { o.position.set(it.x, it.y, it.z); o.rotation.set(0, it.yaw, 0); o.updateMatrix(); m.setMatrixAt(k, o.matrix); });
      m.count = items.length;
      m.castShadow = true; m.receiveShadow = true;
      m.computeBoundingSphere();
      return m;
    };
    const lights = inst(solarLightGeometry(), p.lights);
    const poles = inst(utilityPoleGeometry(), p.poles);
    // Wires: thin cross-shaped ribbons along each conductor (one merged mesh, unlit dark).
    const wPos: number[] = [];
    for (const w of p.wires) for (let i = 1; i < w.points.length; i++) {
      const a = w.points[i - 1], b = w.points[i], r = 0.009;
      const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, px = -dz / L * r, pz = dx / L * r;
      wPos.push(a[0] + px, a[1], a[2] + pz, b[0] + px, b[1], b[2] + pz, b[0] - px, b[1], b[2] - pz, a[0] + px, a[1], a[2] + pz, b[0] - px, b[1], b[2] - pz, a[0] - px, a[1], a[2] - pz);
      wPos.push(a[0], a[1] + r, a[2], b[0], b[1] + r, b[2], b[0], b[1] - r, b[2], a[0], a[1] + r, a[2], b[0], b[1] - r, b[2], a[0], a[1] - r, a[2]);
    }
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
    wireGeo.computeBoundingSphere();
    const wireMat = new THREE.MeshBasicMaterial({ color: '#2e2e2e', side: THREE.DoubleSide });
    // Ground details, merged (they never move). The drain channel surface is 0.05 m above the road,
    // the sidewalk 0.15 m (GEO-3A profile): grates sit 2 mm proud of the channel, slabs flush with the sidewalk.
    const ground: THREE.BufferGeometry[] = [];
    const place = (g: THREE.BufferGeometry, it: { x: number; y: number; z: number; yaw: number }) => { g.rotateY(it.yaw); g.translate(it.x, it.y, it.z); return g; };
    const DRAIN_TOP = 0.05, WALK_TOP = 0.15;
    for (const it of p.grates) {
      // cast-iron frame, dark slots, and seven bars level with the frame
      ground.push(place(box(FURNITURE.grate.width, 0.02, FURNITURE.grate.length, 0, DRAIN_TOP - 0.008, 0, lin('#3a3936')), it));
      ground.push(place(box(FURNITURE.grate.width - 0.06, 0.004, FURNITURE.grate.length - 0.06, 0, DRAIN_TOP + 0.002, 0, lin('#141414')), it));
      for (let k = -3; k <= 3; k++) ground.push(place(box(FURNITURE.grate.width - 0.06, 0.006, 0.035, 0, DRAIN_TOP + 0.003, k * 0.115, lin('#4a4844')), it));
    }
    for (const it of p.slabs) {
      // Three precast culvert slabs with 1 cm joints, spanning gutter, drain and stone kerb.
      const w = it.across[1] - it.across[0] + 0.02, piece = (FURNITURE.slab.length - 0.02) / 3;
      for (let k = -1; k <= 1; k++) ground.push(place(box(w, WALK_TOP - 0.02, piece, 0, 0.02 + (WALK_TOP - 0.02) / 2 - 0.0005, k * (piece + 0.01), SLAB), it));
    }
    const groundGeo = ground.length ? mergeGeometries(ground)! : new THREE.BufferGeometry();
    groundGeo.computeBoundingSphere();
    // Own material instance (same program) with a small polygon offset: the grates lie 2 mm above the channel.
    const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.receiveShadow = true;
    // Signs: galvanised post with the two name blades mounted on top (the post never crosses the text):
    // this street's blade parallel to it, the cross street's blade along the cross street (OSM direction).
    const names = [...new Set(p.signs.flatMap((s) => s.names))];
    const ROW = 128, CW = 640;
    const canvas = document.createElement('canvas');
    canvas.width = CW; canvas.height = ROW * Math.max(1, names.length) + 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#8e959a'; ctx.fillRect(0, 0, CW, canvas.height); // bottom strip: galvanised grey for the post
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
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true;
    const sPos: number[] = [], sNor: number[] = [], sUv: number[] = [];
    const quad = (pts: THREE.Vector3[], n: THREE.Vector3, uv: [number, number][]) => {
      for (const k of [0, 1, 2, 0, 2, 3]) { sPos.push(pts[k].x, pts[k].y, pts[k].z); sNor.push(n.x, n.y, n.z); sUv.push(...uv[k]); }
    };
    const grey: [number, number][] = [[0.1, 0.005], [0.9, 0.005], [0.9, 0.02], [0.1, 0.02]];
    /** Axis-aligned box in a local frame (rotation yaw about the base), all faces with the given uvs. */
    const boxS = (base: THREE.Vector3, yaw: number, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, uvFront: [number, number][], uvOther: [number, number][]) => {
      const rot = new THREE.Matrix4().makeRotationY(yaw);
      const P = (x: number, y: number, z: number) => new THREE.Vector3(cx + x, cy + y, cz + z).applyMatrix4(rot).add(base);
      const N = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(rot).normalize();
      const hx = sx / 2, hy = sy / 2, hz = sz / 2;
      quad([P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz)], N(0, 0, 1), uvFront);
      quad([P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz)], N(0, 0, -1), uvFront);
      quad([P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz)], N(1, 0, 0), uvOther);
      quad([P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz)], N(-1, 0, 0), uvOther);
      quad([P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz)], N(0, 1, 0), uvOther);
      quad([P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz)], N(0, -1, 0), uvOther);
    };
    const POST = 2.45, BW = 1.25, BH = 0.25, BT = 0.025;
    for (const sg of p.signs) {
      const base = new THREE.Vector3(sg.x, sg.y, sg.z);
      boxS(base, sg.yaw, 0, POST / 2, 0, 0.07, POST, 0.07, grey, grey); // post
      boxS(base, sg.yaw, 0, POST + 0.02, 0, 0.1, 0.04, 0.1, grey, grey); // cap and blade bracket
      sg.names.forEach((n, i) => {
        const row = names.indexOf(n), v0 = 1 - ((row + 1) * ROW) / canvas.height + 0.004, v1 = 1 - (row * ROW) / canvas.height - 0.004;
        const face: [number, number][] = [[0, v0], [1, v0], [1, v1], [0, v1]];
        const edge: [number, number][] = [[0.02, v1 - 0.01], [0.03, v1 - 0.01], [0.03, v1 - 0.005], [0.02, v1 - 0.005]]; // white border
        // first blade along this street (local x), second along the cross street
        const yaw = i === 0 ? sg.yaw : sg.crossYaw != null ? sg.crossYaw + Math.PI / 2 : sg.yaw + Math.PI / 2;
        boxS(base, yaw, 0, POST + 0.04 + BH / 2 + i * (BH + 0.03), 0, BW, BH, BT, face, edge);
      });
    }
    const signGeo = new THREE.BufferGeometry();
    signGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    signGeo.setAttribute('normal', new THREE.Float32BufferAttribute(sNor, 3));
    signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
    signGeo.computeBoundingSphere();
    const signMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.2 });
    const signs = new THREE.Mesh(signGeo, signMat);
    signs.castShadow = true;
    const evArt = new THREE.MeshBasicMaterial({ color: '#8c5cf5' }), evVer = new THREE.MeshBasicMaterial({ color: '#22a05a' });
    const tris = (g: THREE.BufferGeometry, count = 1) => ((g.index ? g.index.count : g.attributes.position.count) / 3) * count;
    return {
      lights, poles, wires: new THREE.Mesh(wireGeo, wireMat), ground: groundMesh, groundMat, signs, mat, wireMat, signMat, evArt, evVer,
      triangles: { lights: tris(lights.geometry, p.lights.length), poles: tris(poles.geometry, p.poles.length), wires: tris(wireGeo), ground: tris(groundGeo), signs: tris(signGeo) },
    };
  }, [plan]);
  useEffect(() => () => { for (const o of [assets.lights, assets.poles, assets.wires, assets.ground, assets.signs]) o.geometry.dispose(); }, [assets]);
  useEffect(() => { markShadowsDirty(); }, [show, assets]);
  // Evidence colours: positions ARTISTIC, sign names VERIFIED.
  useEffect(() => {
    (assets.lights as THREE.Mesh).material = evidence ? assets.evArt : assets.mat;
    (assets.poles as THREE.Mesh).material = evidence ? assets.evArt : assets.mat;
    (assets.ground as THREE.Mesh).material = evidence ? assets.evArt : assets.groundMat;
    (assets.wires as THREE.Mesh).material = evidence ? assets.evArt : assets.wireMat;
    (assets.signs as THREE.Mesh).material = evidence ? assets.evVer : assets.signMat;
  }, [evidence, assets]);
  // Distance detail: wires and ground details hidden beyond WIRE_FAR / GROUND_FAR (camera height included).
  const state = useRef({ wires: true, ground: true });
  useFrame(({ camera }) => {
    const { min, max } = plan, c = camera.position;
    const d = Math.hypot(Math.max(min[0] - c.x, 0, c.x - max[0]), Math.max(min[1] - c.z, 0, c.z - max[1]), Math.max(0, c.y - 30));
    const w = d < WIRE_FAR, g = d < GROUND_FAR;
    if (w !== state.current.wires || g !== state.current.ground) { state.current = { wires: w, ground: g }; assets.wires.visible = w; assets.ground.visible = g; markShadowsDirtySoon(); }
  });
  const { camera } = useThree();
  const controls = useThree((st) => st.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  useEffect(() => {
    const p = plan.p, pts = plan.road.points;
    const w = (import.meta.env?.DEV ? window : {}) as unknown as { __geoStreet: unknown; __geoStreetLook: (v: string) => void };
    w.__geoStreet = { road: STREET, counts: { lights: p.lights.length, poles: p.poles.length, wireSegments: p.wires.length, signs: p.signs.length, grates: p.grates.length, slabs: p.slabs.length }, signs: p.signs.map((s) => s.names), skipped: p.skipped, truth: p.truth, triangles: assets.triangles, drawCalls: 5, ms: Math.round(plan.ms) };
    const groundY = makeGroundY(terrain);
    w.__geoStreetLook = (v: string) => {
      const along = (k: number) => { const a = pts[k], b = pts[k + 1]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, d: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as XZ }; };
      let pos: THREE.Vector3, tgt: THREE.Vector3;
      if (v === 'overhead') {
        // Close oblique over the middle of the street, so the furniture reads from above.
        const m = pts[Math.floor(pts.length / 2)];
        // Looking from outside the district toward its centre (the benchmark terrain ends behind the street).
        const all = buildings.flatMap((b) => b.footprint), cx = all.reduce((t, q) => t + q[0], 0) / all.length, cz = all.reduce((t, q) => t + q[1], 0) / all.length;
        const dl = Math.hypot(cx - m[0], cz - m[1]) || 1, ux = (cx - m[0]) / dl, uz = (cz - m[1]) / dl;
        pos = new THREE.Vector3(m[0] - ux * 55, groundY(m[0], m[1]) + 45, m[1] - uz * 55); tgt = new THREE.Vector3(m[0] + ux * 20, groundY(m[0], m[1]), m[1] + uz * 20);
      } else if (v === 'sign') {
        const s = p.signs.find((x) => x.names[1] === 'Malabo Street') ?? p.signs[0];
        pos = new THREE.Vector3(s.x + Math.sin(s.yaw) * 6 + Math.cos(s.yaw) * 2.5, s.y + 1.7, s.z + Math.cos(s.yaw) * 6 - Math.sin(s.yaw) * 2.5); tgt = new THREE.Vector3(s.x, s.y + 2.2, s.z);
      } else if (v === 'light' || v === 'pole' || v === 'grate') {
        // Close three-quarter look at one item from the carriageway side, eye 1.7 m.
        const it = v === 'light' ? p.lights[2] : v === 'pole' ? p.poles[3] : p.grates[8];
        const d = v === 'grate' ? 2.2 : 9, side = v === 'grate' ? 1.2 : 4;
        pos = new THREE.Vector3(it.x + Math.sin(it.yaw) * d + Math.cos(it.yaw) * side, (v === 'grate' ? it.y : it.y) + 1.7, it.z + Math.cos(it.yaw) * d - Math.sin(it.yaw) * side);
        tgt = new THREE.Vector3(it.x, it.y + (v === 'grate' ? 0 : v === 'light' ? 5.5 : 6), it.z);
      } else if (v === 'drain') {
        const sl = p.slabs[0] ?? p.grates[3];
        pos = new THREE.Vector3(sl.x + Math.sin(sl.yaw) * 4 + 2.5, sl.y + 1.7, sl.z + Math.cos(sl.yaw) * 4 + 2.5); tgt = new THREE.Vector3(sl.x, sl.y, sl.z);
      } else {
        // street level on the carriageway edge, looking along the street (east or west)
        const k = v === 'street-east' ? 4 : 10, { a, d } = along(k), sgn = v === 'street-east' ? 1 : -1;
        const px = a[0] + -d[1] * 2.5, pz = a[1] + d[0] * 2.5;
        pos = new THREE.Vector3(px, groundY(px, pz) + 1.7, pz); tgt = new THREE.Vector3(px + d[0] * 40 * sgn, groundY(px, pz) + 3, pz + d[1] * 40 * sgn);
      }
      camera.position.copy(pos); camera.lookAt(tgt);
      if (controls) { controls.target.copy(tgt); controls.update(); }
    };
  }, [plan, assets, camera, controls, terrain, buildings]);
  if (!show) return null;
  return (
    <group name="geo3c1-street-furniture">
      <primitive object={assets.lights} />
      <primitive object={assets.poles} />
      <primitive object={assets.wires} />
      <primitive object={assets.ground} />
      <primitive object={assets.signs} />
    </group>
  );
};
