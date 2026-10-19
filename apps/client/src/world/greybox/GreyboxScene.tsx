import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  CONFIDENCE_COLOUR,
  buildingEdges,
  buildingGeometry,
  markersGeometry,
  mergeOrEmpty,
  roadGeometry,
  segmentsGeometry,
  streetSpawn,
  toScene,
} from './geometry';
import { cleanRoadPoints, frameBounds, type Confidence, type WorldData } from './worldData';

export type ViewMode = 'top' | 'street' | 'free';
export const VIEW_MODES: readonly ViewMode[] = ['top', 'street', 'free'];
export interface Visibility {
  roads: boolean;
  buildings: boolean;
  grid: boolean;
  labels: boolean;
  junctions: boolean;
}
/** 'geometry' colours by trust in the position; 'dimensions' by trust in the width or height. */
export type ColourBy = 'geometry' | 'dimensions';
export interface RenderStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

const CONFIDENCES: Confidence[] = ['verified', 'estimated', 'fictional'];
const ROAD_Y = 0.03;
/**
 * Roads of different classes overlap at junctions and lie in one plane, so depth cannot order them (at any real
 * camera distance it flickers). They are painted in a fixed order instead: drawn before everything else that stands
 * up, without writing depth, the trusted class last and so on top. Anything above the ground (buildings, markers) is
 * drawn afterwards and tested against its own depth, so it still hides the road behind it.
 */
const ROAD_RENDER_ORDER: Record<Confidence, number> = { fictional: -6, estimated: -5, verified: -4 };

/** True for keys typed into a form control or an editable element: layer shortcuts and camera keys must not fire then. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

// ---------------------------------------------------------------------------------------------------------
// Geometry cache: one geometry per feature, built once per world; grouping by colour class only merges.
// ---------------------------------------------------------------------------------------------------------

interface RoadEntry { geo: THREE.BufferGeometry; position: Confidence; dimension: Confidence }
interface BuildingEntry { geo: THREE.BufferGeometry; edges: Float32Array; position: Confidence; dimension: Confidence }
interface WorldCache {
  roads: RoadEntry[];
  buildings: BuildingEntry[];
  /** Every junction marker as one geometry (one draw call). */
  junctions: THREE.BufferGeometry | null;
  /** Every landmark marker as one geometry (one draw call). */
  landmarks: THREE.BufferGeometry | null;
}

function buildWorldCache(world: WorldData | null): WorldCache {
  const cache: WorldCache = { roads: [], buildings: [], junctions: null, landmarks: null };
  if (!world) return cache;
  for (const r of world.roads) {
    const geo = roadGeometry(r, ROAD_Y);
    if (geo) cache.roads.push({ geo, position: r.confidence, dimension: r.widthConfidence });
  }
  for (const b of world.buildings) {
    try {
      const geo = buildingGeometry(b);
      const edges = geo ? buildingEdges(b) : null;
      if (geo && edges) cache.buildings.push({ geo, edges, position: b.confidence, dimension: b.heightConfidence });
      else geo?.dispose();
    } catch {
      // A footprint three.js cannot triangulate is skipped rather than taking the whole viewer down.
    }
  }
  cache.junctions = markersGeometry((world.junctions ?? []).map((j) => [j.x, j.y] as [number, number]), 1.4, 3.2, 12);
  cache.landmarks = markersGeometry((world.landmarks ?? []).map((l) => [l.x, l.y] as [number, number]), 0.6, 8, 8);
  return cache;
}

interface ClassGroups {
  roads: Map<Confidence, THREE.BufferGeometry>;
  buildings: Map<Confidence, THREE.BufferGeometry>;
  edges: Map<Confidence, THREE.BufferGeometry>;
}

