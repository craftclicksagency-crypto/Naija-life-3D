import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { FleetCar } from '../world/vehicles/FleetCar';
import type { VehiclePlacement } from '../world/vehicles/vehiclePlacements';

/**
 * Dev benchmark (F08.2-A, 17 Dec 2026): ?fleetPreview&bench=<count>[&ids=a,b,c][&dur=24][&fleetLods=off]
 *
 * <count> vehicles of the pilot types, drawn by the game's own FleetCar (so the real level switching runs), parked in
 * two lanes from 8 m to 308 m ahead of the camera, alternately facing each way. The renderer is set as the game sets
 * it: device pixel ratio 1, antialiasing, shadows, a 50° camera. After every vehicle is visible and 3 s of settling,
 * the camera holds still for a third of the run, drives 150 m along the lanes and back (deterministic in time), and
 * every frame is recorded:
 *   frame interval (ms; use a browser without the frame-rate cap for meaningful frame rates),
 *   render time (ms): gl.render plus a one-pixel read-back that waits for the GPU, so it includes GPU work,
 *   triangles and draw calls from renderer.info.
 * window.__benchResult then holds the averages and percentiles, the load times (all vehicles visible; every GLB
 * downloaded, from resource timing), the JavaScript heap (Chrome only), renderer.info.memory and an estimate of GPU
 * memory (unique geometry buffers plus unique textures as RGBA8 with mip-maps). `&fleetLods=off` measures the same
 * scene with the old near/far models.
 */
const q = new URLSearchParams(window.location.search);
const COUNT = Math.max(1, Number(q.get('bench')) || 10);
const IDS = (q.get('ids') ?? 'police_two,bus_city,bike_sport').split(',');
const DUR = Number(q.get('dur') ?? 24);

type Sample = { dt: number; render: number; tris: number; calls: number };

function pct(sorted: number[], p: number) {
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0;
}

function gpuEstimate(scene: THREE.Object3D) {
  const geos = new Set<THREE.BufferGeometry>(), texs = new Set<THREE.Texture>();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    geos.add(m.geometry);
    for (const mat of Array.isArray(m.material) ? m.material : [m.material])
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) texs.add(v);
  });
  let geometry = 0, textures = 0;
  for (const g of geos) {
    for (const a of Object.values(g.attributes)) geometry += (a as THREE.BufferAttribute).array.byteLength;
    if (g.index) geometry += g.index.array.byteLength;
  }
  for (const t of texs) {
    const img = t.image as { width?: number; height?: number } | undefined;
    if (img?.width && img?.height) textures += img.width * img.height * 4 * 4 / 3;
  }
  return { geometryMB: +(geometry / 1e6).toFixed(1), texturesMB: +(textures / 1e6).toFixed(1), totalMB: +((geometry + textures) / 1e6).toFixed(1), uniqueTextures: texs.size };
}

