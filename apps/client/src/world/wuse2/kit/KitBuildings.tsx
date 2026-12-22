import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import type { KitBuilding, XZ } from '../geo/buildingKit';
import { MODEL_SITES } from '../modelSites';
import { siteInterior } from '../interiors/siteInterior';
import { physicsWorld } from '../../../engine/physics/collision';
import { mapData } from '../../mapDataLoader';

/**
 * WLD-20 (Abuja build plan §7, 22 Dec 2026): the OSM footprints with no height source, drawn until now as striped
 * placeholder volumes, dressed with Facade kit 1 (Meshy, the owner's account; tools/asset-pipeline/build-facade-kit.mjs).
 *
 * Height is ESTIMATED from the footprint's area (no height source exists): under 90 m², 1 storey; under 300 m², 2;
 * otherwise 3; 3 m a storey, a 0.8 m parapet. Bays are about 3 m. The front is the side facing the nearest road (else the
 * longest side): the door on the ground floor there, shop fronts where OSM tags the building retail or commercial,
 * otherwise windows and plain wall; upper floors windows and plain wall, with balconies on the front of homes. Water
 * tanks, AC units and dishes are placed by rule.
 *
 * Compounds (22 Dec 2026, owner: "place the gates, fences and balconies"): a home whose front yard is clear gets a
 * compound wall (block or razor-wire panels) from its front corners out to a front line 3–6 m from the house, with a
 * sliding car gate (parked open) or a pedestrian gate in front of the door, and on large houses a gatehouse inside. The
 * yard is only drawn where nothing else is: no road surface or sidewalk, no footpath (WLD-24), no other building or
 * compound, no model site's door. The walls, the closed pedestrian gates and the gatehouses are solid. Homes may also
 * get an outside stair up to a first-floor door, a generator house against a side wall and a canopy over the front door
 * (solid; the canopy by its columns), each only where its ground is clear in the same way. Like the heights,
 * the compounds are ARTISTIC, placed by rule, not surveyed; footprints come from OSM and are never moved. The evidence
 * view still shows these buildings as height UNKNOWN (buildingKit.ts).
 *
 * Cost: one merged wall mesh (one texture, the 2048 px facade atlas; the compound walls are in it) and one roof mesh per
 * area, plus one instanced mesh per prop part. No lights.
 */
const ATLAS = '/models/kit/facade-atlas.webp';
const GRID = 4;
/** Atlas slots (public/models/kit/facade-atlas.json). */
const S = { plaster: 0, block: 1, tile: 2, barred: 3, louvre: 4, sliding: 5, door: 6, shopfront: 7, glass: 8, awning: 9, fenceBlock: 10, fenceRazor: 11, parapet: 12 } as const;
const PLAIN = [S.plaster, S.block, S.tile];
const WINDOWS = [S.barred, S.louvre, S.sliding];
const SHOPS = [S.shopfront, S.glass, S.awning];
const STOREY = 3, PARAPET = 0.8, BAY = 3;
/** Compound wall: height, thickness, panel length (the atlas face is about 1.9 : 1). */
const FENCE_H = 2.1, FENCE_T = 0.22, PANEL = 3.9;
/** Gate and gatehouse sizes in metres (their models scaled to these; facade-kit bounds, 22 Dec 2026). */
const SLIDE_W = 4.13, PED_W = 1.65, CAR_GAP = 4.4, HOUSE_ALONG = 4.0, HOUSE_IN = 2.4;
/** Outside stair (landing 3 m up, at its -x end), generator house and entrance canopy, in metres (model bounds). */
const STAIR_H = 3.8, STAIR_W = STAIR_H * 1.9 / 1.52, STAIR_D = STAIR_H * 0.58 / 1.52;
const GEN_H = 2.2, GEN_W = GEN_H * 1.76 / 1.9, GEN_D = GEN_H * 1.6 / 1.9;
const CAN_H = 2.7, CAN_W = CAN_H * 1.9 / 1.38, CAN_D = CAN_H * 1.08 / 1.38;
/** Balcony depth for each metre of width (model bounds). */
const BALCONY_DEPTH = { 'balcony-steel': 1.22 / 1.9, 'balcony-concrete': 0.9 / 1.9 } as const;

/** The kit draws the unknown-height footprints instead of GeoBuildings' striped placeholder (GeoBuildings reads this). */
export const KIT_DRESSES_UNKNOWN = true;
/** Buildings holding a furnished site room stay with GeoBuildings for now: their room height (kitWallTops) and its
 *  roof hiding are tied to GeoBuildings' massing (road audit fork, 22 Dec 2026). */
