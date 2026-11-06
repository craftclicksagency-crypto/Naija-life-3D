/**
 * GEO-3C.1 street furniture models (dev viewer only): solar streetlight and utility pole, merged
 * vertex-coloured geometry. Plain three.js (no React), shared by the Ajesa component and the
 * district worker. Moved unchanged from GeoStreetFurniture.tsx.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FURNITURE } from './streetFurniture';

export type Col = [number, number, number];
/** Geometry with a single vertex colour (linear) for merged vertex-coloured models. */
export function coloured(g: THREE.BufferGeometry, c: Col) {
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set(c, i * 3);
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) { const n2 = out.attributes.position.count; const c2 = new Float32Array(n2 * 3); for (let i = 0; i < n2; i++) c2.set(c, i * 3); out.setAttribute('color', new THREE.BufferAttribute(c2, 3)); }
  else g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.deleteAttribute('uv');
  return out;
}
export const lin = (hex: string): Col => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: Col, rx = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return coloured(g, c);
};
export const cyl = (r0: number, r1: number, h: number, seg: number, x: number, y: number, z: number, c: Col) => {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, false);
  g.translate(x, y + h / 2, z);
  return coloured(g, c);
};

/**
 * Abuja-style all-in-two solar streetlight (TYPICAL): 8.2 m galvanised column on a concrete footing,
 * a 1.7 m arm rising slightly toward the road, a slim LED head tilted 5° toward the street, a
 * 1.2 × 0.6 m panel on a top bracket at 10°, battery box under the panel. Local +z = toward the road.
 */
export function solarLightGeometry() {
  const H = FURNITURE.light.height, A = FURNITURE.light.armLength;
  const galv = lin('#a3a9ad'), dark = lin('#30343a'), panel = lin('#18253d'), frame = lin('#c9cdd0'), led = lin('#f4f1e6'), footing = lin('#b3ada3');
  const rise = 0.22, armY = H - 0.55;
  const parts = [
    box(0.42, 0.22, 0.42, 0, 0.0, 0, footing),
    box(0.3, 0.025, 0.3, 0, 0.12, 0, dark),
    cyl(0.085, 0.055, H, 8, 0, 0.12, 0, galv),
    // arm: tube from the column toward the road, rising by `rise`
    (() => { const L = Math.hypot(A, rise); const g = new THREE.CylinderGeometry(0.032, 0.032, L, 6); g.rotateX(Math.PI / 2 - Math.atan2(rise, A)); g.translate(0, armY + rise / 2, A / 2); return coloured(g, galv); })(),
    // LED head (slim luminaire) at the arm end, tilted 5° toward the street; light face underneath
    box(0.28, 0.07, 0.72, 0, armY + rise + 0.01, A + 0.3, dark, 0.09),
    box(0.22, 0.01, 0.6, 0, armY + rise - 0.03, A + 0.31, led, 0.09),
    // panel bracket, panel (dark cells, light frame) and battery box under it
    box(0.05, 0.4, 0.05, 0, H + 0.32, 0, galv),
    box(1.2, 0.045, 0.62, 0, H + 0.55, -0.06, frame, -0.17),
    box(1.14, 0.05, 0.56, 0, H + 0.555, -0.06, panel, -0.17),
    box(0.42, 0.16, 0.36, 0, H + 0.36, -0.08, galv),
  ];
  return mergeGeometries(parts)!;
}
/** Concrete distribution pole (TYPICAL) with steel cross-arm across the street and three pin insulators. */
export function utilityPoleGeometry() {
  const H = FURNITURE.pole.height;
  const concrete = lin('#a8a297'), steel = lin('#3a3d40'), porcelain = lin('#e9e6dc');
  const parts = [
    (() => { const g = new THREE.CylinderGeometry(0.08, 0.14, H, 4); g.rotateY(Math.PI / 4); g.translate(0, H / 2, 0); return coloured(g, concrete); })(),
    box(0.09, 0.09, FURNITURE.pole.crossArm, 0, H - 0.4, 0, steel),
    ...FURNITURE.pole.wireSpread.map((o) => cyl(0.04, 0.03, 0.16, 6, 0, H - 0.355, o, porcelain)),
    // brace
    (() => { const g = new THREE.BoxGeometry(0.03, 0.9, 0.03); g.rotateX(0.7); g.translate(0, H - 0.8, 0.3); return coloured(g, steel); })(),
  ];
  return mergeGeometries(parts)!;
}
