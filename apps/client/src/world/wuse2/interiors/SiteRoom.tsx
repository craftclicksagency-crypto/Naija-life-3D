import React, { Suspense, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { physicsWorld } from '../../../engine/physics/collision';
import { playerPlacement } from '../../../engine/playerPlacement';
import { registerInteractable } from '../../../gameplay/interactions';
import { markShadowsDirty } from '../geo/shadowDirty';
import { modelSiteById, siteLabel, type ModelSite } from '../modelSites';
import { roomLayout, roomKindOf, pieceCorners, DOOR_HEIGHT, type Door, type Look, type Piece, type RoomKind, type XZ } from './roomLayout';
import { localPlayerMotion } from '../../../engine/playerMotion';
import { siteInterior } from './siteInterior';
import { kitWallTops } from '../geo/kitWallTops';
import { siteGround } from './siteGround';
import { interiorFor } from './modelInteriors';
import { ModelRoom } from './ModelRoom';
import { FLOOR_TEX, WALL_TEX, texturedMaterial, tiledBox, tiledPlane, wallTex } from './roomTextures';

/**
 * The room of the Wuse II place the player is in (siteInterior.ts), drawn and made solid only while they are in it, as the
 * estate's rooms are (EstateBuildings.tsx): the place's model is hidden meanwhile (Wuse2ModelSites.tsx). Inside the building's
 * footprint, at the ground of its lowest corner: its OSM collider is taken out while the room is in use and put back after,
 * the room's walls and solid furniture are colliders, the floor is the ground and the ceiling holds the camera.
 * "Leave" at the door puts the player outside by the door again.
 */
const PREFIX = 'siteroom_';
type Frame = { cx: number; cz: number; c: number; s: number; y: number };
const toWorld = (f: Frame, [u, v]: XZ): XZ => [f.cx + u * f.c + v * f.s, f.cz - u * f.s + v * f.c];
const toLocal = (f: Frame, x: number, z: number): XZ => { const dx = x - f.cx, dz = z - f.cz; return [dx * f.c - dz * f.s, dx * f.s + dz * f.c]; };

const std = (color: string, roughness = 0.8, metalness = 0, glow = 0.3) => new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive: color, emissiveIntensity: glow, side: THREE.DoubleSide });
const BOX_LOOK: Record<Look, THREE.Material> = {
  counter: std('#d9d2c3', 0.6),
  counterTop: std('#5b3a22', 0.5),
  panel: std('#6b4528', 0.55, 0, 0.25),
  glass: new THREE.MeshStandardMaterial({ color: '#cfe8f3', transparent: true, opacity: 0.25, roughness: 0.1 }),
  atm: std('#3b4652', 0.4, 0.5),
  screen: new THREE.MeshStandardMaterial({ color: '#0f6b4f', emissive: '#19c38a', emissiveIntensity: 0.9 }),
  dance: new THREE.MeshStandardMaterial({ color: '#40206a', emissive: '#9b4dff', emissiveIntensity: 0.8 }),
  booth: std('#24222c', 0.4, 0.3, 0.15),
  speaker: std('#0e0e12', 0.6, 0, 0.05),
  dark: std('#1b1d21', 0.35, 0, 0.1),
  wall: texturedMaterial(WALL_TEX, '#efe6d8', 0.85, 0.35), // inside walls (a flat's bedrooms): the home's walls
};
const DOOR = std('#4a2f1d', 0.6, 0, 0.2);
const INNER_DOOR = std('#8a5a36', 0.6, 0, 0.25), HANDLE = std('#c9c4b8', 0.3, 0.4, 0.2);

/** How near (m) the player comes to a doorway's middle before its door opens, and how fast it turns (radians a second). */
const DOOR_NEAR = 1.9, DOOR_SPEED = 3.2;
/** A flat's inside doors (roomLayout Door): each opens into its room as the player comes near its doorway and closes behind them.
 *  The doors are not solid, so a door can never shut the player in; it is open before they reach it. */