const SITE_BUILDINGS: ReadonlySet<number> = new Set(MODEL_SITES.map((s) => s.osmBuilding));
/** Model sites' doors: no compound wall within this distance of one. */
const SITE_DOORS: readonly XZ[] = MODEL_SITES.map((s) => s.door);
const DOOR_CLEAR = 4;
/** Whether the kit draws this building (and GeoBuildings must not). */
export const kitDresses = (b: { osmId: number; height: number | null }) => KIT_DRESSES_UNKNOWN && b.height == null && !SITE_BUILDINGS.has(b.osmId);

const rand = (seed: number) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const areaOf = (f: XZ[]) => { let a = 0; for (let i = 0; i < f.length; i++) { const [x0, z0] = f[i], [x1, z1] = f[(i + 1) % f.length]; a += x0 * z1 - x1 * z0; } return a / 2; };
export const estimatedStoreys = (f: XZ[]) => { const a = Math.abs(areaOf(f)); return a < 90 ? 1 : a < 300 ? 2 : 3; };
const inPoly = (x: number, z: number, f: XZ[]) => {
  let inside = false;
  for (let i = 0, j = f.length - 1; i < f.length; j = i++) {
    const [xi, zi] = f[i], [xj, zj] = f[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
const segDist = (x: number, z: number, a: XZ, b: XZ) => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - u * dx, z - a[1] - u * dz);
};
const lerp = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Segments and polygons bucketed on a 16 m grid, for "is anything here" tests. */
class Buckets<T> {
  private m = new Map<number, T[]>();
  private key = (i: number, j: number) => (i + 50_000) * 100_000 + (j + 50_000);
  add(x0: number, z0: number, x1: number, z1: number, v: T) {
    for (let i = Math.floor(x0 / 16); i <= Math.floor(x1 / 16); i++) for (let j = Math.floor(z0 / 16); j <= Math.floor(z1 / 16); j++) {
      const k = this.key(i, j), l = this.m.get(k);
      if (l) l.push(v); else this.m.set(k, [v]);
    }
  }
  at(x: number, z: number) { return this.m.get(this.key(Math.floor(x / 16), Math.floor(z / 16))) ?? []; }
}

export type PropKind = 'water-tank' | 'ac-units' | 'satellite-dish' | 'balcony-steel' | 'balcony-concrete' | 'gate-sliding' | 'gate-pedestrian' | 'gatehouse' | 'stair-external' | 'generator-house' | 'canopy-entrance';
/** s: the instance's scale (balconies are sized to their bay). */
export interface KitProp { kind: PropKind; x: number; y: number; z: number; yaw: number; s?: number }
export type KitCollider = { kind: 'segment'; a: XZ; b: XZ; minY: number; maxY: number; label: string } | { kind: 'polygon'; pts: XZ[]; minY: number; maxY: number; label: string } | { kind: 'circle'; c: XZ; r: number; minY: number; maxY: number; label: string };
export interface KitBuilt { walls: THREE.BufferGeometry; roofs: THREE.BufferGeometry; props: KitProp[]; colliders: KitCollider[]; compounds: number }
/** What a compound must keep clear of. Without it, no compounds and the front is the longest side. */
export interface KitSite {
  roadDistance: (mid: XZ, outwardNormal: XZ) => number;
  onRoadSurface: (x: number, z: number) => boolean;
  /** Footpath centrelines (WLD-24), walked by the player and the people of the town. */
  footpaths: XZ[][];
}

/** The kit buildings of an area (pure; three.js geometry only). */
export function buildKit(buildings: KitBuilding[], groundY: (x: number, z: number) => number, site?: KitSite): KitBuilt {
  const wp: number[] = [], wn: number[] = [], wu: number[] = [], wi: number[] = [];
  const rp: number[] = [], ri: number[] = [];
  const props: KitProp[] = [];
  const colliders: KitCollider[] = [];
  let compounds = 0;
  const pad = 2 / 2048;
  const slotUV = (slot: number) => {
    const c = slot % GRID, r = Math.floor(slot / GRID);
    return { u0: c / GRID + pad, u1: (c + 1) / GRID - pad, v0: 1 - (r + 1) / GRID + pad, v1: 1 - r / GRID - pad };
  };
  /** A vertical quad from a to b, bottom ya0/yb0, top ya1/yb1 (sloping ground), facing (nx, nz). */
  const quadY = (a: XZ, b: XZ, ya0: number, yb0: number, ya1: number, yb1: number, nx: number, nz: number, slot: number, uSpan: [number, number] = [0, 1]) => {
    const { u0, u1, v0, v1 } = slotUV(slot);
    const ua = u0 + (u1 - u0) * uSpan[0], ub = u0 + (u1 - u0) * uSpan[1];
    const k = wp.length / 3;
    wp.push(a[0], ya0, a[1], b[0], yb0, b[1], b[0], yb1, b[1], a[0], ya1, a[1]);
    for (let i = 0; i < 4; i++) wn.push(nx, 0, nz);
    wu.push(ua, v0, ub, v0, ub, v1, ua, v1);
    // front faces outward (checked: seen from outside, a lies right of b, so the quad is wound a, top-b, b)
    wi.push(k, k + 2, k + 1, k, k + 3, k + 2);
  };
  const quad = (a: XZ, b: XZ, y0: number, y1: number, nx: number, nz: number, slot: number) => quadY(a, b, y0, y0, y1, y1, nx, nz, slot);

  // what a compound keeps clear of: every footprint in the area, footpaths, model sites' doors, compounds already placed
  const near = new Buckets<XZ[]>();
  for (const b of buildings) {
    if (b.footprint.length < 3) continue;
    const xs = b.footprint.map((p) => p[0]), zs = b.footprint.map((p) => p[1]);
    near.add(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), b.footprint);
  }
  const paths = new Buckets<[XZ, XZ]>();
  for (const l of site?.footpaths ?? []) for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i];
    paths.add(Math.min(a[0], b[0]) - 2, Math.min(a[1], b[1]) - 2, Math.max(a[0], b[0]) + 2, Math.max(a[1], b[1]) + 2, [a, b]);
  }
  const walls = new Buckets<[XZ, XZ]>();
  const doorNear = (x: number, z: number) => SITE_DOORS.some((d) => Math.abs(d[0] - x) < DOOR_CLEAR && Math.abs(d[1] - z) < DOOR_CLEAR && Math.hypot(d[0] - x, d[1] - z) < DOOR_CLEAR);
  const free = (x: number, z: number) =>
    !site!.onRoadSurface(x, z) &&
    !near.at(x, z).some((f) => inPoly(x, z, f)) &&
    !paths.at(x, z).some(([a, b]) => segDist(x, z, a, b) < 1.8) &&
    !walls.at(x, z).some(([a, b]) => segDist(x, z, a, b) < 1.0) &&
    !doorNear(x, z);
  /** Every 0.7 m along p→q (from 0.4 m), and 0.6 m to either side: all free? */
  const runFree = (p: XZ, q: XZ) => {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 0.01) return true;
    const ox = (-(q[1] - p[1]) / L) * 0.6, oz = ((q[0] - p[0]) / L) * 0.6;
    for (let t = 0.4; t <= L; t += 0.7) {
      const [x, z] = lerp(p, q, t / L);
      if (!free(x, z) || !free(x + ox, z + oz) || !free(x - ox, z - oz)) return false;
    }
    return true;
  };
  /** A compound wall run p→q whose outside faces m: both faces, the top, and its collider. */
  const wallRun = (p: XZ, q: XZ, m: XZ, slot: number) => {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 0.15) return;
    // orient p→q so its outward normal (dz, -dx) is m
    if ((q[1] - p[1]) * m[0] - (q[0] - p[0]) * m[1] < 0) [p, q] = [q, p];
    const h = FENCE_T / 2, n = Math.max(1, Math.round(L / PANEL));
    for (let i = 0; i < n; i++) {
      const a = lerp(p, q, i / n), b = lerp(p, q, (i + 1) / n);
      const ga = groundY(a[0], a[1]), gb = groundY(b[0], b[1]);
      // outside face, then the inside face (turned round), then the top
      quadY([a[0] + m[0] * h, a[1] + m[1] * h], [b[0] + m[0] * h, b[1] + m[1] * h], ga - 0.3, gb - 0.3, ga + FENCE_H, gb + FENCE_H, m[0], m[1], slot);
      quadY([b[0] - m[0] * h, b[1] - m[1] * h], [a[0] - m[0] * h, a[1] - m[1] * h], gb - 0.3, ga - 0.3, gb + FENCE_H, ga + FENCE_H, -m[0], -m[1], slot);
      const { u0, u1, v1 } = slotUV(slot), k = wp.length / 3;
      wp.push(a[0] + m[0] * h, ga + FENCE_H, a[1] + m[1] * h, b[0] + m[0] * h, gb + FENCE_H, b[1] + m[1] * h, b[0] - m[0] * h, gb + FENCE_H, b[1] - m[1] * h, a[0] - m[0] * h, ga + FENCE_H, a[1] - m[1] * h);
      for (let j = 0; j < 4; j++) wn.push(0, 1, 0);
      wu.push(u0, v1 - 0.004, u1, v1 - 0.004, u1, v1, u0, v1);
      wi.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }
    const g0 = Math.min(groundY(p[0], p[1]), groundY(q[0], q[1]));
    colliders.push({ kind: 'segment', a: p, b: q, minY: g0 - 1, maxY: Math.max(groundY(p[0], p[1]), groundY(q[0], q[1])) + FENCE_H, label: 'Wall' });
    walls.add(Math.min(p[0], q[0]) - 1, Math.min(p[1], q[1]) - 1, Math.max(p[0], q[0]) + 1, Math.max(p[1], q[1]) + 1, [p, q]);
  };

  /** Out from the wall point w (along t, outward n): every 0.6 m of the box |along| <= ha, 0.3 <= out <= depth, free? */
  const boxFree = (w: XZ, t: XZ, n: XZ, ha: number, depth: number) => {
    for (let a = -ha; a <= ha + 1e-6; a += Math.min(0.6, ha)) for (let o = 0.3; o <= depth + 1e-6; o += 0.6) {
      if (!free(w[0] + t[0] * a + n[0] * o, w[1] + t[1] * a + n[1] * o)) return false;
    }
    return true;
  };
  /** A solid box against the wall at w (its back on the wall): collider, and kept clear by the compounds after it. */
  const solidBox = (w: XZ, t: XZ, n: XZ, ha: number, depth: number, y0: number, y1: number, label: string) => {
    const c = (sa: number, o: number): XZ => [w[0] + t[0] * ha * sa + n[0] * o, w[1] + t[1] * ha * sa + n[1] * o];
    const pts = [c(-1, 0), c(1, 0), c(1, depth), c(-1, depth)];
    colliders.push({ kind: 'polygon', pts, minY: y0, maxY: y1, label });
    for (let i = 0; i < 4; i++) { const p = pts[i], q = pts[(i + 1) % 4]; walls.add(Math.min(p[0], q[0]) - 1, Math.min(p[1], q[1]) - 1, Math.max(p[0], q[0]) + 1, Math.max(p[1], q[1]) + 1, [p, q]); }
  };
  const tangent = (a: XZ, c: XZ): XZ => { const L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[0] - a[0]) / L, (c[1] - a[1]) / L]; };

  for (const b of buildings) {
    if (!kitDresses(b) || b.footprint.length < 3) continue;
    let f = b.footprint.slice();
    if (f.length > 3 && f[0][0] === f[f.length - 1][0] && f[0][1] === f[f.length - 1][1]) f = f.slice(0, -1);
    // counter-clockwise in (x, z) with z south: outward normal of edge a→b is (dz, -dx)
    if (areaOf(f) < 0) f = f.reverse();
    const rnd = rand(b.osmId);
    const storeys = estimatedStoreys(f);
    const base = Math.min(...f.map(([x, z]) => groundY(x, z)));
    const top = base + storeys * STOREY;
    const plain = PLAIN[Math.floor(rnd() * PLAIN.length)], win = WINDOWS[Math.floor(rnd() * WINDOWS.length)];
    const shop = b.kind === 'retail' || b.kind === 'commercial';
    const edgeL = (i: number) => { const a = f[i], c = f[(i + 1) % f.length]; return Math.hypot(c[0] - a[0], c[1] - a[1]); };
    const normal = (i: number): XZ => { const a = f[i], c = f[(i + 1) % f.length], L = edgeL(i) || 1; return [(c[1] - a[1]) / L, -(c[0] - a[0]) / L]; };
    let longest = 0;
    for (let i = 0; i < f.length; i++) if (edgeL(i) > edgeL(longest)) longest = i;
    // the front: the side (3 m or longer) nearest a road, a longer side winning a near tie; else the longest side
    let front = longest, frontRoad = Infinity;
    if (site) {
      let best = Infinity;
      for (let i = 0; i < f.length; i++) {
        const L = edgeL(i);
        if (L < 3) continue;
        const rd = site.roadDistance(lerp(f[i], f[(i + 1) % f.length], 0.5), normal(i));
        if (!Number.isFinite(rd)) continue;
        const score = rd - L * 0.15;
        if (score < best) { best = score; front = i; frontRoad = rd; }
      }
    }
    const balcony: 'balcony-steel' | 'balcony-concrete' = rnd() < 0.5 ? 'balcony-steel' : 'balcony-concrete';
    // an outside stair (homes of 2–3 storeys): against a side wall, its landing at a first-floor door
    let stairDoor: { edge: number; u: number } | null = null;
    if (site && !shop && storeys >= 2 && rnd() < 0.4) {
      const sides = f.map((_, i) => i).filter((i) => i !== front && edgeL(i) >= STAIR_W + 1);
      if (sides.length) {
        const i = sides[Math.floor(rnd() * sides.length)], L = edgeL(i), n = normal(i), a = f[i], c = f[(i + 1) % f.length], t = tangent(a, c);
        const w = lerp(a, c, 0.5);
        if (boxFree(w, t, n, STAIR_W / 2, STAIR_D + 0.6)) {
          // the model's landing end (-x) turns to +t along this wall
          stairDoor = { edge: i, u: L / 2 + STAIR_W * 0.35 };
          props.push({ kind: 'stair-external', x: w[0] + n[0] * STAIR_D / 2, y: base, z: w[1] + n[1] * STAIR_D / 2, yaw: Math.atan2(n[0], n[1]) });
          solidBox(w, t, n, STAIR_W / 2, STAIR_D, base - 1, base + STOREY + 1, 'Stair');
        }
      }
    }
    let doorAt: XZ | null = null;
    for (let i = 0; i < f.length; i++) {
      const a = f[i], c = f[(i + 1) % f.length];
      const L = edgeL(i);
      if (L < 0.3) continue;
      // outward normal (the footprint is wound so its area is positive in x, z)
      const [nx, nz] = normal(i);
      const bays = Math.max(1, Math.round(L / BAY)), bw = L / bays;
      for (let k = 0; k < bays; k++) {
        const p0 = lerp(a, c, k / bays), p1 = lerp(a, c, (k + 1) / bays);
        for (let s = 0; s < storeys; s++) {
          let slot: number;
          const doorBay = s === 0 && i === front && k === Math.floor(bays / 2);
          if (doorBay) { slot = shop ? SHOPS[Math.floor(rnd() * 3)] : S.door; doorAt = lerp(p0, p1, 0.5); }
          else if (s === 0 && shop && i === front) slot = SHOPS[Math.floor(rnd() * 3)];
          else if (s === 1 && stairDoor && i === stairDoor.edge && k === Math.min(bays - 1, Math.floor(stairDoor.u / bw))) slot = S.door;
          else slot = rnd() < (s === 0 ? 0.55 : 0.7) ? win : plain;
          // the ground storey reaches down to the lowest ground point (sloping sites)
          quad(p0, p1, s === 0 ? base - 0.4 : base + s * STOREY, base + (s + 1) * STOREY, nx, nz, slot);
          // balconies: homes' upper-floor front windows, in bays wide enough (sized to the bay, its back on the wall)
          if (!shop && s >= 1 && i === front && slot === win && bw >= 2.4 && rnd() < 0.45) {
            const w = Math.min(bw * 0.92, 3.4), d = w * BALCONY_DEPTH[balcony], mid = lerp(p0, p1, 0.5);
            props.push({ kind: balcony, x: mid[0] + nx * d / 2, y: base + s * STOREY - 0.2, z: mid[1] + nz * d / 2, yaw: Math.atan2(nx, nz), s: w / 3 });
          }
        }
        quad(p0, p1, top, top + PARAPET, nx, nz, S.parapet);
      }
    }
    // flat roof (inside the parapet), triangulated
    const tris = THREE.ShapeUtils.triangulateShape(f.map(([x, z]) => new THREE.Vector2(x, z)), []);
    const k0 = rp.length / 3;
    for (const [x, z] of f) rp.push(x, top + 0.05, z);
    for (const [p, q, r] of tris) ri.push(k0 + p, k0 + r, k0 + q);
    // props by rule
    const cx = f.reduce((s, p) => s + p[0], 0) / f.length, cz = f.reduce((s, p) => s + p[1], 0) / f.length;
    if (rnd() < 0.65) props.push({ kind: 'water-tank', x: cx + (rnd() - 0.5) * 2, y: top + 0.05, z: cz + (rnd() - 0.5) * 2, yaw: rnd() * Math.PI * 2 });
    if (rnd() < 0.3) props.push({ kind: 'satellite-dish', x: cx + (rnd() - 0.5) * 3, y: top + 0.05, z: cz + (rnd() - 0.5) * 3, yaw: rnd() * Math.PI * 2 });
    if (rnd() < 0.5 && f.length > 1) {
      // AC units on a side wall (not the front), half-way up the top storey
      const i = (front + 1 + Math.floor(rnd() * (f.length - 1))) % f.length, a = f[i], c = f[(i + 1) % f.length];
      const L = edgeL(i);
      if (L > 2.5) {
        const [nx, nz] = normal(i);
        props.push({ kind: 'ac-units', x: (a[0] + c[0]) / 2 + nx * 0.35, y: top - STOREY / 2 - 0.4, z: (a[1] + c[1]) / 2 + nz * 0.35, yaw: Math.atan2(nx, nz) });
      }
    }

    // a generator house against another side wall (homes)
    if (site && !shop && rnd() < 0.5) {
      const sides = f.map((_, i) => i).filter((i) => i !== front && i !== stairDoor?.edge && edgeL(i) >= GEN_W + 1);
      if (sides.length) {
        const i = sides[Math.floor(rnd() * sides.length)], L = edgeL(i), n = normal(i), a = f[i], c = f[(i + 1) % f.length], t = tangent(a, c);
        const u = GEN_W / 2 + 0.4 + rnd() * Math.max(0, L - GEN_W - 0.8), w = lerp(a, c, u / L);
        if (boxFree(w, t, n, GEN_W / 2, GEN_D + 1.0)) {
          const g = groundY(w[0] + n[0] * GEN_D / 2, w[1] + n[1] * GEN_D / 2);
          // its door (+z) faces out from the wall
          props.push({ kind: 'generator-house', x: w[0] + n[0] * (GEN_D / 2 + 0.05), y: g, z: w[1] + n[1] * (GEN_D / 2 + 0.05), yaw: Math.atan2(n[0], n[1]) });
          solidBox(w, t, n, GEN_W / 2, GEN_D + 0.05, g - 1, g + GEN_H, 'Generator house');
        }
      }
    }
    // an entrance canopy over the front door (homes): slab on two columns, its back on the wall
    if (site && !shop && doorAt && rnd() < 0.6) {
      const n = normal(front), t = tangent(f[front], f[(front + 1) % f.length]);
      if (boxFree(doorAt, t, n, CAN_W / 2, CAN_D + 0.3)) {
        const mid: XZ = [doorAt[0] + n[0] * CAN_D / 2, doorAt[1] + n[1] * CAN_D / 2], g = groundY(mid[0], mid[1]);
        props.push({ kind: 'canopy-entrance', x: mid[0], y: Math.min(g, base), z: mid[1], yaw: Math.atan2(n[0], n[1]) });
        for (const sa of [-1, 1]) {
          const cc: XZ = [mid[0] + t[0] * sa * CAN_W * 0.43, mid[1] + t[1] * sa * CAN_W * 0.43];
          colliders.push({ kind: 'circle', c: cc, r: 0.18, minY: g - 1, maxY: g + CAN_H, label: 'Column' });
        }
      }
    }

    // the compound: homes with a clear front yard
    const L = edgeL(front);
    if (!site || shop || !doorAt || L < 6 || !Number.isFinite(frontRoad) || rnd() > 0.85) continue;
    const a = f[front], c = f[(front + 1) % f.length], n = normal(front), t: XZ = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];
    const out = (p: XZ, d: number): XZ => [p[0] + n[0] * d, p[1] + n[1] * d];
    let depth = 0;
    for (const d of [6, 5, 4, 3]) {
      if (d > frontRoad - 4) continue;
      const A = out(a, d), C = out(c, d);
      if (runFree(a, A) && runFree(A, C) && runFree(c, C)) { depth = d; break; }
    }
    if (!depth) continue;
    compounds++;
    const A = out(a, depth), C = out(c, depth);
    const along = (u: number): XZ => [A[0] + t[0] * u, A[1] + t[1] * u];
    const slot = rnd() < 0.7 ? S.fenceBlock : S.fenceRazor;
    const outYaw = Math.atan2(n[0], n[1]);
    const ud = (doorAt[0] - a[0]) * t[0] + (doorAt[1] - a[1]) * t[1];
    const cuts: [number, number][] = [];
    const pedGate = (u: number) => {
      cuts.push([u - PED_W / 2, u + PED_W / 2]);
      const p = along(u), g = groundY(p[0], p[1]);
      props.push({ kind: 'gate-pedestrian', x: p[0], y: g, z: p[1], yaw: outYaw });
      colliders.push({ kind: 'segment', a: along(u - PED_W / 2), b: along(u + PED_W / 2), minY: g - 1, maxY: g + 2.3, label: 'Gate' });
    };
    if (L >= 12) {
      // a car gate in front of the door: the opening, its sliding gate parked open behind the wall on the side with room
      const g0 = Math.max(0.6, Math.min(L - 0.6 - CAR_GAP, ud - CAR_GAP / 2)), g1 = g0 + CAR_GAP;
      cuts.push([g0, g1]);
      const leftRoom = g0, rightRoom = L - g1;
      const parkLeft = leftRoom >= SLIDE_W + 0.2 ? true : rightRoom >= SLIDE_W + 0.2 ? false : null;
      if (parkLeft !== null) {
        const u = parkLeft ? g0 - SLIDE_W / 2 : g1 + SLIDE_W / 2, p = along(u), q: XZ = [p[0] - n[0] * 0.35, p[1] - n[1] * 0.35], g = groundY(q[0], q[1]);
        props.push({ kind: 'gate-sliding', x: q[0], y: g, z: q[1], yaw: outYaw });
        const e0 = along(u - SLIDE_W / 2), e1 = along(u + SLIDE_W / 2);
        colliders.push({ kind: 'segment', a: [e0[0] - n[0] * 0.35, e0[1] - n[1] * 0.35], b: [e1[0] - n[0] * 0.35, e1[1] - n[1] * 0.35], minY: g - 1, maxY: g + 2, label: 'Gate' });
      }
      // on the other side: a gatehouse inside (large houses with a deep yard), else a pedestrian gate in the wall
      const otherLeft = parkLeft === false, room = otherLeft ? leftRoom : rightRoom;
      if (storeys === 3 && depth >= 4 && room >= HOUSE_ALONG + 1 && rnd() < 0.7) {
        const u = otherLeft ? g0 - 0.5 - HOUSE_ALONG / 2 : g1 + 0.5 + HOUSE_ALONG / 2, p = along(u);
        const m: XZ = [p[0] - n[0] * (0.4 + HOUSE_IN / 2), p[1] - n[1] * (0.4 + HOUSE_IN / 2)], g = groundY(m[0], m[1]);
        // its door (+z) faces the car gate
        const dir: XZ = otherLeft ? t : [-t[0], -t[1]];
        props.push({ kind: 'gatehouse', x: m[0], y: g, z: m[1], yaw: Math.atan2(dir[0], dir[1]) });
        const ha = HOUSE_ALONG / 2, hi = HOUSE_IN / 2;
        const corner = (sa: number, si: number): XZ => [m[0] + t[0] * ha * sa + n[0] * hi * si, m[1] + t[1] * ha * sa + n[1] * hi * si];
        colliders.push({ kind: 'polygon', pts: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], minY: g - 1, maxY: g + 2.7, label: 'Gatehouse' });
      } else if (room >= PED_W + 1.2 && rnd() < 0.6) {
        pedGate(otherLeft ? g0 - 0.6 - PED_W / 2 : g1 + 0.6 + PED_W / 2);
      }
    } else {
      // a short front: a pedestrian gate in front of the door
      pedGate(Math.max(0.5 + PED_W / 2, Math.min(L - 0.5 - PED_W / 2, ud)));
    }
    // the front wall between the openings, and the two side returns to the house's front corners
    cuts.sort((p, q) => p[0] - q[0]);
    let u0 = 0;
    for (const [c0, c1] of cuts) { if (c0 > u0) wallRun(along(u0), along(c0), n, slot); u0 = Math.max(u0, c1); }
    if (u0 < L) wallRun(along(u0), along(L), n, slot);
    wallRun(a, A, [-t[0], -t[1]], slot);
    wallRun(c, C, t, slot);
  }
  const wallsGeo = new THREE.BufferGeometry();
  wallsGeo.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  wallsGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3));
  wallsGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wu, 2));
  wallsGeo.setIndex(wi);
  wallsGeo.computeBoundingSphere();
  const roofs = new THREE.BufferGeometry();
  roofs.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  roofs.setIndex(ri);
  roofs.computeVertexNormals();
  roofs.computeBoundingSphere();
  return { walls: wallsGeo, roofs, props, colliders, compounds };
}

