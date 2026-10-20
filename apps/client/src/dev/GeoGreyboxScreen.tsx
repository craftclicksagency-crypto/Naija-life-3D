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
interface Building { osmId: number; footprint: XZ[]; height: number | null; heightSource: string; heightStatus: string; footprintStatus: string; confirmedBy?: string[]; base: number }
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
  evidence?: { microsoftFootprints: XZ[][] };
};

// ---- street camera: on an Aminu Kano Crescent centreline, looking along it with the traffic
const EYE_HEIGHT = 1.7;
/** Point and unit direction at arc length `s` along a polyline. */
function along(points: XZ[], s: number): { p: XZ; d: XZ } {
  let acc = 0;
  for (let k = 1; k < points.length; k++) {
    const [ax, az] = points[k - 1], [bx, bz] = points[k];
    const L = Math.hypot(bx - ax, bz - az);
    if (acc + L >= s || k === points.length - 1) {
      const t = L ? Math.min(1, Math.max(0, (s - acc) / L)) : 0;
      return { p: [ax + (bx - ax) * t, az + (bz - az) * t], d: [(bx - ax) / (L || 1), (bz - az) / (L || 1)] };
    }
    acc += L;
  }
  return { p: points[0], d: [1, 0] };
}
const polyLength = (pts: XZ[]) => pts.slice(1).reduce((a, p, k) => a + Math.hypot(p[0] - pts[k][0], p[1] - pts[k][1]), 0);
/** Distance from a point to the nearest Aminu Kano Crescent centreline (metres). */
export function distanceToAkc(x: number, z: number) {
  let best = Infinity;
  for (const r of D.roads.filter((r) => r.name === 'Aminu Kano Crescent'))
    for (let k = 1; k < r.points.length; k++) {
      const [ax, az] = r.points[k - 1], [bx, bz] = r.points[k];
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
    }
  return best;
}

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

/** Flat arrow on the ground pointing along +z (rotated about y to the travel direction). */
const ARROW = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 1.4, -0.75, 0, -1.2, 0.75, 0, -1.2], 3));
  return g;
})();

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
            arrows.push({ p: new THREE.Vector3(x, groundY(x, z) + 0.3, z), yaw: Math.atan2(bx - ax, bz - az) });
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
          {/* One-way direction: flat arrows painted on the road (they no longer block street views). */}
          {p.arrows.map((a, k) => (
            <mesh key={k} position={a.p} rotation={[0, a.yaw, 0]} geometry={ARROW}>
              <meshBasicMaterial color="#111827" side={THREE.DoubleSide} />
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
        // Edge colour shows the footprint's status: dark = confirmed by independent evidence,
        // orange = OSM only (approximate).
        const edge = unknown ? '#7f1d1d' : b.footprintStatus === 'verified' ? '#4b5563' : '#c2410c';
        return { geo, y: groundY(cx, cz), colour, unknown, edge, edges: new THREE.EdgesGeometry(geo) };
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
            <lineBasicMaterial color={b.edge} />
          </lineSegments>
        </group>
      ))}
    </>
  );
};

/**
 * Independent high-resolution evidence (Microsoft ML footprints, release 2026-02-03) as cyan
 * outlines on the ground. Evidence only: never used for, and never moves, the grey-box geometry.
 */
const Evidence: React.FC<{ show: boolean }> = ({ show }) => {
  const geo = useMemo(() => {
    const pos: number[] = [];
    for (const ring of D.evidence?.microsoftFootprints ?? [])
      for (let k = 0; k < ring.length; k++) {
        const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length];
        pos.push(ax, groundY(ax, az) + 0.45, az, bx, groundY(bx, bz) + 0.45, bz);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }, []);
  if (!show) return null;
  return (
    <lineSegments geometry={geo} renderOrder={5}>
      <lineBasicMaterial color="#0891b2" depthTest={false} />
    </lineSegments>
  );
};

/**
 * Text sprite (canvas texture) with a constant on-screen size: `size` is the label height as a
 * fraction of the viewport, so labels stay readable from the top view and do not fill the
 * screen at street level.
 */
