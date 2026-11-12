/**
 * Wuse II district environment geometry (dev viewer only): per 100 m cell, full-detail props and
 * ground meshes; one district-wide far mesh per material. Plain three.js (no React, no DOM), run in
 * the district worker; returns typed arrays (position, normal, colour, aProp = roughness,
 * metalness, tag = layer + 8 × leaf + 16 × cell) that the viewer turns into meshes.
 *
 * Compact vertex format (27 bytes a vertex instead of 48; it is most of the district's memory): position
 * Float32 (unchanged); normal Int8, normalised; colour Float16 (linear, tints reach just above 1.0, so not
 * a normalised integer); aProp Uint16 with roughness and metalness × 1000 (the shader divides) and the tag
 * as it is (whole numbers up to 4095).
 * Moved from GeoDistrict.tsx; the shader that reads aProp is there.
 */
import * as THREE from 'three';
import type { XZ } from './buildingKit';
import { makeGroundY, type TerrainGrid } from './siteFns';
import { FURNITURE } from './streetFurniture';
import type { DistrictEnv } from './district';
import type { Compound } from './compounds';
import { VEHICLES, type Frontage, type Vehicle } from './commercial';
import type { HedgePlaced, PatchPlaced } from './vegetation';
import { Builder, buildFarTree, buildShrub, buildTree, clump, hash3, lin, limb, tint } from './treeMeshes';
import { SPECIES, type TreePlaced } from './vegetation';
import { solarLightGeometry, utilityPoleGeometry } from './furnitureMeshes';

export const LAYERS = { furniture: 0, vegetation: 1, compounds: 2, commercial: 3, vehicles: 4 } as const;
export type LayerName = keyof typeof LAYERS;
/** 60 m cells (≤ 100 over the benchmark); tag 127 = a near mesh (never collapsed by the far mask). */
export const CELL = 60, NEAR_CELL_TAG = 127, MAX_CELLS = 128;
type Col = [number, number, number];
type V3 = [number, number, number];
export interface MeshArrays { pos: Float32Array; nor: Int8Array; col: Uint16Array; prop: Uint16Array }
/** aProp roughness and metalness are stored × PROP_SCALE (integers); the shader multiplies back. */
export const PROP_SCALE = 1000;
export interface DistrictMeshes { nx: number; cells: { cell: number; box: [V3, V3]; props: MeshArrays; ground: MeshArrays }[]; far: MeshArrays; farGround: MeshArrays; ms: number }

/** Builder with per-vertex roughness, metalness and tag (layer + 8 × leaf + 16 × cell). */
export class PropBuilder extends Builder {
  prop: number[] = [];
  rough = 0.8; metal = 0; layer = 0; cell = NEAR_CELL_TAG; autoLeaf = false;
  /** 1 for ground details (paving, grates, aprons, grass): drawn with a small depth bias, no shadow. */
  ground = 0;
  add(g: THREE.BufferGeometry, colourOf: (p: THREE.Vector3, n: THREE.Vector3) => Col) {
    const n0 = this.col.length / 3;
    super.add(g, colourOf);
    for (let i = n0; i < this.col.length / 3; i++) {
      const r = this.col[i * 3], gg = this.col[i * 3 + 1], b = this.col[i * 3 + 2];
      const leaf = this.autoLeaf && gg > r * 1.12 && gg > b ? 1 : 0;
      this.prop.push(leaf ? 0.92 : this.rough, leaf ? 0 : this.metal, this.layer + 8 * leaf + 16 * this.ground + 32 * this.cell);
    }
  }
  /** Geometry that already carries a 'color' attribute (GEO-3C.1 models). */
  addColoured(g: THREE.BufferGeometry, m: THREE.Matrix4) {
    const c = g.clone().applyMatrix4(m);
    const C = c.attributes.color;
    let i = 0;
    this.add(c, () => { const k = i++; return [C.getX(k), C.getY(k), C.getZ(k)]; });
  }
  geometry() {
    const g = super.geometry();
    g.setAttribute('aProp', new THREE.Float32BufferAttribute(this.prop, 3));
    return g;
  }
}


