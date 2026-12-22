/**
 * Builds GEO-3B.2 near-detail geometry off the main thread (dev viewer only), one map cell at a
 * time, and returns merged typed arrays (transferred, not copied). Same pure modules and site
 * functions as the viewer, so results are identical to a main-thread build.
 */
import { buildMassing, emptyMesh, type KitBuilding, type MeshArrays } from './buildingKit';
import { buildNearDetail, emptyDetail, type SimpleMesh } from './buildingDetail';
import { assembleGlbFacade, parseGlb } from './glbFacade';
import { emptySimple } from './meshOps';
import { makeGroundY, makeRoadDistance, makeRoadSurfaceTest, type TerrainGrid, type XZ } from './siteFns';

let buildings = new Map<number, KitBuilding>();
let opt: { groundY: (x: number, z: number) => number; roadDistance: (mid: XZ, n: XZ) => number; onRoadSurface: (x: number, z: number) => boolean } | null = null;

const KIT_KEYS = ['position', 'normal', 'uv', 'uv2', 'tangent', 'p1', 'p2', 'tint', 'trim'] as const;

function packKit(a: MeshArrays) {
  const out: Record<string, Float32Array | Uint32Array> = {};
  for (const k of KIT_KEYS) out[k] = new Float32Array(a[k]);
  out.index = new Uint32Array(a.index);
  return out;
}
function packSimple(a: SimpleMesh) {
  return { position: new Float32Array(a.position), normal: new Float32Array(a.normal), color: new Float32Array(a.color), index: new Uint32Array(a.index) };
}

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === 'init') {
    buildings = new Map((msg.buildings as KitBuilding[]).map((b) => [b.osmId, b]));
    opt = { groundY: makeGroundY(msg.terrain as TerrainGrid), roadDistance: makeRoadDistance(msg.roads as { points: XZ[] }[]), onRoadSurface: makeRoadSurfaceTest(msg.roadLayers) };
    return;
  }
  if (msg.type === 'glb' && opt) {
    const t0 = performance.now(), o = opt, buf = await (await fetch(msg.url as string)).arrayBuffer(), glb = parseGlb(buf);
    const targets = [...buildings.values()].map((b) => ({ b, m: buildMassing(b, o, emptyMesh(), emptyMesh()) }));
    const set = (lod: 'near' | 'far') => {
      const out = { walls: emptyMesh(), roofs: emptyMesh(), metal: emptySimple(), glass: emptySimple(), interior: emptySimple() };
      const reports = targets.map(({ b, m }) => ({ osmId: b.osmId, ...assembleGlbFacade(b, m, o, glb, out, lod) }));
      return { parts: { walls: packKit(out.walls), roofs: packKit(out.roofs), metal: packSimple(out.metal), glass: packSimple(out.glass), interior: packSimple(out.interior) }, reports };
    };
    const near = set('near'), far = set('far');
    const transfer = [near, far].flatMap((s) => Object.values(s.parts).flatMap((g) => Object.values(g).map((v) => v.buffer)));
    const source = { nodes: glb.nodes, meshes: glb.meshes, materials: glb.materials, images: glb.images, textures: glb.textures, generator: glb.generator, bytes: buf.byteLength };
    (self as unknown as Worker).postMessage({ type: 'glb', near, far, source, ms: performance.now() - t0 }, transfer);
    return;
  }
  if (msg.type === 'cell' && opt) {
    const t0 = performance.now();
    const d = emptyDetail();
    for (const id of msg.ids as number[]) {
      const b = buildings.get(id);
      if (!b || b.height == null) continue;
      const m = buildMassing(b, opt, emptyMesh(), emptyMesh());
      buildNearDetail(b, m, opt, d, { near: true, always: false });
    }
    const walls = packKit(d.walls), metal = packSimple(d.metal), glass = packSimple(d.glass), interior = packSimple(d.interior);
    const transfer = [walls, metal, glass, interior].flatMap((g) => Object.values(g).map((v) => v.buffer));
    (self as unknown as Worker).postMessage({ type: 'cell', key: msg.key, walls, metal, glass, interior, ms: performance.now() - t0 }, transfer);
  }
};