function groupByClass(cache: WorldCache, colourBy: ColourBy): ClassGroups {
  const groups: ClassGroups = { roads: new Map(), buildings: new Map(), edges: new Map() };
  const classOf = (e: { position: Confidence; dimension: Confidence }) => (colourBy === 'dimensions' ? e.dimension : e.position);
  for (const c of CONFIDENCES) {
    const roads = mergeOrEmpty(cache.roads.filter((e) => classOf(e) === c).map((e) => e.geo));
    if (roads) groups.roads.set(c, roads);
    const mine = cache.buildings.filter((e) => classOf(e) === c);
    const buildings = mergeOrEmpty(mine.map((e) => e.geo));
    if (buildings) groups.buildings.set(c, buildings);
    const edges = segmentsGeometry(mine.map((e) => e.edges));
    if (edges) groups.edges.set(c, edges);
  }
  return groups;
}

function useWorldCache(world: WorldData | null): WorldCache {
  const cache = useMemo(() => buildWorldCache(world), [world]);
  useEffect(
    () => () => {
      cache.roads.forEach((e) => e.geo.dispose());
      cache.buildings.forEach((e) => e.geo.dispose());
      cache.junctions?.dispose();
      cache.landmarks?.dispose();
    },
    [cache]
  );
  return cache;
}

function useClassGroups(cache: WorldCache, colourBy: ColourBy): ClassGroups {
  const groups = useMemo(() => groupByClass(cache, colourBy), [cache, colourBy]);
  useEffect(
    () => () => {
      for (const group of [groups.roads, groups.buildings, groups.edges]) group.forEach((g) => g.dispose());
    },
    [groups]
  );
  return groups;
}

// ---------------------------------------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------------------------------------

/** A text label pinned to a point in the world, drawn as a plain DOM element (no extra React roots). */
export interface LabelSpec {
  id: string;
  text: string;
  position: [number, number, number];
  kind: 'road' | 'landmark' | 'junction';
}

