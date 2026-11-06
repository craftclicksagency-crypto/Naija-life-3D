import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { physicsWorld } from '../../engine/physics/collision';
import { signalsWorld } from '../../gameplay/signalsWorld';
import type { Aspect, SignalHead, SignalJunction } from '../../gameplay/trafficSignals';

/**
 * Street features mapped in OpenStreetMap (tools/geo/build-street-features.mjs → public/geo/features):
 * traffic signals, bus stops, pedestrian crossings and traffic calming, drawn only where OSM has them.
 *
 * Positions are VERIFIED (the OSM nodes). OSM puts a signal on the road it controls, not where its pole
 * stands, so the pole is set at the kerb beside that point (APPROXIMATE), its head facing the traffic that
 * comes toward the junction past it, with a stop line painted across that approach (APPROXIMATE: the near
 * half of the road at the node). The signals work (gameplay/signalsWorld.ts): the lamps show the live aspect
 * of FICTIONAL GAME TIMINGS (OSM has no timing; not official Abuja signal data). Bus stop names are not
 * shown (OSM names here can be businesses).
 */
type XZ = [number, number];
interface Feature { kind: 'signals' | 'crossing' | 'bus_stop' | 'calming'; osmNode: number; world: XZ; road: { dir: XZ; widthM: number | null; name: string | null } | null; tags: Record<string, string> }

const KERB = 0.7; // metres beyond the carriageway edge

/** Where a feature's pole stands: off the carriageway, beside its point (right of the road's direction). */
function poleAt(f: Feature, onCarriageway: (x: number, z: number) => boolean): XZ {
  const [x, z] = f.world;
  if (!onCarriageway(x, z)) return f.world;
  const d = f.road?.dir ?? [0, 1], n: XZ = [-d[1], d[0]];
  const half = (f.road?.widthM ?? 7) / 2;
  for (let s = half + KERB; s < half + 8; s += 0.5) { const p: XZ = [x + n[0] * s, z + n[1] * s]; if (!onCarriageway(p[0], p[1])) return p; }
  return [x + n[0] * (half + KERB), z + n[1] * (half + KERB)];
}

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

export const StreetFeatures: React.FC<{ url: string; groundY: (x: number, z: number) => number; onCarriageway: (x: number, z: number) => boolean; colliderPrefix: string }> = ({ url, groundY, onCarriageway, colliderPrefix }) => {
  const [features, setFeatures] = useState<Feature[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch(url).then((r) => (r.ok ? r.json() : { features: [] })).then((j: { features: Feature[] }) => { if (live) setFeatures(j.features); }).catch(() => { if (live) setFeatures([]); });
    return () => { live = false; };
  }, [url]);
  // the signalised junctions of this file (working signals; dropped with the area or tile)
  const junctions = useMemo(() => (features ? signalsWorld.register(url, features.filter((f) => f.kind === 'signals') as never) : []), [features, url]);
  useEffect(() => () => signalsWorld.unregister(url), [url]);
  const placed = useMemo(() => (features ?? []).filter((f) => f.kind === 'signals' || f.kind === 'bus_stop').map((f) => {
    const p = poleAt(f, onCarriageway);
    const dir = f.road?.dir ?? [0, 1];
    const j = junctions.find((x) => x.heads.some((h) => h.osmNode === f.osmNode));
    const head = j?.heads.find((h) => h.osmNode === f.osmNode);
    // a signal faces the traffic coming toward the junction past it (the approach it controls)
    let yaw = Math.atan2(dir[0], dir[1]);
    let into: XZ | null = null;
    if (j && head) {
      const ix = j.centre[0] - head.x, iz = j.centre[1] - head.z, s = Math.sign(dir[0] * ix + dir[1] * iz) || 1;
      into = [dir[0] * s, dir[1] * s];
      yaw = Math.atan2(-into[0], -into[1]);
    }
    return { f, p, y: groundY(p[0], p[1]), yaw, j, head, into };
  }), [features, groundY, onCarriageway, junctions]);
  // poles are obstacles (removed with the features)
  useEffect(() => {
    placed.forEach((q, i) => physicsWorld.addCircle(`${colliderPrefix}${i}`, q.p[0], q.p[1], q.f.kind === 'signals' ? 0.12 : 0.1, q.y - 1, q.y + 3.5, q.f.kind === 'signals' ? 'Traffic signal' : 'Bus stop'));
    return () => physicsWorld.removeById(colliderPrefix);
  }, [placed, colliderPrefix]);
  const res = useMemo(() => ({
    pole: new THREE.CylinderGeometry(0.06, 0.07, 1, 8),
    head: new THREE.BoxGeometry(0.34, 0.95, 0.26),
    lamp: new THREE.CircleGeometry(0.09, 16),
    plate: new THREE.PlaneGeometry(0.6, 0.45),
    metal: new THREE.MeshStandardMaterial({ color: '#3f4349', roughness: 0.6, metalness: 0.4 }),
    housing: new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.7 }),
    plateMat: new THREE.MeshStandardMaterial({ map: busPlate(), roughness: 0.6, side: THREE.DoubleSide }),
    line: new THREE.MeshStandardMaterial({ color: '#f1f1ec', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4 }),
    bar: new THREE.PlaneGeometry(1, 0.4),
  }), []);
  if (!placed.length) return null;
  return (
    <group name="street-features">
      {placed.map(({ f, p, y, yaw, j, head }) => (
        <group key={f.osmNode} position={[p[0], y, p[1]]} rotation={[0, yaw, 0]}>
          {f.kind === 'signals' ? (
            <>
              <mesh geometry={res.pole} material={res.metal} position={[0, 1.6, 0]} scale={[1, 3.2, 1]} castShadow />
              <mesh geometry={res.head} material={res.housing} position={[0, 3.55, 0]} castShadow />
              <SignalLamps j={j} head={head} geometry={res.lamp} />
            </>
          ) : (
            <>
              <mesh geometry={res.pole} material={res.metal} position={[0, 1.3, 0]} scale={[0.8, 2.6, 0.8]} castShadow />
              <mesh geometry={res.plate} material={res.plateMat} position={[0, 2.45, 0.05]} />
            </>
          )}
        </group>
      ))}
      {placed.map(({ f, y, into }) => (f.kind === 'signals' && into ? <StopLine key={`line-${f.osmNode}`} at={f.world} into={into} width={f.road?.widthM ?? 7} y={y} geometry={res.bar} material={res.line} groundY={groundY} /> : null))}
    </group>
  );
};