const Label: React.FC<{ text: string; position: [number, number, number]; size?: number; colour?: string }> = ({ text, position, size = 0.032, colour = '#111827' }) => {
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
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, sizeAttenuation: false }));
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
  // A divided road meets a side street at one node per carriageway: one label per junction,
  // placed at the mean of its nodes. Every node still gets its own marker.
  const junctionLabels = useMemo(() => {
    const by = new Map<string, XZ[]>();
    for (const j of junctions) by.set(j.with, [...(by.get(j.with) ?? []), j.world]);
    return [...by.entries()].map(([name, pts]) => [name, [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length]] as [string, XZ]);
  }, [junctions]);
  return (
    <>
      {roadLabels.map(([name, [x, z]]) => (
        <Label key={name} text={name} position={[x, groundY(x, z) + 6, z]} size={name === 'Aminu Kano Crescent' ? 0.04 : 0.028} colour={name === 'Aminu Kano Crescent' ? '#9a3412' : '#1e3a8a'} />
      ))}
      {junctions.map((j) => (
        <mesh key={j.osmNode} position={[j.world[0], groundY(j.world[0], j.world[1]) + 0.6, j.world[1]]}>
          <cylinderGeometry args={[1.6, 1.6, 1.2, 20]} />
          <meshBasicMaterial color="#facc15" />
        </mesh>
      ))}
      {junctionLabels.map(([name, [x, z]]) => (
        <Label key={name} text={`Junction · ${name}`} position={[x, groundY(x, z) + 10, z]} size={0.03} />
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
      let target: THREE.Vector3;
      if (view === 'street') {
        // Eye 1.7 m above the local ground, on the Aminu Kano Crescent centreline nearest the
        // benchmark centre (50 m before it), looking 60 m ahead along the road in the direction
        // of traffic (OSM way direction of this one-way carriageway).
        const akc = D.roads.filter((r) => r.name === 'Aminu Kano Crescent').sort((a, b) => polyLength(b.points) - polyLength(a.points))[0];
        let sNear = 0, dNear = Infinity;
        const total = polyLength(akc.points);
        for (let s = 0; s <= total; s += 2) {
          const { p } = along(akc.points, s);
          const d = Math.hypot(p[0] - cx, p[1] - cz);
          if (d < dNear) { dNear = d; sNear = s; }
        }
        const s0 = Math.max(0, sNear - 50);
        const { p } = along(akc.points, s0);
        const ahead = along(akc.points, Math.min(total, s0 + 60)).p;
        camera.position.set(p[0], groundY(p[0], p[1]) + EYE_HEIGHT, p[1]);
        target = new THREE.Vector3(ahead[0], groundY(ahead[0], ahead[1]) + EYE_HEIGHT, ahead[1]);
        (window as unknown as { __geoStreetPath: { s0: number; points: XZ[] } }).__geoStreetPath = { s0, points: akc.points };
      } else {
        if (view === 'top') camera.position.set(cx, gy + 720, cz + 0.01);
        else camera.position.set(cx - 260, gy + 230, cz + 300);
        target = new THREE.Vector3(cx, gy, cz);
      }
      camera.lookAt(target);
      if (controls) {
        controls.target.copy(target);
        controls.update();
      }
    };
    const w = window as unknown as { __geoView: (v: string) => void; __geoCamera: () => unknown; __geoStreetPath?: { s0: number; points: XZ[] } };
    w.__geoView = set;
    // Test hook: where the camera is relative to the ground and Aminu Kano Crescent.
    w.__geoCamera = () => {
      const c = camera.position;
      const f = new THREE.Vector3();
      camera.getWorldDirection(f);
      let headingErrorDeg: number | null = null;
      if (w.__geoStreetPath) {
        const { d } = along(w.__geoStreetPath.points, w.__geoStreetPath.s0);
        const fl = Math.hypot(f.x, f.z) || 1;
        headingErrorDeg = (Math.acos(Math.max(-1, Math.min(1, (f.x * d[0] + f.z * d[1]) / fl))) * 180) / Math.PI;
      }
      return { x: c.x, y: c.y, z: c.z, ground: groundY(c.x, c.z), heightAboveGround: c.y - groundY(c.x, c.z), distanceToAkcCentreline: distanceToAkc(c.x, c.z), headingErrorDeg, pitchDeg: (Math.asin(f.y) * 180) / Math.PI };
    };
    set('oblique');
  }, [camera, controls]);
  return null;
};

