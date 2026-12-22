import { Suspense, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { physicsWorld } from '../../../engine/physics/collision';
import { playerPlacement } from '../../../engine/playerPlacement';
import { registerInteractable } from '../../../gameplay/interactions';
import { markShadowsDirty } from '../geo/shadowDirty';
import { siteLabel, type ModelSite } from '../modelSites';
import { interiorUrl, loadNav, navGround, type Nav, type XZ } from './modelInteriors';

/**
 * A club drawn with the owner's interior model (modelInteriors.ts). The interior is larger than the club's footprint, so, as in
 * many games, it is a room of its own: under the club, turned as the club is, its roof 6 m below the lowest ground above it.
 * Only the player walks there: its floors are the player's ground (physicsWorld.playerGround), while the street above keeps its
 * own ground for traffic and people. Its walls and furniture are colliders that span only their own heights, so the floors
 * under the feet, the steps and a mezzanine overhead do not block. "Leave" puts the player outside the door again.
 */
const PREFIX = 'modelroom_';
type Frame = { cx: number; cz: number; c: number; s: number; y: number };
const toWorld = (f: Frame, [u, v]: XZ): XZ => [f.cx + u * f.c + v * f.s, f.cz - u * f.s + v * f.c];
const toLocal = (f: Frame, x: number, z: number): XZ => { const dx = x - f.cx, dz = z - f.cz; return [dx * f.c - dz * f.s, dx * f.s + dz * f.c]; };
const keepRef: { current: (() => void) | null } = { current: null };
const VOID = new THREE.MeshBasicMaterial({ color: '#050507', side: THREE.BackSide });

/** The pocket's frame: the club's room centre and turn; its roof 6 m under the lowest ground above it. */
function frameFor(site: ModelSite, nav: Nav): Frame {
  const r = site.room!, c = Math.cos(r.yaw), s = Math.sin(r.yaw), { min, max } = nav.bounds;
  let low = Infinity;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const u = min[0] + ((max[0] - min[0]) * i) / 8, v = min[2] + ((max[2] - min[2]) * j) / 8;
    const g = physicsWorld.getGroundHeight(r.centre[0] + u * c + v * s, r.centre[1] - u * s + v * c);
    if (Number.isFinite(g)) low = Math.min(low, g);
  }
  if (!Number.isFinite(low)) low = 0;
  return { cx: r.centre[0], cz: r.centre[1], c, s, y: low - 6 - max[1] };
}

