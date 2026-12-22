import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import data from '../world/wuse2/geo/wuse2-benchmark.json';
import imageryUrl from '../world/wuse2/geo/s2-benchmark.png';
import { GeoRoads, ROAD_ESTIMATES } from '../world/wuse2/GeoRoads';
import { StyledBuildings } from '../world/wuse2/GeoBuildings';
import { KitBuildings } from '../world/wuse2/kit/KitBuildings';
import { planDistrict } from '../world/wuse2/geo/buildingKit';
import { GeoStreetFurniture } from '../world/wuse2/GeoStreetFurniture';
import { GeoVegetation } from '../world/wuse2/GeoVegetation';
import { GeoDistrict } from '../world/wuse2/GeoDistrict';
import { GlbInspector } from './GlbInspector';
import { makeGroundY, makeRoadDistance, makeRoadSurfaceTest } from '../world/wuse2/geo/siteFns';
import roadData from '../world/wuse2/geo/wuse2-roads.json';
import { markShadowsDirty, takeShadowsDirty } from '../world/wuse2/geo/shadowDirty';
import { rec } from '../world/wuse2/geo/frameRecorder';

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
interface Building { osmId: number; footprint: XZ[]; height: number | null; heightSource: string; heightStatus: string; footprintStatus: string; confirmedBy?: string[]; base: number; kind: string | null }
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
/** Terrain height (world y) at a world x/z, bilinear on the 30 m grid (shared with the near-detail worker). */
const groundY = makeGroundY(T);
/**
 * GEO-3B.2 representative sample (style system applied before all 193 footprints): a house, a
 * plaza, a tagged commercial building, a tagged retail building, and one UNKNOWN-height building
 * to show the placeholder treatment. All near the Alexandria Crescent junction.
 */
const SAMPLE = [1274785907, 176919880, 1280251504, 1199776974, 1279904793];
const SAMPLE_SET = new Set(SAMPLE);
const SAMPLE_NAMES: [number, string][] = [[1274785907, 'House'], [176919880, 'Plaza'], [1280251504, 'Commercial'], [1199776974, 'Retail'], [1279904793, 'Unknown height']];
/**
 * GEO-3B.2 full benchmark: the style system on all 193 footprints; near-detail geometry (built on
 * demand per cell) on every building with a height. The 22 UNKNOWN-height buildings stay striped
 * placeholders with no invented detail.
 */
const ALL_IDS = D.buildings.map((b) => b.osmId);
const ALL_SET = new Set(ALL_IDS);
const DETAIL_IDS = D.buildings.filter((b) => b.height != null).map((b) => b.osmId);
const NONE = new Set<number>();
const OBSTACLES = D.buildings.map((b) => b.footprint);
/**
 * District styling (approved for all buildings): every building with a height gets its seeded
 * look from the district plan (variation.ts); the 22 UNKNOWN-height buildings stay striped
 * placeholders. The boutique (OSM 248402647, building=retail) is assembled from the reference
 * GLB's modules. ?variation=0 shows the approved GEO-3B.2 look for comparison.
 */
const BOUTIQUE_ID = 248402647;
/** Residential neighbourhood used for the review cameras (window.__geoGroupLook). */
const VARY_CENTRE: XZ = [-1744, -1418];
const DISTRICT_PLAN = planDistrict(D.buildings);
const BOUTIQUE_CENTRE = ((f) => [f.reduce((t, q) => t + q[0], 0) / f.length, f.reduce((t, q) => t + q[1], 0) / f.length] as [number, number])(D.buildings.find((b) => b.osmId === BOUTIQUE_ID)!.footprint);
const WITH_VARIATION = D.buildings.map((b) => (b.height == null ? b : { ...b, vary: true, look: DISTRICT_PLAN.get(b.osmId), ...(b.osmId === BOUTIQUE_ID ? { design: 'boutique' as const } : {}) }));

/**
 * Image-based ambient light from a procedural sky (no downloaded HDRI): pale-blue zenith, hazy
 * horizon and laterite-brown ground, as in the dry-season references. Gives shaded walls their
 * skylight and reflections on glass and metal roofs (ARTISTIC lighting).
 */
