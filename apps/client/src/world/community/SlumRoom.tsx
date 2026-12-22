import React, { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { lowEnd } from '../../engine/deviceProfile';
import { physicsWorld } from '../../engine/physics/collision';
import { PooledLamp } from '../../engine/scene/LampPool';
import { housingOf, tenancyOf, useEconomy } from '../../gameplay/demoEconomy';
import { CanvasTextPanel } from '../components/CanvasTextPanel';
import { useDisposeGeometries } from '../buildings/BuildingShell';
import { GeometryBatcher, localMatrix, meterBox } from '../streetlife/batcher';
import { markShadowsDirty } from '../wuse2/geo/shadowDirty';
import { addRoomFloor } from './communityPlan';
import { ROOM_FURNITURE, ROOM_STATIONS, SLUM_ROOM, roomToWorld, slumRoomFloor } from './slumRoomPlan';

/**
 * The player's rented room in New Dawn's slum (slumRoomPlan.ts), made in code: zinc walls on timber posts with an open
 * doorway, a sloping zinc roof, a cement floor, and inside a mattress on pallets, a metal trunk, a kerosene stove,
 * a plastic table and chair, a bucket and jerrycan, a mat, a clothes line and a bulb on its switch.
 * Nothing here comes from the unlicensed slum model, so it is drawn in every build.
 */
const R = SLUM_ROOM;
const PREFIX = 'ndc_myroom_';

function zincTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  // corrugation: 40 ridges a tile (a tile is about 2.9 m, so a ridge every 7 cm)
  for (let x = 0; x < 256; x++) {
    const v = 152 + 34 * Math.sin((x / 256) * Math.PI * 2 * 40);
    g.fillStyle = `rgb(${v * 0.93},${v * 0.96},${v})`;
    g.fillRect(x, 0, 1, 256);
  }
  // soft rust: streaks running down from the top and a few faded blotches (fixed, so every device draws the same)
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const x = rnd() * 256, w = 2 + rnd() * 8, h = 40 + rnd() * 200, grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(126,66,30,0.32)'); grad.addColorStop(1, 'rgba(126,66,30,0)');
    g.fillStyle = grad; g.fillRect(x, 0, w, h);
  }
  for (let i = 0; i < 9; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 10 + rnd() * 30, grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(120,62,28,0.28)'); grad.addColorStop(1, 'rgba(120,62,28,0)');
    g.fillStyle = grad; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.35, 0.35);
  return t;
}