function Pocket({ site, id, nav, onLeave }: { site: ModelSite; id: string; nav: Nav; onLeave: () => void }) {
  const { scene } = useGLTF(interiorUrl(id));
  const f = useMemo(() => frameFor(site, nav), [site, nav]);
  const model = useMemo(() => {
    const m = scene.clone(true);
    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = false; mesh.receiveShadow = false; // the street's shadows must not fall in here
      // baked and glowing parts keep their colour whatever the time of day (no lights added: the light count stays)
      for (const mat of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]) {
        if (mat.map && !mat.emissiveMap && /baked|neon|djset|tile|interior|lambert/i.test(mat.name)) { mat.emissiveMap = mat.map; mat.emissive = new THREE.Color('#ffffff'); mat.emissiveIntensity = 0.45; }
      }
    });
    return m;
  }, [scene]);
  useLayoutEffect(() => {
    const sp = nav.spots, { min, max } = nav.bounds;
    nav.boxes.forEach(([x0, z0, x1, z1, lo, hi], i) => physicsWorld.addPolygon(`${PREFIX}${i}`, ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as XZ[]).map((q) => toWorld(f, q)), f.y + lo, f.y + hi, 'Wall'));
    const corners = ([[min[0], min[2]], [max[0], min[2]], [max[0], max[2]], [min[0], max[2]]] as XZ[]).map((q) => toWorld(f, q));
    const xs = corners.map((q) => q[0]), zs = corners.map((q) => q[1]);
    const ceiling = { min: new THREE.Vector2(Math.min(...xs), Math.min(...zs)), max: new THREE.Vector2(Math.max(...xs), Math.max(...zs)), y: f.y + sp.ceiling - 0.25 };
    physicsWorld.ceilings.push(ceiling);
    const inside = (x: number, z: number) => { const [u, v] = toLocal(f, x, z); return u >= min[0] && u <= max[0] && v >= min[2] && v <= max[2]; };
    let floor = f.y + sp.floor; // the player's last floor here: the camera stays above it
    const playerGround = (x: number, z: number, y: number) => {
      if (!inside(x, z)) return null;
      const [u, v] = toLocal(f, x, z), g = navGround(nav, u, v, y - f.y);
      if (g == null) return null;
      floor = f.y + g;
      return floor;
    };
    let prevCam = physicsWorld.cameraFloor;
    const camFloor = (x: number, z: number) => (inside(x, z) ? floor + 0.45 : prevCam ? prevCam(x, z) : 0.4);
    const set = () => {
      if (physicsWorld.playerGround !== playerGround) physicsWorld.playerGround = playerGround;
      if (physicsWorld.cameraFloor !== camFloor) { prevCam = physicsWorld.cameraFloor; physicsWorld.cameraFloor = camFloor; }
    };
    set();
    keepRef.current = set; // the district may set its samplers again while the player is in here: stay on top of them
    const at = (q: XZ) => () => toWorld(f, q);
    const offs = [
      registerInteractable({ id: `${PREFIX}leave`, label: () => `Leave ${siteLabel(site)}`, icon: '🚪', s: 0, u: 0, radius: 1.6, priority: 20, location: 'wuse-2', at: at(sp.leave), run: () => { onLeave(); return {}; } }),
      registerInteractable({ id: `${PREFIX}counter`, label: () => `${siteLabel(site)}: Bar`, icon: '🍸', s: 0, u: 0, radius: 1.8, priority: 12, location: 'wuse-2', at: at(sp.bar), run: () => ({ open: { kind: 'service', placeId: site.id } }) }),
    ];
    const [ax, az] = toWorld(f, [sp.arrive[0], sp.arrive[1]]);
    playerPlacement.requestWithCamera({ x: ax, y: f.y + sp.floor, z: az, yaw: site.room!.yaw + sp.arrive[2] });
    markShadowsDirty();
    if (import.meta.env?.DEV) (window as unknown as { __siteRoom?: unknown }).__siteRoom = { id: site.id, interior: id, y: f.y + sp.floor, entry: [ax, az], exit: toWorld(f, sp.leave), counter: toWorld(f, sp.bar), w: max[0] - min[0], d: max[2] - min[2], pieces: nav.boxes.length };
    return () => {
      offs.forEach((o) => o());
      keepRef.current = null;
      physicsWorld.removeById(PREFIX);
      physicsWorld.ceilings = physicsWorld.ceilings.filter((c) => c !== ceiling);
      if (physicsWorld.playerGround === playerGround) physicsWorld.playerGround = null;
      if (physicsWorld.cameraFloor === camFloor) physicsWorld.cameraFloor = prevCam;
      markShadowsDirty();
    };
  }, [site, id, nav, f, onLeave]);
  useFrame(() => keepRef.current?.());
  const { min, max } = nav.bounds, size: [number, number, number] = [max[0] - min[0] + 2, max[1] - min[1] + 2, max[2] - min[2] + 2];
  return (
    <group name={`modelroom-${id}`} position={[f.cx, f.y, f.cz]} rotation={[0, site.room!.yaw, 0]}>
      <primitive object={model} />
      {/* nothing of the ground above shows through a gap */}
      <mesh material={VOID} position={[(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]}><boxGeometry args={size} /></mesh>
    </group>
  );
}

export function ModelRoom({ site, id, onLeave }: { site: ModelSite; id: string; onLeave: () => void }) {
  const [nav, setNav] = useState<Nav | null>(null);
  useEffect(() => {
    let live = true;
    loadNav(id).then((n) => { if (live) setNav(n); }, (e) => { console.warn(e); if (live) onLeave(); });
    return () => { live = false; };
  }, [id, onLeave]);
  if (!nav) return null;
  return <Suspense fallback={null}><Pocket site={site} id={id} nav={nav} onLeave={onLeave} /></Suspense>;
}