// ---- small geometry helpers (local frame; then placed with a matrix)
const at = (x: number, y: number, z: number, yaw = 0) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
function boxAdd(B: PropBuilder, w: number, h: number, d: number, m: THREE.Matrix4, c: Col, shade = 0.12) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  g.applyMatrix4(m);
  B.add(g, (_p, n) => { const k = 1 - shade + shade * (0.5 + 0.5 * n.y); return [c[0] * k, c[1] * k, c[2] * k]; });
}
function cylAdd(B: PropBuilder, r0: number, r1: number, h: number, seg: number, m: THREE.Matrix4, c: Col) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg);
  g.translate(0, h / 2, 0);
  g.applyMatrix4(m);
  B.add(g, () => c);
}
/** Wall-like box from a to b (base y0, height h, thickness t), along the segment. */
function segBox(B: PropBuilder, a: XZ, b: XZ, y0: number, h: number, t: number, c: Col, shade = 0.15) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 0.05) return;
  const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
  boxAdd(B, t, h, L, at((a[0] + b[0]) / 2, y0, (a[1] + b[1]) / 2, yaw), c, shade);
}
/**
 * Terrain-following quad (corners a, b, c, d in order), subdivided every ~2 m so it never dips
 * under or floats over the terrain; y = ground + yOff(u, v) (u along a→b, v along a→d).
 */
function gridAdd(B: PropBuilder, q: XZ[], gy: (x: number, z: number) => number, yOff: (u: number, v: number) => number, colour: (x: number, z: number) => Col) {
  const [a, b, c, d] = q;
  const nu = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)), nv = Math.max(1, Math.ceil(Math.hypot(d[0] - a[0], d[1] - a[1]) / 2));
  const P = (u: number, v: number): V3 => {
    const x = (1 - u) * (1 - v) * a[0] + u * (1 - v) * b[0] + u * v * c[0] + (1 - u) * v * d[0];
    const z = (1 - u) * (1 - v) * a[1] + u * (1 - v) * b[1] + u * v * c[1] + (1 - u) * v * d[1];
    return [x, gy(x, z) + yOff(u, v), z];
  };
  const pos: number[] = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const p00 = P(i / nu, j / nv), p10 = P((i + 1) / nu, j / nv), p11 = P((i + 1) / nu, (j + 1) / nv), p01 = P(i / nu, (j + 1) / nv);
    pos.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) { for (let k = 0; k < pos.length; k += 9) for (let m = 0; m < 3; m++) { const t = pos[k + 3 + m]; pos[k + 3 + m] = pos[k + 6 + m]; pos[k + 6 + m] = t; } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); }
  B.add(g, (p) => colour(p.x, p.z));
}

/**
 * District far/mid tree (~250 triangles): trunk, two or three lobes in the species' shape (neem:
 * offset rounded lobes; flamboyant: wide flat lobes; almond: two tiers), so switching from the
 * full tree at 75 m does not pop. Palms and frangipani use the GEO-3C.2 far version.
 */
function buildMidTree(B: PropBuilder, t: TreePlaced) {
  if (t.species === 'palm' || t.species === 'frangipani') { buildFarTree(B, t); return; }
  const sp = SPECIES[t.species], H = t.height, C = t.crown;
  const leaf = tint(sp.leaf[Math.floor(t.tint * sp.leaf.length) % sp.leaf.length], 0.5), bark = lin(sp.trunk);
  const xf = new THREE.Matrix4().makeRotationY(t.yaw).setPosition(t.x, t.y, t.z);
  const rb = (0.035 * H + 0.06) * t.trunkScale;
  if (t.species === 'almond') {
    limb(B, xf, [0, -0.1, 0], [0, 0.9 * H, 0], rb * 1.1, rb * 0.4, 5, bark);
    clump(B, xf, [0, 0.5 * H, 0], [C * 0.95, 0.09 * H, C * 0.95], 1, t.seed, leaf, [0.4 * H, H], 0.25);
    clump(B, xf, [0, 0.78 * H, 0], [C * 0.6, 0.08 * H, C * 0.6], 1, t.seed + 1, leaf, [0.4 * H, H], 0.25);
    return;
  }
  const umbrella = t.species === 'flamboyant';
  const lo = umbrella ? 0.72 * H : 0.42 * H;
  limb(B, xf, [0, -0.1, 0], [0, lo + 0.4, 0], rb * 1.15, rb * 0.7, 5, bark);
  const lobes: [number, number, number, number][] = umbrella
    ? [[0.35, 0.85, 0.62, 0.12], [-0.4, 0.84, 0.55, 0.11], [0.0, 0.92, 0.5, 0.1]]
    : [[0.3, 0.66, 0.62, 0.26], [-0.32, 0.7, 0.58, 0.25], [0.02, 0.84, 0.5, 0.2]];
  lobes.forEach(([o, y, r, ry], k) => {
    const a = k * 2.1 + (t.seed % 7);
    clump(B, xf, [Math.cos(a) * o * C, y * H, Math.sin(a) * o * C], [C * r, H * ry, C * r], 1, t.seed + k, leaf, [lo, H], 0.22);
  });
}