let atlasTex: THREE.Texture | null = null;
let wallMat: THREE.MeshStandardMaterial | null = null, roofMat: THREE.MeshStandardMaterial | null = null;
function materials() {
  if (!wallMat) {
    atlasTex = new THREE.TextureLoader().load(ATLAS);
    atlasTex.colorSpace = THREE.SRGBColorSpace;
    atlasTex.anisotropy = 4;
    atlasTex.userData.shared = true;
    wallMat = new THREE.MeshStandardMaterial({ map: atlasTex, roughness: 0.88, metalness: 0 });
    roofMat = new THREE.MeshStandardMaterial({ color: '#8d8a84', roughness: 0.95 });
    wallMat.userData.shared = true; roofMat.userData.shared = true;
  }
  return { wallMat, roofMat: roofMat! };
}

/** Real-world size of each prop at scale 1, the models being in Meshy's ±1 unit box: h its height, or w its width. */
const PROP_SIZE: Record<PropKind, { h?: number; w?: number }> = {
  'water-tank': { h: 2.6 }, 'ac-units': { h: 0.75 }, 'satellite-dish': { h: 0.8 },
  'balcony-steel': { w: 3 }, 'balcony-concrete': { w: 3 },
  'gate-sliding': { w: SLIDE_W }, 'gate-pedestrian': { w: PED_W }, gatehouse: { w: HOUSE_IN },
  'stair-external': { h: STAIR_H }, 'generator-house': { h: GEN_H }, 'canopy-entrance': { h: CAN_H },
};
const PROP_URL = (k: PropKind) => `/models/kit/${k}.glb`;