export function buildLabels(world: WorldData | null, includeJunctions = true): LabelSpec[] {
  if (!world) return [];
  const labels: LabelSpec[] = [];
  world.roads.forEach((r, ri) => {
    if (!r.name) return;
    const c = cleanRoadPoints(r.points, r.closed === true);
    if (!c) return;
    // Midpoint of the longest segment keeps the label on the straightest stretch.
    const p = c.points;
    let best = 0, bestLen = -1;
    for (let i = 0; i < (c.closed ? p.length : p.length - 1); i++) {
      const b = p[(i + 1) % p.length];
      const len = Math.hypot(b[0] - p[i][0], b[1] - p[i][1]);
      if (len > bestLen) { bestLen = len; best = i; }
    }
    const a = p[best], b = p[(best + 1) % p.length];
    labels.push({ id: `road-${ri}`, text: r.name, position: toScene((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 3), kind: 'road' });
  });
  if (includeJunctions) {
    (world.junctions ?? []).forEach((j, ji) => {
      // Label only junctions where at least two differently named roads meet; unnamed links keep their marker but no text.
      const named = [...new Set(j.roads.filter((r) => !r.startsWith('(unnamed')))];
      if (named.length >= 2) labels.push({ id: `jn-${ji}`, text: named.join(' + '), position: toScene(j.x, j.y, 5), kind: 'junction' });
    });
  }
  (world.landmarks ?? []).forEach((l, li) => labels.push({ id: `lm-${li}`, text: l.name, position: toScene(l.x, l.y, 10), kind: 'landmark' }));
  return labels;
}

/** At most this many labels are shown at once (the ones nearest to the camera that do not overlap). */
export const LABEL_LIMIT = 60;
const LABEL_HEIGHT_PX = 18;
const LABEL_CHAR_PX = 6.2;
const LABEL_PAD_PX = 14;
/** Two labels with the same text closer than this on screen are one label too many. */
const SAME_TEXT_PX = 240;
const LABEL_COLOURS: Record<LabelSpec['kind'], [string, string]> = {
  road: ['rgba(0,0,0,0.65)', '#fff'],
  junction: ['rgba(255,225,77,0.92)', '#111'],
  landmark: ['rgba(255,255,255,0.92)', '#111'],
};

/**
 * Moves the first LABEL_LIMIT children of `container` to the screen positions of the best labels.
 * Does nothing while the camera, viewport and label list are unchanged. Labels behind the camera or off screen
 * are dropped, then the nearest ones are kept, skipping any that overlap one already kept (or repeat its text close by).
 */
export const LabelProjector = memo(function LabelProjector({ labels, container, enabled }: { labels: LabelSpec[]; container: React.RefObject<HTMLDivElement | null>; enabled: boolean }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const data = useMemo(() => {
    const n = labels.length;
    const pos = new Float32Array(n * 3);
    const width = new Float32Array(n);
    labels.forEach((l, i) => {
      pos.set(l.position, i * 3);
      width[i] = l.text.length * LABEL_CHAR_PX + LABEL_PAD_PX;
    });
    return { labels, pos, width, sx: new Float32Array(n), sy: new Float32Array(n), dist: new Float32Array(n), cand: new Uint32Array(n) };
  }, [labels]);
  const vp = useMemo(() => new THREE.Matrix4(), []);
  const st = useRef({
    data: null as typeof data | null,
    enabled: false,
    w: 0,
    h: 0,
    view: new Float64Array(16),
    proj: new Float64Array(16),
    text: [] as string[],
    kind: [] as string[],
    on: [] as boolean[],
    rect: new Float32Array(LABEL_LIMIT * 4),
    acc: new Uint32Array(LABEL_LIMIT),
  });

  useFrame(() => {
    const root = container.current;
    const s = st.current;
    if (!root) return;
    if (!enabled) {
      s.enabled = false;
      return;
    }
    camera.updateMatrixWorld();
    const view = camera.matrixWorldInverse.elements;
    const proj = camera.projectionMatrix.elements;
    let same = s.enabled && s.data === data && s.w === size.width && s.h === size.height;
    if (same) {
      for (let i = 0; i < 16; i++) {
        if (view[i] !== s.view[i] || proj[i] !== s.proj[i]) {
          same = false;
          break;
        }
      }
    }
    if (same) return;
    s.enabled = true;
    s.data = data;
    s.w = size.width;
    s.h = size.height;
    for (let i = 0; i < 16; i++) {
      s.view[i] = view[i];
      s.proj[i] = proj[i];
    }

    const m = vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    const { pos, width, sx, sy, dist, cand } = data;
    const cp = camera.position;
    let nc = 0;
    for (let i = 0; i < data.labels.length; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (!(w > 0)) continue; // behind the camera
      const nz = (m[2] * x + m[6] * y + m[10] * z + m[14]) / w;
      if (nz < -1 || nz > 1) continue;
      const px = (((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) / 2) * size.width;
      const py = ((1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) / 2) * size.height;
      const hw = width[i] / 2;
      if (px + hw < 0 || px - hw > size.width || py + LABEL_HEIGHT_PX / 2 < 0 || py - LABEL_HEIGHT_PX / 2 > size.height) continue;
      sx[i] = px;
      sy[i] = py;
      dist[i] = (x - cp.x) * (x - cp.x) + (y - cp.y) * (y - cp.y) + (z - cp.z) * (z - cp.z);
      cand[nc++] = i;
    }
    const order = cand.subarray(0, nc);
    order.sort((a, b) => dist[a] - dist[b]);

    const { rect, acc } = s;
    let na = 0;
    for (let k = 0; k < nc && na < LABEL_LIMIT; k++) {
      const i = order[k];
      const hw = width[i] / 2 + 2;
      const x0 = sx[i] - hw, x1 = sx[i] + hw, y0 = sy[i] - LABEL_HEIGHT_PX / 2 - 1, y1 = sy[i] + LABEL_HEIGHT_PX / 2 + 1;
      let ok = true;
      for (let j = 0; j < na; j++) {
        const o = j * 4;
        if (x0 < rect[o + 2] && x1 > rect[o] && y0 < rect[o + 3] && y1 > rect[o + 1]) { ok = false; break; }
        const a = acc[j];
        if (Math.abs(sx[a] - sx[i]) < SAME_TEXT_PX && Math.abs(sy[a] - sy[i]) < SAME_TEXT_PX && data.labels[a].text === data.labels[i].text) { ok = false; break; }
      }
      if (!ok) continue;
      rect[na * 4] = x0; rect[na * 4 + 1] = y0; rect[na * 4 + 2] = x1; rect[na * 4 + 3] = y1;
      acc[na++] = i;
    }

    const kids = root.children;
    for (let k = 0; k < LABEL_LIMIT; k++) {
      const el = kids[k] as HTMLElement | undefined;
      if (!el) break;
      if (k < na) {
        const i = acc[k];
        const l = data.labels[i];
        if (s.text[k] !== l.text) { el.textContent = l.text; s.text[k] = l.text; }
        if (s.kind[k] !== l.kind) { el.style.background = LABEL_COLOURS[l.kind][0]; el.style.color = LABEL_COLOURS[l.kind][1]; s.kind[k] = l.kind; }
        el.style.transform = `translate(-50%, -50%) translate(${Math.round(sx[i])}px, ${Math.round(sy[i])}px)`;
        if (!s.on[k]) { el.style.display = 'block'; s.on[k] = true; }
      } else if (s.on[k]) {
        el.style.display = 'none';
        s.on[k] = false;
      }
    }
  });
  return null;
});

// ---------------------------------------------------------------------------------------------------------
// World, reference grid, camera
// ---------------------------------------------------------------------------------------------------------

const WindowOutline = memo(function WindowOutline({ half }: { half: number }) {
  const geo = useMemo(() => {
    const c: [number, number][] = [[-half, -half], [half, -half], [half, half], [-half, half]];
    const pts: number[] = [];
    for (let i = 0; i < 4; i++) pts.push(...toScene(...c[i], 0.15), ...toScene(...c[(i + 1) % 4], 0.15));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [half]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial color="#ffcc33" />
    </lineSegments>
  );
});

const WorldMeshes = memo(function WorldMeshes({ world, vis, colourBy }: { world: WorldData | null; vis: Visibility; colourBy: ColourBy }) {
  const cache = useWorldCache(world);
  const groups = useClassGroups(cache, colourBy);
  if (!world) return null;
  // Layers are switched with `visible`, never unmounted: toggling a layer costs nothing and rebuilds nothing.
  return (
    <group name="greybox-world">
      {world.window && <WindowOutline half={world.window.halfSizeMetres} />}
      {cache.junctions && (
        <mesh geometry={cache.junctions} name="junctions" visible={vis.junctions}>
          <meshBasicMaterial color="#ffe14d" />
        </mesh>
      )}
      {[...groups.roads].map(([c, g]) => (
        <mesh key={`road-${c}`} geometry={g} name={`roads-${c}`} visible={vis.roads} renderOrder={ROAD_RENDER_ORDER[c]}>
          <meshStandardMaterial color={CONFIDENCE_COLOUR[c].road} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
      {[...groups.buildings].map(([c, g]) => (
        <group key={`bld-${c}`} name={`buildings-${c}`} visible={vis.buildings}>
          <mesh geometry={g}>
            {/* Pushed back a little so the outline drawn on the same edges always wins. */}
            <meshStandardMaterial color={CONFIDENCE_COLOUR[c].building} flatShading polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
          </mesh>
          {groups.edges.get(c) && (
            <lineSegments geometry={groups.edges.get(c)!}>
              <lineBasicMaterial color="#10161d" />
            </lineSegments>
          )}
        </group>
      ))}
      {cache.landmarks && (
        <mesh geometry={cache.landmarks} name="landmarks">
          <meshStandardMaterial color="#ffffff" />
        </mesh>
      )}
    </group>
  );
});

// Stable constructor arguments: react-three-fiber rebuilds an object whenever an `args` element changes identity.
const AXIS_ORIGIN = new THREE.Vector3(0, 0.3, 0);
const EAST_ARROW: ConstructorParameters<typeof THREE.ArrowHelper> = [new THREE.Vector3(1, 0, 0), AXIS_ORIGIN, 60, 0xff5555, 6, 3];
const NORTH_ARROW: ConstructorParameters<typeof THREE.ArrowHelper> = [new THREE.Vector3(0, 0, -1), AXIS_ORIGIN, 60, 0x5599ff, 6, 3];

const Reference = memo(function Reference({ grid, extent, onCursor }: { grid: boolean; extent: number; onCursor: (c: { x: number; y: number } | null) => void }) {
  const last = useRef(0);
  const move = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      const now = performance.now();
      if (now - last.current < 100) return;
      last.current = now;
      onCursor({ x: e.point.x, y: -e.point.z });
    },
    [onCursor]
  );
  const out = useCallback(() => onCursor(null), [onCursor]);
  // The grid covers the data with room to spare, in whole 100 m cells around the origin.
  const gridSize = Math.min(20000, Math.max(2000, Math.ceil((extent * 2.4) / 100) * 100));
  const fine = useMemo(() => [gridSize, gridSize / 10, '#2c3540', '#1c232b'] as [number, number, string, string], [gridSize]);
  const coarse = useMemo(() => [gridSize, gridSize / 100, '#62738a', '#62738a'] as [number, number, string, string], [gridSize]);
  const groundSize = Math.max(6000, extent * 6);
  // The ground and the grid are drawn first and never take part in depth testing, so nothing lying on them
  // (roads 3 cm up, grid lines, building bases) can z-fight with them at any camera distance.
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02} renderOrder={-10} onPointerMove={move} onPointerOut={out}>
        <planeGeometry args={[groundSize, groundSize]} />
        <meshBasicMaterial color="#10151b" depthTest={false} depthWrite={false} />
      </mesh>
      <gridHelper args={fine} visible={grid} renderOrder={-9} material-depthTest={false} material-depthWrite={false} />
      <gridHelper args={coarse} visible={grid} position={[0, 0.01, 0]} renderOrder={-8} material-depthTest={false} material-depthWrite={false} />
      {/* East (red) and north (blue) axes at the origin, 60 m long. */}
      <arrowHelper args={EAST_ARROW} />
      <arrowHelper args={NORTH_ARROW} />
    </>
  );
});

type Controls = React.ElementRef<typeof OrbitControls>;

const CameraRig = memo(function CameraRig({ world, mode, frameSignal }: { world: WorldData | null; mode: ViewMode; frameSignal: number }) {
  const controls = useRef<Controls>(null);
  const camera = useThree((s) => s.camera);
  const get = useThree((s) => s.get);
  const keys = useRef(new Set<string>());
  const frame = useMemo(() => {
    const b = world ? frameBounds(world) : { minX: -100, maxX: 100, minY: -100, maxY: 100 };
    const spanX = Math.max(b.maxX - b.minX, 80);
    const spanY = Math.max(b.maxY - b.minY, 80);
    return { cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, spanX, spanY, span: Math.max(spanX, spanY) };
  }, [world]);
  const spawn = useMemo(() => streetSpawn(world, { x: frame.cx, y: frame.cy }), [world, frame]);
  const maxDistance = Math.max(5000, frame.span * 3);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const persp = camera as THREE.PerspectiveCamera;
    const fov = persp.isPerspectiveCamera ? persp.fov : 50;
    const { size } = get();
    const aspect = size.width > 0 && size.height > 0 ? size.width / size.height : 16 / 9;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    // Height at which the whole frame (the clip window plus every feature) fits both ways, with a margin.
    const topHeight = Math.max(frame.spanY / 2 / tanHalf, frame.spanX / 2 / (tanHalf * aspect)) * 1.12;
    if (persp.isPerspectiveCamera) {
      persp.far = Math.max(8000, topHeight * 4 + 100);
      persp.updateProjectionMatrix();
    }
    const cx = frame.cx, cz = -frame.cy;
    if (mode === 'top') {
      c.target.set(cx, 0, cz);
      camera.position.set(cx, topHeight, cz + 0.001);
    } else if (mode === 'street') {
      const [ex, , ez] = toScene(spawn.x, spawn.y, 1.7);
      camera.position.set(ex, 1.7, ez);
      c.target.set(ex + spawn.dx * 0.01, 1.7, ez - spawn.dy * 0.01);
    } else {
      c.target.set(cx, 0, cz);
      camera.position.set(cx + frame.span * 0.55, frame.span * 0.45, cz + frame.span * 0.75);
    }
    c.update();
  }, [mode, frameSignal, frame, spawn, camera, get]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (typeof e.key !== 'string' || e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => {
      if (typeof e.key === 'string') keys.current.delete(e.key.toLowerCase());
    };
    const blur = () => keys.current.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const fwd = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  const move = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const c = controls.current;
    const k = keys.current;
    if (!c || k.size === 0) return;
    const fast = k.has('shift');
    const base = mode === 'street' ? 5 : mode === 'top' ? frame.span * 0.35 : 40;
    const speed = (fast ? 3 : 1) * base * Math.min(dt, 0.1);
    if (mode === 'top') fwd.set(0, 0, -1);
    else {
      camera.getWorldDirection(fwd);
      fwd.y = 0;
      fwd.normalize();
    }
    right.set(-fwd.z, 0, fwd.x);
    move.set(0, 0, 0);
    if (k.has('w')) move.addScaledVector(fwd, speed);
    if (k.has('s')) move.addScaledVector(fwd, -speed);
    if (k.has('d')) move.addScaledVector(right, speed);
    if (k.has('a')) move.addScaledVector(right, -speed);
    if (mode === 'free') {
      if (k.has('e')) move.y += speed;
      if (k.has('q')) move.y -= speed;
    }
    if (move.lengthSq() === 0) return;
    camera.position.add(move);
    c.target.add(move);
    c.update();
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping={false}
      enableRotate={mode !== 'top'}
      enableZoom={mode !== 'street'}
      enablePan={mode !== 'street'}
      minDistance={mode === 'street' ? 0.001 : 3}
      maxDistance={maxDistance}
      maxPolarAngle={mode === 'top' ? Math.PI : Math.PI * 0.499}
      mouseButtons={mode === 'top' ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN } : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
    />
  );
});

/** Frame rate and renderer counters, reported twice a second (not per frame). */
const StatsProbe = memo(function StatsProbe({ onStats }: { onStats: (s: RenderStats) => void }) {
  const gl = useThree((s) => s.gl);
  const acc = useRef({ frames: 0, t0: performance.now() });
  useFrame(() => {
    acc.current.frames++;
    const now = performance.now();
    if (now - acc.current.t0 >= 500) {
      const info = gl.info;
      onStats({
        fps: Math.round((acc.current.frames * 1000) / (now - acc.current.t0)),
        drawCalls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
      });
      acc.current = { frames: 0, t0: now };
    }
  });
  return null;
});

export const GreyboxScene = memo(function GreyboxScene({
  world,
  mode,
  vis,
  frameSignal,
  colourBy,
  labels,
  labelContainer,
  onCursor,
  onStats,
}: {
  world: WorldData | null;
  mode: ViewMode;
  vis: Visibility;
  frameSignal: number;
  colourBy: ColourBy;
  labels: LabelSpec[];
  labelContainer: React.RefObject<HTMLDivElement | null>;
  onCursor: (c: { x: number; y: number } | null) => void;
  onStats: (s: RenderStats) => void;
}) {
  const three = useThree();
  useEffect(() => {
    (window as unknown as { __greybox: unknown }).__greybox = three;
  }, [three]);
  const extent = useMemo(() => {
    const b = world ? frameBounds(world) : { minX: -100, maxX: 100, minY: -100, maxY: 100 };
    return Math.max(Math.abs(b.minX), Math.abs(b.maxX), Math.abs(b.minY), Math.abs(b.maxY));
  }, [world]);
  return (
    <>
      <color attach="background" args={['#0b0f14']} />
      <hemisphereLight args={['#cfe0ff', '#202830', 0.9]} />
      <directionalLight position={[120, 220, 80]} intensity={1.1} />
      <Reference grid={vis.grid} extent={extent} onCursor={onCursor} />
      <WorldMeshes world={world} vis={vis} colourBy={colourBy} />
      <CameraRig world={world} mode={mode} frameSignal={frameSignal} />
      <LabelProjector labels={labels} container={labelContainer} enabled={vis.labels} />
      <StatsProbe onStats={onStats} />
    </>
  );
});