export const GeoGreyboxScreen: React.FC = () => {
  const [imagery, setImagery] = useState(false);
  const [showBuildings, setShowBuildings] = useState(true);
  const [evidence, setEvidence] = useState(false);
  // Legend starts collapsed on narrow screens so the map stays visible.
  const [legendOpen, setLegendOpen] = useState(() => window.innerWidth >= 700);
  // Full data credits open by default on wide screens; on phones the OSM notice stays visible.
  const [creditsOpen, setCreditsOpen] = useState(() => window.innerWidth >= 700);
  useEffect(() => {
    const w = window as unknown as { __geoSet: (o: { imagery?: boolean; buildings?: boolean; evidence?: boolean; legend?: boolean }) => void; __geoReady: boolean };
    w.__geoSet = (o) => {
      if (o.imagery !== undefined) setImagery(o.imagery);
      if (o.buildings !== undefined) setShowBuildings(o.buildings);
      if (o.evidence !== undefined) setEvidence(o.evidence);
      if (o.legend !== undefined) setLegendOpen(o.legend);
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
      <div style={{ ...panel, top: 12, left: 12, maxHeight: 'calc(100vh - 110px)', overflowY: 'auto' }} data-testid="geo-legend">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ fontWeight: 700, fontSize: 13, flex: 1 }}>Geographic grey-box · Wuse II benchmark</div>
          <button type="button" onClick={() => setLegendOpen((v) => !v)} aria-expanded={legendOpen} style={{ minHeight: 32 }}>{legendOpen ? 'Hide legend' : 'Legend'}</button>
        </div>
        {legendOpen && (
          <>
            <div>{D.benchmark.name}</div>
            <div style={{ color: '#4b5563' }}>Grid {D.grid.name} · 1 unit = 1 m · north = −z · separate from the playable street</div>
            <div style={{ marginTop: 6 }}>{sw('#e8590c')}Aminu Kano Crescent (name verified; centreline from OSM, approximate)</div>
            <div>{sw('#2b6cb0')}Other named roads (OSM) · {sw('#5c6470')}unnamed · ▲ one-way direction</div>
            <div>{sw('#facc15')}Junctions with Alexandria Cres. and Monrovia St.</div>
            <div style={{ marginTop: 6 }}>{sw('#d9d6cc')}Height ESTIMATED: Open Buildings 2023 model ({counts.model})</div>
            <div>{sw('#7fb3e6')}Height from OSM storeys × 3.2 m, approximate ({counts.levels})</div>
            <div>{sw('#dc2626', { opacity: 0.6 })}Height UNKNOWN: 3 m placeholder ({counts.unknown})</div>
            <div>{sw('transparent', { border: '2px solid #4b5563' })}Footprint confirmed by independent evidence ({counts.verifiedFootprints}) · {sw('transparent', { border: '2px solid #c2410c' })}OSM only ({counts.total - counts.verifiedFootprints})</div>
            {evidence && <div>{sw('transparent', { border: '2px solid #0891b2' })}Microsoft ML footprints 2026 (evidence only, high-resolution imagery)</div>}
            <div style={{ color: '#4b5563', marginTop: 4 }}>
              Alignment: OSM and Microsoft footprints agree within ~1 m; the Sentinel-2-derived height raster sits ~3.5–4 m west of both and is shift-corrected when sampling heights. OSM geometry is not moved. Road widths unknown (not drawn). Terrain: 30 m surface model, approximate. {imagery && 'Satellite overlay is 10 m Sentinel-2: context only, not metre-level evidence.'}
            </div>
          </>
        )}
        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setImagery((v) => !v)} style={{ minHeight: 32 }}>{imagery ? 'Hide' : 'Show'} satellite</button>
          <button type="button" onClick={() => setEvidence((v) => !v)} style={{ minHeight: 32 }}>{evidence ? 'Hide' : 'Show'} evidence</button>
          <button type="button" onClick={() => setShowBuildings((v) => !v)} style={{ minHeight: 32 }}>{showBuildings ? 'Hide' : 'Show'} buildings</button>
          {(['top', 'oblique', 'street'] as const).map((v) => (
            <button key={v} type="button" onClick={() => (window as unknown as { __geoView: (x: string) => void }).__geoView(v)} style={{ minHeight: 32 }}>{v}</button>
          ))}
        </div>
      </div>
      <div style={{ ...panel, bottom: 12, right: 12, fontSize: 11, color: '#374151', padding: creditsOpen ? panel.padding : '6px 10px' }} data-testid="geo-credits">
        © OpenStreetMap contributors (ODbL)
        {creditsOpen ? (
          <>
            {' '}· Building heights: Google Open Buildings 2.5D Temporal 2023 · {evidence && 'Evidence: Microsoft Global ML Building Footprints (ODbL) · '}Terrain: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA · {imagery ? `Contains modified Copernicus Sentinel data ${D.imagery.datetime.slice(0, 4)}` : 'Satellite overlay off'}{' '}
            <button type="button" onClick={() => setCreditsOpen(false)} style={{ minHeight: 28 }}>Less</button>
          </>
        ) : (
          <>
            {' '}· <button type="button" onClick={() => setCreditsOpen(true)} style={{ minHeight: 28 }}>Credits</button>
          </>
        )}
      </div>
      <Canvas shadows camera={{ fov: 45, near: 0.5, far: 5000 }} gl={{ antialias: true }}>
        <color attach="background" args={['#cfd8e3']} />
        <hemisphereLight args={['#ffffff', '#8a8170', 0.9]} />
        <directionalLight position={[CENTRE[0] - 300, 500, CENTRE[1] - 200]} intensity={2.2} />
        <Terrain imagery={imagery} />
        <Roads />
        <Buildings show={showBuildings} />
        <Evidence show={evidence} />
        <Labels />
        <OrbitControls makeDefault target={[CENTRE[0], 0, CENTRE[1]]} maxPolarAngle={Math.PI / 2 - 0.02} />
        <Views />
      </Canvas>
    </div>
  );
};