function PropSet({ kind, items }: { kind: PropKind; items: KitProp[] }) {
  const gltf = useGLTF(PROP_URL(kind));
  const parts = useMemo(() => {
    const meshes: THREE.Mesh[] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const box = new THREE.Box3().setFromObject(gltf.scene), size = PROP_SIZE[kind];
    const k = size.w != null ? size.w / Math.max(0.01, box.max.x - box.min.x) : size.h! / Math.max(0.01, box.max.y - box.min.y);
    return meshes.map((m) => {
      // bake the node transform, then stand the model on y = 0 at its centre and scale it to size
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      g.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
      g.scale(k, k, k);
      return { g, mat: m.material as THREE.Material };
    });
  }, [gltf, kind]);
  const mats = useMemo(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    return items.map((p) => m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.yaw), new THREE.Vector3(p.s ?? 1, p.s ?? 1, p.s ?? 1)).clone());
  }, [items]);
  useEffect(() => () => parts.forEach((p) => p.g.dispose()), [parts]);
  return (
    <>
      {parts.map((p, i) => (
        <instancedMesh key={i} args={[p.g, p.mat, mats.length]} castShadow ref={(im) => { if (!im) return; mats.forEach((m, j) => im.setMatrixAt(j, m)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }} />
      ))}
    </>
  );
}

