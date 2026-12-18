import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { ESTATE_DY, ESTATE_FRAME, LINK_Y } from './abujaLink';
import { GeoRoads } from '../wuse2/GeoRoads';

/**
 * Wuse II around Abuja Estate, as seen from inside the estate world (Wuse II Stage B, Option C): the fictional estate
 * is its own world, a starting neighbourhood inside Wuse II. Beyond its walls this draws the real district:
 *  - the massing of the real OSM buildings around it (tools/geo/build-estate-surroundings.mjs: none inside the
 *    estate's grounds plus 30 m, none on the link): one merged mesh, one material, no shadows, no colliders;
 *  - the road surfaces where the link crosses Ahmadu Bello Way (the tiles' own layers), seen from the gate.
 * Only seen: the estate world's walls and the gate keep the player in, and past the gate the Wuse II world takes over.
 * Data © OpenStreetMap contributors (ODbL).
 */
interface SurroundingsFile {
  buildings: { id: number; h: number; y: number; fp: number[] }[];
  apron: Record<string, { pos: number[]; idx: number[]; height: number }>;
}
let cache: Promise<SurroundingsFile | null> | null = null;
const load = () => (cache ??= fetch('/geo/estate-surroundings.json').then((r) => (r.ok ? r.json() : null)).catch(() => null));

/** Abuja frame → estate world (as LinkRoad: x = R·(X − P), z = −F·(X − P), y = Y − DY). */
function estateMatrix() {
  const { origin: P, right: R, forward: F } = ESTATE_FRAME;
  const m = new THREE.Matrix4();
  m.set(R[0], 0, R[1], -(R[0] * P[0] + R[1] * P[1]), 0, 1, 0, -ESTATE_DY, -F[0], 0, -F[1], F[0] * P[0] + F[1] * P[1], 0, 0, 0, 1);
  return m;
}

const PALETTE = ['#d9d1c0', '#cfc6b3', '#e2dccd', '#c9bfa8', '#d6cbb8', '#bfb7a6', '#e0d4bd'].map((c) => new THREE.Color(c));
const ROOF = ['#8d8a83', '#9a8f80', '#7f7a72', '#a39a8c'].map((c) => new THREE.Color(c));
const hash = (n: number) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

/** Prisms from footprints (Abuja frame): walls from below the estate's ground to the roof, and a flat roof. */
function massing(list: SurroundingsFile['buildings']) {
  const pos: number[] = [], col: number[] = [];
  for (const b of list) {
    const ring: THREE.Vector2[] = [];
    for (let i = 0; i < b.fp.length; i += 2) ring.push(new THREE.Vector2(b.fp[i], b.fp[i + 1]));
    if (THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
    // from under the estate world's ground plane (flat at the link's level), so none floats where the real ground is higher
    const y0 = Math.min(b.y, LINK_Y) - 2, y1 = b.y + b.h;
    const wall = PALETTE[Math.floor(hash(b.id) * PALETTE.length)], roof = ROOF[Math.floor(hash(b.id + 7) * ROOF.length)];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length];
      const tri = (p: number[][]) => { for (const q of p) { pos.push(q[0], q[1], q[2]); col.push(wall.r, wall.g, wall.b); } };
      tri([[a.x, y0, a.y], [c.x, y0, c.y], [c.x, y1, c.y]]);
      tri([[a.x, y0, a.y], [c.x, y1, c.y], [a.x, y1, a.y]]);
    }
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(ring, [])) {
      for (const q of [ring[i], ring[k], ring[j]]) { pos.push(q.x, y1, q.y); col.push(roof.r, roof.g, roof.b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

const flatGround = () => LINK_Y; // the estate world's ground is flat at the link's level

export const EstateSurroundings: React.FC<{ active: boolean }> = ({ active }) => {
  const [data, setData] = useState<SurroundingsFile | null>(null);
  useEffect(() => {
    if (!active || data) return;
    let live = true;
    void load().then((d) => { if (live) setData(d); });
    return () => { live = false; };
  }, [active, data]);
  const matrix = useMemo(estateMatrix, []);
  const geo = useMemo(() => (data ? massing(data.buildings) : null), [data]);
  useEffect(() => () => geo?.dispose(), [geo]);
  if (!data || !geo) return null;
  return (
    <group name="estate-surroundings" matrixAutoUpdate={false} matrix={matrix}>
      <mesh geometry={geo} frustumCulled>
        <meshStandardMaterial vertexColors roughness={0.95} metalness={0} side={THREE.DoubleSide} />
      </mesh>
      <GeoRoads groundY={flatGround} show layers={data.apron as never} />
    </group>
  );
};
