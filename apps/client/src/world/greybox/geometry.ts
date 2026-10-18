import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Confidence, WorldBuilding, WorldRoad } from './worldData';

/** Local metres (east, north) to three.js (x east, y up, z south). */
export const toScene = (east: number, north: number, up = 0): [number, number, number] => [east, up, -north];

const MITER_LIMIT = 3;

/** Left and right edges of a centerline of the given width, with mitred corners. */
export function offsetPolyline(points: [number, number][], width: number): { left: [number, number][]; right: [number, number][] } {
  const half = width / 2;
  const n = points.length;
  const dirs: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1][0] - points[i][0];
    const dy = points[i + 1][1] - points[i][1];
    const len = Math.hypot(dx, dy) || 1;
    dirs.push([dx / len, dy / len]);
  }
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = dirs[Math.max(0, i - 1)];
    const b = dirs[Math.min(dirs.length - 1, i)];
    // Left-hand normals of the incoming and outgoing segments.
    const n1: [number, number] = [-a[1], a[0]];
    const n2: [number, number] = [-b[1], b[0]];
    let mx = n1[0] + n2[0];
    let my = n1[1] + n2[1];
    const ml = Math.hypot(mx, my);
    if (ml < 1e-6) {
      mx = n1[0];
      my = n1[1];
    } else {
      mx /= ml;
      my /= ml;
    }
    const cos = Math.max(mx * n1[0] + my * n1[1], 1 / MITER_LIMIT);
    const k = half / cos;
    left.push([points[i][0] + mx * k, points[i][1] + my * k]);
    right.push([points[i][0] - mx * k, points[i][1] - my * k]);
  }
  return { left, right };
}

/** A flat ribbon along the centerline, lying at height `y`. */
export function roadGeometry(road: WorldRoad, y: number): THREE.BufferGeometry {
  const { left, right } = offsetPolyline(road.points, road.width);
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < road.points.length; i++) {
    positions.push(...toScene(left[i][0], left[i][1], y), ...toScene(right[i][0], right[i][1], y));
  }
  for (let i = 0; i < road.points.length - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    // Wound counter-clockwise seen from above (+y).
    indices.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** A prism over the footprint, standing on the ground. */
export function buildingGeometry(b: WorldBuilding): THREE.BufferGeometry {
  const shape = new THREE.Shape(b.footprint.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: b.height, bevelEnabled: false });
  // Shape (x, y) + extrusion z  ->  scene (x, z, -y): east stays x, north becomes -z, up becomes y.
  g.rotateX(-Math.PI / 2);
  return g;
}

export function mergeOrEmpty(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  // Merged geometries need the same attributes; drop uv/normals differences by stripping to position+normal.
  const cleaned = geos.map((g) => {
    const out = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
    return out;
  });
  const merged = mergeGeometries(cleaned, false);
  cleaned.forEach((g) => g.dispose());
  return merged;
}

export const CONFIDENCE_COLOUR: Record<Confidence, { road: string; building: string }> = {
  verified: { road: '#4f7fae', building: '#9cc0e4' },
  estimated: { road: '#a8863a', building: '#e0bd68' },
  fictional: { road: '#9c3a88', building: '#d27ac4' },
};