// ---- vehicles (TYPICAL proportions, generic, no badges): body, cabin with dark glazing, wheels, lights
function vehicleNear(B: PropBuilder, v: Vehicle) {
  const S = VEHICLES[v.type], m = at(v.x, v.y, v.z, v.yaw), paint = lin(v.colour), glass = lin('#1b2128'), tyre = lin('#161616'), trim = lin('#2a2c2e');
  const L = S.l, W = S.w, H = S.h, sill = 0.3, bodyH = v.type === 'van' ? H - 0.35 : 0.55 * H - sill + 0.12;
  B.rough = 0.35; B.metal = 0.45;
  // lower body with tapered nose and tail (bevelled box)
  const g = new THREE.BoxGeometry(W, bodyH, L, 1, 1, 6);
  const P = g.attributes.position;
  // hood and boot lower than the waist line (sedan most, SUV least; vans stay boxy)
  const hood = v.type === 'sedan' ? 0.2 : v.type === 'compact' ? 0.16 : v.type === 'suv' ? 0.1 : 0, boot = v.type === 'sedan' ? 0.14 : 0;
  for (let i = 0; i < P.count; i++) {
    const z = P.getZ(i), y = P.getY(i);
    if (y > 0) { if (z > L * 0.2) P.setY(i, y - hood * Math.min(1, (z - L * 0.2) / (L * 0.15))); else if (z < -L * 0.3) P.setY(i, y - boot * Math.min(1, (-L * 0.3 - z) / (L * 0.1))); }
    if (Math.abs(z) > L / 2 - 0.01 && y > 0) P.setZ(i, z * 0.97);
    if (Math.abs(z) > L / 2 - 0.01) P.setX(i, P.getX(i) * 0.94);
  }
  g.computeVertexNormals(); g.translate(0, sill + bodyH / 2, 0); g.applyMatrix4(m);
  B.add(g, (_p, n) => { const k = 0.82 + 0.18 * Math.max(0, n.y); return [paint[0] * k, paint[1] * k, paint[2] * k]; });
  if (v.type !== 'van') {
    // cabin: narrower trapezoid, glazing all round, paint pillars implied by a roof panel
    const cabL = v.type === 'suv' ? 0.62 * L : v.type === 'compact' ? 0.55 * L : 0.5 * L, cabH = H - sill - bodyH, off = v.type === 'sedan' ? -0.05 * L : -0.08 * L;
    const c = new THREE.BoxGeometry(W * 0.86, cabH, cabL);
    const Q = c.attributes.position;
    for (let i = 0; i < Q.count; i++) if (Q.getY(i) > 0) { Q.setZ(i, Q.getZ(i) * (v.type === 'suv' ? 0.9 : 0.72)); Q.setX(i, Q.getX(i) * 0.92); }
    c.computeVertexNormals(); c.translate(0, sill + bodyH + cabH / 2, off); c.applyMatrix4(m);
    B.rough = 0.08; B.metal = 0.2;
    B.add(c, () => glass);
    B.rough = 0.35; B.metal = 0.45;
    boxAdd(B, W * 0.78, 0.04, cabL * (v.type === 'suv' ? 0.88 : 0.66), at(0, sill + bodyH + cabH - 0.02, off).premultiply(m), paint, 0.05);
  } else {
    // van: windscreen and side glazing bands, high roof
    B.rough = 0.08; B.metal = 0.2;
    boxAdd(B, W * 1.002, 0.5, 1.2, at(0, sill + bodyH - 0.75, L / 2 - 0.75).premultiply(m), glass, 0);
    B.rough = 0.35; B.metal = 0.45;
  }
  // wheels, bumpers, lights
  B.rough = 0.9; B.metal = 0;
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const w = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 10);
    w.rotateZ(Math.PI / 2); w.translate(sx * (W / 2 - 0.1), 0.33, sz * (L / 2 - 0.85)); w.applyMatrix4(m);
    B.add(w, (_p, n) => (Math.abs(n.x) > 0.7 ? lin('#6d6f72') : tyre));
  }
  boxAdd(B, W * 0.96, 0.2, 0.12, at(0, sill - 0.02, L / 2 - 0.02).premultiply(m), trim, 0.1);
  boxAdd(B, W * 0.96, 0.2, 0.12, at(0, sill - 0.02, -L / 2 + 0.02).premultiply(m), trim, 0.1);
  B.rough = 0.2; B.metal = 0;
  for (const sx of [1, -1]) {
    boxAdd(B, 0.32, 0.1, 0.04, at(sx * (W / 2 - 0.25), sill + bodyH - 0.2, L / 2 * 0.96).premultiply(m), lin('#e8e6dc'), 0);
    boxAdd(B, 0.3, 0.1, 0.04, at(sx * (W / 2 - 0.25), sill + bodyH - 0.2, -L / 2 * 0.96).premultiply(m), lin('#8c1c1c'), 0);
  }
}
function vehicleFar(B: PropBuilder, v: Vehicle) {
  const S = VEHICLES[v.type], m = at(v.x, v.y, v.z, v.yaw), paint = lin(v.colour);
  B.rough = 0.4; B.metal = 0.4;
  boxAdd(B, S.w, S.h * 0.55, S.l, at(0, 0.12, 0).premultiply(m), paint, 0.2);
  if (v.type !== 'van') boxAdd(B, S.w * 0.85, S.h * 0.38, S.l * 0.5, at(0, 0.12 + S.h * 0.55, -0.05 * S.l).premultiply(m), lin('#2a3038'), 0.1);
  else boxAdd(B, S.w, S.h * 0.4, S.l, at(0, 0.12 + S.h * 0.55, 0).premultiply(m), paint, 0.2);
}

