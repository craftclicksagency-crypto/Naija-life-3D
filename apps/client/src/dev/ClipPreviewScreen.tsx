import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { CHARACTER_ASSETS, DERIVED_STANDING_CLIP, PROCEDURAL_IDLE_CLIP } from '../character/config/characterAssets';
import { CharacterAnimator, cloneCharacterRig, getPreparedClips } from '../character/GltfCharacter';
import './canvasRecorder';

/**
 * Dev tool: open the app with ?clipPreview to audit a character's embedded clips.
 * Plays every clip through the same pipeline the game uses (prepared clips,
 * cloned skeleton, own mixer) and measures foot contact, flight phases,
 * ground clearance and the stride speed used for playback matching.
 */

export interface ClipMeasurement {
  name: string;
  duration: number;
  isStatic: boolean;
  boundTracks: string;
  droppedTracks: string[];
  rootDriftRemoved: number;
  maxBoneRotationDeg: number;
  /** Lowest mesh point over the cycle relative to y = 0 (m). */
  minSoleY?: number;
  /** Highest point of the lowest sole over the cycle (detects flight). */
  maxOfLowestSoleY?: number;
  /** Fraction of frames where both feet are clear of the ground (run signature). */
  flightFraction?: number;
  /** Planted-foot backward speed at timeScale 1 (m/s). */
  groundSpeed?: number;
  hipsBobCm?: number;
}

const config = CHARACTER_ASSETS.citizen_male;

function findBone(root: THREE.Object3D, suffix: string): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (!found && (o as THREE.Bone).isBone && o.name.endsWith(suffix)) found = o;
  });
  return found;
}

function measureClips(gltf: GLTF): ClipMeasurement[] {
  const prepared = getPreparedClips(gltf, config);
  const { root, model } = cloneCharacterRig(gltf, config);
  const animator = new CharacterAnimator(model, new Map([...prepared.clips, ...gltf.animations.map((c, i) => [`raw:${i}`, c] as const)]), config);
  const mesh = (() => {
    let m: THREE.SkinnedMesh | null = null;
    model.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) m = o as THREE.SkinnedMesh; });
    return m as unknown as THREE.SkinnedMesh;
  })();
  const leftToe = findBone(model, 'LeftToeBase') ?? findBone(model, 'LeftFoot')!;
  const rightToe = findBone(model, 'RightToeBase') ?? findBone(model, 'RightFoot')!;
  const leftFoot = findBone(model, 'LeftFoot')!;
  const rightFoot = findBone(model, 'RightFoot')!;
  const hips = findBone(model, 'Hips')!;

  const vertex = new THREE.Vector3();
  const lowestVertexY = () => {
    let min = Infinity;
    const count = mesh.geometry.attributes.position.count;
    for (let i = 0; i < count; i += 3) {
      mesh.getVertexPosition(i, vertex);
      vertex.applyMatrix4(mesh.matrixWorld);
      if (vertex.y < min) min = vertex.y;
    }
    return min;
  };

  const results: ClipMeasurement[] = [];
  prepared.reports.forEach((report) => {
    const m: ClipMeasurement = {
      name: report.name,
      duration: report.duration,
      isStatic: report.isStatic,
      boundTracks: `${report.boundTracks}/${report.trackCount}`,
      droppedTracks: report.droppedTracks,
      rootDriftRemoved: +report.rootDrift.toFixed(3),
      maxBoneRotationDeg: +report.maxBoneRotationDeg.toFixed(1),
    };
    if (!report.isStatic) {
      const SAMPLES = 64;
      const lefts: THREE.Vector3[] = [];
      const rights: THREE.Vector3[] = [];
      const hipsY: number[] = [];
      let minSole = Infinity;
      let maxLowest = -Infinity;
      let flight = 0;
      for (let s = 0; s < SAMPLES; s++) {
        animator.seek(report.name, s / SAMPLES);
        root.updateMatrixWorld(true);
        mesh.skeleton.update();
        const l = leftFoot.getWorldPosition(new THREE.Vector3());
        const r = rightFoot.getWorldPosition(new THREE.Vector3());
        const lt = leftToe.getWorldPosition(new THREE.Vector3());
        const rt = rightToe.getWorldPosition(new THREE.Vector3());
        lefts.push(l.clone().setY(Math.min(l.y, lt.y)));
        rights.push(r.clone().setY(Math.min(r.y, rt.y)));
        hipsY.push(hips.getWorldPosition(new THREE.Vector3()).y);
        const sole = lowestVertexY();
        minSole = Math.min(minSole, sole);
        maxLowest = Math.max(maxLowest, sole);
      }
      // Flight: both foot joints well above their lowest observed height.
      const lMin = Math.min(...lefts.map((v) => v.y));
      const rMin = Math.min(...rights.map((v) => v.y));
      for (let s = 0; s < SAMPLES; s++) {
        if (lefts[s].y > lMin + 0.03 && rights[s].y > rMin + 0.03) flight++;
      }
      // Ground speed: horizontal speed of whichever foot is planted (lowest) per frame.
      const dt = report.duration / SAMPLES;
      const speeds: number[] = [];
      for (let s = 0; s < SAMPLES; s++) {
        const n = (s + 1) % SAMPLES;
        const planted = lefts[s].y - lMin < rights[s].y - rMin ? 'L' : 'R';
        const a = planted === 'L' ? lefts[s] : rights[s];
        const b = planted === 'L' ? lefts[n] : rights[n];
        if ((planted === 'L' ? a.y - lMin : a.y - rMin) < 0.02) speeds.push(Math.hypot(b.x - a.x, b.z - a.z) / dt);
      }
      speeds.sort((x, y) => x - y);
      m.groundSpeed = speeds.length ? +speeds[Math.floor(speeds.length / 2)].toFixed(2) : undefined;
      m.minSoleY = +minSole.toFixed(3);
      m.maxOfLowestSoleY = +maxLowest.toFixed(3);
      m.flightFraction = +(flight / SAMPLES).toFixed(2);
      m.hipsBobCm = +((Math.max(...hipsY) - Math.min(...hipsY)) * 100).toFixed(1);
    }
    results.push(m);
  });

  // Bind pose grounding reference.
  animator.dispose();
  return results;
}

