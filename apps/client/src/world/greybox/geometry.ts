import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  MAX_BUILDING_HEIGHT,
  MAX_ROAD_WIDTH,
  cleanRing,
  cleanRoadPoints,
  type Confidence,
  type WorldBuilding,
  type WorldData,
  type WorldRoad,
} from './worldData';

/** Local metres (east, north) to three.js (x east, y up, z south). */
export const toScene = (east: number, north: number, up = 0): [number, number, number] => [east, up, -north];

/**
 * A corner is mitred (sharp point) while the point stays within MITRE_LIMIT half-widths of the vertex,
 * that is while the turn is under 120 degrees. Sharper turns get a flat bevel instead of a spike.
 */
const MITRE_LIMIT = 2;
const MITRE_COS2_MIN = 1 / (MITRE_LIMIT * MITRE_LIMIT); // cos^2(turn / 2) at the limit

/**
 * A flat ribbon along the centerline, lying at height `y`, or null when there is nothing to draw.
 *
 * Built as one quad per segment (each with its own normal, so a zero-length or reversed segment can never
 * make a wide spike) plus a join wedge on the outside of every corner. Consecutive duplicate points are
 * removed first. A closed road (flagged, or ending where it starts) gets a join at the seam too, so the loop
 * has no gap. The result is non-indexed with position and normal only, ready to merge.
 */
export function roadGeometry(road: WorldRoad, y: number): THREE.BufferGeometry | null {
  const clean = cleanRoadPoints(road.points, road.closed === true);
  if (!clean) return null;
  const half = Math.min(road.width, MAX_ROAD_WIDTH) / 2;
  if (!(half > 0)) return null;
  const { points: p, closed } = clean;
  const n = p.length;
  const segs = closed ? n : n - 1;

  const dx = new Float64Array(segs);
  const dy = new Float64Array(segs);
  for (let i = 0; i < segs; i++) {
    const a = p[i], b = p[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]); // above POINT_EPS after the clean-up
    dx[i] = (b[0] - a[0]) / len;
    dy[i] = (b[1] - a[1]) / len;
  }

  const pos: number[] = [];
  /** A triangle in (east, north) coordinates, wound so that it faces up. */
  const tri = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
    const area2 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area2) < 1e-12) return;
    if (area2 < 0) {
      [bx, cx] = [cx, bx];
      [by, cy] = [cy, by];
    }
    pos.push(ax, y, -ay, bx, y, -by, cx, y, -cy);
  };

  // Each segment is two half-quads that meet along the centerline, so its end edges run through the vertex.
  // The corner wedges below have a vertex exactly there; without this split the wedge edge would sit on the
  // middle of a longer quad edge (a T-junction) and the rasteriser can leave pixel-wide cracks along it.
  for (let i = 0; i < segs; i++) {
    const a = p[i], b = p[(i + 1) % n];
    const nx = -dy[i] * half, ny = dx[i] * half; // left normal, scaled to half the width
    const lax = a[0] + nx, lay = a[1] + ny, lbx = b[0] + nx, lby = b[1] + ny;
    const rax = a[0] - nx, ray = a[1] - ny, rbx = b[0] - nx, rby = b[1] - ny;
    tri(lax, lay, a[0], a[1], b[0], b[1]);
    tri(lax, lay, b[0], b[1], lbx, lby);
    tri(rax, ray, a[0], a[1], b[0], b[1]);
    tri(rax, ray, b[0], b[1], rbx, rby);
  }

  const join = (v: [number, number], s1: number, s2: number) => {
    const cross = dx[s1] * dy[s2] - dy[s1] * dx[s2];
    const dot = dx[s1] * dx[s2] + dy[s1] * dy[s2];
    if (Math.abs(cross) < 1e-3 && dot > 0) return; // effectively straight on
    // Turning left (cross > 0) opens the gap on the right-hand side, and vice versa.
    const side = cross > 0 ? -1 : 1;
    const ax = v[0] - side * dy[s1] * half, ay = v[1] + side * dx[s1] * half;
    const bx = v[0] - side * dy[s2] * half, by = v[1] + side * dx[s2] * half;
    tri(v[0], v[1], ax, ay, bx, by); // bevel
    const cos2 = (1 + dot) / 2;
    if (cos2 >= MITRE_COS2_MIN) {
      // Extend to the mitre point: along the bisector of the two normals, half / cos(turn / 2) from the vertex.
      const mx = -side * (dy[s1] + dy[s2]), my = side * (dx[s1] + dx[s2]);
      const ml = Math.hypot(mx, my);
      const k = half / Math.sqrt(cos2) / ml;
      tri(ax, ay, v[0] + mx * k, v[1] + my * k, bx, by);
    }
  };
  if (closed) for (let i = 0; i < n; i++) join(p[i], (i + n - 1) % n, i);
  else for (let i = 1; i < n - 1; i++) join(p[i], i - 1, i);

  if (pos.length === 0) return null;
  const normals = new Float32Array(pos.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return g;
}

/** A prism over the footprint, standing on the ground, or null when the footprint has no area. Non-indexed, position and normal only. */
export function buildingGeometry(b: WorldBuilding): THREE.BufferGeometry | null {
  const ring = cleanRing(b.footprint);
  if (!ring) return null;
  const shape = new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.min(b.height, MAX_BUILDING_HEIGHT), bevelEnabled: false });
  // Shape (x, y) + extrusion z  ->  scene (x, z, -y): east stays x, north becomes -z, up becomes y.
  g.rotateX(-Math.PI / 2);
  return stripToPositionNormal(g);
}