// ---- compounds (ARTISTIC): plastered walls with coping, styles, pillars, gates, security wire
function compoundNear(B: PropBuilder, c: Compound, gy: (x: number, z: number) => number) {
  const wall = lin(c.colour), cap = wall.map((x) => Math.min(1, x * 1.12)) as Col, base = wall.map((x) => x * 0.62) as Col, dark = lin('#2b2d30');
  B.rough = 0.92; B.metal = 0;
  for (const [a, b] of c.walls) {
    const y0 = Math.min(gy(a[0], a[1]), gy(b[0], b[1])) - 0.15, yTop = Math.max(gy(a[0], a[1]), gy(b[0], b[1])) + c.height;
    if (c.style === 'railing') {
      segBox(B, a, b, y0, yTop - y0 - 1.2, 0.22, wall);
      segBox(B, a, b, yTop - 1.2, 0.05, 0.26, cap);
      // steel railing: two rails and bars every 0.4 m (thin, dark)
      B.rough = 0.5; B.metal = 0.6;
      segBox(B, a, b, yTop - 0.06, 0.05, 0.05, dark);
      segBox(B, a, b, yTop - 0.7, 0.04, 0.04, dark);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let u = 0.2; u < L; u += 0.4) { const x = a[0] + (b[0] - a[0]) * u / L, z = a[1] + (b[1] - a[1]) * u / L; boxAdd(B, 0.025, 1.15, 0.025, at(x, yTop - 1.15, z), dark, 0); }
      B.rough = 0.92; B.metal = 0;
    } else {
      segBox(B, a, b, y0, yTop - y0, 0.2, wall);
      segBox(B, a, b, yTop, 0.06, 0.28, cap, 0.05);
      if (c.style === 'stone-base') segBox(B, a, b, y0, 0.75 + (gy(a[0], a[1]) - y0), 0.24, base, 0.1);
      if (c.security) { B.rough = 0.5; B.metal = 0.6; segBox(B, a, b, yTop + 0.06, 0.16, 0.03, dark, 0); B.rough = 0.92; B.metal = 0; }
    }
  }
  for (const p of c.pillars) { const y = gy(p[0], p[1]); boxAdd(B, 0.45, c.height + 0.3 + 0.15, 0.45, at(p[0], y - 0.15, p[1]), wall); boxAdd(B, 0.56, 0.08, 0.56, at(p[0], y + c.height + 0.3, p[1]), cap, 0.05); }
  if (c.gate) {
    const g = c.gate, yaw = Math.atan2(g.along[0], g.along[1]), y = gy(g.centre[0], g.centre[1]), col = lin(g.colour);
    B.rough = 0.45; B.metal = 0.7;
    const gh = Math.min(2.4, c.height + 0.1);
    const leaf = (cx: number, w: number) => {
      // steel sheet panel with a frame and horizontal stiffeners (both faces)
      const m = at(g.centre[0] + g.along[0] * cx, y + 0.06, g.centre[1] + g.along[1] * cx, yaw);
      boxAdd(B, 0.05, gh, w, m, col, 0.1);
      for (const hy of [0.35, gh * 0.55, gh - 0.12]) boxAdd(B, 0.09, 0.07, w, at(0, hy, 0).premultiply(m), col.map((x) => x * 0.8) as Col, 0);
      boxAdd(B, 0.09, gh, 0.07, at(0, 0, w / 2 - 0.035).premultiply(m), col.map((x) => x * 0.8) as Col, 0);
      boxAdd(B, 0.09, gh, 0.07, at(0, 0, -w / 2 + 0.035).premultiply(m), col.map((x) => x * 0.8) as Col, 0);
    };
    if (g.kind === 'sliding') { leaf(0, g.width); boxAdd(B, 0.08, 0.04, g.width * 2, at(g.centre[0], y, g.centre[1], yaw), dark, 0); }
    else { leaf(-g.width / 4 - 0.01, g.width / 2 - 0.02); leaf(g.width / 4 + 0.01, g.width / 2 - 0.02); }
    const pc: XZ = g.ped;
    const pm = at(pc[0], y + 0.06, pc[1], yaw);
    boxAdd(B, 0.05, gh, g.pedWidth - 0.04, pm, col, 0.1);
    boxAdd(B, 0.09, 0.07, g.pedWidth - 0.04, at(0, gh * 0.55, 0).premultiply(pm), col.map((x) => x * 0.8) as Col, 0);
    // small lamp on the gate pillars' side (modest security lighting)
    B.rough = 0.3; B.metal = 0;
    boxAdd(B, 0.16, 0.2, 0.16, at(c.pillars[0][0], y + c.height + 0.38, c.pillars[0][1]), lin('#efeadc'), 0);
  }
}
function compoundFar(B: PropBuilder, c: Compound, gy: (x: number, z: number) => number) {
  const wall = lin(c.colour);
  B.rough = 0.92; B.metal = 0;
  for (const [a, b] of c.walls) { const y0 = Math.min(gy(a[0], a[1]), gy(b[0], b[1])) - 0.15; segBox(B, a, b, y0, Math.max(gy(a[0], a[1]), gy(b[0], b[1])) + c.height - y0, 0.22, wall); }
  if (c.gate) { const g = c.gate, y = gy(g.centre[0], g.centre[1]); B.metal = 0.6; boxAdd(B, 0.06, Math.min(2.4, c.height + 0.1), g.width, at(g.centre[0], y, g.centre[1], Math.atan2(g.along[0], g.along[1])), lin(g.colour), 0.1); }
}

