import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import contractJson from './bridgePilot/ab-nae-pilot.json';
import type { InterchangeContract, Lod } from '../world/infrastructure/bridgeKit';
import { at, sectionAt, sectionsOf, tangent, type Sec } from '../world/infrastructure/contract';
import { setNight } from '../world/infrastructure/bridgeMaterials';
import { loadBridgeKit, type LoadedKit } from '../world/infrastructure/kitLoader';
import { distanceTo, footprint, LOD_DWELL, lodFor } from '../world/infrastructure/lod';
import { fetchTile, tileIndex, type LoadedTile } from '../world/wuse2/tiles/tileData';
import { GeoRoads } from '../world/wuse2/GeoRoads';
import { TerrainMesh } from '../world/wuse2/TerrainMesh';

/**
 * Wuse II Stages C.4-A to C.4-A.2, dev only (?bridgePilot): the pilot interchange, Ahmadu Bello Way over Nnamdi Azikiwe
 * Expressway, in isolation. "Flat" is the section [-1,0] exactly as the game draws it today. "Elevated" draws the bridge
 * kit from the elevation contract (tools/geo/interchange-pilot.ts) over the same section's roads, built by the game's own
 * road builder without the stretches that leave the ground (tools/geo/pilot-ground-roads.mjs).
 * "Test: both sides" is a made-up interchange (tools/geo/interchange-fixture.ts) that shows left-side merges.
 * Not wired into play: nothing here changes physics, collision, navigation or the game's roads.
 *
 * URL: ?bridgePilot&view=flat|elevated&lod=0|1|2|auto&cam=<see CAMS>&night=1&foundations=1&panel=0&site=sides
 */
type Contract = InterchangeContract & { belowRoads: { osmId: number }[] };
const PILOT = contractJson as unknown as Contract;
type View = 'flat' | 'elevated';
const CAMS = ['overview', 'top', 'under', 'deck', 'side', 'merge', 'nose', 'ramp', 'walkway', 'piers', 'sign', 'guide', 'join', 'corner', 'tiein', 'kerb', 'mouth', 'soffit', 'below'] as const;
const SIDE_CAMS: Cam[] = ['overview', 'top', 'nose', 'merge', 'mouth', 'deck'];
type Cam = (typeof CAMS)[number];
type Layers = LoadedTile['layers'];
const q = new URLSearchParams(window.location.search), SIDES = q.get('site') === 'sides';
const W = window as unknown as Record<string, unknown>;
const SHADOWS = ['concrete', 'wall', 'asphalt'];

/** The kit, prepared off screen and kept whole: changing view, level or time of day only hides and shows. */
const Kit: React.FC<{ C: Contract; show: boolean; lod: Lod | 'auto'; foundations: boolean; night: boolean; onKit: (k: LoadedKit) => void; onLod: (l: Lod) => void }> = ({ C, show, lod, foundations, night, onKit, onLod }) => {
  const { gl, scene, camera } = useThree(), [kit, setKit] = useState<LoadedKit | null>(null), [auto, setAuto] = useState<Lod>(0);
  const points = useMemo(() => footprint(C), [C]), since = useRef(0);
  useEffect(() => {
    let k: LoadedKit | null = null, gone = false;
    loadBridgeKit(C, gl, scene, camera).then((x) => { if (gone) x.dispose(); else { k = x; setKit(x); onKit(x); } }).catch((e) => console.error('bridge kit', e));
    return () => { gone = true; k?.dispose(); };
  }, [C, gl, scene, camera]);
  useEffect(() => { if (kit) setNight(kit.materials, night); }, [kit, night]);
  useFrame((_, dt) => {
    since.current += dt; if (lod !== 'auto' || since.current < LOD_DWELL) return;
    const p = camera.position, l = lodFor(distanceTo(points, p.x, p.y, p.z), auto); if (l !== auto) { since.current = 0; setAuto(l); }
  });
  const level = lod === 'auto' ? auto : lod;
  useEffect(() => onLod(level), [level]);
  if (!kit) return null;
  return (
    <group name="bridge-kit" visible={show}>
      {kit.levels.map((parts, l) => (
        <group key={l} visible={l === level}>
          {parts.map(({ part: p, geometry }) => <mesh key={p} geometry={geometry} material={kit.materials[p]} visible={(p !== 'foundation' || foundations) && (p !== 'glow' || night)} castShadow={SHADOWS.includes(p)} receiveShadow={p !== 'glow'} renderOrder={p === 'glow' ? 2 : 0} />)}
        </group>
      ))}
    </group>
  );
};