function Doors({ doors, f }: { doors: Door[]; f: Frame }) {
  const refs = React.useRef<(THREE.Group | null)[]>([]);
  const angle = React.useRef(doors.map((d) => d.closed));
  useFrame((_, dt) => {
    const p = localPlayerMotion.position, [u, v] = toLocal(f, p.x, p.z), near = Math.abs(p.y - f.y) < 3;
    doors.forEach((d, i) => {
      const mx = d.hinge[0] + (Math.sin(d.closed) * d.width) / 2, mz = d.hinge[1] + (Math.cos(d.closed) * d.width) / 2;
      const target = near && Math.hypot(u - mx, v - mz) < DOOR_NEAR ? d.open : d.closed, a = angle.current[i];
      const step = Math.min(Math.abs(target - a), DOOR_SPEED * Math.min(dt, 0.1));
      angle.current[i] = a + Math.sign(target - a) * step;
      const g = refs.current[i];
      if (g) g.rotation.y = angle.current[i];
    });
    // for the walkthrough tests: how far open each door is (0 shut, 1 open)
    if (import.meta.env?.DEV) (window as unknown as { __siteDoors?: number[] }).__siteDoors = doors.map((d, i) => Math.round(((angle.current[i] - d.closed) / (d.open - d.closed)) * 100) / 100);
  });
  return (
    <>
      {doors.map((d, i) => (
        <group key={i} ref={(g) => { refs.current[i] = g; }} position={[d.hinge[0], 0, d.hinge[1]]} rotation={[0, d.closed, 0]}>
          <mesh position={[0, DOOR_HEIGHT / 2, d.width / 2]} material={INNER_DOOR} castShadow receiveShadow><boxGeometry args={[0.04, DOOR_HEIGHT - 0.02, d.width - 0.03]} /></mesh>
          <mesh position={[0, 1.0, d.width - 0.12]} material={HANDLE}><boxGeometry args={[0.12, 0.03, 0.03]} /></mesh>
        </group>
      ))}
    </>
  );
}

function Furniture({ p }: { p: Extract<Piece, { kind: 'model' }> }) {
  const { scene } = useGLTF(`/models/furniture/${p.model}.glb`);
  const copy = useMemo(() => { const c = scene.clone(true); c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return c; }, [scene]);
  return <primitive object={copy} position={[p.at[0], p.y ?? 0, p.at[1]]} rotation={[0, p.yaw, 0]} />;
}

/** A wall piece's tiled box: made once per piece and disposed when the room closes (a <primitive> is never disposed by
 * the renderer, and building it inline made a new one on every render: 22 Dec 2026, rooms leaked GPU geometry). */
function WallBox({ size }: { size: [number, number, number] }) {
  const g = useMemo(() => tiledBox(size, WALL_TEX.tile), [size[0], size[1], size[2]]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => () => g.dispose(), [g]);
  return <primitive object={g} attach="geometry" />;
}

function Pieces({ pieces }: { pieces: Piece[] }) {
  return (
    <>
      {pieces.map((p, i) => p.kind === 'box' ? (
        <mesh key={i} position={[p.at[0], (p.y ?? 0) + p.size[1] / 2, p.at[1]]} rotation={[0, p.yaw, 0]} material={BOX_LOOK[p.look]} castShadow receiveShadow>
          {p.look === 'wall' ? <WallBox size={p.size} /> : <boxGeometry args={p.size} />}
        </mesh>
      ) : (
        <Suspense key={i} fallback={null}><Furniture p={p} /></Suspense>
      ))}
    </>
  );
}

/** Floor, four walls and the ceiling (seen from inside and out: nothing of the street shows through), the door, light panels. */
function Shell({ kind, w, d, height, look, lights }: { kind: RoomKind; w: number; d: number; height: number; look: { wall: string; floor: string; ceiling: string; light: string }; lights: XZ[] }) {
  // floors and walls textured (roomTextures.ts) but in the club: the texture's own colour on the floor, the look's tint on the walls
  const ft = FLOOR_TEX[kind], wt = wallTex(kind);
  const m = useMemo(() => ({ wall: wt ? texturedMaterial(wt, look.wall, 0.85, 0.35) : std(look.wall, 0.85, 0, kind === 'club' ? 0.15 : 0.35), floor: ft ? texturedMaterial(ft, '#ffffff', 0.5, 0.3) : std(look.floor, 0.5, 0, kind === 'club' ? 0.1 : 0.3), ceiling: std(look.ceiling, 0.9, 0, 0.4), light: new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: look.light, emissiveIntensity: 1.4 }) }), [kind, look, ft, wt]);
  const g = useMemo(() => ({ floor: tiledPlane(w, d, ft?.tile ?? 1), along: tiledPlane(w, height, wt?.tile ?? 1), across: tiledPlane(d, height, wt?.tile ?? 1) }), [w, d, height, ft, wt]);
  // made here, not in JSX, so the renderer does not dispose them: free them when the room closes (textures stay: they
  // are shared from roomTextures.ts's cache, and material.dispose() leaves maps alone)
  React.useEffect(() => () => Object.values(g).forEach((x) => x.dispose()), [g]);
  React.useEffect(() => () => Object.values(m).forEach((x) => x.dispose()), [m]);
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} material={m.floor} geometry={g.floor} receiveShadow />
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, height, 0]} material={m.ceiling}><planeGeometry args={[w, d]} /></mesh>
      <mesh position={[0, height / 2, -d / 2]} material={m.wall} geometry={g.along} receiveShadow />
      <mesh position={[0, height / 2, d / 2]} material={m.wall} geometry={g.along} receiveShadow />
      <mesh position={[-w / 2, height / 2, 0]} rotation={[0, Math.PI / 2, 0]} material={m.wall} geometry={g.across} receiveShadow />
      <mesh position={[w / 2, height / 2, 0]} rotation={[0, Math.PI / 2, 0]} material={m.wall} geometry={g.across} receiveShadow />
      <mesh position={[0, 1.1, d / 2 - 0.04]} material={DOOR}><boxGeometry args={[1.3, 2.2, 0.06]} /></mesh>
      {lights.map(([x, z], i) => <mesh key={i} position={[x, height - 0.02, z]} material={m.light}><boxGeometry args={[1.2, 0.03, 0.6]} /></mesh>)}
    </>
  );
}

