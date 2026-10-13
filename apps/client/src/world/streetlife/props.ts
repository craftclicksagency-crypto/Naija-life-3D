import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GeometryBatcher, localMatrix, meterBox, streetMatrix } from './batcher';

/**
 * Solar streetlights and vehicles, emitted into the batcher (shared materials,
 * merged geometry). Vehicle paint uses per-vertex colour so every car shares one
 * material.
 */

/**
 * Solar streetlight (reference): tall tapered grey pole, angled solar panel on a
 * bracket at the top, curved arm reaching over the road with a slim lamp head.
 * `side` = +1 when the arm reaches toward +u (left-side lights), -1 for right-side.
 */
export function buildSolarLight(b: GeometryBatcher, s: number, u: number, y: number, side: 1 | -1, height = 8.2) {
  const m = streetMatrix(s, u, y);
  // Base plate and pole
  b.add('pole', new THREE.CylinderGeometry(0.2, 0.22, 0.25, 10), localMatrix(m, 0, 0.12, 0));
  b.add('pole', new THREE.CylinderGeometry(0.065, 0.11, height, 10), localMatrix(m, 0, height / 2, 0));
  // Curved arm: rises then bends out over the road
  const arm = new THREE.CubicBezierCurve3(
    new THREE.Vector3(0, height - 1.0, 0),
    new THREE.Vector3(side * 0.15, height - 0.2, 0),
    new THREE.Vector3(side * 0.9, height - 0.05, 0),
    new THREE.Vector3(side * 1.55, height - 0.25, 0)
  );
  b.add('pole', new THREE.TubeGeometry(arm, 12, 0.035, 6, false), m.clone());
  // Lamp head (slim luminaire angled slightly down)
  b.add('lampHead', meterBox(0.7, 0.09, 0.26), localMatrix(m, side * 1.75, height - 0.32, 0, 0, 0, side * -0.12));
  // Solar panel on a short bracket, tilted toward the sky (~30°)
  b.add('pole', meterBox(0.06, 0.5, 0.06), localMatrix(m, 0, height + 0.25, 0));
  b.add('solarPanel', meterBox(1.25, 0.05, 0.75), localMatrix(m, 0, height + 0.55, 0, 0.52, 0, 0));
  b.add('pole', meterBox(1.3, 0.04, 0.05), localMatrix(m, 0, height + 0.42, 0.25, 0.52, 0, 0));
}

export type VehicleKind = 'suv' | 'sedan';

/**
 * Low-poly car after the existing ParkedSedan proportions, with an SUV variant
 * (the reference's traffic is mostly SUVs). Local frame: nose toward local -Z.
 */
export function buildVehicle(b: GeometryBatcher, m: THREE.Matrix4, kind: VehicleKind, paint: THREE.ColorRepresentation) {
  const suv = kind === 'suv';
  const W = suv ? 1.95 : 1.85;
  const L = suv ? 4.7 : 4.6;
  const bodyH = suv ? 0.75 : 0.55;
  const clearance = suv ? 0.32 : 0.24;
  const cabinH = suv ? 0.72 : 0.5;
  const cabinL = suv ? 2.9 : 2.2;
  const cabinZ = suv ? 0.25 : 0.15;

  // Lower body (rounded shoulders and corners)
  b.add('carPaint', new RoundedBoxGeometry(W, bodyH, L, 3, 0.16), localMatrix(m, 0, clearance + bodyH / 2, 0), paint);
  // Cabin: tapered glasshouse with painted roof and pillars
  b.add('carGlass', new RoundedBoxGeometry(W - 0.18, cabinH, cabinL, 2, 0.12), localMatrix(m, 0, clearance + bodyH + cabinH / 2 - 0.02, cabinZ, 0, 0, 0, 1, 1, 1));
  b.add('carPaint', new RoundedBoxGeometry(W - 0.2, 0.08, cabinL - 0.15, 2, 0.035), localMatrix(m, 0, clearance + bodyH + cabinH, cabinZ), paint);
  // Slim corner pillars only, so front, side and rear glass stay visible.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.add('carPaint', meterBox(0.09, cabinH, 0.12), localMatrix(m, sx * (W / 2 - 0.13), clearance + bodyH + cabinH / 2, cabinZ + sz * (cabinL / 2 - 0.08)), paint);
    }
  }
  if (!suv) {
    // Sloped hood and boot
    b.add('carPaint', meterBox(W - 0.08, 0.12, 1.2), localMatrix(m, 0, clearance + bodyH + 0.03, -L / 2 + 0.75, -0.12, 0, 0), paint);
  }
  // Wheels
  const wheel = new THREE.CylinderGeometry(suv ? 0.37 : 0.32, suv ? 0.37 : 0.32, 0.26, 14);
  wheel.rotateZ(Math.PI / 2);
  for (const wx of [-1, 1]) {
    for (const wz of [-1, 1]) {
      b.add('carTyre', wheel, localMatrix(m, wx * (W / 2 - 0.12), suv ? 0.37 : 0.32, wz * (L / 2 - 0.85)));
    }
  }
  // Tail lights (rear = +Z) and number plate
  for (const lx of [-1, 1]) b.add('carLight', meterBox(0.38, 0.12, 0.04), localMatrix(m, lx * (W / 2 - 0.28), clearance + bodyH - 0.12, L / 2 + 0.01));
  b.add('plasterWhite', meterBox(0.5, 0.13, 0.03), localMatrix(m, 0, clearance + 0.25, L / 2 + 0.02));
}

/** Vehicle in the street frame: driving lane (heading ahead) or nose-in parking bay. */
export function placeVehicle(b: GeometryBatcher, s: number, u: number, y: number, kind: VehicleKind, paint: THREE.ColorRepresentation, yaw = 0) {
  buildVehicle(b, streetMatrix(s, u, y, yaw), kind, paint);
}