const PreviewCharacter: React.FC<{ clip: string | null; time: number | null; speed: number; onReady: (gltf: GLTF) => void; x?: number }> = ({ clip, time, speed, onReady, x = 0 }) => {
  const gltf = useGLTF(config.glbUrl!) as unknown as GLTF;
  const prepared = useMemo(() => getPreparedClips(gltf, config), [gltf]);
  const rig = useMemo(() => cloneCharacterRig(gltf, config), [gltf]);
  const animator = useMemo(() => {
    const all = new Map(prepared.clips);
    // Raw (unprepared) clips too, so static T-pose clips can be inspected.
    gltf.animations.forEach((c, i) => all.set(`raw:${i}`, c));
    return new CharacterAnimator(rig.model, all, config);
  }, [rig, prepared, gltf]);
  useEffect(() => onReady(gltf), [gltf, onReady]);
  useEffect(() => () => animator.dispose(), [animator]);
  useEffect(() => {
    if (!clip) {
      animator.mixer.stopAllAction();
      return;
    }
    if (time === null) animator.playClip(clip, speed);
    else animator.seek(clip, time);
  }, [animator, clip, time, speed]);
  useFrame((_, delta) => animator.mixer.update(time === null ? delta : 0));
  return (
    <group position={[0, 0, x]}>
      <primitive object={rig.root} />
    </group>
  );
};