const LAMP_ON: Record<Aspect, string> = { red: '#ff2a1f', amber: '#ffb000', green: '#19e06b' };
const LAMP_OFF = ['#3a1010', '#3a2c0c', '#0e2e17'];

/** The three lamps of a head, lit by the live aspect (materials updated only when it changes). */
const SignalLamps: React.FC<{ j?: SignalJunction; head?: SignalHead; geometry: THREE.BufferGeometry }> = ({ j, head, geometry }) => {
  const mats = useMemo(() => LAMP_OFF.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, emissive: '#000000' })), []);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  const shown = useRef<Aspect | null>(null);
  useFrame(() => {
    const a: Aspect = j && head ? signalsWorld.aspect(j, head) : 'red';
    if (a === shown.current) return;
    shown.current = a;
    (['red', 'amber', 'green'] as Aspect[]).forEach((k, i) => {
      const on = k === a && !!j;
      mats[i].color.set(on ? LAMP_ON[k] : LAMP_OFF[i]);
      mats[i].emissive.set(on ? LAMP_ON[k] : '#000000');
      mats[i].emissiveIntensity = on ? 1.6 : 0;
    });
  });
  return <>{[0.3, 0, -0.3].map((dy, k) => <mesh key={k} geometry={geometry} material={mats[k]} position={[0, 3.55 + dy, 0.135]} userData={{ signalLamp: ['red', 'amber', 'green'][k] }} />)}</>;
};

/** A stop line across the approach half of the road at the signal (to the right of the traffic coming in). */
const StopLine: React.FC<{ at: XZ; into: XZ; width: number; y: number; geometry: THREE.BufferGeometry; material: THREE.Material; groundY: (x: number, z: number) => number }> = ({ at, into, width, geometry, material, groundY }) => {
  const half = width / 2;
  const right: XZ = [-into[1], into[0]]; // right of travel (x east, z south)
  const c: XZ = [at[0] + right[0] * half / 2, at[1] + right[1] * half / 2];
  const yaw = Math.atan2(into[0], into[1]);
  return <mesh geometry={geometry} material={material} position={[c[0], groundY(c[0], c[1]) + 0.025, c[1]]} rotation={[-Math.PI / 2, 0, yaw]} scale={[half - 0.4, 1, 1]} />;
};