/** A side wall: its top follows the roof, from `front` high at the door wall to `back` at the back (x = room z). */
function sideWall(hz: number, front: number, back: number, t: number) {
  const shape = new THREE.Shape([new THREE.Vector2(-hz, 0), new THREE.Vector2(hz, 0), new THREE.Vector2(hz, front), new THREE.Vector2(-hz, back)]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  g.translate(0, 0, -t / 2);
  g.rotateY(-Math.PI / 2); // shape x along room +z
  return g;
}

const MATS: Record<string, THREE.Material> = {
  zinc: new THREE.MeshStandardMaterial({ map: zincTexture(), roughness: 0.55, metalness: 0.45, side: THREE.DoubleSide }),
  timber: new THREE.MeshStandardMaterial({ color: '#6e4b2e', roughness: 0.9 }),
  cement: new THREE.MeshStandardMaterial({ color: '#9b958a', roughness: 0.95 }),
  board: new THREE.MeshStandardMaterial({ color: '#c8b48e', roughness: 0.9 }),
  colour: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
  metal: new THREE.MeshStandardMaterial({ color: '#3b4a52', roughness: 0.45, metalness: 0.6 }),
};
const bulbOn = new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#ffe7a8', emissiveIntensity: 2 });
const bulbOff = new THREE.MeshStandardMaterial({ color: '#d8d4c8', roughness: 0.3 });

const ground = (x: number, z: number, terrainY: (x: number, z: number) => number) => terrainY(x, z);

export const SlumRoom: React.FC<{ terrainY: (x: number, z: number) => number }> = ({ terrainY }) => {
  const econ = useEconomy();
  const mine = !!tenancyOf(econ, 'slum_room');
  const lit = mine && housingOf(econ).roomLight === true;

  // a cement floor a hand above the highest corner of the ground, so it is flat and never under the earth
  const floorY = useMemo(() => {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const w = roomToWorld(a * R.hx, b * R.hz); return ground(w.x, w.z, terrainY); });
    return Math.max(...corners) + 0.08;
  }, [terrainY]);

  useLayoutEffect(() => {
    slumRoomFloor.y = floorY;
    const inner = { x0: Math.min(roomToWorld(-R.hx, -R.hz).x, roomToWorld(R.hx, R.hz).x), x1: Math.max(roomToWorld(-R.hx, -R.hz).x, roomToWorld(R.hx, R.hz).x), z0: Math.min(roomToWorld(-R.hx, -R.hz).z, roomToWorld(R.hx, R.hz).z), z1: Math.max(roomToWorld(-R.hx, -R.hz).z, roomToWorld(R.hx, R.hz).z) };
    // the doorstep slab too, so the step up is one even step
    const stepA = roomToWorld(R.door.x0 - 0.2, R.hz), stepB = roomToWorld(R.door.x1 + 0.2, R.hz + 0.6);
    const offFloor = addRoomFloor({ ...inner, y: floorY });
    const offStep = addRoomFloor({ x0: Math.min(stepA.x, stepB.x), x1: Math.max(stepA.x, stepB.x), z0: Math.min(stepA.z, stepB.z), z1: Math.max(stepA.z, stepB.z), y: floorY - 0.04 });
    const seg = (id: string, a: [number, number], b: [number, number], label: string, h = R.height) => {
      const p = roomToWorld(...a), q = roomToWorld(...b);
      physicsWorld.addSegment(PREFIX + id, [p.x, p.z], [q.x, q.z], 0.16, floorY - 0.3, floorY + h, label);
    };
    seg('back', [-R.hx, -R.hz], [R.hx, -R.hz], 'Zinc wall');
    seg('left', [-R.hx, -R.hz], [-R.hx, R.hz], 'Zinc wall');
    seg('right', [R.hx, -R.hz], [R.hx, R.hz], 'Zinc wall');
    seg('frontL', [-R.hx, R.hz], [R.door.x0, R.hz], 'Zinc wall');
    seg('frontR', [R.door.x1, R.hz], [R.hx, R.hz], 'Zinc wall');
    seg('leaf', [R.door.x1 + 0.04, R.hz - 0.05], [R.door.x1 + 0.04, R.hz - 0.95], 'Door');
    for (const f of ROOM_FURNITURE.filter((f) => f.solid)) {
      const [w, h, d] = f.size, pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => { const p = roomToWorld(f.at[0] + a, f.at[1] + b); return [p.x, p.z] as [number, number]; });
      physicsWorld.addPolygon(PREFIX + f.id, pts, floorY - 0.3, floorY + h, f.id === 'mattress' ? 'Mattress' : undefined);
    }
    const ceiling = { min: new THREE.Vector2(inner.x0, inner.z0), max: new THREE.Vector2(inner.x1, inner.z1), y: floorY + R.ceiling };
    physicsWorld.ceilings.push(ceiling);
    markShadowsDirty();
    return () => {
      slumRoomFloor.y = null;
      offFloor(); offStep();
      physicsWorld.removeById(PREFIX);
      physicsWorld.ceilings = physicsWorld.ceilings.filter((c) => c !== ceiling);
    };
  }, [floorY]);

  const geometries = useMemo(() => {
    const b = new GeometryBatcher(), I = new THREE.Matrix4();
    const box = (key: string, w: number, h: number, d: number, x: number, y: number, z: number, color?: string, ry = 0) => b.add(key, meterBox(w, h, d), localMatrix(I, x, y, z, 0, ry), color);
    const cyl = (key: string, r: number, h: number, x: number, y: number, z: number, color?: string) => b.add(key, new THREE.CylinderGeometry(r, r, h, 14), localMatrix(I, x, y, z), color);
    const { hx, hz, height: H, wall: T, door } = R;
    // the roof falls to the front: the back wall and the side walls rise to meet it
    const fall = 0.35, back = H + fall;
    // walls: zinc sheets, the doorway left open in the front
    box('zinc', 2 * hx, back, T, 0, back / 2, -hz);
    for (const x of [-hx, hx]) b.add('zinc', sideWall(hz, H, back, T), localMatrix(I, x, 0, 0));
    box('zinc', door.x0 + hx, H, T, (-hx + door.x0) / 2, H / 2, hz);
    box('zinc', hx - door.x1, H, T, (door.x1 + hx) / 2, H / 2, hz);
    box('zinc', door.x1 - door.x0, H - door.top, T, 0, (H + door.top) / 2, hz);
    // the door leaf, open inward against the wall, on its timber frame
    box('zinc', 0.03, door.top - 0.05, 0.92, door.x1 + 0.04, door.top / 2, hz - 0.5);
    box('timber', 0.08, door.top, 0.08, door.x0 - 0.04, door.top / 2, hz + 0.02);
    box('timber', 0.08, door.top, 0.08, door.x1 + 0.04, door.top / 2, hz + 0.02);
    box('timber', door.x1 - door.x0 + 0.16, 0.08, 0.08, 0, door.top + 0.04, hz + 0.02);
    // corner posts
    for (const [x, z] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) { const h = z < 0 ? back : H; box('timber', 0.1, h, 0.1, x, h / 2, z); }
    // the roof: one zinc sheet resting on the walls, with a little overhang all round
    const run = 2 * hz, tilt = Math.atan2(fall, run), over = 0.3;
    b.add('zinc', meterBox(2 * hx + 2 * over, 0.03, Math.hypot(run, fall) + 2 * over), localMatrix(I, 0, H + fall / 2 + 0.03, 0, tilt, 0, 0));
    // inside, a ceiling of boards under the roof (where the bulb hangs from)
    box('board', 2 * hx - 2 * T, 0.02, 2 * hz - 2 * T, 0, R.ceiling + 0.12, 0);
    // the floor and the doorstep
    box('cement', 2 * hx, 0.12, 2 * hz, 0, -0.06, 0);
    box('cement', door.x1 - door.x0 + 0.4, 0.1, 0.6, 0, -0.09, hz + 0.3);

    for (const f of ROOM_FURNITURE) {
      const [x, z] = f.at, [w, h, d] = f.size;
      switch (f.id) {
        case 'mattress':
          for (const dx of [-0.5, 0.5]) box('timber', 0.98, 0.14, d, x + dx, 0.07, z); // two pallets
          box('colour', w - 0.05, 0.16, d - 0.05, x, 0.22, z, '#c9b79a');
          box('colour', 0.9, 0.04, d - 0.04, x + 0.45, 0.31, z, '#7b3f6e'); // wrapper cloth
          box('colour', 0.4, 0.1, 0.55, x - w / 2 + 0.3, 0.34, z, '#efe9dc'); // pillow
          break;
        case 'trunk':
          box('metal', w, h - 0.04, d, x, (h - 0.04) / 2, z);
          box('colour', w + 0.02, 0.05, d + 0.02, x, h - 0.02, z, '#2a5b8a');
          box('colour', 0.1, 0.08, 0.02, x, h - 0.1, z + d / 2 + 0.01, '#c9a227');
          break;
        case 'stove':
          box('timber', w, 0.36, d, x, 0.18, z);
          cyl('metal', 0.17, 0.18, x, 0.45, z);
          cyl('colour', 0.16, 0.14, x, 0.61, z, '#5c5f63'); // pot
          break;
        case 'table':
          box('colour', w, 0.04, d, x, h - 0.02, z, '#e8e3d6');
          for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box('colour', 0.04, h - 0.04, 0.04, x + a * (w / 2 - 0.05), (h - 0.04) / 2, z + c * (d / 2 - 0.05), '#e8e3d6');
          box('colour', 0.22, 0.2, 0.15, x - 0.1, h + 0.1, z, '#2e7d4f'); // a small radio
          break;
        case 'chair':
          box('colour', w, 0.04, w, x, 0.42, z, '#d23a3a');
          box('colour', w, 0.42, 0.04, x, 0.63, z + w / 2 - 0.02, '#d23a3a');
          for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box('colour', 0.04, 0.42, 0.04, x + a * (w / 2 - 0.04), 0.21, z + c * (w / 2 - 0.04), '#d23a3a');
          break;
        case 'bucket':
          cyl('colour', 0.17, h, x, h / 2, z, '#2f6fb3');
          break;
        case 'jerrycan':
          box('colour', w, h, d, x, h / 2, z, '#e0b623');
          box('colour', 0.06, 0.06, 0.06, x + 0.08, h + 0.03, z, '#1d1d1d');
          break;
        case 'mat':
          box('colour', w, 0.012, d, x, 0.006, z, '#b48a4a');
          break;
      }
    }
    // a clothes line along the left wall, with what hangs on it
    box('metal', 0.01, 0.01, 2.4, -hx + 0.15, 1.85, 0.6);
    [['#1e5aa8', 0.0], ['#e3c14a', 0.55], ['#ffffff', 1.05], ['#3d7a3d', 1.5]].forEach(([c, dz]) => box('colour', 0.02, 0.6, 0.38, -hx + 0.16, 1.55, -0.4 + (dz as number), c as string));
    // the bulb's cord and the switch plate
    box('metal', 0.012, 0.18, 0.012, 0, R.ceiling + 0.02, 0);
    const p = ROOM_STATIONS.lightSwitch.plate;
    box('colour', 0.09, 0.14, 0.03, p.x, p.y, p.z, '#f2f2ee');
    return b.build();
  }, []);
  useDisposeGeometries(useMemo(() => [...geometries.values()], [geometries]));

  return (
    <group position={[R.x, floorY, R.z]} rotation={[0, R.yaw, 0]}>
      {[...geometries].map(([key, g]) => <mesh key={key} geometry={g} material={MATS[key]} castShadow receiveShadow />)}
      <mesh position={[0, R.ceiling - 0.12, 0]} material={lit ? bulbOn : bulbOff}><sphereGeometry args={[0.06, 12, 8]} /></mesh>
      {!lowEnd && <PooledLamp position={[0, R.ceiling - 0.3, 0]} intensity={lit ? 5 : 0} distance={7} decay={1.6} color="#ffe9b8" />}
      {/* the room number by the door, painted on a board */}
      <CanvasTextPanel position={[R.door.x1 + 0.55, 1.75, R.hz + 0.05]} width={0.42} height={0.3} background="#efe6c8" radius={0.04} pixelsPerMetre={360}
        lines={[{ text: '7', size: 0.62, weight: 800, color: '#7a2a1a' }]} />
      {!mine && <CanvasTextPanel position={[-R.door.x1 - 0.9, 1.6, R.hz + 0.05]} width={1.1} height={0.34} background="#0f3d2e" radius={0.06} pixelsPerMetre={320}
        lines={[{ text: 'ROOM TO LET', size: 0.5, weight: 800, color: '#ffffff' }]} />}
    </group>
  );
};