// ---- commercial frontages (ARTISTIC)
function frontageNear(B: PropBuilder, G: PropBuilder, f: Frontage, gy: (x: number, z: number) => number) {
  const conc = lin('#b8b2a6');
  // paving (ground layer), bay lines
  G.rough = 0.9; G.metal = 0;
  gridAdd(G, f.paved, gy, () => 0.05, (x, z) => { const k = 0.93 + 0.1 * hash3(Math.floor(x * 1.6), 0, Math.floor(z * 1.6), f.osmId); const c = lin('#8f887d'); return [c[0] * k, c[1] * k, c[2] * k]; });
  for (const b of f.bays) for (const [p, q] of [[b.a, b.d], [b.b, b.c]] as [XZ, XZ][]) {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]), d: XZ = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n: XZ = [-d[1] * 0.06, d[0] * 0.06];
    gridAdd(G, [[p[0] + n[0], p[1] + n[1]], [q[0] + n[0], q[1] + n[1]], [q[0] - n[0], q[1] - n[1]], [p[0] - n[0], p[1] - n[1]]], gy, () => 0.062, () => lin('#ecebe4'));
  }
  B.rough = 0.85; B.metal = 0;
  for (const p of f.planters) {
    const y = gy(p.x, p.z) + 0.05;
    boxAdd(B, 1.1, 0.5, 0.5, at(p.x, y, p.z, p.yaw), conc);
    buildShrub(B, { x: p.x, z: p.z, y: y + 0.45, radius: 0.42, height: 0.6, kind: 'shrub', seed: Math.round(p.x * 100), tint: 0.5 });
  }
  for (const p of f.bins) { const y = gy(p.x, p.z) + 0.05; cylAdd(B, 0.24, 0.26, 0.85, 10, at(p.x, y, p.z), lin('#2f5c3e')); cylAdd(B, 0.27, 0.27, 0.06, 10, at(p.x, y + 0.85, p.z), lin('#244a31')); }
  for (const p of f.benches) {
    const y = gy(p.x, p.z) + 0.05, m = at(p.x, y, p.z, p.yaw);
    boxAdd(B, 1.6, 0.06, 0.42, at(0, 0.42, 0).premultiply(m), lin('#7a5b3c'), 0.1);
    boxAdd(B, 1.6, 0.35, 0.05, at(0, 0.5, -0.2).premultiply(m), lin('#7a5b3c'), 0.1);
    for (const sx of [-0.65, 0.65]) boxAdd(B, 0.06, 0.42, 0.4, at(sx, 0, 0).premultiply(m), lin('#3b3d40'), 0);
  }
  if (f.canopy) {
    const c = f.canopy;
    B.rough = 0.6; B.metal = 0.3;
    boxAdd(B, c.w, 0.12, c.d, at(c.centre[0], c.y, c.centre[1], c.yaw), lin('#d9d6cf'), 0.25);
    boxAdd(B, c.w * 0.9, 0.01, c.d * 0.6, at(c.centre[0], c.y - 0.005, c.centre[1], c.yaw), lin('#f4efe0'), 0);
  }
  B.rough = 0.4; B.metal = 0.2;
  for (const l of f.lamps) boxAdd(B, 0.22, 0.12, 0.12, at(l.x, l.y, l.z, l.yaw), lin('#e9e4d4'), 0.1);
}
function frontageFar(G: PropBuilder, f: Frontage, gy: (x: number, z: number) => number) {
  gridAdd(G, f.paved, gy, () => 0.05, () => lin('#8f887d'));
}

