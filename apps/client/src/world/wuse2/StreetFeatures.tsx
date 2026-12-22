import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { physicsWorld } from '../../engine/physics/collision';
import { signalsWorld } from '../../gameplay/signalsWorld';
import { OSM_CROSSING_HALF, crossingsWorld } from '../../gameplay/crossingStops';
import type { Aspect, SignalHead, SignalJunction } from '../../gameplay/trafficSignals';
import { poleAt } from './polePlacement';
import { roadsideOf } from './roadside/roadsideData';

/**
 * Street features mapped in OpenStreetMap (tools/geo/build-street-features.mjs → public/geo/features):
 * traffic signals, bus stops, pedestrian crossings and traffic calming, drawn only where OSM has them.
 *
 * Positions are VERIFIED (the OSM nodes). OSM puts a signal on the road it controls, not where its pole
 * stands, so the pole is set off the carriageway beside that point (APPROXIMATE; polePlacement.ts), its head facing the traffic that
 * comes toward the junction past it, with a stop line painted across that approach (APPROXIMATE: the near
 * half of the road at the node). The signals work (gameplay/signalsWorld.ts): the lamps show the live aspect
 * of FICTIONAL GAME TIMINGS (OSM has no timing; not official Abuja signal data). Bus stop names are not
 * shown (OSM names here can be businesses).
 *
 * The larger junctions OpenStreetMap maps no signals for have the game's own (ARTISTIC; roadside/roadsideData.ts, section `area`):
 * they work and look the same, with their pole's place already worked out.
 */
type XZ = [number, number];
interface Feature { kind: 'signals' | 'crossing' | 'bus_stop' | 'calming'; osmNode: number; world: XZ; road: { dir: XZ; widthM: number | null; name: string | null; oneway?: boolean } | null; tags?: Record<string, string>; pole?: XZ; phase?: string }

function busPlate() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1d4ed8'; g.fillRect(0, 0, 128, 96);
  g.fillStyle = '#fff'; g.font = 'bold 30px system-ui'; g.textAlign = 'center'; g.fillText('BUS', 64, 44); g.font = 'bold 22px system-ui'; g.fillText('STOP', 64, 78);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const StreetFeatures: React.FC<{ url: string; area: string; groundY: (x: number, z: number) => number; onCarriageway: (x: number, z: number) => boolean; colliderPrefix: string }> = ({ url, area, groundY, onCarriageway, colliderPrefix }) => {
  const [features, setFeatures] = useState<Feature[] | null>(null);
  useEffect(() => {
    let live = true;
    const mapped = fetch(url).then((r) => (r.ok ? r.json() : { features: [] })).then((j: { features: Feature[] }) => j.features).catch(() => [] as Feature[]);
    void Promise.all([mapped, roadsideOf(area)]).then(([m, own]) => { if (live) setFeatures([...m, ...own.signals.map((s): Feature => ({ ...s, kind: 'signals' }))]); });
    return () => { live = false; };
  }, [url, area]);
  // the signalised junctions of this file (working signals; dropped with the area or tile)
  const junctions = useMemo(() => (features ? signalsWorld.register(url, features.filter((f) => f.kind === 'signals') as never) : []), [features, url]);
  useEffect(() => () => signalsWorld.unregister(url), [url]);
  // its OSM pedestrian crossings (Auto Drive stops short of them: gameplay/crossingStops.ts)
  useEffect(() => { if (features) crossingsWorld.register(url, features.filter((f) => f.kind === 'crossing').map((f) => ({ x: f.world[0], z: f.world[1], half: OSM_CROSSING_HALF }))); }, [features, url]);
  useEffect(() => () => crossingsWorld.unregister(url), [url]);
  const placed = useMemo(() => (features ?? []).filter((f) => f.kind === 'signals' || f.kind === 'bus_stop').map((f) => {
    const p = f.pole ?? poleAt(f, onCarriageway);
    const dir = f.road?.dir ?? [0, 1];
    const j = junctions.find((x) => x.heads.some((h) => h.osmNode === f.osmNode));
    const head = j?.heads.find((h) => h.osmNode === f.osmNode);
    // a signal faces the traffic coming toward the junction past it (the approach it controls)
    let yaw = Math.atan2(dir[0], dir[1]);
    let into: XZ | null = null;
    if (j && head) {
      const ix = j.centre[0] - head.x, iz = j.centre[1] - head.z, s = head.into ? 1 : Math.sign(dir[0] * ix + dir[1] * iz) || 1;
      into = [dir[0] * s, dir[1] * s];
      yaw = Math.atan2(-into[0], -into[1]);
    }
    return { f, p, y: groundY(p[0], p[1]), yaw, j, head, into };
  }), [features, groundY, onCarriageway, junctions]);
  const signals = useMemo(() => placed.filter((q) => q.f.kind === 'signals'), [placed]);
  // poles are obstacles (removed with the features)
  useEffect(() => {
    placed.forEach((q, i) => physicsWorld.addCircle(`${colliderPrefix}${i}`, q.p[0], q.p[1], q.f.kind === 'signals' ? 0.12 : 0.1, q.y - 1, q.y + 3.5, q.f.kind === 'signals' ? 'Traffic signal' : 'Bus stop'));
    return () => physicsWorld.removeById(colliderPrefix);
  }, [placed, colliderPrefix]);
  const res = useMemo(() => ({
    pole: new THREE.CylinderGeometry(0.06, 0.07, 1, 8),
    plate: new THREE.PlaneGeometry(0.6, 0.45),
    metal: new THREE.MeshStandardMaterial({ color: '#3f4349', roughness: 0.6, metalness: 0.4 }),
    plateMat: new THREE.MeshStandardMaterial({ map: busPlate(), roughness: 0.6, side: THREE.DoubleSide }),
  }), []);
  if (!placed.length) return null;
  return (
    <group name="street-features">
      <Signals placed={signals} groundY={groundY} />
      {placed.filter((q) => q.f.kind === 'bus_stop').map(({ f, p, y, yaw }) => (
        <group key={f.osmNode} position={[p[0], y, p[1]]} rotation={[0, yaw, 0]}>
          <mesh geometry={res.pole} material={res.metal} position={[0, 1.3, 0]} scale={[0.8, 2.6, 0.8]} castShadow />
          <mesh geometry={res.plate} material={res.plateMat} position={[0, 2.45, 0.05]} />
        </group>
      ))}
    </group>
  );
};