const Runner: React.FC<{ placements: VehiclePlacement[]; onDone: (r: unknown) => void }> = ({ placements, onDone }) => {
  const { gl, scene, camera } = useThree();
  const start = useRef(performance.now());
  const phase = useRef<{ visibleAt: number; visibleAtNav: number; runFrom: number } | null>(null);
  const samples = useRef<Sample[]>([]);
  const last = useRef(performance.now());
  const pixel = useMemo(() => new Uint8Array(4), []);
  const done = useRef(false);
  // render here (priority 1), timing gl.render plus a read-back that waits for the GPU
  useFrame(() => {
    const now = performance.now();
    const dt = now - last.current;
    last.current = now;
    if (!phase.current) {
      const visible = placements.every((p) => {
        let mesh = false;
        scene.getObjectByName(`fleet-car-${p.key}`)?.traverse((o) => { if ((o as THREE.Mesh).isMesh) mesh = true; });
        return mesh;
      });
      if (visible) phase.current = { visibleAt: now - start.current, visibleAtNav: now, runFrom: now + 3000 };
    }
    let t = -1;
    if (phase.current && now >= phase.current.runFrom) t = (now - phase.current.runFrom) / 1000;
    // camera: chase height, looking down the lanes; still for a third of the run, then 150 m out and back
    const u = t < 0 ? 0 : Math.min(1, t / DUR);
    const z = u < 1 / 3 ? 0 : u < 2 / 3 ? (u - 1 / 3) * 3 * 150 : (1 - u) * 3 * 150;
    camera.position.set(0, 3.5, z - 6);
    camera.lookAt(0, 1.2, z + 20);
    const r0 = performance.now();
    gl.render(scene, camera);
    const ctx = gl.getContext();
    ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixel);
    const render = performance.now() - r0;
    if (t >= 0 && t <= DUR) samples.current.push({ dt, render, tris: gl.info.render.triangles, calls: gl.info.render.calls });
    if (t > DUR && !done.current) {
      done.current = true;
      const s = samples.current.slice(1);
      const dts = s.map((x) => x.dt).sort((a, b) => a - b), rs = s.map((x) => x.render).sort((a, b) => a - b);
      const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
      const glb = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((e) => e.name.includes('.glb'));
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      onDone({
        count: COUNT, ids: IDS, lods: !q.has('fleetLods'), frames: s.length, durationS: DUR,
        fps: +(1000 / mean(dts)).toFixed(1),
        frameMs: { mean: +mean(dts).toFixed(2), p50: +pct(dts, 0.5).toFixed(2), p95: +pct(dts, 0.95).toFixed(2), p99: +pct(dts, 0.99).toFixed(2), max: +dts[dts.length - 1].toFixed(2) },
        renderMs: { mean: +mean(rs).toFixed(2), p50: +pct(rs, 0.5).toFixed(2), p95: +pct(rs, 0.95).toFixed(2), p99: +pct(rs, 0.99).toFixed(2) },
        triangles: { mean: Math.round(mean(s.map((x) => x.tris))), max: Math.max(...s.map((x) => x.tris)) },
        drawCalls: { mean: Math.round(mean(s.map((x) => x.calls))), max: Math.max(...s.map((x) => x.calls)) },
        // loadMs: first full view timed from this scene's mount and from page navigation (includes the dev server's
        // unbundled JavaScript); GLB bytes fetched before that view, and over the whole run (levels loaded on switches)
        loadMs: (() => { const bytes = (l: PerformanceResourceTiming[]) => +(l.reduce((a, e) => a + (e.transferSize || e.encodedBodySize || 0), 0) / 1e6).toFixed(2); const first = glb.filter((e) => e.responseEnd <= phase.current!.visibleAtNav); return { allVisible: Math.round(phase.current!.visibleAt), allVisibleSinceNavigation: Math.round(phase.current!.visibleAtNav), glbBeforeFirstView: first.length, glbMBBeforeFirstView: bytes(first), glbDuringRun: glb.length, glbMBDuringRun: bytes(glb) }; })(),
        memory: { jsHeapMB: mem ? +(mem.usedJSHeapSize / 1e6).toFixed(1) : null, rendererGeometries: gl.info.memory.geometries, rendererTextures: gl.info.memory.textures, gpuEstimate: gpuEstimate(scene) },
        viewport: { width: gl.domElement.clientWidth, height: gl.domElement.clientHeight, dpr: gl.getPixelRatio() },
      });
    }
  }, 1);
  return null;
};

export const FleetBenchScreen: React.FC = () => {
  const placements = useMemo<VehiclePlacement[]>(() => Array.from({ length: COUNT }, (_, i) => ({
    key: `bench_${i}`, type: IDS[i % IDS.length], s: 0, u: 0, yaw: 0, kind: 'parked', drivable: false, location: 'bench',
    world: { x: i % 2 ? 3.5 : -3.5, y: 0, z: 8 + i * (300 / COUNT), yaw: i % 2 ? Math.PI : 0 },
  }) as VehiclePlacement), []);
  const [result, setResult] = useState<unknown>(null);
  useEffect(() => { if (result) (window as unknown as { __benchResult: unknown }).__benchResult = result; }, [result]);
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Canvas dpr={1} shadows gl={{ antialias: true, powerPreference: 'high-performance' }} camera={{ fov: 50, near: 0.2, far: 2500, position: [0, 3.5, -6] }}>
        <color attach="background" args={['#9cc3e6']} />
        <hemisphereLight args={['#ffffff', '#8a7d68', 0.9]} />
        <directionalLight position={[30, 60, 20]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-60} shadow-camera-right={60} shadow-camera-top={60} shadow-camera-bottom={-60} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 150]} receiveShadow>
          <planeGeometry args={[80, 700]} />
          <meshStandardMaterial color="#6b6f73" />
        </mesh>
        <Suspense fallback={null}>
          {placements.map((p) => <FleetCar key={p.key} p={p} />)}
        </Suspense>
        <Runner placements={placements} onDone={setResult} />
      </Canvas>
      <pre data-testid="bench-result" style={{ position: 'absolute', left: 8, top: 8, margin: 0, font: '11px monospace', background: 'rgba(255,255,255,0.85)', padding: 6 }}>
        {result ? JSON.stringify(result, null, 1) : `bench ${COUNT} × ${IDS.join(', ')}${q.has('fleetLods') ? ' (levels off)' : ''}: running…`}
      </pre>
    </div>
  );
};