// ---- vegetation extras (hedges, patches) and furniture ground details
function hedgeAdd(B: PropBuilder, h: HedgePlaced) {
  const dx = h.b[0] - h.a[0], dz = h.b[2] - h.a[2], L = Math.hypot(dx, dz);
  const g = new THREE.BoxGeometry(L, h.height, h.width, Math.max(2, Math.round(L / 0.6)), 2, 2);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); if (y > -h.height / 2 + 0.01) { const k = (hash3(x, y, z, h.seed) - 0.5) * 0.1; P.setXYZ(i, x, y + k, z * (1 + k)); } }
  g.computeVertexNormals(); g.translate(0, h.height / 2, 0);
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.atan2(dz, dx)).setPosition((h.a[0] + h.b[0]) / 2, Math.min(h.a[1], h.b[1]), (h.a[2] + h.b[2]) / 2));
  const leaf = tint('#465f32', (h.seed % 100) / 100);
  B.add(g, (p, nn) => { const k = (0.58 + 0.3 * Math.max(0, nn.y)) * (0.9 + 0.2 * hash3(p.x * 3, p.y * 3, p.z * 3, h.seed)); return [leaf[0] * k, leaf[1] * k, leaf[2] * k]; });
}
function patchAdd(G: PropBuilder, pa: PatchPlaced, gy: (x: number, z: number) => number) {
  const c = tint('#6d7547', (pa.seed % 100) / 100);
  gridAdd(G, pa.points.map((q) => [q[0], q[2]] as XZ), gy, () => 0.04, (x, z) => { const k = 0.85 + 0.25 * hash3(x, 0, z, pa.seed); return [c[0] * k, c[1] * k, c[2] * k]; });
}
function grateAdd(G: PropBuilder, it: { x: number; y: number; z: number; yaw: number }) {
  const m = at(it.x, it.y, it.z, it.yaw), T = 0.05;
  boxAdd(G, FURNITURE.grate.width, 0.02, FURNITURE.grate.length, at(0, T - 0.018, 0).premultiply(m), lin('#3a3936'), 0);
  boxAdd(G, FURNITURE.grate.width - 0.06, 0.004, FURNITURE.grate.length - 0.06, at(0, T + 0.0, 0).premultiply(m), lin('#141414'), 0);
  for (let k = -3; k <= 3; k++) boxAdd(G, FURNITURE.grate.width - 0.06, 0.006, 0.035, at(0, T + 0.0, k * 0.115).premultiply(m), lin('#4a4844'), 0);
}
function slabAdd(G: PropBuilder, it: { x: number; y: number; z: number; yaw: number; across: [number, number] }) {
  const w = it.across[1] - it.across[0] + 0.02, piece = (FURNITURE.slab.length - 0.02) / 3, m = at(it.x, it.y, it.z, it.yaw);
  for (let k = -1; k <= 1; k++) boxAdd(G, w, 0.13, piece, at(0, 0.02 - 0.0005, k * (piece + 0.01)).premultiply(m), lin('#bdb6a8'), 0.05);
}
function wireAdd(B: PropBuilder, w: [number, number, number][]) {
  for (let i = 1; i < w.length; i++) {
    const a = w[i - 1], b = w[i], r = 0.012;
    const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, px = -dz / L * r, pz = dx / L * r;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      a[0] + px, a[1], a[2] + pz, b[0] + px, b[1], b[2] + pz, b[0] - px, b[1], b[2] - pz, a[0] + px, a[1], a[2] + pz, b[0] - px, b[1], b[2] - pz, a[0] - px, a[1], a[2] - pz,
      a[0], a[1] + r, a[2], b[0], b[1] + r, b[2], b[0], b[1] - r, b[2], a[0], a[1] + r, a[2], b[0], b[1] - r, b[2], a[0], a[1] - r, a[2],
    ], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(36).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    B.add(g, () => [0.03, 0.03, 0.03]);
  }
}