function Room({ site, y, onReady }: { site: ModelSite; y: number; onReady: (f: Frame) => void }) {
  const r = site.room!;
  const L = useMemo(() => roomLayout(roomKindOf(site), r.w, r.d, roomCap(site, y)), [site, r]);
  const f = useMemo<Frame>(() => ({ cx: r.centre[0], cz: r.centre[1], c: Math.cos(r.yaw), s: Math.sin(r.yaw), y }), [r, y]);
  useLayoutEffect(() => {
    const osm = site.osmBuilding;
    // the building's colliders (the market: its model's solid blocks, Wuse2ModelSites.tsx, the hall being inside one of them)
    const taken = physicsWorld.takeColliders((id) => id === `w2b_${osm}` || (id.startsWith('tile_') && id.endsWith(`_b${osm}`)) || id.startsWith(`msite-${site.id}-`));
    const corners = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as XZ[]).map(([a, b]) => toWorld(f, [(a * L.w) / 2, (b * L.d) / 2]));
    corners.forEach((a, i) => physicsWorld.addSegment(`${PREFIX}wall${i}`, a, corners[(i + 1) % 4], 0.3, y - 1, y + L.height, 'Wall'));
    L.pieces.forEach((p, i) => { if (p.solid) physicsWorld.addPolygon(`${PREFIX}p${i}`, pieceCorners(p).map((q) => toWorld(f, q)), y - 0.2, y + (p.y ?? 0) + (p.kind === 'box' ? p.size[1] : 1.2), 'Furniture'); });
    const xs = corners.map((q) => q[0]), zs = corners.map((q) => q[1]);
    const ceiling = { min: new THREE.Vector2(Math.min(...xs), Math.min(...zs)), max: new THREE.Vector2(Math.max(...xs), Math.max(...zs)), y: y + L.height - 0.25 };
    physicsWorld.ceilings.push(ceiling);
    // inside the room the floor is the ground (the terrain under a building can rise above its lowest corner)
    const inRoom = (x: number, z: number) => { const [u, v] = toLocal(f, x, z); return Math.abs(u) <= L.w / 2 + 0.2 && Math.abs(v) <= L.d / 2 + 0.2; };
    let prevGround = physicsWorld.groundSampler, prevCam = physicsWorld.cameraFloor;
    const ground = (x: number, z: number) => (inRoom(x, z) ? y : prevGround ? prevGround(x, z) : 0);
    const camFloor = (x: number, z: number) => (inRoom(x, z) ? y + 0.45 : prevCam ? prevCam(x, z) : 0.4);
    physicsWorld.groundSampler = ground; physicsWorld.cameraFloor = camFloor;
    const keep = () => { // the district may set its samplers again while the room is in use: stay on top of them
      if (physicsWorld.groundSampler !== ground) { prevGround = physicsWorld.groundSampler; physicsWorld.groundSampler = ground; }
      if (physicsWorld.cameraFloor !== camFloor) { prevCam = physicsWorld.cameraFloor; physicsWorld.cameraFloor = camFloor; }
    };
    keepRef.current = keep;
    const offs = [
      registerInteractable({ id: `${PREFIX}leave`, label: () => `Leave ${siteLabel(site)}`, icon: '🚪', s: 0, u: 0, radius: 1.6, priority: 20, location: 'wuse-2', at: () => toWorld(f, L.exit), run: () => { leaveSite(); return {}; } }),
    ];
    const counter = L.counter; // a home or an office has none
    if (counter) offs.push(registerInteractable({ id: `${PREFIX}counter`, label: () => `${siteLabel(site)}: ${counter.label}`, icon: counter.icon, s: 0, u: 0, radius: 1.8, priority: 12, location: 'wuse-2', at: () => toWorld(f, counter.at), run: () => ({ open: { kind: 'service', placeId: site.id } }) }));
    onReady(f);
    markShadowsDirty();
    if (import.meta.env?.DEV) (window as unknown as { __siteRoom?: unknown }).__siteRoom = { id: site.id, y, entry: toWorld(f, L.entry.at), exit: toWorld(f, L.exit), counter: L.counter ? toWorld(f, L.counter.at) : null, w: L.w, d: L.d, pieces: L.pieces.length, height: L.height, cap: roomCap(site, y), wall: kitWallTops.get(site.osmBuilding) ?? null, ground: siteGround(site) };
    return () => {
      offs.forEach((o) => o());
      keepRef.current = null;
      physicsWorld.removeById(PREFIX);
      physicsWorld.ceilings = physicsWorld.ceilings.filter((c) => c !== ceiling);
      if (physicsWorld.groundSampler === ground) physicsWorld.groundSampler = prevGround;
      if (physicsWorld.cameraFloor === camFloor) physicsWorld.cameraFloor = prevCam;
      physicsWorld.restoreColliders(taken);
      markShadowsDirty();
    };
  }, [site, L, f, y, onReady]);
  useFrame(() => keepRef.current?.());
  return (
    <group name={`siteroom-${site.id}`} position={[f.cx, y, f.cz]} rotation={[0, r.yaw, 0]}>
      <Shell kind={L.kind} w={L.w} d={L.d} height={L.height} look={L.look} lights={L.lights} />
      <Pieces pieces={L.pieces} />
      <Doors doors={L.doors} f={f} />
    </group>
  );
}
const keepRef: { current: (() => void) | null } = { current: null };

