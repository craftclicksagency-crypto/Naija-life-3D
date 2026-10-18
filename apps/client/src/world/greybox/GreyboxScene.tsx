import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { CONFIDENCE_COLOUR, buildingGeometry, mergeOrEmpty, roadGeometry, toScene } from './geometry';
import { worldBounds, type Confidence, type WorldData } from './worldData';

export type ViewMode = 'top' | 'street' | 'free';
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

/** Merged geometry per confidence class: a handful of draw calls however many features there are. */
function useWorldMeshes(world: WorldData | null, colourBy: ColourBy) {
  const meshes = useMemo(() => {
    const roads = new Map<Confidence, THREE.BufferGeometry>();
    const buildings = new Map<Confidence, THREE.BufferGeometry>();
    const edges = new Map<Confidence, THREE.BufferGeometry>();
    if (!world) return { roads, buildings, edges };
    for (const c of CONFIDENCES) {
      const roadConf = (x: WorldData['roads'][number]) => (colourBy === 'dimensions' ? x.widthConfidence : x.confidence);
      const bldConf = (x: WorldData['buildings'][number]) => (colourBy === 'dimensions' ? x.heightConfidence : x.confidence);
      const r = mergeOrEmpty(world.roads.filter((x) => roadConf(x) === c).map((x) => roadGeometry(x, ROAD_Y)));
      if (r) roads.set(c, r);
      const b = mergeOrEmpty(world.buildings.filter((x) => bldConf(x) === c).map(buildingGeometry));
      if (b) {
        buildings.set(c, b);
        edges.set(c, new THREE.EdgesGeometry(b, 25));
      }
    }
    return { roads, buildings, edges };
  }, [world, colourBy]);
  useEffect(
    () => () => {
      for (const group of [meshes.roads, meshes.buildings, meshes.edges]) group.forEach((g) => g.dispose());
    },
    [meshes]
  );
  return meshes;
}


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
  for (const r of world.roads) {
    if (!r.name) continue;
    // Midpoint of the longest segment keeps the label on the straightest stretch.
    let best = 0, bestLen = -1;
    for (let i = 0; i < r.points.length - 1; i++) {
      const len = Math.hypot(r.points[i + 1][0] - r.points[i][0], r.points[i + 1][1] - r.points[i][1]);
      if (len > bestLen) { bestLen = len; best = i; }
    }
    const a = r.points[best], b = r.points[best + 1];
    labels.push({ id: `road-${r.id}`, text: r.name, position: toScene((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 3), kind: 'road' });
  }
  if (includeJunctions) {
    for (const j of world.junctions ?? []) labels.push({ id: `jn-${j.id}`, text: j.roads.join(' + '), position: toScene(j.x, j.y, 5), kind: 'junction' });
  }
  for (const l of world.landmarks) labels.push({ id: `lm-${l.id}`, text: l.name, position: toScene(l.x, l.y, 10), kind: 'landmark' });
  return labels;
}