const arrays = (B: PropBuilder): MeshArrays => {
  const nor = new Int8Array(B.nor.length);
  for (let i = 0; i < nor.length; i++) nor[i] = Math.round(Math.max(-1, Math.min(1, B.nor[i])) * 127);
  const col = new Uint16Array(B.col.length);
  for (let i = 0; i < col.length; i++) col[i] = THREE.DataUtils.toHalfFloat(B.col[i]);
  const prop = new Uint16Array(B.prop.length);
  for (let i = 0; i < prop.length; i += 3) {
    prop[i] = Math.round(B.prop[i] * PROP_SCALE);
    prop[i + 1] = Math.round(B.prop[i + 1] * PROP_SCALE);
    prop[i + 2] = Math.round(B.prop[i + 2]);
  }
  return { pos: new Float32Array(B.pos), nor, col, prop };
};
const boxOf = (a: Float32Array, box: [V3, V3]) => { for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) { box[0][k] = Math.min(box[0][k], a[i + k]); box[1][k] = Math.max(box[1][k], a[i + k]); } };

/** Build every district mesh (cells near, far) from the plan. */
export function buildDistrictMeshes(env: DistrictEnv, terrain: TerrainGrid, opts: { vehicles?: boolean } = {}): DistrictMeshes {
  const t0 = performance.now();
  const gy = makeGroundY(terrain);
  const min: XZ = [terrain.origin[0], terrain.origin[1]], nx = Math.ceil((terrain.step * (terrain.size - 1)) / CELL);
  const cellOf = (x: number, z: number) => Math.max(0, Math.min(nx - 1, Math.floor((x - min[0]) / CELL))) + nx * Math.max(0, Math.min(nx - 1, Math.floor((z - min[1]) / CELL)));
  const near = new Map<number, { P: PropBuilder; G: PropBuilder }>();
  const nearOf = (x: number, z: number) => { const c = cellOf(x, z); let e = near.get(c); if (!e) { e = { P: new PropBuilder(), G: new PropBuilder() }; near.set(c, e); } return e; };
  const FP = new PropBuilder(), FG = new PropBuilder();
  const setL = (layer: number, x: number, z: number, ...bs: PropBuilder[]) => { const c = cellOf(x, z); for (const b of bs) { b.layer = layer; b.cell = b === FP || b === FG ? c : NEAR_CELL_TAG; b.autoLeaf = layer === LAYERS.vegetation || layer === LAYERS.commercial; } };
  const lightG = solarLightGeometry(), poleG = utilityPoleGeometry();
  const signs: { x: number; y: number; z: number; yaw: number; names: [string, string]; crossYaw: number | null }[] = [];
  for (const st of env.streets) {
    const f = st.furniture;
    for (const l of f.lights) {
      const { P } = nearOf(l.x, l.z); setL(LAYERS.furniture, l.x, l.z, P, FP);
      P.rough = 0.55; P.metal = 0.35; P.addColoured(lightG, at(l.x, l.y, l.z, l.yaw));
      FP.rough = 0.55; FP.metal = 0.35; cylAdd(FP, 0.09, 0.06, FURNITURE.light.height, 4, at(l.x, l.y, l.z), lin('#a3a9ad')); boxAdd(FP, 1.2, 0.05, 0.6, at(l.x, l.y + FURNITURE.light.height + 0.5, l.z, l.yaw), lin('#18253d'), 0);
    }
    for (const l of f.poles) {
      const { P } = nearOf(l.x, l.z); setL(LAYERS.furniture, l.x, l.z, P, FP);
      P.rough = 0.8; P.metal = 0.1; P.addColoured(poleG, at(l.x, l.y, l.z, l.yaw));
      FP.rough = 0.8; FP.metal = 0.1; cylAdd(FP, 0.14, 0.08, FURNITURE.pole.height, 4, at(l.x, l.y, l.z), lin('#a8a297'));
    }
    for (const w of f.wires) { const m = w.points[Math.floor(w.points.length / 2)]; const { P } = nearOf(m[0], m[2]); setL(LAYERS.furniture, m[0], m[2], P); P.rough = 1; P.metal = 0; wireAdd(P, w.points); }
    for (const g of f.grates) { const { G } = nearOf(g.x, g.z); setL(LAYERS.furniture, g.x, g.z, G); G.rough = 0.7; G.metal = 0.3; grateAdd(G, g); }
    for (const s of f.slabs) { const { G } = nearOf(s.x, s.z); setL(LAYERS.furniture, s.x, s.z, G); G.rough = 0.9; G.metal = 0; slabAdd(G, s); }
    signs.push(...f.signs);
    const v = st.veg;
    for (const t of v.trees) { const { P } = nearOf(t.x, t.z); setL(LAYERS.vegetation, t.x, t.z, P, FP); P.rough = 0.92; P.metal = 0; FP.rough = 0.92; FP.metal = 0; buildTree(P, t); buildMidTree(FP, t); }
    for (const s of v.shrubs) { const { P } = nearOf(s.x, s.z); setL(LAYERS.vegetation, s.x, s.z, P); P.rough = 0.9; P.metal = 0; buildShrub(P, s); }
    for (const h of v.hedges) { const { P } = nearOf(h.a[0], h.a[2]); setL(LAYERS.vegetation, h.a[0], h.a[2], P); P.rough = 0.92; P.metal = 0; hedgeAdd(P, h); }
    for (const pa of v.patches) { const [x, , z] = pa.points[0]; const { G } = nearOf(x, z); setL(LAYERS.vegetation, x, z, G, FG); G.rough = 1; G.metal = 0; FG.rough = 1; FG.metal = 0; patchAdd(G, pa, gy); patchAdd(FG, pa, gy); }
  }
  for (const c of env.compounds) {
    const p = c.walls[0]?.[0] ?? c.rect[0];
    const { P, G } = nearOf(p[0], p[1]); setL(LAYERS.compounds, p[0], p[1], P, G, FP, FG);
    compoundNear(P, c, gy); compoundFar(FP, c, gy);
    if (c.apron) {
        // apron: 4 cm at the gate, rising to the sidewalk edge (0.12 m) over its last metre
        const a = c.apron, depth = Math.hypot(a[3][0] - a[0][0], a[3][1] - a[0][1]) || 1, ramp = (_u: number, v: number) => 0.04 + 0.08 * Math.max(0, Math.min(1, (v * depth - (depth - 1)) / 1));
        G.rough = 0.95; G.metal = 0; FG.rough = 0.95; FG.metal = 0;
        gridAdd(G, a, gy, ramp, (x, z) => { const k = 0.92 + 0.1 * hash3(Math.floor(x), 0, Math.floor(z), c.osmId); const cc = lin('#a39d92'); return [cc[0] * k, cc[1] * k, cc[2] * k]; });
        gridAdd(FG, a, gy, ramp, () => lin('#a39d92'));
    }
  }
  for (const f of env.frontages) {
    const p = f.paved[0];
    const { P, G } = nearOf(p[0], p[1]); setL(LAYERS.commercial, p[0], p[1], P, G, FP, FG);
    frontageNear(P, G, f, gy); frontageFar(FG, f, gy);
  }
  // parked vehicles: skipped while vehicle models are withheld (their layer would be masked anyway)
  if (opts.vehicles !== false) for (const v0 of env.vehicles) { const v = v0.where === 'forecourt' ? { ...v0, y: v0.y + 0.05 } : v0; const { P } = nearOf(v.x, v.z); setL(LAYERS.vehicles, v.x, v.z, P, FP); P.autoLeaf = false; vehicleNear(P, v); vehicleFar(FP, v); }

  const cells: DistrictMeshes['cells'] = [];
  for (const [cell, { P, G }] of near) {
    G.ground = 1;
    for (let i = 2; i < G.prop.length; i += 3) G.prop[i] += 16; // ground bit for vertices added before the flag (all of G)
    const box: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    const props = arrays(P), ground = arrays(G);
    boxOf(props.pos, box); boxOf(ground.pos, box);
    cells.push({ cell, box, props, ground });
  }
  for (let i = 2; i < FG.prop.length; i += 3) FG.prop[i] += 16;
  return { nx, cells, far: arrays(FP), farGround: arrays(FG), ms: performance.now() - t0 };
}
/** Transferable buffers of a mesh set. */
export const transferList = (m: DistrictMeshes) => [m.far, m.farGround, ...m.cells.flatMap((c) => [c.props, c.ground])].flatMap((a) => [a.pos.buffer, a.nor.buffer, a.col.buffer, a.prop.buffer]);
