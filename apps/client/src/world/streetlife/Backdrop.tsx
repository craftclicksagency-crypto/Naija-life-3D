import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { REFERENCE_CAMERA, streetPoint } from './layout';
import { followDaylight } from '../../engine/sky/nightLights';

/**
 * Distant backdrop measured from the reference: a hazy ridge ahead whose crest
 * peaks ~7.6° above the horizon about 8° right of the street axis, with a lattice
 * radio tower on the crest ~6° right, plus low ground stretching to the hills.
 * Bearings are relative to the street direction (-Z), positive to the right.
 */

const RADIUS = 1600;

function ridgeElevationDeg(bearingDeg: number): number {
  const bump = (centre: number, sigma: number, amp: number) => amp * Math.exp(-((bearingDeg - centre) ** 2) / (2 * sigma * sigma));
  return 1.6 + bump(8.5, 8, 6.0) + bump(-2, 6, 2.2) + bump(24, 10, 2.6) + bump(-40, 18, 2.0) + bump(55, 16, 1.8) + Math.sin(bearingDeg * 0.9) * 0.25;
}

function hillsGeometry(origin: THREE.Vector3): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  // Hazy olive-brown, as the far ridge reads through late-afternoon haze.
  const top = new THREE.Color('#a29c84');
  const ridgeDark = new THREE.Color('#8f8d76');
  const base = new THREE.Color('#c2b498');
  let i = 0;
  for (let deg = -100; deg <= 100; deg += 0.75) {
    const rad = THREE.MathUtils.degToRad(deg);
    const dir = new THREE.Vector3(Math.sin(rad), 0, -Math.cos(rad));
    const r = RADIUS * (1 + 0.08 * Math.sin(deg * 0.13));
    const elev = THREE.MathUtils.degToRad(ridgeElevationDeg(deg));
    const h = origin.y + Math.tan(elev) * r;
    const p = origin.clone().addScaledVector(dir, r);
    positions.push(p.x, h, p.z, p.x, -40, p.z);
    const c = top.clone().lerp(ridgeDark, 0.5 + 0.5 * Math.sin(deg * 0.7));
    colors.push(c.r, c.g, c.b, base.r, base.g, base.b);
    if (i > 0) {
      const k = (i - 1) * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    i++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  return g;
}

function towerGeometry(base: THREE.Vector3, height: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const legs = 4;
  for (let l = 0; l < legs; l++) {
    const a = (l / legs) * Math.PI * 2 + Math.PI / 4;
    const bottom = new THREE.Vector3(Math.cos(a) * 4, 0, Math.sin(a) * 4);
    const topP = new THREE.Vector3(Math.cos(a) * 0.6, height, Math.sin(a) * 0.6);
    const len = bottom.distanceTo(topP);
    const leg = new THREE.CylinderGeometry(0.35, 0.5, len, 4, 1, true);
    leg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), topP.clone().sub(bottom).normalize()));
    leg.translate((bottom.x + topP.x) / 2, height / 2, (bottom.z + topP.z) / 2);
    parts.push(leg);
  }
  for (let y = 6; y < height; y += 7) {
    const w = 8 * (1 - y / height) + 1.2;
    parts.push(new THREE.BoxGeometry(w, 0.5, 0.5).translate(0, y, 0));
    parts.push(new THREE.BoxGeometry(0.5, 0.5, w).translate(0, y, 0));
  }
  parts.push(new THREE.CylinderGeometry(0.25, 0.25, 8, 4).translate(0, height + 4, 0));
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()), false)!;
  g.translate(base.x, base.y, base.z);
  return g;
}

export const Backdrop: React.FC = () => {
  const { hills, tower, ground } = useMemo(() => {
    const origin = streetPoint(REFERENCE_CAMERA.s, REFERENCE_CAMERA.u, REFERENCE_CAMERA.eyeHeight);
    const hillsGeo = hillsGeometry(origin);
    const towerBearing = THREE.MathUtils.degToRad(5.8);
    const tr = RADIUS * (1 + 0.08 * Math.sin(5.8 * 0.13)) - 30;
    const towerBase = origin
      .clone()
      .add(new THREE.Vector3(Math.sin(towerBearing) * tr, 0, -Math.cos(towerBearing) * tr));
    towerBase.y = origin.y + Math.tan(THREE.MathUtils.degToRad(ridgeElevationDeg(5.8))) * tr - 4;
    const groundGeo = new THREE.CircleGeometry(1700, 48).rotateX(-Math.PI / 2).translate(origin.x, -0.03, origin.z - 600);
    return { hills: hillsGeo, tower: towerGeometry(towerBase, 48), ground: groundGeo };
  }, []);

  useLayoutEffect(() => () => [hills, tower, ground].forEach((g) => g.dispose()), [hills, tower, ground]);

  // the hills are drawn without lighting, so the hour has to reach them another way
  const ridge = useRef<THREE.MeshBasicMaterial>(null), mast = useRef<THREE.MeshBasicMaterial>(null);
  useLayoutEffect(() => { const undo = [ridge, mast].map((m) => followDaylight(m.current!)); return () => undo.forEach((u) => u()); }, []);

  return (
    <group>
      <mesh geometry={hills}>
        <meshBasicMaterial ref={ridge} vertexColors fog={false} />
      </mesh>
      <mesh geometry={tower}>
        <meshBasicMaterial ref={mast} color="#6f7068" fog={false} />
      </mesh>
      <mesh geometry={ground} receiveShadow>
        <meshStandardMaterial color="#9c8f74" roughness={1} />
      </mesh>
    </group>
  );
};
