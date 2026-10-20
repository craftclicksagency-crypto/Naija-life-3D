import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import data from './geo/wuse2-benchmark.json';
import imageryUrl from './geo/s2-benchmark.png';

/**
 * Dev tool (?geoGreybox): the geographic grey-box of the approved benchmark, Aminu Kano
 * Crescent at Alexandria Crescent / Monrovia Street, built from real map data in NL-WUSE2-TM
 * world coordinates (tools/geo/build-benchmark.mjs). Separate from the playable street.
 *
 * Nothing here is invented: roads are centrelines only (widths are unknown), heights come from
 * OSM levels or the Open Buildings 2023 model (approximate), and buildings without any height
 * source are drawn as red 3 m placeholders marked "height unknown".
 * window.__geoView('top' | 'oblique' | 'street') frames the camera for screenshots.
 */
type XZ = [number, number];
interface Road { osmId: number; name: string | null; highway: string; lanes: number | null; oneway: boolean; points: XZ[]; nameStatus: string }
interface Building { osmId: number; footprint: XZ[]; height: number | null; heightSource: string; heightStatus: string; footprintStatus: string; base: number }
interface Junction { osmNode: number; with: string; world: XZ }
const D = data as unknown as {
  benchmark: { name: string; centre: { lat: number; lon: number }; halfSize: number };
  grid: { name: string; referenceElevation: number };
  terrain: { step: number; origin: XZ; size: number; heights: number[]; imageryUV: number[] };
  roads: Road[];
  junctions: Junction[];
  buildings: Building[];
  datasets: { id: string; name: string; licence: string; attribution: string; retrieved: string }[];
  imagery: { scene: string; datetime: string };
};

const T = D.terrain;
/** Terrain height (world y) at a world x/z, bilinear on the 30 m grid. */
function groundY(x: number, z: number) {
  const fx = (x - T.origin[0]) / T.step, fz = (z - T.origin[1]) / T.step;
  const i = Math.max(0, Math.min(T.size - 2, Math.floor(fx))), j = Math.max(0, Math.min(T.size - 2, Math.floor(fz)));
  const tx = Math.min(1, Math.max(0, fx - i)), tz = Math.min(1, Math.max(0, fz - j));
  const h = (a: number, b: number) => T.heights[b * T.size + a];
  return (h(i, j) * (1 - tx) + h(i + 1, j) * tx) * (1 - tz) + (h(i, j + 1) * (1 - tx) + h(i + 1, j + 1) * tx) * tz;
}
const CENTRE: XZ = [T.origin[0] + ((T.size - 1) * T.step) / 2, T.origin[1] + ((T.size - 1) * T.step) / 2];

const Terrain: React.FC<{ imagery: boolean }> = ({ imagery }) => {
  const tex = useMemo(() => {
    const t = new THREE.TextureLoader().load(imageryUrl);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter; // show the real 10 m pixels, not a smoothed guess
    return t;
  }, []);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j < T.size; j++) for (let i = 0; i < T.size; i++) pos.push(T.origin[0] + i * T.step, T.heights[j * T.size + i] - 0.3, T.origin[1] + j * T.step);
    for (let j = 0; j < T.size - 1; j++)
      for (let i = 0; i < T.size - 1; i++) {
        const a = j * T.size + i, b = a + 1, c = a + T.size, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(T.imageryUV, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <mesh geometry={geo} receiveShadow>
      {imagery ? <meshBasicMaterial map={tex} /> : <meshStandardMaterial color="#b9b7ae" roughness={1} />}
    </mesh>
  );
};

