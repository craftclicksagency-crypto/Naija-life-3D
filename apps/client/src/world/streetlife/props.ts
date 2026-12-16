import * as THREE from 'three';
import { GeometryBatcher, localMatrix, meterBox, streetMatrix } from './batcher';

/**
 * Solar streetlights, emitted into the batcher (shared materials, merged geometry).
 * Vehicles are supplied models rendered by world/vehicles/VehicleFleet.
 */

/**
 * Solar streetlight (reference): tall tapered grey pole, angled solar panel on a
 * bracket at the top, curved arm reaching over the road with a slim lamp head.
 * `side` = +1 when the arm reaches toward +u (left-side lights), -1 for right-side.
 * `yaw` turns the whole light about its pole (radians, relative to the street heading): the estate
 * roads' lights stand beside roads that do not run along the main street.
 */
export function buildSolarLight(b: GeometryBatcher, s: number, u: number, y: number, side: 1 | -1, height = 8.2, yaw = 0) {
  const m = streetMatrix(s, u, y, yaw);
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