/** Moves the label elements (children of `container`, same order as `labels`) to their screen positions every frame. */
export const LabelProjector: React.FC<{ labels: LabelSpec[]; container: React.RefObject<HTMLDivElement | null>; enabled: boolean }> = ({ labels, container, enabled }) => {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const root = container.current;
    if (!root || !enabled) return;
    for (let i = 0; i < labels.length; i++) {
      const el = root.children[i] as HTMLElement | undefined;
      if (!el) continue;
      v.set(...labels[i].position).project(camera);
      const visible = v.z > -1 && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      el.style.display = visible ? 'block' : 'none';
      if (visible) el.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`;
    }
  });
  return null;
};

const WindowOutline: React.FC<{ half: number }> = ({ half }) => {
  const geo = useMemo(() => {
    const c: [number, number][] = [[-half, -half], [half, -half], [half, half], [-half, half]];
    const pts: number[] = [];
    for (let i = 0; i < 4; i++) pts.push(...toScene(...c[i], 0.08), ...toScene(...c[(i + 1) % 4], 0.08));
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
};

const WorldMeshes: React.FC<{ world: WorldData | null; vis: Visibility; colourBy: ColourBy }> = ({ world, vis, colourBy }) => {
  const meshes = useWorldMeshes(world, colourBy);
  if (!world) return null;
  return (
    <group name="greybox-world">
      {world.window && <WindowOutline half={world.window.halfSizeMetres} />}
      {vis.junctions &&
        (world.junctions ?? []).map((j) => (
          <mesh key={j.id} position={toScene(j.x, j.y, 1.6)}>
            <cylinderGeometry args={[1.4, 1.4, 3.2, 16]} />
            <meshBasicMaterial color="#ffe14d" />
          </mesh>
        ))}
      {vis.roads &&
        [...meshes.roads].map(([c, g]) => (
          <mesh key={`road-${c}`} geometry={g} name={`roads-${c}`}>
            <meshStandardMaterial color={CONFIDENCE_COLOUR[c].road} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
          </mesh>
        ))}
      {vis.buildings &&
        [...meshes.buildings].map(([c, g]) => (
          <group key={`bld-${c}`} name={`buildings-${c}`}>
            <mesh geometry={g}>
              <meshStandardMaterial color={CONFIDENCE_COLOUR[c].building} flatShading />
            </mesh>
            {meshes.edges.get(c) && (
              <lineSegments geometry={meshes.edges.get(c)!}>
                <lineBasicMaterial color="#10161d" />
              </lineSegments>
            )}
          </group>
        ))}
      {world.landmarks.map((l) => (
        <mesh key={l.id} position={toScene(l.x, l.y, 4)}>
          <cylinderGeometry args={[0.6, 0.6, 8, 12]} />
          <meshStandardMaterial color="#ffffff" />
        </mesh>
      ))}
    </group>
  );
};

const Reference: React.FC<{ vis: Visibility; onCursor: (c: { x: number; y: number } | null) => void }> = ({ vis, onCursor }) => {
  const last = useRef(0);
  const move = (e: ThreeEvent<PointerEvent>) => {
    const now = performance.now();
    if (now - last.current < 100) return;
    last.current = now;
    onCursor({ x: e.point.x, y: -e.point.z });
  };
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02} onPointerMove={move} onPointerOut={() => onCursor(null)}>
        <planeGeometry args={[6000, 6000]} />
        <meshBasicMaterial color="#10151b" />
      </mesh>
      {vis.grid && (
        <>
          <gridHelper args={[2000, 200, '#2c3540', '#1c232b']} />
          <gridHelper args={[2000, 20, '#62738a', '#62738a']} position={[0, 0.01, 0]} />
        </>
      )}
      {/* East (red) and north (blue) axes at the origin, 60 m long. */}
      <arrowHelper args={[new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.1, 0), 60, 0xff5555, 6, 3]} />
      <arrowHelper args={[new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0.1, 0), 60, 0x5599ff, 6, 3]} />
    </>
  );
};

type Controls = React.ElementRef<typeof OrbitControls>;

const CameraRig: React.FC<{ world: WorldData | null; mode: ViewMode; frameSignal: number }> = ({ world, mode, frameSignal }) => {
  const controls = useRef<Controls>(null);
  const { camera } = useThree();
  const keys = useRef(new Set<string>());
  const bounds = useMemo(() => (world ? worldBounds(world) : { minX: -100, maxX: 100, minY: -100, maxY: 100 }), [world]);
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = -(bounds.minY + bounds.maxY) / 2;
  const span = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 80);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    if (mode === 'top') {
      c.target.set(cx, 0, cz);
      camera.position.set(cx, span * 1.1, cz + 0.001);
    } else if (mode === 'street') {
      const road = world?.roads[0];
      let x = 0, y = 0, dx = 0, dy = 1;
      if (road) {
        x = road.points[0][0];
        y = road.points[0][1];
        dx = road.points[1][0] - x;
        dy = road.points[1][1] - y;
        const l = Math.hypot(dx, dy) || 1;
        dx /= l;
        dy /= l;
        x += dx * 10;
        y += dy * 10;
      }
      const [ex, , ez] = toScene(x, y, 1.7);
      camera.position.set(ex, 1.7, ez);
      c.target.set(ex + dx * 0.01, 1.7, ez - dy * 0.01);
    } else {
      c.target.set(cx, 0, cz);
      camera.position.set(cx + span * 0.55, span * 0.45, cz + span * 0.75);
    }
    c.update();
  }, [mode, frameSignal, world, cx, cz, span, camera]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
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
    const base = mode === 'street' ? 5 : mode === 'top' ? span * 0.35 : 40;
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
      maxDistance={5000}
      maxPolarAngle={mode === 'top' ? Math.PI : Math.PI * 0.499}
      mouseButtons={mode === 'top' ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN } : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
    />
  );
};

/** Frame rate and renderer counters, reported twice a second (not per frame). */
const StatsProbe: React.FC<{ onStats: (s: RenderStats) => void }> = ({ onStats }) => {
  const { gl } = useThree();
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
};

export const GreyboxScene: React.FC<{
  world: WorldData | null;
  mode: ViewMode;
  vis: Visibility;
  frameSignal: number;
  colourBy: ColourBy;
  labels: LabelSpec[];
  labelContainer: React.RefObject<HTMLDivElement | null>;
  onCursor: (c: { x: number; y: number } | null) => void;
  onStats: (s: RenderStats) => void;
}> = ({ world, mode, vis, frameSignal, colourBy, labels, labelContainer, onCursor, onStats }) => {
  const three = useThree();
  useEffect(() => {
    (window as unknown as { __greybox: unknown }).__greybox = three;
  }, [three]);
  return (
    <>
      <color attach="background" args={['#0b0f14']} />
      <hemisphereLight args={['#cfe0ff', '#202830', 0.9]} />
      <directionalLight position={[120, 220, 80]} intensity={1.1} />
      <Reference vis={vis} onCursor={onCursor} />
      <WorldMeshes world={world} vis={vis} colourBy={colourBy} />
      <CameraRig world={world} mode={mode} frameSignal={frameSignal} />
      <LabelProjector labels={labels} container={labelContainer} enabled={vis.labels} />
      <StatsProbe onStats={onStats} />
    </>
  );
};