const EDGE_ANGLE_COS = Math.cos(THREE.MathUtils.degToRad(25));

/**
 * Outline segments for a building (pairs of x, y, z): the base ring, the roof ring and a vertical line at every
 * corner turning more than 25 degrees. Same result as EdgesGeometry, in a few multiplications instead of hashing every vertex.
 */
export function buildingEdges(b: WorldBuilding): Float32Array | null {
  const ring = cleanRing(b.footprint);
  if (!ring) return null;
  const h = Math.min(b.height, MAX_BUILDING_HEIGHT);
  const n = ring.length;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const prev = ring[(i + n - 1) % n], a = ring[i], c = ring[(i + 1) % n];
    out.push(a[0], 0, -a[1], c[0], 0, -c[1], a[0], h, -a[1], c[0], h, -c[1]);
    const d1x = a[0] - prev[0], d1y = a[1] - prev[1], d2x = c[0] - a[0], d2y = c[1] - a[1];
    const cos = (d1x * d2x + d1y * d2y) / (Math.hypot(d1x, d1y) * Math.hypot(d2x, d2y));
    if (cos < EDGE_ANGLE_COS) out.push(a[0], 0, -a[1], a[0], h, -a[1]);
  }
  return new Float32Array(out);
}

/** Keeps only position and normal, non-indexed, so geometries from different sources merge. */
function stripToPositionNormal(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
  out.clearGroups();
  return out;
}

/**
 * Concatenates prepared geometries (position and normal, non-indexed) into one. Does not dispose or modify
 * the inputs, so per-feature geometries can be cached and merged again under a different grouping.
 */
export function mergeOrEmpty(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  return mergeGeometries(geos, false);
}

/** Line segments (pairs of x, y, z) merged into one geometry. */
export function segmentsGeometry(parts: Float32Array[]): THREE.BufferGeometry | null {
  const total = parts.reduce((s, a) => s + a.length, 0);
  if (total === 0) return null;
  const all = new Float32Array(total);
  let at = 0;
  for (const a of parts) {
    all.set(a, at);
    at += a.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(all, 3));
  return g;
}

/** Many identical upright prisms (one per [east, north] point) as a single geometry: one draw call however many there are. */
export function markersGeometry(points: readonly [number, number][], radius: number, height: number, radialSegments: number): THREE.BufferGeometry | null {
  if (points.length === 0) return null;
  const proto = new THREE.CylinderGeometry(radius, radius, height, radialSegments, 1).toNonIndexed();
  proto.translate(0, height / 2, 0);
  const pp = proto.attributes.position.array as Float32Array;
  const pn = proto.attributes.normal.array as Float32Array;
  const per = pp.length;
  const position = new Float32Array(per * points.length);
  const normal = new Float32Array(per * points.length);
  points.forEach(([east, north], k) => {
    const o = k * per;
    for (let i = 0; i < per; i += 3) {
      position[o + i] = pp[i] + east;
      position[o + i + 1] = pp[i + 1];
      position[o + i + 2] = pp[i + 2] - north;
    }
    normal.set(pn, o);
  });
  proto.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  return g;
}

export interface StreetSpawn {
  /** Local metres (east, north) of the eye position and the unit direction to look along. */
  x: number;
  y: number;
  dx: number;
  dy: number;
  roadId: string | null;
  roadName: string | null;
}

/**
 * Where the street-level camera starts: the middle of the longest NAMED road (the longest road of any kind when
 * none has a name), facing along the segment there. With no roads at all, the given fallback centre, facing north.
 */
export function streetSpawn(world: WorldData | null, fallback: { x: number; y: number } = { x: 0, y: 0 }): StreetSpawn {
  interface Candidate {
    road: WorldRoad;
    pts: [number, number][];
    closed: boolean;
    length: number;
  }
  let best: Candidate | null = null;
  let bestNamed: Candidate | null = null;
  const lengthOf = (pts: [number, number][], closed: boolean) => {
    let l = 0;
    for (let i = 0; i < (closed ? pts.length : pts.length - 1); i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      l += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return l;
  };
  for (const road of world?.roads ?? []) {
    const c = cleanRoadPoints(road.points, road.closed === true);
    if (!c) continue;
    const entry = { road, pts: c.points, closed: c.closed, length: lengthOf(c.points, c.closed) };
    if (!best || entry.length > best.length) best = entry;
    if (road.name && (!bestNamed || entry.length > bestNamed.length)) bestNamed = entry;
  }
  const pick = bestNamed ?? best;
  if (!pick) return { x: fallback.x, y: fallback.y, dx: 0, dy: 1, roadId: null, roadName: null };
  const { pts, closed, length } = pick;
  let remaining = length / 2;
  const segs = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (remaining <= len || i === segs - 1) {
      const t = Math.min(1, remaining / len);
      return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / len, dy: (b[1] - a[1]) / len, roadId: pick.road.id, roadName: pick.road.name ?? null };
    }
    remaining -= len;
  }
  return { x: fallback.x, y: fallback.y, dx: 0, dy: 1, roadId: null, roadName: null };
}

export const CONFIDENCE_COLOUR: Record<Confidence, { road: string; building: string }> = {
  verified: { road: '#4f7fae', building: '#9cc0e4' },
  estimated: { road: '#a8863a', building: '#e0bd68' },
  fictional: { road: '#9c3a88', building: '#d27ac4' },
};