const LAMP_ON: Record<Aspect, string> = { red: '#ff2a1f', amber: '#ffb000', green: '#19e06b' };
const LAMP_OFF = ['#3a1010', '#3a2c0c', '#0e2e17'], ASPECTS: Aspect[] = ['red', 'amber', 'green'];

interface PlacedSignal { f: Feature; p: XZ; y: number; yaw: number; j?: SignalJunction; head?: SignalHead; into: XZ | null }
/**
 * All the signals of a file in three meshes (they were six each): posts and heads, stop lines, and the lamps, whose colours follow
 * the live aspects (written only when one changes).
 */
const Signals: React.FC<{ placed: PlacedSignal[]; groundY: (x: number, z: number) => number }> = ({ placed, groundY }) => {
  const made = useMemo(() => {
    if (!placed.length) return null;
    const at = new THREE.Matrix4(), part = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
    const painted = (g: THREE.BufferGeometry, colour: string) => {
      const c = new THREE.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(a, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      return g;
    };
    const lampAt: THREE.Matrix4[] = [];
    const posts = mergeGeometries(placed.flatMap(({ p, y, yaw }) => {
      at.compose(new THREE.Vector3(p[0], y, p[1]), new THREE.Quaternion().setFromAxisAngle(up, yaw), new THREE.Vector3(1, 1, 1));
      for (const dy of [0.3, 0, -0.3]) lampAt.push(at.clone().multiply(part.makeTranslation(0, 3.55 + dy, 0.135)));
      return [
        painted(new THREE.CylinderGeometry(0.06, 0.07, 3.2, 8).translate(0, 1.6, 0), '#3f4349').applyMatrix4(at),
        painted(new THREE.BoxGeometry(0.34, 0.95, 0.26).translate(0, 3.55, 0), '#15171a').applyMatrix4(at),
      ];
    }))!;
    const bars = placed.filter((q) => q.into).map(({ f, into }) => stopLine(f.world, into!, f.road?.widthM ?? 7, !!f.phase && !!f.road?.oneway, groundY));
    const lamps = new THREE.InstancedMesh(new THREE.CircleGeometry(0.09, 16), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), lampAt.length);
    lampAt.forEach((m, i) => { lamps.setMatrixAt(i, m); lamps.setColorAt(i, new THREE.Color(LAMP_OFF[i % 3])); });
    lamps.name = 'signal-lamps';
    return {
      posts, lamps, lines: bars.length ? mergeGeometries(bars)! : null,
      post: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.2 }),
      line: new THREE.MeshStandardMaterial({ color: '#f1f1ec', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4 }),
    };
  }, [placed, groundY]);
  useEffect(() => () => { if (made) { made.posts.dispose(); made.lines?.dispose(); made.lamps.dispose(); made.lamps.geometry.dispose(); (made.lamps.material as THREE.Material).dispose(); made.post.dispose(); made.line.dispose(); } }, [made]);
  const shown = useRef<(Aspect | undefined)[]>([]), colour = useRef(new THREE.Color());
  useEffect(() => { shown.current = []; }, [made]);
  useFrame(() => {
    if (!made) return;
    let changed = false;
    placed.forEach(({ j, head }, i) => {
      const a: Aspect = j && head ? signalsWorld.aspect(j, head) : 'red';
      if (a === shown.current[i]) return;
      shown.current[i] = a; changed = true;
      ASPECTS.forEach((k, n) => made.lamps.setColorAt(i * 3 + n, colour.current.set(k === a && j ? LAMP_ON[k] : LAMP_OFF[n])));
    });
    if (changed && made.lamps.instanceColor) made.lamps.instanceColor.needsUpdate = true;
  });
  if (!made) return null;
  return (
    <>
      <mesh name="signal-posts" geometry={made.posts} material={made.post} castShadow />
      <primitive object={made.lamps} />
      {made.lines && <mesh name="signal-stop-lines" geometry={made.lines} material={made.line} />}
    </>
  );
};

/** A stop line across the approach half of the road at the signal (to the right of the traffic coming in), or the whole of a one-way road. */
function stopLine(at: XZ, into: XZ, width: number, whole: boolean, groundY: (x: number, z: number) => number) {
  const half = width / 2, right: XZ = [-into[1], into[0]]; // right of travel (x east, z south)
  const c: XZ = whole ? at : [at[0] + right[0] * half / 2, at[1] + right[1] * half / 2];
  // laid on the road's own slope: a corner at a time
  const g = new THREE.PlaneGeometry((whole ? width : half) - 0.4, 0.4, 4, 1).rotateX(-Math.PI / 2).rotateY(Math.atan2(into[0], into[1])).translate(c[0], 0, c[1]), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, groundY(p.getX(i), p.getZ(i)) + 0.025);
  g.computeVertexNormals();
  return g;
}