/** Flat ground and plain road strips for the made-up test site. */
const SidesGround: React.FC = () => (
  <group>
    {([[0, 0, 640, 640, '#8a7f5c', -0.02], [-10, 0, 10.95, 640, '#23262b', 0], [10, 0, 10.95, 640, '#23262b', 0], [-225, 0, 190, 7, '#23262b', 0], [225, 0, 190, 7, '#23262b', 0]] as [number, number, number, number, string, number][]).map(([x, z, w, d, c, y], i) => (
      <mesh key={i} position={[x, y, z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[w, d]} /><meshStandardMaterial color={c} roughness={0.9} /></mesh>
    ))}
  </group>
);

/** The section's OSM buildings as plain blocks (height 6 m where none is known), one merged mesh. */
const Blocks: React.FC<{ t: LoadedTile }> = ({ t }) => {
  const geo = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [];
    for (const b of t.grey.buildings) {
      const f = b.footprint; if (f.length < 3) continue;
      const shape = new THREE.Shape(f.map(([x, z]) => new THREE.Vector2(x, -z)));
      const h = b.height ?? 6, g0 = Math.min(...f.map(([x, z]) => t.groundY(x, z)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
      g.rotateX(-Math.PI / 2); g.translate(0, g0 - 0.3, 0);
      parts.push(g.toNonIndexed());
    }
    return parts.length ? mergeGeometries(parts) : null;
  }, [t]);
  if (!geo) return null;
  return <mesh geometry={geo} castShadow receiveShadow><meshStandardMaterial color="#d9d2c3" roughness={0.95} /></mesh>;
};

function cameraFor(C: Contract, cam: Cam, groundY: (x: number, z: number) => number, t: LoadedTile | null): { pos: THREE.Vector3; target: THREE.Vector3 } {
  const V = (p: [number, number, number]) => new THREE.Vector3(...p);
  const d0 = C.decks[0], d1 = C.decks[1] ?? d0, S0 = sectionsOf(C, d0.sections), S1 = sectionsOf(C, d1.sections);
  const mid = (k: typeof d0) => (k.viaductM.start + k.viaductM.end) / 2, m0 = sectionAt(S0, mid(d0)), g = groundY(m0.x, m0.z);
  const ahead = (sec: Sec[], s: number, o: number, up: number, by: number, dn = 0) => { const a = sectionAt(sec, s), b = sectionAt(sec, s + by); return { pos: V(at(a, o, a.y + up)), target: V(at(b, o, b.y + up - dn)) }; };
  const near = (dx: number, dy: number, dz: number, x: number, y: number, z: number) => ({ pos: V([x + dx, y + dy, z + dz]), target: V([x, y, z]) });
  switch (cam) {
    case 'top': return { pos: V([m0.x, g + 190, m0.z + 1]), target: V([m0.x, g, m0.z]) };
    case 'deck': return ahead(S0, d0.viaductM.start - 50, 1.75, 1.4, 60, 0.2);
    case 'walkway': return ahead(S0, d0.viaductM.start + 8, 4.25 + 0.4 + 0.9, 1.8, 30, 0.5);
    case 'under': {
      // a driver's eye on the expressway, 60 m before the fascia sign of the first road below
      const s = C.signs.find((x) => x.kind === 'guide' && x.mount === 'fascia')!, o: [number, number] = [s.x, s.z];
      const r = t!.grey.roads.filter((w) => C.belowRoads.some((b) => b.osmId === w.osmId)).map((w) => ({ w, d: Math.min(...w.points.map((p) => Math.hypot(p[0] - o[0], p[1] - o[1]))) })).sort((a, b) => a.d - b.d)[0].w.points;
      let k = 0; r.forEach((p, i) => { if (Math.hypot(p[0] - o[0], p[1] - o[1]) < Math.hypot(r[k][0] - o[0], r[k][1] - o[1])) k = i; });
      const a = r[Math.max(0, k - 1)], b = r[Math.min(r.length - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = o[0] - ((b[0] - a[0]) / L) * 60, z = o[1] - ((b[1] - a[1]) / L) * 60;
      return { pos: V([x, groundY(x, z) + 1.4, z]), target: V([o[0], s.y - 1.5, o[1]]) };
    }
    case 'guide': { const s = C.signs.find((x) => x.kind === 'guide' && x.mount === 'post')!, side: [number, number] = [-s.nz, s.nx]; return near(s.nx * 13 + side[0] * 4, -1.6, s.nz * 13 + side[1] * 4, s.x, s.y - 0.4, s.z); }
    case 'join': { const r = C.ramps.find((x) => x.ownStructure)!, e = sectionsOf(C, r.sections).at(-1)!; return near(0.5, 22, 9, e.x, e.y, e.z); }
    case 'corner': { // straight down on the two corners where ramp 169622029 meets the other ramp
      const r = C.ramps.find((x) => x.ownStructure)!, e = sectionsOf(C, r.sections).at(-1)!; return { pos: V([e.x, e.y + 9, e.z + 0.01]), target: V([e.x, e.y, e.z]) };
    }
    case 'kerb': { const k = C.decks.find((x) => x.noses.some((n) => (n.side ?? 1) > 0))!, sec = k === d0 ? S0 : S1, n = k.noses.find((x) => (x.side ?? 1) > 0)!, a = sectionAt(sec, n.s - n.dir * 1.6), b = sectionAt(sec, n.s + n.dir * 5); return { pos: V(at(a, 7.6, a.y + 1.9)), target: V(at(b, 5.4, b.y)) }; }
    case 'mouth': {
      const side = SIDES ? -1 : 1, k = C.decks.find((x) => x.openings.some((o) => (o.side ?? 1) === side))!, sec = k === d0 ? S0 : S1, o = k.openings.find((x) => (x.side ?? 1) === side)!, s = (o.from + o.to) / 2, a = sectionAt(sec, s - 14), b = sectionAt(sec, s + 3);
      return { pos: V(at(a, 1 * side, a.y + 4.5)), target: V(at(b, 6 * side, b.y)) };
    }
    case 'soffit': { const l = d0.underLights![2]; return { pos: V([l.x + l.ux * 9 + l.uz * 7, l.ground[40] + 1.6, l.z + l.uz * 9 - l.ux * 7]), target: V([l.x, l.y - 0.6, l.z]) }; }
    case 'below': { // a driver's eye on the expressway, 24 m before the deck
      const a = C.signs.find((x) => x.kind === 'guide' && x.mount === 'fascia')!, l = d0.underLights!.reduce((p, x) => (Math.hypot(x.x - a.x, x.z - a.z) < Math.hypot(p.x - a.x, p.z - a.z) ? x : p)), y = l.ground[40];
      return { pos: V([a.x + a.nx * 22, groundY(a.x + a.nx * 22, a.z + a.nz * 22) + 1.5, a.z + a.nz * 22]), target: V([a.x - a.nx * 12, y + 1.2, a.z - a.nz * 12]) };
    }
    case 'tiein': { const e = S0[0], n = tangent(e); return near(-n[0] * 14 + e.ux * 9, 6, -n[1] * 14 + e.uz * 9, e.x + n[0] * 6 + e.ux * 3, e.y, e.z + n[1] * 6 + e.uz * 3); }
    case 'sign': { const s = C.signs.find((x) => x.kind === 'guide' && x.mount === 'fascia')!; return near(s.nx * 16, -2.5, s.nz * 16, s.x, s.y, s.z); }
    case 'side': { const a = S0[0], b = S0.at(-1)!, L = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L; return near(nx * 120, 2, nz * 120, m0.x, g + 4, m0.z); }
    case 'piers': { const p = d0.supports.filter((x) => x.kind === 'pier')[2], n = tangent(sectionAt(S0, p.s)); return { pos: V([p.x - n[0] * 15 - n[1] * 9, p.groundM + 1.7, p.z - n[1] * 15 + n[0] * 9]), target: V([p.x, p.groundM + 3.6, p.z]) }; }
    case 'merge': case 'nose': {
      const k = C.decks.find((x) => x.noses.length && x !== d0) ?? d0, sec = k === d0 ? S0 : S1, n = k.noses.find((x) => !SIDES || x.side === -1)!, sd = n.side ?? 1, e = sectionAt(sec, n.s), tn = tangent(e), o = (sd * (n.innerM + 4.25)) / 2, p = at(e, o, e.y);
      return cam === 'nose' ? { pos: V(at(sectionAt(sec, n.s - n.dir * 14), 5.2 * sd, e.y + 1.75)), target: V(at(sectionAt(sec, n.s + n.dir * 12), (n.innerM - 1) * sd, e.y + 0.4)) }
        : { pos: V([p[0] - tn[0] * n.dir * 26 + e.ux * 20 * sd, e.y + 15, p[2] - tn[1] * n.dir * 26 + e.uz * 20 * sd]), target: V(p) };
    }
    case 'ramp': { const i = C.ramps.findIndex((r) => r.ownStructure), sec = sectionsOf(C, C.ramps[i].sections), p = sec[Math.floor(sec.length / 2)]; return { pos: V([p.x + p.ux * 30 + p.uz * 8, p.g + 6, p.z + p.uz * 30 - p.ux * 8]), target: V([p.x, p.g + 2.5, p.z]) }; }
    default: return near(-95, 55, 105, m0.x, g, m0.z);
  }
}

const CameraRig: React.FC<{ C: Contract; cam: Cam; groundY: (x: number, z: number) => number; t: LoadedTile | null }> = ({ C, cam, groundY, t }) => {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update: () => void } | null };
  useEffect(() => {
    const c = cameraFor(C, cam, groundY, t);
    camera.position.copy(c.pos); camera.lookAt(c.target);
    if (controls) { controls.target.copy(c.target); controls.update(); }
  }, [C, cam, groundY, t, camera, controls]);
  return null;
};

interface Stats { fps: number; calls: number; triangles: number; frameMs: number }
const StatsProbe: React.FC<{ onStats: (s: Stats) => void }> = ({ onStats }) => {
  const { gl } = useThree();
  const acc = useRef({ n: 0, t: 0, last: performance.now() });
  useFrame(() => {
    const now = performance.now(), a = acc.current;
    a.n++; a.t += now - a.last; a.last = now;
    if (a.t >= 1000) {
      const s = { fps: Math.round((a.n * 1000) / a.t), frameMs: +(a.t / a.n).toFixed(2), calls: gl.info.render.calls, triangles: gl.info.render.triangles };
      W.__bridgePilotStats = s;
      onStats(s); a.n = 0; a.t = 0;
    }
  });
  return null;
};

const FLAT = () => 0;
interface Options { view: View; lod: Lod | 'auto'; cam: Cam; foundations: boolean; night: boolean; panel: boolean }
export const BridgePilotScreen: React.FC = () => {
  const [C, setC] = useState<Contract | null>(SIDES ? null : PILOT), [kit, setKit] = useState<LoadedKit | null>(null), [level, setLevel] = useState<Lod>(0);
  const [t, setT] = useState<LoadedTile | null>(null);
  const [ground, setGround] = useState<Layers | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [o, setO] = useState<Options>({ view: (q.get('view') as View) || 'elevated', lod: q.get('lod') === 'auto' ? 'auto' : (Number(q.get('lod') ?? 0) as Lod), cam: CAMS.includes(q.get('cam') as Cam) ? (q.get('cam') as Cam) : 'overview', foundations: q.get('foundations') === '1', night: q.get('night') === '1', panel: q.get('panel') !== '0' });
  const set = (p: Partial<Options>) => setO((x) => ({ ...x, ...p }));
  const [stats, setStats] = useState<Stats | null>(null);
  const onKit = (k: LoadedKit) => { setKit(k); W.__bridgePilotKit = { ...k.timings, worker: k.worker, meshKB: Math.round(k.meshBytes / 1024) }; W.__bridgePilotReady = true; };
  useEffect(() => {
    W.__bridgePilotSet = set;
    if (SIDES) { import('./bridgePilot/both-sides-fixture.json').then((x) => setC(x.default as unknown as Contract)).catch((e) => setErr(String(e))); return; }
    Promise.all([
      tileIndex().then((ix) => { const e = ix.find((x) => x.offset[0] === -1 && x.offset[1] === 0); if (!e) throw new Error('section [-1,0] is not built'); return fetchTile(e); }),
      import('./bridgePilot/ground-roads.json'),
    ]).then(([x, g]) => { setT(x); setGround((g.default as unknown as { layers: Layers }).layers); }).catch((e) => setErr(String(e)));
  }, []);
  const { view, lod, cam, foundations, night, panel } = o, ready = C && (SIDES || (t && ground)), groundY = t?.groundY ?? FLAT;
  const kitTris = kit?.levels.map((l) => l.reduce((n, g) => n + (g.part === 'glow' || g.part === 'foundation' ? 0 : g.geometry.index!.count / 3), 0));
  const btn = (on: boolean): React.CSSProperties => ({ minHeight: 32, padding: '4px 10px', background: on ? '#0f766e' : '#1f2937', color: '#fff', border: '1px solid #374151', borderRadius: 6 });
  const row: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }, sky = night ? '#0b1220' : '#cfd8e3';
  return (
    <div style={{ position: 'fixed', inset: 0, background: sky }}>
      {ready && (
        <Canvas shadows camera={{ fov: 55, near: 0.5, far: 4000 }} gl={{ antialias: true }} dpr={[1, 2]}>
          <color attach="background" args={[sky]} />
          <hemisphereLight key={night ? 'n' : 'd'} args={night ? ['#7488b4', '#2a2620', 0.9] : ['#e8f0ff', '#8a7a5a', 0.7]} />
          <directionalLight position={[-300, 500, 200]} color={night ? '#9db4e0' : '#ffffff'} intensity={night ? 0.35 : 1.6} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-400} shadow-camera-right={400} shadow-camera-top={400} shadow-camera-bottom={-400} shadow-camera-far={1500} shadow-normalBias={0.15} target-position={SIDES ? [0, 0, 0] : [-2249, 0, -1305]} />
          {t && ground && (
            <>
              <TerrainMesh T={t.T} groundY={t.groundY} />
              <group visible={view === 'flat'}><GeoRoads groundY={t.groundY} show layers={t.layers} /></group>
              <group visible={view === 'elevated'}><GeoRoads groundY={t.groundY} show layers={ground} /></group>
              <Blocks t={t} />
            </>
          )}
          {SIDES && <SidesGround />}
          <Kit C={C} show={view === 'elevated'} lod={lod} foundations={foundations} night={night} onKit={onKit} onLod={setLevel} />
          <OrbitControls makeDefault maxPolarAngle={Math.PI * 0.6} />
          <CameraRig C={C} cam={cam} groundY={groundY} t={t} />
          <StatsProbe onStats={setStats} />
        </Canvas>
      )}
      {!ready && <div style={{ padding: 24 }}>{err ?? 'Loading…'}</div>}
      {!panel && <button type="button" style={{ ...btn(false), position: 'absolute', top: 8, left: 8 }} onClick={() => set({ panel: true })}>{SIDES ? 'Test site' : 'Pilot'} {view} · LOD{level}{lod === 'auto' ? ' auto' : ''} · {stats ? `${stats.fps} fps · ${stats.calls} calls` : '…'}</button>}
      {panel && <div data-testid="bridge-pilot-panel" style={{ position: 'absolute', top: 8, left: 8, maxWidth: 'min(440px, calc(100vw - 16px))', background: 'rgba(17,24,39,0.86)', color: '#e5e7eb', padding: 10, borderRadius: 8, font: '12px/1.4 system-ui, sans-serif' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><div style={{ fontWeight: 700, fontSize: 13 }}>{SIDES ? 'Test: ramps on both sides (made up, not a real place)' : 'C.4-A.2 pilot: Ahmadu Bello Way over Nnamdi Azikiwe Expressway'}</div><button type="button" aria-label="Hide panel" style={btn(false)} onClick={() => set({ panel: false })}>Hide</button></div>
        <div style={{ opacity: 0.8 }}>Dev preview, not in play. Alignments and road names: OpenStreetMap. Heights, member sizes and sign positions: game design values, not survey data.</div>
        <div style={row}>{(['flat', 'elevated'] as View[]).map((v) => <button key={v} type="button" style={btn(view === v)} onClick={() => set({ view: v })}>{v === 'flat' ? 'Flat (game today)' : 'Elevated (pilot)'}</button>)}</div>
        <div style={row}>
          {([0, 1, 2, 'auto'] as const).map((l) => <button key={l} type="button" style={btn(lod === l)} onClick={() => set({ lod: l })}>{l === 'auto' ? `Auto (LOD${level})` : `LOD${l}`}</button>)}
          <button type="button" style={btn(night)} onClick={() => set({ night: !night })}>Night</button>
          <button type="button" style={btn(foundations)} onClick={() => set({ foundations: !foundations })}>Foundations</button>
        </div>
        <div style={row}>{(SIDES ? SIDE_CAMS : CAMS).map((c) => <button key={c} type="button" style={btn(cam === c)} onClick={() => set({ cam: c })}>{c}</button>)}</div>
        <div data-testid="bridge-pilot-stats" style={{ marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
          {stats ? `${stats.fps} fps · ${stats.frameMs} ms · ${stats.calls} draw calls · ${stats.triangles.toLocaleString()} triangles (whole frame)` : 'measuring…'}
          <br />{kit && kitTris ? `Kit triangles by day: ${kitTris.map((n, l) => `LOD${l} ${n.toLocaleString()}`).join(' · ')}. Prepared in ${kit.timings.total} ms${kit.worker ? ', off the main thread' : ''}.` : 'Preparing the bridge…'}
        </div>
      </div>}
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(17,24,39,0.7)', color: '#e5e7eb', padding: '3px 8px', font: '10px/1.3 system-ui, sans-serif' }}>© OpenStreetMap contributors (ODbL) · Terrain: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA</div>
    </div>
  );
};