/** Flat ribbon along a polyline, draped on the terrain. */
function ribbon(points: XZ[], width: number, lift: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k < points.length; k++) {
    const [x, z] = points[k];
    const [px, pz] = points[Math.max(0, k - 1)], [nx, nz] = points[Math.min(points.length - 1, k + 1)];
    let dx = nx - px, dz = nz - pz;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    const ox = -dz * (width / 2), oz = dx * (width / 2);
    pos.push(x + ox, groundY(x + ox, z + oz) + lift, z + oz, x - ox, groundY(x - ox, z - oz) + lift, z - oz);
    if (k > 0) { const a = (k - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

const ROAD_COLOUR = (r: Road) => (r.name === 'Aminu Kano Crescent' ? '#e8590c' : r.name ? '#2b6cb0' : r.highway === 'service' ? '#8a8f98' : '#5c6470');

const Roads: React.FC = () => {
  const parts = useMemo(() => {
    const out: { geo: THREE.BufferGeometry; colour: string; arrows: { p: THREE.Vector3; yaw: number }[] }[] = [];
    for (const r of D.roads) {
      const width = r.name === 'Aminu Kano Crescent' ? 1.6 : r.highway === 'service' ? 0.5 : 1.0;
      const arrows: { p: THREE.Vector3; yaw: number }[] = [];
      if (r.oneway) {
        let acc = 0;
        for (let k = 1; k < r.points.length; k++) {
          const [ax, az] = r.points[k - 1], [bx, bz] = r.points[k];
          const seg = Math.hypot(bx - ax, bz - az);
          for (let s = (25 - acc) % 25; s < seg; s += 25) {
            const t = s / seg, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
            arrows.push({ p: new THREE.Vector3(x, groundY(x, z) + 0.6, z), yaw: Math.atan2(bx - ax, bz - az) });
          }
          acc = (acc + seg) % 25;
        }
      }
      out.push({ geo: ribbon(r.points, width, 0.25), colour: ROAD_COLOUR(r), arrows });
    }
    return out;
  }, []);
  return (
    <>
      {parts.map((p, i) => (
        <group key={i}>
          <mesh geometry={p.geo}>
            <meshBasicMaterial color={p.colour} side={THREE.DoubleSide} />
          </mesh>
          {p.arrows.map((a, k) => (
            <mesh key={k} position={a.p} rotation={[Math.PI / 2, 0, -a.yaw + Math.PI]} >
              <coneGeometry args={[1.1, 3, 3]} />
              <meshBasicMaterial color="#111827" />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
};

const Buildings: React.FC<{ show: boolean }> = ({ show }) => {
  const items = useMemo(
    () =>
      D.buildings.map((b) => {
        const shape = new THREE.Shape(b.footprint.map(([x, z]) => new THREE.Vector2(x, -z)));
        const unknown = b.height == null;
        const h = unknown ? 3 : b.height!;
        const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const cx = b.footprint.reduce((a, p) => a + p[0], 0) / b.footprint.length, cz = b.footprint.reduce((a, p) => a + p[1], 0) / b.footprint.length;
        const colour = unknown ? '#dc2626' : b.heightSource.startsWith('osm') ? '#7fb3e6' : '#d9d6cc';
        return { geo, y: groundY(cx, cz), colour, unknown, edges: new THREE.EdgesGeometry(geo) };
      }),
    []
  );
  if (!show) return null;
  return (
    <>
      {items.map((b, i) => (
        <group key={i} position={[0, b.y, 0]}>
          <mesh geometry={b.geo} castShadow receiveShadow>
            <meshStandardMaterial color={b.colour} transparent={b.unknown} opacity={b.unknown ? 0.55 : 1} roughness={0.9} />
          </mesh>
          <lineSegments geometry={b.edges}>
            <lineBasicMaterial color={b.unknown ? '#7f1d1d' : '#4b5563'} />
          </lineSegments>
        </group>
      ))}
    </>
  );
};

/** Text sprite (canvas texture), sized in metres. */
const Label: React.FC<{ text: string; position: [number, number, number]; size?: number; colour?: string }> = ({ text, position, size = 6, colour = '#111827' }) => {
  const sprite = useMemo(() => {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d')!;
    ctx.font = '600 44px system-ui, sans-serif';
    const w = Math.ceil(ctx.measureText(text).width) + 28;
    c.width = w;
    c.height = 64;
    ctx.font = '600 44px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillRect(0, 0, w, 64);
    ctx.fillStyle = colour;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 14, 34);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
    s.scale.set((size * w) / 64, size, 1);
    s.renderOrder = 10;
    return s;
  }, [text, size, colour]);
  return <primitive object={sprite} position={position} />;
};

const Labels: React.FC = () => {
  const roadLabels = useMemo(() => {
    const seen = new Map<string, XZ>();
    for (const r of D.roads) if (r.name && !seen.has(r.name)) seen.set(r.name, r.points[Math.floor(r.points.length / 2)]);
    return [...seen.entries()];
  }, []);
  const junctions = useMemo(() => {
    const m = new Map<number, Junction>();
    for (const j of D.junctions) if (j.with === 'Alexandria Crescent' || j.with === 'Monrovia Street') m.set(j.osmNode, j);
    return [...m.values()];
  }, []);
  return (
    <>
      {roadLabels.map(([name, [x, z]]) => (
        <Label key={name} text={name} position={[x, groundY(x, z) + 14, z]} size={name === 'Aminu Kano Crescent' ? 8 : 5} colour={name === 'Aminu Kano Crescent' ? '#9a3412' : '#1e3a8a'} />
      ))}
      {junctions.map((j) => (
        <group key={j.osmNode}>
          <mesh position={[j.world[0], groundY(j.world[0], j.world[1]) + 2, j.world[1]]}>
            <cylinderGeometry args={[2.2, 2.2, 4, 20]} />
            <meshBasicMaterial color="#facc15" />
          </mesh>
          <Label text={`Junction · ${j.with}`} position={[j.world[0], groundY(j.world[0], j.world[1]) + 24, j.world[1]]} size={4.5} />
        </group>
      ))}
    </>
  );
};

const Views: React.FC = () => {
  const { camera } = useThree();
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  useEffect(() => {
    const set = (view: string) => {
      const [cx, cz] = CENTRE;
      const gy = groundY(cx, cz);
      if (view === 'top') camera.position.set(cx, gy + 720, cz + 0.01);
      else if (view === 'street') camera.position.set(cx - 40, gy + 1.7, cz + 70);
      else camera.position.set(cx - 260, gy + 230, cz + 300);
      const target = new THREE.Vector3(cx, gy + (view === 'street' ? 4 : 0), cz);
      camera.lookAt(target);
      if (controls) {
        controls.target.copy(target);
        controls.update();
      }
    };
    (window as unknown as { __geoView: (v: string) => void }).__geoView = set;
    set('oblique');
  }, [camera, controls]);
  return null;
};

export const GeoGreyboxScreen: React.FC = () => {
  const [imagery, setImagery] = useState(false);
  const [showBuildings, setShowBuildings] = useState(true);
  useEffect(() => {
    const w = window as unknown as { __geoSet: (o: { imagery?: boolean; buildings?: boolean }) => void; __geoReady: boolean };
    w.__geoSet = (o) => {
      if (o.imagery !== undefined) setImagery(o.imagery);
      if (o.buildings !== undefined) setShowBuildings(o.buildings);
    };
    w.__geoReady = true;
  }, []);
  const counts = useMemo(() => {
    const b = D.buildings;
    return {
      total: b.length,
      levels: b.filter((x) => x.heightSource.startsWith('osm')).length,
      model: b.filter((x) => x.heightSource.startsWith('open-buildings')).length,
      unknown: b.filter((x) => x.height == null).length,
      verifiedFootprints: b.filter((x) => x.footprintStatus === 'verified').length,
    };
  }, []);
  const panel: React.CSSProperties = { position: 'absolute', zIndex: 2, background: 'rgba(255,255,255,0.93)', color: '#111827', font: '12px/1.45 system-ui, sans-serif', padding: '10px 12px', borderRadius: 8, maxWidth: 'min(360px, calc(100vw - 32px))', boxShadow: '0 2px 10px rgba(0,0,0,0.2)' };
  const sw = (c: string, extra: React.CSSProperties = {}) => <span style={{ display: 'inline-block', width: 12, height: 12, background: c, borderRadius: 2, marginRight: 6, verticalAlign: -2, ...extra }} />;
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#cfd8e3' }}>
      <div style={{ ...panel, top: 12, left: 12 }} data-testid="geo-legend">
        <div style={{ fontWeight: 700, fontSize: 13 }}>Geographic grey-box · Wuse II benchmark</div>
        <div>{D.benchmark.name}</div>
        <div style={{ color: '#4b5563' }}>Grid {D.grid.name} · 1 unit = 1 m · north = −z · separate from the playable street</div>
        <div style={{ marginTop: 6 }}>{sw('#e8590c')}Aminu Kano Crescent (name verified; centreline from OSM)</div>
        <div>{sw('#2b6cb0')}Other named roads (OSM) · {sw('#5c6470')}unnamed · ▲ one-way direction</div>
        <div>{sw('#facc15')}Junctions with Alexandria Cres. and Monrovia St.</div>
        <div style={{ marginTop: 6 }}>{sw('#d9d6cc')}Height ESTIMATED: Open Buildings 2023 model ({counts.model})</div>
        <div>{sw('#7fb3e6')}Height from OSM storeys × 3.2 m, approximate ({counts.levels})</div>
        <div>{sw('#dc2626', { opacity: 0.6 })}Height UNKNOWN: 3 m placeholder ({counts.unknown})</div>
        <div style={{ color: '#4b5563' }}>{counts.verifiedFootprints} of {counts.total} footprints confirmed by the independent height model. Road widths: unknown (not drawn). Terrain: 30 m surface model, approximate.</div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setImagery((v) => !v)} style={{ minHeight: 32 }}>{imagery ? 'Hide' : 'Show'} satellite overlay</button>
          <button type="button" onClick={() => setShowBuildings((v) => !v)} style={{ minHeight: 32 }}>{showBuildings ? 'Hide' : 'Show'} buildings</button>
          {(['top', 'oblique', 'street'] as const).map((v) => (
            <button key={v} type="button" onClick={() => (window as unknown as { __geoView: (x: string) => void }).__geoView(v)} style={{ minHeight: 32 }}>{v}</button>
          ))}
        </div>
      </div>
      <div style={{ ...panel, bottom: 12, right: 12, fontSize: 11, color: '#374151' }}>
        © OpenStreetMap contributors (ODbL) · Building heights: Google Open Buildings 2.5D Temporal 2023 · Terrain: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA · {imagery ? `Contains modified Copernicus Sentinel data ${D.imagery.datetime.slice(0, 4)}` : 'Satellite overlay off'}
      </div>
      <Canvas shadows camera={{ fov: 45, near: 0.5, far: 5000 }} gl={{ antialias: true }}>
        <color attach="background" args={['#cfd8e3']} />
        <hemisphereLight args={['#ffffff', '#8a8170', 0.9]} />
        <directionalLight position={[CENTRE[0] - 300, 500, CENTRE[1] - 200]} intensity={2.2} />
        <Terrain imagery={imagery} />
        <Roads />
        <Buildings show={showBuildings} />
        <Labels />
        <OrbitControls makeDefault target={[CENTRE[0], 0, CENTRE[1]]} maxPolarAngle={Math.PI / 2 - 0.02} />
        <Views />
      </Canvas>
    </div>
  );
};