export const ClipPreviewScreen: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const [gltf, setGltf] = useState<GLTF | null>(null);
  const [clip, setClip] = useState<string | null>(params.get('clip'));
  const [time, setTime] = useState<number | null>(params.has('t') ? Number(params.get('t')) : null);
  const [speed, setSpeed] = useState(1);
  const [view, setView] = useState<'side' | 'front' | 'three-quarter'>((params.get('view') as 'side') ?? 'three-quarter');
  const [measurements, setMeasurements] = useState<ClipMeasurement[] | null>(null);
  // ?strip=N renders N independent instances spread across the cycle (side view filmstrip).
  const strip = Number(params.get('strip') ?? 0);
  const controlsRef = useRef<{ object: THREE.Camera; target: THREE.Vector3; update: () => void } | null>(null);

  useEffect(() => {
    if (!gltf) return;
    const result = measureClips(gltf);
    setMeasurements(result);
    (window as unknown as { __clipAudit: ClipMeasurement[] }).__clipAudit = result;
  }, [gltf]);

  useEffect(() => {
    const c = controlsRef.current;
    if (!c) return;
    const pos = strip > 0 ? [7.5, 1.0, 0] : view === 'side' ? [3.2, 1.0, 0] : view === 'front' ? [0, 1.0, 3.2] : [2.3, 1.3, 2.3];
    c.object.position.set(pos[0], pos[1], pos[2]);
    c.target.set(0, 0.9, 0);
    c.update();
  }, [view, gltf, strip]);

  const prepared = gltf ? getPreparedClips(gltf, config) : null;
  const options: { key: string; label: string }[] = gltf
    ? [
        ...gltf.animations.map((c, i) => ({ key: `raw:${i}`, label: `#${i} ${c.name}${prepared?.reports[i].isStatic ? ' (static)' : ''}` })),
        ...(prepared?.clips.has(PROCEDURAL_IDLE_CLIP) ? [{ key: PROCEDURAL_IDLE_CLIP, label: 'procedural idle (fallback)' }] : []),
        ...(prepared?.clips.has(DERIVED_STANDING_CLIP) ? [{ key: DERIVED_STANDING_CLIP, label: 'derived standing pose (idle)' }] : []),
      ]
    : [];

  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: '#0b1118', color: '#e6edf3', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ padding: 8, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12, borderBottom: '1px solid #223' }}>
        <strong style={{ marginRight: 8 }}>Clip preview</strong>
        <select value={clip ?? ''} onChange={(e) => setClip(e.target.value || null)} style={{ maxWidth: '100%' }}>
          <option value="">Bind pose</option>
          {options.map((o) => (
            <option key={o.key} value={o.key}>{o.label}</option>
          ))}
        </select>
        <label>
          scrub{' '}
          <input type="range" min={0} max={1} step={0.01} value={time ?? 0} onChange={(e) => setTime(Number(e.target.value))} />
        </label>
        <button onClick={() => setTime(time === null ? 0 : null)}>{time === null ? 'Pause' : 'Play'}</button>
        <label>
          speed <input type="number" step={0.1} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} style={{ width: 50 }} />
        </label>
        {(['side', 'front', 'three-quarter'] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} style={{ fontWeight: v === view ? 700 : 400 }}>{v}</button>
        ))}
      </div>
      <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
        <Canvas shadows camera={{ position: [2.3, 1.3, 2.3], fov: 40 }} gl={{ preserveDrawingBuffer: true }}>
          <color attach="background" args={['#18222d']} />
          <hemisphereLight args={['#ffffff', '#445566', 1.2]} />
          <directionalLight position={[4, 6, 3]} intensity={2} castShadow />
          <gridHelper args={[12, 48, '#5d7183', '#2c3a47']} />
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, -0.001, 0]}>
            <planeGeometry args={[12, 12]} />
            <shadowMaterial opacity={0.35} />
          </mesh>
          <Suspense fallback={null}>
            {strip > 0 ? (
              Array.from({ length: strip }, (_, i) => (
                <PreviewCharacter key={i} clip={clip} time={i / strip} speed={speed} onReady={setGltf} x={(i - (strip - 1) / 2) * 1.1} />
              ))
            ) : (
              <PreviewCharacter clip={clip} time={time} speed={speed} onReady={setGltf} />
            )}
          </Suspense>
          <OrbitControls ref={controlsRef as never} target={[0, 0.9, 0]} />
        </Canvas>
        {!gltf && <div style={{ position: 'absolute', top: 12, left: 12 }}>Loading {config.glbUrl}…</div>}
      </div>
      {measurements && strip === 0 && (
        <div style={{ maxHeight: '32vh', overflow: 'auto', fontSize: 11, padding: 8, borderTop: '1px solid #223' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>{['#', 'clip', 'dur', 'tracks', 'static', 'max rot°', 'flight', 'stride m/s', 'hips bob cm', 'min sole y'].map((h) => <th key={h} style={{ textAlign: 'left', padding: '2px 6px' }}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {measurements.map((m, i) => (
                <tr key={i} style={{ opacity: m.isStatic ? 0.55 : 1 }}>
                  <td style={{ padding: '2px 6px' }}>{i}</td>
                  <td style={{ padding: '2px 6px' }}>{m.name}</td>
                  <td style={{ padding: '2px 6px' }}>{m.duration.toFixed(2)}</td>
                  <td style={{ padding: '2px 6px' }}>{m.boundTracks}</td>
                  <td style={{ padding: '2px 6px' }}>{m.isStatic ? 'yes' : 'no'}</td>
                  <td style={{ padding: '2px 6px' }}>{m.maxBoneRotationDeg}</td>
                  <td style={{ padding: '2px 6px' }}>{m.flightFraction ?? '–'}</td>
                  <td style={{ padding: '2px 6px' }}>{m.groundSpeed ?? '–'}</td>
                  <td style={{ padding: '2px 6px' }}>{m.hipsBobCm ?? '–'}</td>
                  <td style={{ padding: '2px 6px' }}>{m.minSoleY ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
