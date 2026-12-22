import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { districtById } from '@naija-life/shared';
import { physicsWorld } from '../../engine/physics/collision';
import { mapData } from '../mapDataLoader';
import { tileIndex } from '../wuse2/tiles/tileData';
import { AD_SLOTS, adAtlas, refreshAds, slotUV } from './billboardAds';

/**
 * Roadside billboards on Wuse II's main roads (owner, 22 Dec 2026: "add billboards on the roads"; they show the game's own
 * adverts and the owner's, never a real company's).
 *
 * Placed by rule, not from survey data: one board about every 240 m along each trunk, primary, secondary and tertiary road
 * of the street map, set back from the carriageway, alternating sides, clear of junctions, other roads and buildings.
 * They are not real billboards and are never described as real.
 *
 * Cost: the boards near the camera (within VIEW_M) are drawn as instances (posts, frames and one mesh per advert slot,
 * all sharing one advert texture); no lights are added. Their posts are solid.
 */
const MAIN = new Set(['trunk', 'primary', 'secondary', 'tertiary']);
const SPACING_M = 240;
const FIRST_M = 90;
const END_CLEAR_M = 40;
const SETBACK_M = 7;
const JUNCTION_CLEAR_M = 32;
const VIEW_M = 380;
const MAX_SHOWN = 48;
const PANEL_W = 8, PANEL_H = 4, POST_H = 6, POST_GAP = 2.6;

interface Site { id: number; x: number; z: number; yaw: number; slot: number }
type XZ = [number, number];
interface Road { highway: string; width?: number; widthM?: number; xz?: XZ[]; points?: XZ[] }
interface Box { min: XZ; max: XZ }

/** Distance from p to segment ab. */
function segDist(px: number, pz: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L));
  return Math.hypot(px - (a[0] + t * dx), pz - (a[1] + t * dz));
}

/** The board sites along the main roads (pure: the same data gives the same boards). */
export function planBillboards(roads: Road[], boxes: Box[]): Site[] {
  const lines = roads.map((r) => ({ hw: r.highway, w: r.width ?? r.widthM ?? 7, pts: (r.xz ?? r.points ?? []) as XZ[] })).filter((r) => r.pts.length > 1);
  // coarse grid of every road segment, to keep boards off other roads and away from junctions
  const CELL = 64;
  const grid = new Map<string, { a: XZ; b: XZ; w: number; road: number }[]>();
  lines.forEach((r, ri) => {
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i];
      const x0 = Math.floor((Math.min(a[0], b[0]) - 20) / CELL), x1 = Math.floor((Math.max(a[0], b[0]) + 20) / CELL);
      const z0 = Math.floor((Math.min(a[1], b[1]) - 20) / CELL), z1 = Math.floor((Math.max(a[1], b[1]) + 20) / CELL);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const k = `${gx},${gz}`;
        let cell = grid.get(k);
        if (!cell) grid.set(k, (cell = []));
        cell.push({ a, b, w: r.w, road: ri });
      }
    }
  });
  const near = (x: number, z: number) => grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? [];
  const inBuilt = (x: number, z: number) => boxes.some((b) => x >= b.min[0] + 10 && x <= b.max[0] - 10 && z >= b.min[1] + 10 && z <= b.max[1] - 10);
  const sites: Site[] = [];
  let n = 0;
  lines.forEach((r, ri) => {
    if (!MAIN.has(r.hw)) return;
    const cum = [0];
    for (let i = 1; i < r.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]));
    const total = cum[cum.length - 1];
    for (let s = FIRST_M; s <= total - END_CLEAR_M; s += SPACING_M) {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const a = r.pts[i - 1], b = r.pts[i];
      const segL = cum[i] - cum[i - 1] || 1;
      const t = (s - cum[i - 1]) / segL;
      const cx = a[0] + (b[0] - a[0]) * t, cz = a[1] + (b[1] - a[1]) * t;
      const dx = (b[0] - a[0]) / segL, dz = (b[1] - a[1]) / segL;
      // junction: another road's centreline passes close to this point of the road
      if (near(cx, cz).some((g) => g.road !== ri && segDist(cx, cz, g.a, g.b) < JUNCTION_CLEAR_M)) continue;
      const side = n % 2 === 0 ? 1 : -1;
      const off = r.w / 2 + SETBACK_M;
      // right-hand normal of the road direction (x east, z south)
      const x = cx - dz * off * side, z = cz + dx * off * side;
      if (!inBuilt(x, z)) continue;
      // the board and its posts stay clear of every carriageway (its own included)
      const clear = near(x, z).every((g) => segDist(x, z, g.a, g.b) > g.w / 2 + PANEL_W / 2 + 0.5 || (g.road === ri && segDist(x, z, g.a, g.b) > g.w / 2 + 3));
      if (!clear) continue;
      // the panel faces along the road (seen by traffic both ways), turned a little towards the carriageway
      const yaw = Math.atan2(dx, dz) + side * 0.3;
      sites.push({ id: n, x, z, yaw, slot: ((n * 5) + (ri % 3)) % AD_SLOTS });
      n++;
    }
  });
  return sites;
}