/** Wuse II's footpath centrelines (WLD-24), loaded once; [] if the file cannot be read. */
let footpathsOnce: Promise<XZ[][]> | null = null;
let footpathsNow: XZ[][] | null = null;
const loadFootpaths = () => (footpathsOnce ??= mapData.streets('wuse-2.json')
  .then((s) => (s.footpaths ?? []).map((f) => f.xz as XZ[]))
  .catch(() => [] as XZ[][])
  .then((l) => (footpathsNow = l)));

/** The kit buildings of one area (Wuse II's window or a section): the footprints with no height source. With the area's
 *  road tests (roadDistance, onRoadSurface) homes get their compounds, solid when a collider prefix is given. */
export const KitBuildings: React.FC<{
  buildings: KitBuilding[];
  groundY: (x: number, z: number) => number;
  roadDistance?: KitSite['roadDistance'];
  onRoadSurface?: KitSite['onRoadSurface'];
  colliderPrefix?: string;
}> = React.memo(({ buildings, groundY, roadDistance, onRoadSurface, colliderPrefix }) => {
  const roads = !!roadDistance && !!onRoadSurface;
  const [footpaths, setFootpaths] = useState<XZ[][] | null>(footpathsNow);
  useEffect(() => { if (footpaths || !roads) return; let live = true; void loadFootpaths().then((l) => { if (live) setFootpaths(l); }); return () => { live = false; }; }, [footpaths, roads]);
  const ready = !roads || footpaths != null;
  const built = useMemo(
    () => (ready ? buildKit(buildings, groundY, roads ? { roadDistance: roadDistance!, onRoadSurface: onRoadSurface!, footpaths: footpaths! } : undefined) : null),
    [ready, buildings, groundY, roads, roadDistance, onRoadSurface, footpaths],
  );
  const { wallMat, roofMat } = materials();
  useEffect(() => () => { built?.walls.dispose(); built?.roofs.dispose(); }, [built]);
  // the compound walls, closed gates and gatehouses are solid (removed with the area)
  useEffect(() => {
    if (!built || !colliderPrefix || !built.colliders.length) return;
    built.colliders.forEach((c, i) => {
      if (c.kind === 'segment') physicsWorld.addSegment(`${colliderPrefix}${i}`, c.a, c.b, FENCE_T, c.minY, c.maxY, c.label);
      else if (c.kind === 'polygon') physicsWorld.addPolygon(`${colliderPrefix}${i}`, c.pts, c.minY, c.maxY, c.label);
      else physicsWorld.addCircle(`${colliderPrefix}${i}`, c.c[0], c.c[1], c.r, c.minY, c.maxY, c.label);
    });
    return () => physicsWorld.removeById(colliderPrefix);
  }, [built, colliderPrefix]);
  // development only: what this area's kit placed, for automated looks (window.__kit[prefix])
  useEffect(() => {
    if (!import.meta.env.DEV || !built) return;
    const w = window as unknown as { __kit?: Record<string, { props: KitProp[]; compounds: number; colliders: KitCollider[] }> };
    const key = colliderPrefix ?? 'view';
    (w.__kit ??= {})[key] = { props: built.props, compounds: built.compounds, colliders: built.colliders };
    return () => { delete w.__kit?.[key]; };
  }, [built, colliderPrefix]);
  const byKind = useMemo(() => {
    const m = new Map<PropKind, KitProp[]>();
    for (const p of built?.props ?? []) { const l = m.get(p.kind) ?? []; l.push(p); m.set(p.kind, l); }
    return [...m.entries()];
  }, [built]);
  // Inside a site room, roofs and roof props would show through as dark bands (as GeoBuildings hides its roofs).
  const inside = React.useSyncExternalStore(siteInterior.subscribe, () => siteInterior.get() != null);
  if (!built?.walls.index?.count) return null;
  return (
    <group name="kit-buildings" userData={{ compounds: built.compounds, colliders: built.colliders.length }}>
      <mesh geometry={built.walls} material={wallMat} castShadow receiveShadow />
      <group visible={!inside}>
        <mesh geometry={built.roofs} material={roofMat} receiveShadow />
        <React.Suspense fallback={null}>
          {byKind.map(([k, items]) => <PropSet key={k} kind={k} items={items} />)}
        </React.Suspense>
      </group>
    </group>
  );
});
KitBuildings.displayName = 'KitBuildings';