/** The ceiling's limit where the building's generated look is drawn: 0.4 m under its recorded roof (above its lowest corner),
 * and under its drawn wall top (a pitched roof starts at the eave, lower than the recorded height; geo/kitWallTops.ts). */
function roomCap(site: ModelSite, floorY: number) {
  const base = siteGround(site), top = site.room?.top;
  if (base == null || top == null) return Infinity;
  const wall = kitWallTops.get(site.osmBuilding);
  return Math.min(base + top, wall ? wall.floor0 + wall.eave : Infinity) - 0.4 - floorY;
}

/** Back outside, by the door, facing away from the building. */
export function leaveSite() {
  const was = siteInterior.leave();
  if (!was) return;
  playerPlacement.requestWithCamera({ x: was.door.x, y: was.door.y, z: was.door.z, yaw: was.door.yaw + Math.PI });
}

/** Into a place's room: the player arrives just inside its door. `door` is where they stood outside. */
export function enterSite(s: ModelSite, door: XZ) {
  if (!s.room) return false;
  const y = physicsWorld.getGroundHeight(door[0], door[1]);
  const c = s.room.centre, yaw = Math.atan2(c[0] - door[0], c[1] - door[1]);
  siteInterior.enter({ siteId: s.id, door: { x: door[0], y: Number.isFinite(y) ? y : 0, z: door[1], yaw } });
  return true;
}

export const SiteInterior: React.FC = () => {
  const inside = useSyncExternalStore(siteInterior.subscribe, siteInterior.get, siteInterior.get);
  const site = inside ? modelSiteById(inside.siteId) : null;
  // the floor: the highest ground inside the room (the terrain under a building can rise above its lowest corner, and would
  // show through a lower floor), never below the building's base
  const y = useMemo(() => {
    const base = site ? siteGround(site) : null;
    if (!site?.room || base == null) return base;
    const r = site.room, c = Math.cos(r.yaw), s = Math.sin(r.yaw);
    let top = base;
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
      const u = (i / 6 - 0.5) * r.w, v = (j / 6 - 0.5) * r.d, g = physicsWorld.getGroundHeight(r.centre[0] + u * c + v * s, r.centre[1] - u * s + v * c);
      if (Number.isFinite(g)) top = Math.max(top, g);
    }
    return top + 0.03;
  }, [site]);
  // once the room's physics is in place, the player arrives just inside its door
  const onReady = React.useCallback((f: Frame) => {
    if (!site?.room) return;
    const L = roomLayout(roomKindOf(site), site.room.w, site.room.d, roomCap(site, f.y)), [x, z] = toWorld(f, L.entry.at);
    playerPlacement.requestWithCamera({ x, y: f.y, z, yaw: site.room.yaw + L.entry.yaw });
  }, [site]);
  // a place whose section is not loaded (it cannot happen at its door) is left at once
  React.useEffect(() => { if (inside && (!site?.room || y == null)) siteInterior.leave(); }, [inside, site, y]);
  if (!site?.room || y == null) return null;
  const model = interiorFor(site.id); // a club with the owner's interior model (ModelRoom.tsx)
  if (model) return <ModelRoom key={site.id} site={site} id={model} onLeave={leaveSite} />;
  return <Room key={site.id} site={site} y={y} onReady={onReady} />;
};