interface Shared { post: THREE.BufferGeometry; frame: THREE.BufferGeometry; screens: THREE.BufferGeometry[]; postMat: THREE.Material; frameMat: THREE.Material; screenMat: THREE.MeshStandardMaterial }
let shared: Shared | null = null;
function assets(): Shared {
  if (shared) return shared;
  const post = new THREE.CylinderGeometry(0.16, 0.2, POST_H, 8);
  post.translate(0, POST_H / 2, 0);
  const frame = new THREE.BoxGeometry(PANEL_W + 0.4, PANEL_H + 0.4, 0.3);
  frame.translate(0, POST_H + PANEL_H / 2, 0);
  const screens = Array.from({ length: AD_SLOTS }, (_, i) => {
    const g = new THREE.PlaneGeometry(PANEL_W, PANEL_H);
    const [u0, v0, u1, v1] = slotUV(i);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) ? u1 : u0, uv.getY(k) ? v1 : v0);
    g.translate(0, POST_H + PANEL_H / 2, 0.16);
    g.userData.shared = true;
    return g;
  });
  [post, frame].forEach((g) => { g.userData.shared = true; });
  const tex = adAtlas();
  const postMat = new THREE.MeshStandardMaterial({ color: '#2b3440', roughness: 0.5, metalness: 0.6 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#11161d', roughness: 0.55, metalness: 0.35 });
  const screenMat = new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.45, roughness: 0.4 });
  [postMat, frameMat, screenMat].forEach((m) => { m.userData.shared = true; });
  shared = { post, frame, screens, postMat, frameMat, screenMat };
  return shared;
}

const COLLIDER = 'billboard:';

export function RoadBillboards() {
  const [sites, setSites] = useState<Site[] | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([mapData.streets('wuse-2.json'), tileIndex()]).then(([s, index]) => {
      if (!live) return;
      const w = districtById('wuse-2')!.bounds!;
      const boxes: Box[] = [{ min: w.min as XZ, max: w.max as XZ }, ...index.map((e) => e.bounds as Box)];
      setSites(planBillboards(s.roads as Road[], boxes));
    }).catch(() => { /* no street map: no boards */ });
    return () => { live = false; physicsWorld.removeById(COLLIDER); };
  }, []);
  if (!sites?.length) return null;
  return <BoardInstances sites={sites} />;
}

function BoardInstances({ sites }: { sites: Site[] }) {
  const a = useMemo(assets, []);
  const camera = useThree((s) => s.camera);
  const posts = useRef<THREE.InstancedMesh>(null);
  const frames = useRef<THREE.InstancedMesh>(null);
  const screens = useRef<(THREE.InstancedMesh | null)[]>([]);
  const solid = useRef(new Set<number>());
  const next = useRef(0);
  const m = useMemo(() => ({ mat: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(1, 1, 1), up: new THREE.Vector3(0, 1, 0) }), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (t < next.current) return;
    next.current = t + 0.5;
    refreshAds();
    const cx = camera.position.x, cz = camera.position.z;
    const shown = sites
      .map((s) => ({ s, d: Math.hypot(s.x - cx, s.z - cz) }))
      .filter((v) => v.d < VIEW_M && physicsWorld.isInsideBounds(v.s.x, v.s.z, -4))
      .sort((p, q) => p.d - q.d)
      .slice(0, MAX_SHOWN);
    const counts = new Array(AD_SLOTS).fill(0);
    let nPost = 0, nFrame = 0;
    for (const { s } of shown) {
      const y = physicsWorld.getGroundHeight(s.x, s.z);
      if (!Number.isFinite(y)) continue;
      const ox = Math.cos(s.yaw) * POST_GAP, oz = -Math.sin(s.yaw) * POST_GAP;
      // a building or wall where the board would stand: no board (posts not yet solid are not counted)
      if (!solid.current.has(s.id) && !physicsWorld.isSpaceFree(s.x, y + 0.5, s.z, PANEL_W / 2, POST_H)) continue;
      if (!solid.current.has(s.id)) {
        solid.current.add(s.id);
        physicsWorld.addCircle(`${COLLIDER}${s.id}a`, s.x + ox, s.z + oz, 0.3, y - 1, y + POST_H, 'Billboard');
        physicsWorld.addCircle(`${COLLIDER}${s.id}b`, s.x - ox, s.z - oz, 0.3, y - 1, y + POST_H, 'Billboard');
      }
      m.q.setFromAxisAngle(m.up, s.yaw);
      for (const k of [1, -1]) {
        m.p.set(s.x + ox * k, y, s.z + oz * k);
        m.mat.compose(m.p, m.q, m.s);
        posts.current?.setMatrixAt(nPost++, m.mat);
      }
      m.p.set(s.x, y, s.z);
      m.mat.compose(m.p, m.q, m.s);
      frames.current?.setMatrixAt(nFrame++, m.mat);
      // front, and the back (turned round) showing the next advert
      const front = screens.current[s.slot];
      front?.setMatrixAt(counts[s.slot]++, m.mat);
      const backSlot = (s.slot + 3) % AD_SLOTS;
      m.q.setFromAxisAngle(m.up, s.yaw + Math.PI);
      m.mat.compose(m.p, m.q, m.s);
      screens.current[backSlot]?.setMatrixAt(counts[backSlot]++, m.mat);
    }
    const done = (im: THREE.InstancedMesh | null | undefined, n: number) => {
      if (!im) return;
      im.count = n;
      im.instanceMatrix.needsUpdate = true;
      if (n) im.computeBoundingSphere();
    };
    done(posts.current, nPost);
    done(frames.current, nFrame);
    screens.current.forEach((im, i) => done(im, counts[i]));
  });

  return (
    <group name="road-billboards">
      <instancedMesh ref={posts} args={[a.post, a.postMat, MAX_SHOWN * 2]} count={0} castShadow frustumCulled={false} />
      <instancedMesh ref={frames} args={[a.frame, a.frameMat, MAX_SHOWN]} count={0} castShadow frustumCulled={false} />
      {a.screens.map((g, i) => (
        <instancedMesh key={i} ref={(el) => { screens.current[i] = el; }} args={[g, a.screenMat, MAX_SHOWN * 2]} count={0} frustumCulled={false} />
      ))}
    </group>
  );
}

export default RoadBillboards;