const SkyEnvironment: React.FC<{ enabled: boolean }> = ({ enabled }) => {
  const { gl, scene } = useThree();
  useEffect(() => {
    if (!enabled) return;
    const sky = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vD;
void main(){
  float y = vD.y;
  vec3 zenith = vec3(0.32, 0.50, 0.80), horizon = vec3(0.86, 0.86, 0.84), ground = vec3(0.42, 0.33, 0.22);
  vec3 c = y > 0.0 ? mix(horizon, zenith, pow(y, 0.6)) : mix(horizon * 0.8, ground, pow(-y, 0.4));
  gl_FragColor = vec4(c, 1.0);
}`,
    });
    sky.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), mat));
    // A generic low skyline and tree line around the horizon (ARTISTIC, not the real
    // surroundings), so glass and metal reflect something city-like instead of a bare gradient.
    // Rendered once into the environment map: no real-time reflections.
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const box = new THREE.BoxGeometry(1, 1, 1);
    const tones = ['#b9b2a6', '#d6d0c4', '#9d9890', '#c9b8a0', '#8f8a84'].map((c) => new THREE.MeshBasicMaterial({ color: c }));
    const leaf = new THREE.MeshBasicMaterial({ color: '#3f4f33' });
    for (let k = 0; k < 70; k++) {
      const az = (k / 70) * Math.PI * 2 + rand() * 0.06, r = 70 + rand() * 18;
      const h = r * Math.tan(((1.5 + rand() * (rand() < 0.15 ? 14 : 6)) * Math.PI) / 180), w = 5 + rand() * 14;
      const m = new THREE.Mesh(box, tones[k % tones.length]);
      m.position.set(Math.cos(az) * r, h / 2 - 1.5, Math.sin(az) * r);
      m.scale.set(w, h + 1.5, w);
      m.lookAt(0, h / 2, 0);
      sky.add(m);
    }
    for (let k = 0; k < 90; k++) {
      const az = rand() * Math.PI * 2, r = 55 + rand() * 25, s = 2.5 + rand() * 4;
      const t = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), leaf);
      t.position.set(Math.cos(az) * r, s * 0.6, Math.sin(az) * r);
      sky.add(t);
    }
    const pm = new THREE.PMREMGenerator(gl);
    const rt = pm.fromScene(sky, 0.02);
    scene.environment = rt.texture;
    scene.environmentIntensity = 1.0;
    return () => {
      scene.environment = null;
      rt.dispose();
      pm.dispose();
      mat.dispose();
    };
  }, [gl, scene, enabled]);
  return null;
};

/**
 * Sun for the styled sample (ARTISTIC lighting): dry-season mid-morning in Abuja, about 10:00 in
 * late November (azimuth ~140°, south-east; altitude ~50°). The shadow map covers 300 m around
 * the sample only, at 2048 px (~15 cm per texel).
 */
/** Shadow-map renders since load (test hook window.__geoShadowRenders). */
const shadowRenders = { count: 0 };
/** Shadow-area grid (m). */
const SHADOW_SNAP = 32;
(window as unknown as { __geoShadowRenders: typeof shadowRenders }).__geoShadowRenders = shadowRenders;
const Sun: React.FC<{ shadows: boolean }> = ({ shadows }) => {
  const light = useMemo(() => {
    const pts = D.buildings.filter((b) => SAMPLE_SET.has(b.osmId)).flatMap((b) => b.footprint);
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const az = (140 * Math.PI) / 180, alt = (50 * Math.PI) / 180;
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
    const gy = groundY(cx, cz);
    const l = new THREE.DirectionalLight('#fff4e2', 2.8);
    l.position.set(cx + dir.x * 400, gy + dir.y * 400, cz + dir.z * 400);
    l.target.position.set(cx, gy, cz);
    l.castShadow = true;
    l.shadow.mapSize.set(2048, 2048);
    const cam = l.shadow.camera as THREE.OrthographicCamera;
    cam.left = cam.bottom = -150; cam.right = cam.top = 150; cam.near = 100; cam.far = 800;
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.05;
    return l;
  }, []);
  useEffect(() => { light.castShadow = shadows; markShadowsDirty(); }, [light, shadows]);
  // The 300 m shadow area follows the point the camera looks at (or the camera itself), snapped to
  // a 32 m grid: it moves (and the shadow map is re-rendered) only every 32 m of camera travel,
  // while the view stays covered with more than 100 m of margin.
  const dir = useMemo(() => light.position.clone().sub(light.target.position).normalize(), [light]);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const controls = useThree((st) => st.controls) as unknown as { target: THREE.Vector3 } | null;
  // The scene is static, so the shadow map is only re-rendered when something changes.
  const gl = useThree((st) => st.gl);
  useEffect(() => { gl.shadowMap.autoUpdate = false; markShadowsDirty(); return () => { gl.shadowMap.autoUpdate = true; }; }, [gl]);
  useFrame(({ camera }) => {
    const c = controls?.target ?? camera.position;
    tmp.set(Math.round(c.x / SHADOW_SNAP) * SHADOW_SNAP, 0, Math.round(c.z / SHADOW_SNAP) * SHADOW_SNAP);
    tmp.y = groundY(tmp.x, tmp.z);
    if (light.target.position.distanceToSquared(tmp) > 0.01) {
      light.target.position.copy(tmp);
      light.position.copy(tmp).addScaledVector(dir, 400);
      light.target.updateMatrixWorld();
      markShadowsDirty();
    }
    if (takeShadowsDirty()) { gl.shadowMap.needsUpdate = true; shadowRenders.count++; rec.event('shadow'); }
  });
  return (
    <>
      <primitive object={light} />
      <primitive object={light.target} />
    </>
  );
};
/** Distance (m) along an outward wall normal to the nearest OSM road centreline, or Infinity. */
const roadDistance = makeRoadDistance(D.roads);
/** GEO-3A road surfaces (estimated), shared with the building detail so nothing is built on them. */
const ROAD_LAYERS = (roadData as unknown as { layers: Record<string, { pos: number[]; idx: number[] }> }).layers;
const onRoadSurface = makeRoadSurfaceTest(ROAD_LAYERS);

const CENTRE: XZ = [T.origin[0] + ((T.size - 1) * T.step) / 2, T.origin[1] + ((T.size - 1) * T.step) / 2];

const Terrain: React.FC<{ imagery: boolean }> = ({ imagery }) => {
  const tex = useMemo(() => {
    const t = new THREE.TextureLoader().load(imageryUrl);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter; // show the real 10 m pixels, not a smoothed guess
    return t;
  }, []);
  // The ground is meshed from the SAME bilinear surface (groundY) the roads are draped on, at a
  // 5 m step: the 30 m triangles differed from it by tens of centimetres on slopes and hid the
  // road surfaces. Imagery UVs are interpolated from the exact per-30 m-vertex UVs.
  const geo = useMemo(() => {
    const STEP = 5;
    const span = (T.size - 1) * T.step;
    const n = Math.round(span / STEP) + 1;
    const g = new THREE.BufferGeometry();
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const uvAt = (fx: number, fz: number, k: 0 | 1) => {
      const i = Math.min(T.size - 2, Math.floor(fx)), j = Math.min(T.size - 2, Math.floor(fz));
      const tx = fx - i, tz = fz - j;
      const u = (a: number, b: number) => T.imageryUV[(b * T.size + a) * 2 + k];
      return (u(i, j) * (1 - tx) + u(i + 1, j) * tx) * (1 - tz) + (u(i, j + 1) * (1 - tx) + u(i + 1, j + 1) * tx) * tz;
    };
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = T.origin[0] + i * STEP, z = T.origin[1] + j * STEP;
        pos.push(x, groundY(x, z) - 0.1, z);
        const fx = (i * STEP) / T.step, fz = (j * STEP) / T.step;
        uv.push(uvAt(fx, fz, 0), uvAt(fx, fz, 1));
      }
    for (let j = 0; j < n - 1; j++)
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);
  // Pushed back in depth so road surfaces always win where the two nearly coincide.
  const offset = { polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 };
  return (
    <mesh geometry={geo} receiveShadow>
      {imagery ? <meshBasicMaterial map={tex} {...offset} /> : <meshStandardMaterial color="#9c8f6d" roughness={1} {...offset} />}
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

/** OSM centrelines (and one-way arrows): the source geometry, shown on top for checking the surfaces. */
const Roads: React.FC<{ show: boolean }> = ({ show }) => {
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
            arrows.push({ p: new THREE.Vector3(x, groundY(x, z) + 0.36, z), yaw: Math.atan2(bx - ax, bz - az) });
          }
          acc = (acc + seg) % 25;
        }
      }
      out.push({ geo: ribbon(r.points, width, 0.32), colour: ROAD_COLOUR(r), arrows });
    }
    return out;
  }, []);
  // One-way direction: flat arrows painted on the road, all in ONE instanced draw call (they were
  // one mesh each: ~360 extra draw calls, measured).
  const arrows = useMemo(() => {
    const all = parts.flatMap((p) => p.arrows);
    const mesh = new THREE.InstancedMesh(ARROW, new THREE.MeshBasicMaterial({ color: '#111827', side: THREE.DoubleSide }), Math.max(1, all.length));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    all.forEach((a, i) => mesh.setMatrixAt(i, m.compose(a.p, q.setFromAxisAngle(up, a.yaw), one)));
    mesh.count = all.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    return mesh;
  }, [parts]);
  if (!show) return null;
  return (
    <>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.geo}>
          <meshBasicMaterial color={p.colour} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <primitive object={arrows} />
    </>
  );
};

const Buildings: React.FC<{ show: boolean; exclude: Set<number> }> = ({ show, exclude }) => {
  const items = useMemo(
    () =>
      D.buildings.filter((b) => !exclude.has(b.osmId)).map((b) => {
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
        // Lift to the ground in the geometry itself so buildings can be merged.
        const y = groundY(cx, cz);
        geo.translate(0, y, 0);
        const edges = new THREE.EdgesGeometry(geo);
        geo.deleteAttribute('uv');
        return { geo, colour, unknown, edge, edges };
      }),
    [exclude]
  );
  // One merged mesh per fill colour and one merged outline per edge colour: ~6 draw calls
  // instead of ~390 (one mesh + one outline per building), measured as the top view's main cost.
  // Footprint coordinates and heights are unchanged; only the draw batching differs.
  const merged = useMemo(() => {
    const group = <K extends 'colour' | 'edge'>(key: K, pick: 'geo' | 'edges') => {
      const by = new Map<string, THREE.BufferGeometry[]>();
      for (const it of items) by.set(it[key], [...(by.get(it[key]) ?? []), it[pick]]);
      return [...by.entries()].map(([c, gs]) => ({ colour: c, geo: mergeGeometries(gs, false)!, unknown: items.find((i) => i[key] === c)!.unknown }));
    };
    return { fills: group('colour', 'geo'), outlines: group('edge', 'edges') };
  }, [items]);
  if (!show) return null;
  return (
    <>
      {merged.fills.map((f) => (
        <mesh key={f.colour} geometry={f.geo} castShadow receiveShadow>
          <meshStandardMaterial color={f.colour} transparent={f.unknown} opacity={f.unknown ? 0.55 : 1} roughness={0.9} />
        </mesh>
      ))}
      {merged.outlines.map((o) => (
        <lineSegments key={o.colour} geometry={o.geo}>
          <lineBasicMaterial color={o.colour} />
        </lineSegments>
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
        <mesh key={j.osmNode} position={[j.world[0], groundY(j.world[0], j.world[1]) + 0.1, j.world[1]]}>
          <cylinderGeometry args={[1.2, 1.2, 0.12, 24]} />
          <meshBasicMaterial color="#facc15" />
        </mesh>
      ))}
      {junctionLabels.map(([name, [x, z]]) => (
        <Label key={name} text={`Junction · ${name}`} position={[x, groundY(x, z) + 10, z]} size={0.03} />
      ))}
    </>
  );
};

/** Test hook window.__geoFly(points, speed m/s): camera flight along streets for frame-pacing tests. */
const FlyProbe: React.FC = () => {
  const { camera } = useThree();
  const controls = useThree((st) => st.controls) as unknown as { target: THREE.Vector3; update: () => void; enabled: boolean } | null;
  const state = useMemo(() => ({ pts: [] as XZ[], speed: 10, s: 0, total: 0, done: null as null | (() => void) }), []);
  useEffect(() => {
    (window as unknown as { __geoFly: unknown; __geoRoadsByName: unknown }).__geoFly = (pts: XZ[], speed = 10) => new Promise<void>((resolve) => {
      Object.assign(state, { pts, speed, s: 0, total: polyLength(pts), done: resolve });
      if (controls) controls.enabled = false;
    });
    (window as unknown as { __geoRoadsByName: unknown }).__geoRoadsByName = (name: string) => D.roads.filter((r) => r.name === name).sort((a, b) => polyLength(b.points) - polyLength(a.points)).map((r) => r.points);
  }, [state, controls]);
  useFrame((_, delta) => {
    if (!state.done) return;
    state.s = Math.min(state.total, state.s + state.speed * Math.min(delta, 0.1));
    const { p } = along(state.pts, state.s);
    const ahead = along(state.pts, Math.min(state.total, state.s + 20)).p;
    camera.position.set(p[0], groundY(p[0], p[1]) + EYE_HEIGHT, p[1]);
    camera.lookAt(ahead[0], groundY(ahead[0], ahead[1]) + EYE_HEIGHT, ahead[1]);
    if (controls) controls.target.set(ahead[0], groundY(ahead[0], ahead[1]) + EYE_HEIGHT, ahead[1]);
    if (state.s >= state.total) { const d = state.done; state.done = null; if (controls) { controls.enabled = true; controls.update(); } d(); }
  });
  return null;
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
      } else if (view === 'junction' || view === 'overhead') {
        // Junction (street level, 28 m before the Alexandria Crescent junction on the Aminu Kano
        // Crescent centreline) or overhead (a 45 m "drone" view of the same junction).
        const akc = D.roads.filter((r) => r.name === 'Aminu Kano Crescent').sort((a, b) => polyLength(b.points) - polyLength(a.points))[0];
        const js = D.junctions.filter((j) => j.with === 'Alexandria Crescent');
        const jx = js.reduce((a, j) => a + j.world[0], 0) / js.length, jz = js.reduce((a, j) => a + j.world[1], 0) / js.length;
        const total = polyLength(akc.points);
        let sJ = 0, dJ = Infinity;
        for (let s = 0; s <= total; s += 1) {
          const { p } = along(akc.points, s);
          const d = Math.hypot(p[0] - jx, p[1] - jz);
          if (d < dJ) { dJ = d; sJ = s; }
        }
        if (view === 'junction') {
          const { p } = along(akc.points, Math.max(0, sJ - 28));
          camera.position.set(p[0], groundY(p[0], p[1]) + EYE_HEIGHT, p[1]);
          target = new THREE.Vector3(jx, groundY(jx, jz) + 1.2, jz);
        } else {
          const { p, d } = along(akc.points, Math.max(0, sJ - 55));
          camera.position.set(p[0] - d[1] * 25, groundY(p[0], p[1]) + 45, p[1] + d[0] * 25);
          target = new THREE.Vector3(jx, groundY(jx, jz), jz);
        }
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

/** Live frame statistics for the on-screen performance display (updated every frame). */
const hud = { fps: 0, avgMs: 0, medianMs: 0, p95Ms: 0, p99Ms: 0, maxMs: 0, spikes: 0, windowS: 0, drawCalls: 0, triangles: 0, gpu: '', pixelRatio: 1, size: '' };
/** The display summarises the last HUD_WINDOW_MS of frames (a 0.5 s window made p95 the 2nd-worst frame). */
const HUD_WINDOW_MS = 5000;
(window as unknown as { __geoHud: typeof hud }).__geoHud = hud;
const HudProbe: React.FC = () => {
  const gl = useThree((s) => s.gl);
  const frames = useMemo(() => [] as number[], []);
  const win = useMemo(() => ({ t: [] as number[], dt: [] as number[] }), []);
  const last = useMemo(() => ({ t: 0, report: 0 }), []);
  useEffect(() => {
    const orig = gl.render.bind(gl);
    // GPU time per frame where the browser exposes the timer query (window.__geoGpu.lastMs), so
    // GPU and CPU costs can be measured separately; results arrive a few frames late.
    const ctx = gl.getContext() as WebGL2RenderingContext;
    const ext = ctx.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    const gpu = { available: !!ext, lastMs: 0, samples: [] as number[] };
    (window as unknown as { __geoGpu: typeof gpu }).__geoGpu = gpu;
    const pending: WebGLQuery[] = [];
    gl.render = (scn, cam) => {
      const t0 = performance.now();
      let q: WebGLQuery | null = null;
      if (ext && pending.length < 4) { q = ctx.createQuery(); if (q) ctx.beginQuery(ext.TIME_ELAPSED_EXT, q); }
      orig(scn, cam);
      if (q && ext) { ctx.endQuery(ext.TIME_ELAPSED_EXT); pending.push(q); }
      rec.lastRenderMs = performance.now() - t0;
      while (ext && pending.length && ctx.getQueryParameter(pending[0], ctx.QUERY_RESULT_AVAILABLE)) {
        const done = pending.shift()!;
        if (!ctx.getParameter(ext.GPU_DISJOINT_EXT)) { gpu.lastMs = (ctx.getQueryParameter(done, ctx.QUERY_RESULT) as number) / 1e6; gpu.samples.push(gpu.lastMs); if (gpu.samples.length > 600) gpu.samples.shift(); }
        ctx.deleteQuery(done);
      }
    };
    return () => { gl.render = orig; };
  }, [gl]);
  useEffect(() => {
    const ctx = gl.getContext();
    const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
    hud.gpu = dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown GPU';
  }, [gl]);
  useFrame((st) => {
    const t = performance.now();
    if (last.t) { frames.push(t - last.t); win.t.push(t); win.dt.push(t - last.t); }
    last.t = t;
    while (win.t.length && t - win.t[0] > HUD_WINDOW_MS) { win.t.shift(); win.dt.shift(); }
    // Renderer counters describe the previous frame (main pass and shadow pass).
    if (rec.on && frames.length) {
      const lod = (window as unknown as { __geoLod?: { cellsReady: number; pending: number } }).__geoLod;
      rec.frames.push({ t, dt: frames[frames.length - 1], calls: gl.info.render.calls, tris: gl.info.render.triangles, programs: gl.info.programs?.length ?? 0, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, shadow: shadowRenders.count, cells: lod?.cellsReady ?? 0, pending: lod?.pending ?? 0, renderMs: rec.lastRenderMs, heapMB: ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1048576, x: st.camera.position.x, z: st.camera.position.z });
    }
    hud.drawCalls = gl.info.render.calls;
    hud.triangles = gl.info.render.triangles;
    if (t - last.report > 500 && win.dt.length > 2) {
      const sorted = [...win.dt].sort((a, b) => a - b);
      const total = win.dt.reduce((a, b) => a + b, 0);
      const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
      hud.fps = (win.dt.length * 1000) / total;
      hud.avgMs = total / win.dt.length;
      hud.medianMs = q(0.5);
      hud.p95Ms = q(0.95);
      hud.p99Ms = q(0.99);
      hud.maxMs = sorted[sorted.length - 1];
      hud.spikes = win.dt.filter((d) => d > 50).length;
      hud.windowS = total / 1000;
      hud.pixelRatio = gl.getPixelRatio();
      hud.size = `${gl.domElement.width}×${gl.domElement.height}`;
      frames.length = 0;
      last.report = t;
    }
  });
  return null;
};

/** Sets the renderer pixel ratio to scale × the device pixel ratio (capped at 2). */
const ResolutionScale: React.FC<{ scale: number }> = ({ scale }) => {
  const setDpr = useThree((s) => s.setDpr);
  useEffect(() => { setDpr(Math.min(2, window.devicePixelRatio || 1) * scale); }, [scale, setDpr]);
  return null;
};

/** On-screen FPS / frame-time / draw-call display (top right, does not take clicks). */
const PerfHud: React.FC = () => {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(id);
  }, []);
  const lod = (window as unknown as { __geoLod?: { cellsVisible: number; buildingsVisible: number; nearTriangles: number; pending: number } }).__geoLod;
  const fpsColour = hud.fps >= 50 ? '#15803d' : hud.fps >= 30 ? '#a16207' : '#b91c1c';
  return (
    <div data-testid="geo-perf-hud" style={{ position: 'absolute', top: 12, right: 12, zIndex: 3, pointerEvents: 'none', background: 'rgba(17,24,39,0.72)', color: '#f9fafb', font: '11px/1.4 ui-monospace, Consolas, monospace', padding: '6px 9px', borderRadius: 6, minWidth: 170 }}>
      <div style={{ fontSize: 15, fontWeight: 700, color: fpsColour === '#15803d' ? '#4ade80' : fpsColour === '#a16207' ? '#facc15' : '#f87171' }}>{hud.fps.toFixed(1)} fps</div>
      <div>frame median {hud.medianMs.toFixed(1)} ms · p95 {hud.p95Ms.toFixed(1)} · p99 {hud.p99Ms.toFixed(1)} · max {hud.maxMs.toFixed(0)}</div>
      <div>frames &gt; 50 ms: {hud.spikes} (last {hud.windowS.toFixed(1)} s)</div>
      <div>draw calls {hud.drawCalls} · tris {(hud.triangles / 1000).toFixed(0)}k</div>
      <div>near detail: {lod ? `${lod.buildingsVisible} bldgs · ${lod.cellsVisible} cells · ${(lod.nearTriangles / 1000).toFixed(0)}k tris${lod.pending ? ' · building…' : ''}` : '–'}</div>
      {!(window as unknown as { __geoBuildings?: { shadersReady?: boolean } }).__geoBuildings?.shadersReady && <div style={{ color: '#facc15' }}>preparing building shaders…</div>}
      <div style={{ opacity: 0.75 }}>{hud.size} @ {hud.pixelRatio}x</div>
      <div style={{ opacity: 0.75, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{hud.gpu.replace(/^ANGLE \(|\)$/g, '')}</div>
    </div>
  );
};

/** Test hook window.__geoPerf(ms): frame rate, frame-time percentiles and renderer counters. */
const PerfProbe: React.FC = () => {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    (window as unknown as { __geoPerf: (ms?: number) => Promise<unknown> }).__geoPerf = (ms = 4000) =>
      new Promise((resolve) => {
        const frames: number[] = [];
        let last = 0;
        const t0 = performance.now();
        const step = (t: number) => {
          if (last) frames.push(t - last);
          last = t;
          if (performance.now() - t0 < ms) requestAnimationFrame(step);
          else {
            const s = [...frames].sort((a, b) => a - b);
            const q = (p: number) => Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10;
            const total = frames.reduce((a, b) => a + b, 0);
            const ctx = gl.getContext();
            const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
            resolve({
              fps: Math.round((frames.length / (total / 1000)) * 10) / 10,
              p50Ms: q(0.5),
              p95Ms: q(0.95),
              p99Ms: q(0.99),
              maxMs: q(1),
              spikes50: frames.filter((f) => f > 50).length,
              drawCalls: gl.info.render.calls,
              triangles: gl.info.render.triangles,
              geometries: gl.info.memory.geometries,
              textures: gl.info.memory.textures,
              pixelRatio: gl.getPixelRatio(),
              canvas: `${gl.domElement.width}x${gl.domElement.height}`,
              gpu: dbg ? ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown',
            });
          }
        };
        requestAnimationFrame(step);
      });
  }, [gl]);
  return null;
};

/** Camera presets over the district-variation group (window.__geoGroupLook). */
const GroupViews: React.FC = () => {
  const { camera } = useThree();
  const controls = useThree((st) => st.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  useEffect(() => {
    (window as unknown as { __geoGroupLook: (v: string) => void }).__geoGroupLook = (v) => {
      const [cx, cz] = VARY_CENTRE, gy = groundY(cx, cz);
      let p: THREE.Vector3, t: THREE.Vector3;
      if (v === 'top') { p = new THREE.Vector3(cx, gy + 230, cz + 0.01); t = new THREE.Vector3(cx, gy, cz); }
      else if (v === 'street' || v === 'street2') {
        // Eye 1.7 m on Alexandria Crescent where it passes the group, looking along it (B: the other way).
        const path = (window as unknown as { __geoRoadsByName?: (n: string) => XZ[][] }).__geoRoadsByName?.('Alexandria Crescent')?.[0] ?? [[cx + 60, cz], [cx + 60, cz + 1]] as XZ[];
        let k = 0;
        path.forEach((q, idx) => { if (Math.hypot(q[0] - cx, q[1] - cz) < Math.hypot(path[k][0] - cx, path[k][1] - cz)) k = idx; });
        const back = v === 'street2';
        const a0 = path[k], a1 = path[Math.max(0, Math.min(path.length - 1, k + (back ? -1 : 1)))];
        const d = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) || 1;
        const ux = (a1[0] - a0[0]) / d, uz = (a1[1] - a0[1]) / d;
        p = new THREE.Vector3(a0[0] - ux * 25, groundY(a0[0] - ux * 25, a0[1] - uz * 25) + 1.7, a0[1] - uz * 25);
        // Looking from the street into the group (between the road direction and the group centre).
        t = new THREE.Vector3((a0[0] + ux * 30 + cx) / 2, p.y + 1.2, (a0[1] + uz * 30 + cz) / 2);
      } else { p = new THREE.Vector3(cx - 95, gy + 70, cz + 120); t = new THREE.Vector3(cx, gy, cz); }
      camera.position.copy(p);
      camera.lookAt(t);
      if (controls) { controls.target.copy(t); controls.update(); }
    };
  }, [camera, controls]);
  return null;
};

/** ?geoGreybox&glbInspect opens the inspector for the user-supplied building GLB instead. */
export const GeoGreyboxScreen: React.FC = () => (new URLSearchParams(window.location.search).has('glbInspect') ? <GlbInspector /> : <GeoGreyboxMain />);

const GeoGreyboxMain: React.FC = () => {
  const [imagery, setImagery] = useState(false);
  const [showBuildings, setShowBuildings] = useState(true);
  const [evidence, setEvidence] = useState(false);
  // GEO-3A road surfaces (estimated widths) are on by default; the OSM centrelines can be shown
  // on top to check the surfaces against the source geometry.
  const [roadSurfaces, setRoadSurfaces] = useState(true);
  const [centrelines, setCentrelines] = useState(false);
  // GEO-3B.2: the style system on the representative sample (the other footprints stay grey-box).
  const [styled, setStyled] = useState(true);
  const [nearDetail, setNearDetail] = useState(true);
  const [labels, setLabels] = useState(true);
  // Performance switches (test hooks): sky lighting and sun shadows.
  const [sky, setSky] = useState(true);
  const [sunShadows, setSunShadows] = useState(true);
  // Legend starts collapsed on narrow screens so the map stays visible.
  const [legendOpen, setLegendOpen] = useState(false);
  // Sample review panel: selected building and camera preset; performance display.
  const [reviewOpen, setReviewOpen] = useState(true);
  const [picked, setPicked] = useState<number | 'all' | null>(null);
  const [view, setView] = useState<'street' | 'threequarter' | 'close'>('street');
  const [hudOn, setHudOn] = useState(true);
  // Render resolution (100 % or 75 % of the device pixels), for testing integrated GPUs.
  const [resScale, setResScale] = useState(1);
  // Previews awaiting approval: the original GLB at its proposed site, and the district variation
  // on one group of buildings (off = approved GEO-3B.2 look).
  const [variation, setVariation] = useState(() => new URLSearchParams(window.location.search).get('variation') !== '0');
  // GEO-3C.1 sample: street furniture on Ajesa Street only (switchable for A/B; ?furniture=0 starts with it off).
  const [furniture, setFurniture] = useState(() => new URLSearchParams(window.location.search).get('furniture') !== '0');
  // GEO-3C.2 sample: trees and planting on Ajesa Street only (?vegetation=0 starts with it off).
  const [vegetation, setVegetation] = useState(() => new URLSearchParams(window.location.search).get('vegetation') !== '0');
  // Wuse II district environment (all kerbed streets, compounds, commercial frontages, vehicles); ?district=0 etc. start with a layer off.
  const qp = new URLSearchParams(window.location.search);
  const [district, setDistrict] = useState(() => qp.get('district') !== '0');
  const [compounds, setCompounds] = useState(() => qp.get('compounds') !== '0');
  const [commercial, setCommercial] = useState(() => qp.get('commercial') !== '0');
  const [vehicles, setVehicles] = useState(() => qp.get('vehicles') !== '0');
  const districtLayers = useMemo(() => ({ furniture, vegetation, compounds, commercial, vehicles }), [furniture, vegetation, compounds, commercial, vehicles]);
  const [previewOpen, setPreviewOpen] = useState(() => window.innerWidth >= 700);
  const look = (id: number | 'all', v: string) => (window as unknown as { __geoLook?: (i: number | 'all', m: string) => void }).__geoLook?.(id, v);
  const pick = (id: number | 'all', v: 'street' | 'threequarter' | 'close' = view) => {
    setPicked(id);
    if (id !== 'all') setView(v);
    look(id, id === 'all' ? 'overview' : v);
  };
  // Full data credits open by default on wide screens; on phones the OSM notice stays visible.
  const [creditsOpen, setCreditsOpen] = useState(() => window.innerWidth >= 700);
  useEffect(() => {
    const w = window as unknown as { __geoSet: (o: { variation?: boolean; furniture?: boolean; vegetation?: boolean; district?: boolean; compounds?: boolean; commercial?: boolean; vehicles?: boolean; imagery?: boolean; buildings?: boolean; evidence?: boolean; legend?: boolean; roads?: boolean; centrelines?: boolean; styled?: boolean; labels?: boolean; sky?: boolean; shadows?: boolean; nearDetail?: boolean; resScale?: number }) => void; __geoReady: boolean };
    w.__geoSet = (o) => {
      if (o.variation !== undefined) setVariation(o.variation);
      if (o.furniture !== undefined) setFurniture(o.furniture);
      if (o.vegetation !== undefined) setVegetation(o.vegetation);
      if (o.district !== undefined) setDistrict(o.district);
      if (o.compounds !== undefined) setCompounds(o.compounds);
      if (o.commercial !== undefined) setCommercial(o.commercial);
      if (o.vehicles !== undefined) setVehicles(o.vehicles);
      if (o.roads !== undefined) setRoadSurfaces(o.roads);
      if (o.centrelines !== undefined) setCentrelines(o.centrelines);
      if (o.styled !== undefined) setStyled(o.styled);
      if (o.nearDetail !== undefined) setNearDetail(o.nearDetail);
      if (o.resScale !== undefined) setResScale(o.resScale);
      if (o.labels !== undefined) setLabels(o.labels);
      if (o.sky !== undefined) setSky(o.sky);
      if (o.shadows !== undefined) setSunShadows(o.shadows);
      if (o.imagery !== undefined) setImagery(o.imagery);
      if (o.buildings !== undefined) setShowBuildings(o.buildings);
      if (o.evidence !== undefined) setEvidence(o.evidence);
      if (o.legend !== undefined) setLegendOpen(o.legend);
    };
    w.__geoReady = true;
  }, []);
  useEffect(() => { markShadowsDirty(); }, [styled, showBuildings, roadSurfaces, centrelines, nearDetail, evidence, imagery]);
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
  const akcWidth = ROAD_ESTIMATES.find((r) => r.name === 'Aminu Kano Crescent')?.widthM ?? '?';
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
            {roadSurfaces && (
              <>
                <div style={{ marginTop: 6 }}>{sw('#4a4a48')}Road surfaces from the OSM centrelines: widths ESTIMATED from road class and lanes (Aminu Kano Crescent {akcWidth} m per carriageway). Not surveyed.</div>
                <div>{sw('#e9e7e0')}Lane markings: estimated pattern (edge lines and lane dividers on the dual carriageway; centre dashes on residential streets), kept out of junctions</div>
                <div>{sw('#d8d2c4')}Kerb, gutter, drain and sidewalk: profile measured on the Wuse 2 reference photograph, applied here as an ESTIMATE · {sw('#c9b28f')}paving slabs</div>
              </>
            )}
            <div style={{ marginTop: 6 }}>{sw('#e8590c')}Aminu Kano Crescent (name verified; centreline from OSM, approximate)</div>
            <div>{sw('#2b6cb0')}Other named roads (OSM centrelines{centrelines ? '' : ', hidden'}) · {sw('#5c6470')}unnamed · ▲ one-way direction</div>
            <div>{sw('#facc15')}Junctions with Alexandria Cres. and Monrovia St.</div>
            {styled && (
              <div style={{ marginTop: 6 }}>
                Styled buildings (all {ALL_IDS.length}, GEO-3B.2): archetype, storeys and eave height ESTIMATED from each building's own height and OSM tag; walls, windows and roofs TYPICAL/ARTISTIC from the Wuse II style kit. Storefronts only where OSM tags the building commercial or retail. Striped volume = height UNKNOWN (placeholder).
                {evidence && (
                  <div>{sw('#22a05a')}footprint VERIFIED · {sw('#c99a2e')}height/storeys ESTIMATED · {sw('#3b82c4')}openings TYPICAL · {sw('#8c5cf5')}roof ARTISTIC · {sw('#dc2626')}UNKNOWN</div>
                )}
              </div>
            )}
            <div style={{ marginTop: 6 }}>{sw('#d9d6cc')}Height ESTIMATED: Open Buildings 2023 model ({counts.model})</div>
            <div>{sw('#7fb3e6')}Height from OSM storeys × 3.2 m, approximate ({counts.levels})</div>
            <div>{sw('#dc2626', { opacity: 0.6 })}Height UNKNOWN: 3 m placeholder ({counts.unknown})</div>
            <div>{sw('transparent', { border: '2px solid #4b5563' })}Footprint confirmed by independent evidence ({counts.verifiedFootprints}) · {sw('transparent', { border: '2px solid #c2410c' })}OSM only ({counts.total - counts.verifiedFootprints})</div>
            {evidence && <div>{sw('transparent', { border: '2px solid #0891b2' })}Microsoft ML footprints 2026 (evidence only, high-resolution imagery)</div>}
            <div style={{ color: '#4b5563', marginTop: 4 }}>
              Alignment: OSM and Microsoft footprints agree within ~1 m; the Sentinel-2-derived height raster sits ~3.5–4 m west of both and is shift-corrected when sampling heights. OSM geometry is not moved. Estimated road surfaces yield to building footprints where they would overlap. Terrain: 30 m surface model, approximate. {imagery && 'Satellite overlay is 10 m Sentinel-2: context only, not metre-level evidence.'}
            </div>
          </>
        )}
        {legendOpen && <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setImagery((v) => !v)} style={{ minHeight: 32 }}>{imagery ? 'Hide' : 'Show'} satellite</button>
          <button type="button" onClick={() => setEvidence((v) => !v)} style={{ minHeight: 32 }}>{evidence ? 'Hide' : 'Show'} evidence</button>
          <button type="button" onClick={() => setShowBuildings((v) => !v)} style={{ minHeight: 32 }}>{showBuildings ? 'Hide' : 'Show'} buildings</button>
          <button type="button" onClick={() => setStyled((v) => !v)} style={{ minHeight: 32 }}>{styled ? 'Grey-box' : 'Styled'} buildings</button>
          <button type="button" onClick={() => setRoadSurfaces((v) => !v)} style={{ minHeight: 32 }}>{roadSurfaces ? 'Hide' : 'Show'} road surfaces</button>
          <button type="button" onClick={() => setCentrelines((v) => !v)} style={{ minHeight: 32 }}>{centrelines ? 'Hide' : 'Show'} centrelines</button>
          {(['street', 'junction', 'overhead', 'top', 'oblique'] as const).map((v) => (
            <button key={v} type="button" onClick={() => (window as unknown as { __geoView: (x: string) => void }).__geoView(v)} style={{ minHeight: 32 }}>{v}</button>
          ))}
        </div>}
      </div>
      {hudOn && <PerfHud />}
      <div data-testid="geo-sample-review" style={{ ...panel, left: 12, bottom: 12, padding: '8px 10px', maxWidth: 'min(330px, calc(100vw - 24px))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{ fontWeight: 700, flex: 1 }}>GEO-3B.2 sample review</div>
          <button type="button" onClick={() => setHudOn((v) => !v)} aria-pressed={hudOn} style={{ minHeight: 28 }}>{hudOn ? 'Hide' : 'Show'} FPS</button>
          <button type="button" onClick={() => setReviewOpen((v) => !v)} aria-expanded={reviewOpen} style={{ minHeight: 28 }}>{reviewOpen ? '▾' : '▸'}</button>
        </div>
        {reviewOpen && (
          <>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
              {SAMPLE_NAMES.map(([id, name]) => (
                <button key={id} type="button" onClick={() => pick(id)} aria-pressed={picked === id} style={{ minHeight: 30, fontWeight: picked === id ? 700 : 400, background: picked === id ? '#1e3a8a' : undefined, color: picked === id ? '#fff' : undefined }}>{name}</button>
              ))}
              <button type="button" onClick={() => pick('all')} aria-pressed={picked === 'all'} style={{ minHeight: 30, fontWeight: picked === 'all' ? 700 : 400 }}>All five</button>
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
              <span style={{ color: '#4b5563' }}>View:</span>
              {([['street', 'Street level'], ['threequarter', 'Three-quarter'], ['close', 'Close-up']] as const).map(([v, label]) => (
                <button key={v} type="button" disabled={typeof picked !== 'number'} onClick={() => typeof picked === 'number' && pick(picked, v)} aria-pressed={view === v} style={{ minHeight: 30, fontWeight: view === v ? 700 : 400 }}>{label}</button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setNearDetail((v) => !v)} aria-pressed={nearDetail} style={{ minHeight: 30, fontWeight: 700, background: nearDetail ? '#15803d' : '#6b7280', color: '#fff' }}>Near detail: {nearDetail ? 'ON' : 'OFF'}</button>
              <button type="button" onClick={() => setResScale((v) => (v === 1 ? 0.75 : 1))} aria-pressed={resScale < 1} style={{ minHeight: 30 }}>Resolution {Math.round(resScale * 100)}%</button>
              <span style={{ color: '#4b5563', fontSize: 11 }}>{nearDetail ? '3D geometry within ~45 m, painted facade beyond' : 'painted facade at every distance'}</span>
            </div>
            <div style={{ color: '#4b5563', fontSize: 11, marginTop: 4 }}>{picked == null ? 'Pick a building. Drag to orbit, scroll to zoom.' : 'Drag to orbit, scroll to zoom. Unknown height stays a striped placeholder.'}</div>
          </>
        )}
      </div>
      <div data-testid="geo-district" style={{ ...panel, right: 12, bottom: 64, padding: '8px 10px', maxWidth: 'min(330px, calc(100vw - 24px))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{ fontWeight: 700, flex: 1 }}>District styling (review)</div>
          <button type="button" onClick={() => setPreviewOpen((v) => !v)} aria-expanded={previewOpen} style={{ minHeight: 28 }}>{previewOpen ? '▾' : '▸'}</button>
        </div>
        {previewOpen && (
          <>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
              <button type="button" onClick={() => setVariation((v) => !v)} aria-pressed={variation} style={{ minHeight: 30, fontWeight: 700, background: variation ? '#6d28d9' : '#6b7280', color: '#fff' }}>{variation ? 'AFTER: district styling' : 'BEFORE: approved look'}</button>
              <button type="button" onClick={() => pick(BOUTIQUE_ID, 'threequarter')} aria-pressed={picked === BOUTIQUE_ID} style={{ minHeight: 30 }}>Boutique</button>
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4, alignItems: 'center' }}>
              <span style={{ color: '#4b5563' }}>Houses:</span>
              {([['overview', 'Overview'], ['street', 'Street A'], ['street2', 'Street B']] as const).map(([v, label]) => (
                <button key={v} type="button" onClick={() => { setPicked(null); (window as unknown as { __geoGroupLook?: (x: string) => void }).__geoGroupLook?.(v); }} style={{ minHeight: 30 }}>{label}</button>
              ))}
              <button type="button" onClick={() => { setPicked(null); (window as unknown as { __geoView: (x: string) => void }).__geoView('top'); }} style={{ minHeight: 30 }}>District from above</button>
            </div>
            <div style={{ fontSize: 11, color: '#4b5563', marginTop: 2 }}>{DISTRICT_PLAN.size} buildings styled, seeded per OSM id (same look on every reload); 22 UNKNOWN heights stay placeholders. ARTISTIC appearance, not surveyed facades.</div>
            <div style={{ marginTop: 8, fontWeight: 600 }}>GEO-3C.1 sample · Ajesa Street only</div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4, alignItems: 'center' }} data-testid="geo-street-furniture">
              <button type="button" onClick={() => setFurniture((v) => !v)} aria-pressed={furniture} style={{ minHeight: 30, fontWeight: 700, background: furniture ? '#0f766e' : '#6b7280', color: '#fff' }}>Street furniture: {furniture ? 'ON' : 'OFF'}</button>
              {([['street-east', 'Street east'], ['street-west', 'Street west'], ['sign', 'Junction sign'], ['drain', 'Drain & slab'], ['overhead', 'Overhead']] as const).map(([v, label]) => (
                <button key={v} type="button" onClick={() => { setPicked(null); (window as unknown as { __geoStreetLook?: (x: string) => void }).__geoStreetLook?.(v); }} style={{ minHeight: 30 }}>{label}</button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: '#4b5563', marginTop: 2 }}>Streetlights, poles, wires, grates and driveway slabs: ARTISTIC placements by rule (none are mapped). Sign names VERIFIED from OSM; sign positions ARTISTIC.</div>
            <div style={{ marginTop: 8, fontWeight: 600 }}>GEO-3C.2 sample · Ajesa Street only</div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4, alignItems: 'center' }} data-testid="geo-vegetation">
              <button type="button" onClick={() => setVegetation((v) => !v)} aria-pressed={vegetation} style={{ minHeight: 30, fontWeight: 700, background: vegetation ? '#0f766e' : '#6b7280', color: '#fff' }}>Vegetation: {vegetation ? 'ON' : 'OFF'}</button>
              {([['residential', 'Residential'], ['commercial', 'Commercial'], ['tree-neem', 'Neem'], ['tree-flamboyant', 'Flamboyant'], ['tree-almond', 'Almond'], ['tree-palm', 'Palm']] as const).map(([v, label]) => (
                <button key={v} type="button" onClick={() => { setPicked(null); (window as unknown as { __geoVegLook?: (x: string) => void }).__geoVegLook?.(v); }} style={{ minHeight: 30 }}>{label}</button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: '#4b5563', marginTop: 2 }}>Trees, palms, shrubs, hedges and grass patches: ARTISTIC placements by rule (OSM maps no vegetation here); species are types common on Abuja streets.</div>
            <div style={{ marginTop: 8, fontWeight: 600 }}>Wuse II district environment</div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4, alignItems: 'center' }} data-testid="geo-district-env">
              {([['District', district, setDistrict], ['Compounds', compounds, setCompounds], ['Commercial', commercial, setCommercial], ['Vehicles', vehicles, setVehicles]] as const).map(([label, on, set]) => (
                <button key={label} type="button" onClick={() => set((v: boolean) => !v)} aria-pressed={on} style={{ minHeight: 30, fontWeight: 700, background: on ? '#0f766e' : '#6b7280', color: '#fff' }}>{label}: {on ? 'ON' : 'OFF'}</button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4, alignItems: 'center' }}>
              {([['overview', 'Overview'], ['main-road', 'Main road'], ['residential', 'Residential'], ['residential-2', 'Residential 2'], ['commercial', 'Commercial'], ['gates', 'Gates'], ['gates-2', 'Gates 2'], ['parking', 'Parking'], ['vegetation', 'Trees'], ['furniture', 'Furniture'], ['junction', 'Junction'], ['boutique', 'Boutique']] as const).map(([v, label]) => (
                <button key={v} type="button" onClick={() => { setPicked(null); (window as unknown as { __geoDistrictLook?: (x: string) => void }).__geoDistrictLook?.(v); }} style={{ minHeight: 30 }}>{label}</button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: '#4b5563', marginTop: 2 }}>Furniture and vegetation on every kerbed street (Ajesa = approved sample), compound walls and gates, forecourts, parking and parked vehicles: ARTISTIC placements by rule; parcel boundaries are not surveyed. Street furniture / Vegetation buttons above switch those layers district-wide.</div>
          </>
        )}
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
      <Canvas
        // PCF shadow filtering: fewer samples per pixel than the soft variant, near-identical look.
        shadows="percentage"
        camera={{ fov: 45, near: 0.5, far: 5000 }}
        gl={{ antialias: true }}
      >
        <color attach="background" args={['#cfd8e3']} />
        <SkyEnvironment enabled={sky} />
        <hemisphereLight args={['#dfe9f5', '#a08a66', 0.35]} />
        <Sun shadows={sunShadows} />
        <Terrain imagery={imagery} />
        <GeoRoads groundY={groundY} show={roadSurfaces} />
        <Roads show={centrelines || !roadSurfaces} />
        <Buildings show={showBuildings} exclude={styled ? ALL_SET : NONE} />
        <StyledBuildings
          buildings={variation ? WITH_VARIATION : D.buildings}
          obstacles={OBSTACLES}
          ids={ALL_IDS}
          terrain={T}
          roads={D.roads}
          detailIds={DETAIL_IDS}
          groundY={groundY}
          roadDistance={roadDistance}
          onRoadSurface={onRoadSurface}
          roadLayers={ROAD_LAYERS}
          show={showBuildings && styled}
          evidence={evidence}
          nearDetail={nearDetail}
          renderLabel={(key, text, position) => <Label key={key} text={text} position={position} size={0.024} />}
        />
        {showBuildings && styled && <KitBuildings buildings={variation ? WITH_VARIATION : D.buildings} groundY={groundY} roadDistance={roadDistance} onRoadSurface={onRoadSurface} />}
        <GroupViews />
        <GeoStreetFurniture show={showBuildings && styled && furniture} evidence={evidence} buildings={D.buildings} roads={D.roads} terrain={T} roadLayers={ROAD_LAYERS} />
        <GeoVegetation show={showBuildings && styled && vegetation} evidence={evidence} buildings={D.buildings} roads={D.roads} terrain={T} roadLayers={ROAD_LAYERS} />
        <GeoDistrict show={showBuildings && styled && district} evidence={evidence} layers={districtLayers} terrain={T} boutique={BOUTIQUE_CENTRE} />
        <Evidence show={evidence} />
        {labels && <Labels />}
        <OrbitControls makeDefault target={[CENTRE[0], 0, CENTRE[1]]} maxPolarAngle={Math.PI / 2 - 0.02} />
        <Views />
        <FlyProbe />
        <PerfProbe />
        <HudProbe />
        <ResolutionScale scale={resScale} />
      </Canvas>
    </div>
  );
};
