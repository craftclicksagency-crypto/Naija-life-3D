import { UploadedTrees, type TreeSite } from '../UploadedTrees';
import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import {
  ESTATE_DY, ESTATE_FRAME, GATE_AT, HALF_WIDTH, LINK_GATE, LINK_Y, PAVE_INSIDE, PROFILE, RETAINING_DEPTH, T, dE, dK, gateBendClosure, worldSegments,
  type LinkSegment, type XZ,
} from './abujaLink';
import { J1_ALONG, LINK_J1_SIDE } from '../streetlife/estateRoads';
import { openingOnSegment } from './linkJunction';

/**
 * The Estate Link road as seen in one world (Wuse II or Abuja Estate): its own side plus a stub
 * past the gate. One geometry is built in the Abuja frame and placed in the world with a rigid
 * transform, so both worlds draw the same road. Three draw calls: everything vertex-coloured,
 * lamp heads (emissive), and the gate signs.
 *
 * Cross-section (PROFILE): 7 m carriageway with centre dashes and edge lines, kerbs, 2.4 m
 * sidewalks, grass verges with trees and streetlights, rendered walls at the corridor edge, and
 * open ground beyond. The owner's gate model stands over the road just past the transition (T): LinkGate.tsx.
 */
const C = {
  asphalt: '#3a4047', line: '#f2f0e8', kerb: '#e2ddd0', walk: '#c4beb2', verge: '#557536', ground: '#6e7c4c',
  wall: '#ddd2ba', coping: '#b9ab8f', pole: '#9aa0a4', trunk: '#6b4f35', crown: '#3f6b2e', crown2: '#4d7a35', arch: '#c8b78d',
};
const lin = (hex: string): [number, number, number] => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const hash = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

class Builder {
  pos: number[] = []; nor: number[] = []; col: number[] = [];
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, rgb: [number, number, number]) {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    for (const p of [a, b, c]) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(...rgb); }
  }
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, rgb: [number, number, number]) { this.tri(a, b, c, rgb); this.tri(a, c, d, rgb); }
  /** Oriented box: centre, half sizes along (d, up, n). */
  box(c: THREE.Vector3, d: XZ, hx: number, hy: number, hz: number, rgb: [number, number, number]) {
    const ax = new THREE.Vector3(d[0], 0, d[1]).multiplyScalar(hx), ay = new THREE.Vector3(0, hy, 0), az = new THREE.Vector3(-d[1], 0, d[0]).multiplyScalar(hz);
    const v = (sx: number, sy: number, sz: number) => c.clone().addScaledVector(ax, sx).addScaledVector(ay, sy).addScaledVector(az, sz);
    const f = (a: THREE.Vector3, b: THREE.Vector3, cc: THREE.Vector3, dd: THREE.Vector3) => this.quad(a, b, cc, dd, rgb);
    f(v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1)); // top
    f(v(-1, -1, -1), v(1, -1, -1), v(1, 1, -1), v(-1, 1, -1));
    f(v(1, -1, 1), v(-1, -1, 1), v(-1, 1, 1), v(1, 1, 1));
    f(v(-1, -1, 1), v(-1, -1, -1), v(-1, 1, -1), v(-1, 1, 1));
    f(v(1, -1, -1), v(1, -1, 1), v(1, 1, 1), v(1, 1, -1));
  }
  cyl(x: number, y: number, z: number, r: number, h: number, seg: number, rgb: [number, number, number], r2 = r) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a: number, rr: number, yy: number) => new THREE.Vector3(x + Math.cos(a) * rr, yy, z + Math.sin(a) * rr);
      this.quad(p(a0, r, y), p(a0, r2, y + h), p(a1, r2, y + h), p(a1, r, y), rgb);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Sutherland–Hodgman clip of a polygon against a half-plane z ≥ zMin (Abuja frame). */
function clipZ(poly: XZ[], zMin: number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ia = a[1] >= zMin, ib = b[1] >= zMin;
    if (ia) out.push(a);
    if (ia !== ib) { const t = (zMin - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, zMin]); }
  }
  return out;
}

function buildLink(world: 'wuse' | 'estate', groundClipZ: number | null, terrainAt: ((x: number, z: number) => number | null) | null) {
  const trees: TreeSite[] = [];
  const B = new Builder(), heads = new Builder();
  const y0 = LINK_Y, p = PROFILE, H = p.heights;
  // estate: meet RoadCorridor at s = -40 with a 0.2 m overlap (zero crack); Wuse II: pave from where Dokolo Close stops
  const segs: LinkSegment[] = worldSegments(world).map((s) => (world === 'estate' && !s.stub ? { ...s, to: s.to - 7.8 } : s.from < 0 ? { ...s, from: -PAVE_INSIDE } : s));
  // inside the Wuse II data (Dokolo Close's last metres) the paving follows Math.max(y0, terrain)
  // with a 6 mm anti-z-fighting lift, matching linkPhysics.ts collision height exactly.
  const V = (s: LinkSegment, a: number, v: number, y: number) => {
    const X = s.a0[0] + s.d[0] * a - s.d[1] * v, Z = s.a0[1] + s.d[1] * a + s.d[0] * v;
    const t = terrainAt?.(X, Z);
    return new THREE.Vector3(X, t != null ? y + Math.max(0, t - y0) + 0.006 : y, Z);
  };
  const band0 = (s: LinkSegment, v0: number, v1: number, y: number, rgb: [number, number, number], step = s.from < 0 ? 2 : 12) => {
    for (let a = s.from; a < s.to; a += step) {
      const a1 = Math.min(s.to, a + step);
      B.quad(V(s, a, v0, y), V(s, a, v1, y), V(s, a1, v1, y), V(s, a1, v0, y), rgb);
    }
  };
  // Wuse II Stage B: Ahmadu Bello Way crosses the Wuse II piece (linkJunction.ts). Inside its opening no kerb,
  // sidewalk, verge, wall or line is drawn (the tile draws the real road there); the ends follow the road's angle.
  const band = (s: LinkSegment, v0: number, v1: number, y: number, rgb: [number, number, number], step = s.from < 0 ? 2 : 12) => {
    if (!openingOnSegment(s, (v0 + v1) / 2)) return band0(s, v0, v1, y, rgb, step);
    const at = (v: number) => openingOnSegment(s, v)!;
    const clamp = (a: number) => Math.max(s.from, Math.min(s.to, a));
    const pieces: [(v: number) => number, (v: number) => number][] = [[() => s.from, (v) => clamp(at(v)[0])], [(v) => clamp(at(v)[1]), () => s.to]];
    for (const [f, t] of pieces) {
      const l0 = t(v0) - f(v0), l1 = t(v1) - f(v1);
      if (l0 <= 0.01 && l1 <= 0.01) continue;
      const n = Math.max(1, Math.ceil(Math.max(l0, l1) / step));
      const A = (v: number, i: number) => { const a0 = f(v), a1 = Math.max(a0, t(v)); return a0 + ((a1 - a0) * i) / n; };
      for (let i = 0; i < n; i++) B.quad(V(s, A(v0, i), v0, y), V(s, A(v1, i), v1, y), V(s, A(v1, i + 1), v1, y), V(s, A(v0, i + 1), v0, y), rgb);
    }
  };
  /** The along-ranges of a line at v on a piece outside the junction opening. */
  const openPieces = (s: LinkSegment, v: number, from = s.from, to = s.to): [number, number][] => {
    const o = openingOnSegment(s, v);
    if (!o) return [[from, to]];
    return ([[from, Math.min(to, o[0])], [Math.max(from, o[1]), to]] as [number, number][]).filter(([a, b]) => b - a > 0.01);
  };
  const inOpening = (s: LinkSegment, v: number, a: number, pad = 0) => { const o = openingOnSegment(s, v); return !!o && a > o[0] - pad && a < o[1] + pad; };
  const side = (s: LinkSegment, v: number, yb: number, yt: number, rgb: [number, number, number], flip: boolean) => {
    for (const [a0, a1] of openPieces(s, v)) {
      if (flip) B.quad(V(s, a0, v, yb), V(s, a0, v, yt), V(s, a1, v, yt), V(s, a1, v, yb), rgb);
      else B.quad(V(s, a1, v, yb), V(s, a1, v, yt), V(s, a0, v, yt), V(s, a0, v, yb), rgb);
    }
  };
  const r = p.road, k = r + p.kerb, w = k + p.sidewalk, g = w + p.verge, wallV = HALF_WIDTH - p.wall / 2;
  let seed = world === 'wuse' ? 11 : 37;
  // Abuja Estate: the estate piece's left side opens at J1, where the estate's Back Lane joins (estateRoads.ts
  // draws the junction there). A side's pieces: the whole segment, or the two parts either side of J1.
  const opensAtJ1 = (s: LinkSegment, sg: number) => world === 'estate' && s.side === 'estate' && !s.stub && sg === LINK_J1_SIDE;
  const sidePieces = (s: LinkSegment, sg: number): LinkSegment[] =>
    opensAtJ1(s, sg) ? [{ ...s, to: Math.min(s.to, J1_ALONG.a0) }, { ...s, from: Math.max(s.from, J1_ALONG.a1) }].filter((q) => q.to > q.from) : [s];
  const inJ1 = (s: LinkSegment, sg: number, a: number) => opensAtJ1(s, sg) && a > J1_ALONG.a0 - 1 && a < J1_ALONG.a1 + 1;
  for (const s of segs) {
    // surfaces (left and right of the centreline); inside the data only the carriageway and sidewalks
    band0(s, -r, r, y0 + H.road, lin(C.asphalt)); // whole: in the junction it is the box both roads cross
    if (s.from < 0) band({ ...s, to: 0 }, -w, -k, y0 + H.sidewalk, lin(C.walk)), band({ ...s, to: 0 }, k, w, y0 + H.sidewalk, lin(C.walk)), band({ ...s, to: 0 }, -k, -r, y0 + H.kerb, lin(C.kerb)), band({ ...s, to: 0 }, r, k, y0 + H.kerb, lin(C.kerb));
    const sv = s.from < 0 ? { ...s, from: 0 } : s;
    // Trim inner-corner sidewalk/edge-line overlap at Gate T (30 deg bend) so markings never cross in an X
    const trimAtT = (seg: LinkSegment, innerSide: boolean): LinkSegment => {
      if (!innerSide) return seg;
      const atStart = Math.hypot(seg.a0[0] - T[0], seg.a0[1] - T[1]) < 0.1;
      const atEnd = Math.hypot(seg.a0[0] + seg.d[0] * seg.to - T[0], seg.a0[1] + seg.d[1] * seg.to - T[1]) < 0.1;
      const trim = 1.6;
      return {
        ...seg,
        from: atStart ? Math.min(seg.to - 0.5, seg.from + trim) : seg.from,
        to: atEnd ? Math.max(seg.from + 0.5, seg.to - trim) : seg.to,
      };
    };
    // At Gate T, the inner side of the -30 deg bend is sg = +1 on dK/dE (and -1 on reversed stub -dK)
    const isReversedStub = Boolean(s.stub && s.side === 'wuse');
    for (const sg of [-1, 1]) {
      const innerAtT = isReversedStub ? sg < 0 : sg > 0;
      for (const segSide of sidePieces(trimAtT(sv, innerAtT), sg)) {
        band(segSide, sg < 0 ? -k : r, sg < 0 ? -r : k, y0 + H.kerb, lin(C.kerb));
        band(segSide, sg < 0 ? -w : k, sg < 0 ? -k : w, y0 + H.sidewalk, lin(C.walk));
        band(segSide, sg < 0 ? -g : w, sg < 0 ? -w : g, y0 + H.verge, lin(C.verge));
      }
    }
    for (const q of sidePieces(trimAtT(s, isReversedStub), -1)) side(q, -r, y0, y0 + H.kerb, lin(C.kerb), true);
    side(trimAtT(s, !isReversedStub), r, y0, y0 + H.kerb, lin(C.kerb), false);
    // markings: terrain-hugging centre dashes and stepped edge lines (never float or cross at Gate T)
    for (let a = s.from + 1; a < s.to - 2; a += 9) {
      const a1 = Math.min(s.to - 0.5, a + 3.0);
      if (inOpening(s, 0, a, 1) || inOpening(s, 0, a1, 1)) continue; // no centre line across the junction box
      B.quad(V(s, a, -0.07, y0 + 0.012), V(s, a, 0.07, y0 + 0.012), V(s, a1, 0.07, y0 + 0.012), V(s, a1, -0.07, y0 + 0.012), lin(C.line));
    }
    for (const v of [-(r - 0.25), r - 0.25]) {
      const innerAtT = isReversedStub ? v < 0 : v > 0;
      for (const q of sidePieces(trimAtT(s, innerAtT), Math.sign(v))) band(q, v - 0.06, v + 0.06, y0 + 0.012, lin(C.line));
    }
    // walls with pillars and coping (none inside the Wuse II data)
    const wf = Math.max(s.from, 0);
    for (const sg of [-1, 1]) for (const q0 of sidePieces({ ...s, from: wf }, sg)) for (const [qa, qb] of openPieces(s, sg * wallV, q0.from, q0.to)) {
      const q = { ...q0, from: qa, to: qb };
      const len = q.to - q.from, c = V(s, q.from + len / 2, sg * wallV, y0 + H.verge + 0.9);
      B.box(c, s.d, len / 2, 0.9, p.wall / 2, lin(C.wall));
      B.box(V(s, q.from + len / 2, sg * wallV, y0 + H.verge + 1.85), s.d, len / 2, 0.05, p.wall / 2 + 0.05, lin(C.coping));
      for (let a = wf; a <= s.to; a += 6) if (a >= q.from - 1e-6 && a <= q.to + 1e-6) B.box(V(s, a, sg * wallV, y0 + H.verge + 1.0), s.d, 0.22, 1.0, 0.22, lin(C.coping));
      // a pillar closes each wall end at J1 and at Ahmadu Bello Way's opening
      if (opensAtJ1(s, sg) || q.from > q0.from + 1e-6 || q.to < q0.to - 1e-6) for (const a of [q.from, q.to]) if (a > wf + 1e-6 && a < s.to - 1e-6) B.box(V(s, a, sg * wallV, y0 + H.verge + 1.0), s.d, 0.22, 1.0, 0.22, lin(C.coping));
      // Wuse II: the wall goes on down as a retaining wall to the real ground of the south tile (wuse2-s1),
      // which falls up to 4.6 m below the link, so the corridor never floats over the tile
      if (world === 'wuse') B.box(V(s, q.from + len / 2, sg * wallV, y0 + H.verge - RETAINING_DEPTH / 2), s.d, len / 2, RETAINING_DEPTH / 2, p.wall / 2, lin(C.wall));
    }
    // Wuse II: the stub ends in a retaining face below the road (no wall above it: the road just ends)
    if (world === 'wuse' && s.stub) B.box(V(s, s.to + p.wall / 2, 0, y0 - RETAINING_DEPTH / 2), [-s.d[1], s.d[0]], HALF_WIDTH, RETAINING_DEPTH / 2, p.wall / 2, lin(C.wall));
    // trees on both verges, lights alternating
    for (let a = wf + 6; a < s.to - 3; a += 14) for (const sg of [-1, 1]) {
      const jitter = (hash(seed++) - 0.5) * 3, q = V(s, a + jitter, sg * (w + p.verge / 2), y0 + H.verge);
      const h = 2.6 + hash(seed++) * 1.6, rr = 1.8 + hash(seed++) * 1.1;
      if (inJ1(s, sg, a + jitter)) { seed++; continue; } // (same seed sequence: the other trees keep their look)
      if (inOpening(s, sg * (w + p.verge / 2), a + jitter, 3)) { seed++; continue; } // Ahmadu Bello Way crosses here
      if (Math.hypot(q.x - GATE_AT[0], q.z - GATE_AT[1]) < LINK_GATE.treeClear) { seed++; continue; } // clear of the gate's legs
      trees.push({ x:q.x, y:q.y, z:q.z, height:h + rr*1.5, yaw:hash(seed++)*6.28, model:seed%2 ? 'urban' : 'conifer' });
    }
    let alt = 0;
    for (let a = wf + 12; a < s.to - 2; a += 30, alt++) {
      const sg = alt % 2 ? 1 : -1, q = V(s, a, sg * (k + 0.5), y0 + H.sidewalk);
      if (inJ1(s, sg, a)) continue;
      if (inOpening(s, sg * (k + 0.5), a, 1.5)) continue;
      B.cyl(q.x, q.y, q.z, 0.08, 6.2, 6, lin(C.pole), 0.05);
      const head = V(s, a, sg * (k + 0.5) - sg * 1.1, y0 + H.sidewalk + 6.1);
      B.box(new THREE.Vector3((q.x + head.x) / 2, head.y + 0.05, (q.z + head.z) / 2), [-s.d[1], s.d[0]], 0.6, 0.04, 0.05, lin(C.pole));
      heads.box(head, s.d, 0.35, 0.06, 0.16, [1, 0.95, 0.8]);
    }
  }
  // Close outer-bend V-gaps where straight segments meet at an angle (D0: 50 deg turn, T: 30 deg bend).
  const fillBend = (pivot: XZ, dIn: XZ, dOut: XZ) => {
    const cross = dIn[0] * dOut[1] - dIn[1] * dOut[0];
    if (Math.abs(cross) < 1e-4) return;
    // Outer side of the bend is opposite the turn sign
    const sg = cross > 0 ? -1 : 1;
    const nIn: XZ = [-dIn[1] * sg, dIn[0] * sg];
    const nOut: XZ = [-dOut[1] * sg, dOut[0] * sg];
    const a0 = Math.atan2(nIn[1], nIn[0]);
    let da = Math.atan2(nOut[1], nOut[0]) - a0;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const steps = 6;
    const ringBand = (r0: number, r1: number, y: number, rgb: [number, number, number]) => {
      for (let i = 0; i < steps; i++) {
        const t0 = a0 + (da * i) / steps;
        const t1 = a0 + (da * (i + 1)) / steps;
        const pt = (ang: number, rad: number) => new THREE.Vector3(pivot[0] + Math.cos(ang) * rad, y, pivot[1] + Math.sin(ang) * rad);
        // wound to face up (y+): the other order faced down and was culled, leaving the bends unfilled (Wuse II Stage B)
        if (da < 0) B.quad(pt(t0, r0), pt(t0, r1), pt(t1, r1), pt(t1, r0), rgb);
        else B.quad(pt(t0, r0), pt(t1, r0), pt(t1, r1), pt(t0, r1), rgb);
      }
    };
    ringBand(0, r, y0 + H.road, lin(C.asphalt));
    ringBand(r, k, y0 + H.kerb, lin(C.kerb));
    ringBand(k, w, y0 + H.sidewalk, lin(C.walk));
    ringBand(w, g, y0 + H.verge, lin(C.verge));
    // Outer edge line arc across the bend
    ringBand(r - 0.31, r - 0.19, y0 + 0.012, lin(C.line));
  };
  if (world === 'wuse') {
    fillBend(segs[1].a0, segs[0].d, segs[1].d); // D0 turn
    fillBend(T, dK, dE); // Gate T bend
    // close the gap the two pieces' side walls leave on the outer side of the gate bend (wall and retaining wall)
    const [c0, c1] = gateBendClosure(), cl = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]), cd: XZ = [(c1[0] - c0[0]) / cl, (c1[1] - c0[1]) / cl];
    const cm = (y: number) => new THREE.Vector3((c0[0] + c1[0]) / 2, y, (c0[1] + c1[1]) / 2);
    B.box(cm(y0 + H.verge + 0.9), cd, cl / 2 + p.wall / 2, 0.9, p.wall / 2, lin(C.wall));
    B.box(cm(y0 + H.verge + 1.85), cd, cl / 2 + p.wall / 2, 0.05, p.wall / 2 + 0.05, lin(C.coping));
    B.box(cm(y0 + H.verge - RETAINING_DEPTH / 2), cd, cl / 2 + p.wall / 2, RETAINING_DEPTH / 2, p.wall / 2, lin(C.wall));
  } else {
    fillBend(T, dK, dE); // Gate T bend (estate side)
  }
  // open ground around the corridor (never inside the Wuse II data area)
  for (const s of segs) {
    const n: XZ = [-s.d[1], s.d[0]];
    const span = 70;
    let poly: XZ[] = [[s.a0[0] + s.d[0] * (s.from - 10) - n[0] * span, s.a0[1] + s.d[1] * (s.from - 10) - n[1] * span], [s.a0[0] + s.d[0] * (s.to + 10) - n[0] * span, s.a0[1] + s.d[1] * (s.to + 10) - n[1] * span], [s.a0[0] + s.d[0] * (s.to + 10) + n[0] * span, s.a0[1] + s.d[1] * (s.to + 10) + n[1] * span], [s.a0[0] + s.d[0] * (s.from - 10) + n[0] * span, s.a0[1] + s.d[1] * (s.from - 10) + n[1] * span]];
    if (groundClipZ != null) poly = clipZ(poly, groundClipZ);
    for (let i = 1; i + 1 < poly.length; i++) B.tri(new THREE.Vector3(poly[0][0], y0 - 0.25, poly[0][1]), new THREE.Vector3(poly[i + 1][0], y0 - 0.25, poly[i + 1][1]), new THREE.Vector3(poly[i][0], y0 - 0.25, poly[i][1]), lin(C.ground));
  }
  // The gate over the road at T is the owner's model (LinkGate.tsx; it replaced the plain arch on 16 Dec 2026).
  // Roadside Nigerian green-and-white steel-post signboard on the verge, LINK_GATE.boardBack along the Wuse II
  // side (dK) from T, clear of the gate's legs; it faces along that piece.
  const nK: XZ = [-dK[1], dK[0]];
  const signV = w + 1.15;
  const board: XZ = [T[0] - dK[0] * LINK_GATE.boardBack + nK[0] * signV, T[1] - dK[1] * LINK_GATE.boardBack + nK[1] * signV];
  for (const dv of [-0.95, 0.95]) B.cyl(board[0] + nK[0] * dv, y0, board[1] + nK[1] * dv, 0.07, 2.9, 8, lin(C.pole), 0.07);
  B.box(new THREE.Vector3(board[0], y0 + 2.15, board[1]), [nK[0], nK[1]], 1.45, 0.72, 0.06, lin('#008751'));
  return { trees, main: B.geometry(), heads: heads.geometry(), board: { at: board, along: dK, y: y0 + 2.15 } };
}

function signTexture(text: string, sub: string) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 256;
  const x = c.getContext('2d')!;
  // High-visibility Nigerian highway green-and-white signboard
  x.fillStyle = '#006b3f'; x.fillRect(0, 0, 768, 256);
  x.fillStyle = '#ffffff'; x.fillRect(10, 10, 748, 236);
  x.fillStyle = '#008751'; x.fillRect(18, 18, 732, 220);
  // Top Nigerian green-white-green ribbon
  x.fillStyle = '#008751'; x.fillRect(334, 28, 33, 18);
  x.fillStyle = '#ffffff'; x.fillRect(367, 28, 34, 18);
  x.fillStyle = '#008751'; x.fillRect(401, 28, 33, 18);
  x.strokeStyle = '#ffffff'; x.lineWidth = 2; x.strokeRect(334, 28, 100, 18);
  x.fillStyle = '#ffffff'; x.textAlign = 'center';
  x.font = '800 42px system-ui, sans-serif'; x.fillText(text, 384, 128);
  x.fillStyle = '#e8f5ee';
  x.font = '700 26px system-ui, sans-serif'; x.fillText(sub, 384, 188);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** The link in a world. Wuse II: Abuja frame as is. Abuja Estate: placed with the estate frame. */
export const LinkRoad: React.FC<{ world: 'wuse' | 'estate'; groundClipZ?: number | null; shadows?: boolean; terrainAt?: (x: number, z: number) => number | null }> = ({ world, groundClipZ = null, shadows = true, terrainAt }) => {
  const built = useMemo(() => {
    const b = buildLink(world, groundClipZ, terrainAt ?? null);
    const toWorld = new THREE.Matrix4();
    if (world === 'estate') {
      const { origin: P, right: R, forward: F } = ESTATE_FRAME;
      // x = R·(X − P), z = −F·(X − P), y = Y − DY (a proper rotation: det = +1)
      toWorld.set(R[0], 0, R[1], -(R[0] * P[0] + R[1] * P[1]), 0, 1, 0, -ESTATE_DY, -F[0], 0, -F[1], F[0] * P[0] + F[1] * P[1], 0, 0, 0, 1);
    }
    for (const t of b.trees) {
      const p = new THREE.Vector3(t.x,t.y,t.z).applyMatrix4(toWorld);
      t.x = p.x; t.y = p.y; t.z = p.z;
    }
    b.main.applyMatrix4(toWorld); b.heads.applyMatrix4(toWorld);
    // signs: the double-sided roadside steel-post signboard on the verge (the arch beam that carried a second
    // pair went with the arch; the owner's gate keeps its own face clear)
    const roadSign = new THREE.PlaneGeometry(2.8, 1.35);
    const specs = [
      { tex: signTexture('WELCOME TO ABUJA ESTATE', 'ESTATE LINK ROAD · DRIVE SAFELY'), face: 1 }, // seen when driving from Wuse II into Abuja Estate
      { tex: signTexture('WELCOME TO WUSE II — ABUJA', 'DOKOLO CLOSE · FCT ABUJA'), face: -1 },   // seen when leaving Abuja Estate into Wuse II
    ];
    const faces: THREE.Mesh[] = [];
    for (const { tex, face } of specs) {
      const back = face > 0 ? [-b.board.along[0], -b.board.along[1]] : b.board.along; // faces travellers coming toward the gate
      const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
      const vergeMesh = new THREE.Mesh(roadSign, mat);
      vergeMesh.name = face > 0 ? 'sign-roadside-abuja-estate' : 'sign-roadside-wuse-2';
      const sx = b.board.at[0] + back[0] * 0.08;
      const sz = b.board.at[1] + back[1] * 0.08;
      vergeMesh.position.set(sx, b.board.y, sz);
      vergeMesh.lookAt(sx + back[0] * 5, b.board.y, sz + back[1] * 5);
      vergeMesh.applyMatrix4(toWorld);
      faces.push(vergeMesh);
    }
    return { ...b, faces, roadSign };
  }, [world, groundClipZ]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    built.main.dispose();
    built.heads.dispose();
    built.roadSign.dispose();
    const seenMats = new Set<THREE.Material>();
    built.faces.forEach((f) => {
      const mat = f.material as THREE.MeshBasicMaterial;
      if (!seenMats.has(mat)) {
        seenMats.add(mat);
        mat.map?.dispose();
        mat.dispose();
      }
    });
  }, [built]);
  return (
    <group name="estate-link">
      <UploadedTrees sites={built.trees} />
      <mesh geometry={built.main} castShadow={shadows} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.92} metalness={0.02} />
      </mesh>
      <mesh geometry={built.heads}>
        <meshStandardMaterial color="#fff6d8" emissive="#ffe9b0" emissiveIntensity={0.6} />
      </mesh>
      {built.faces.map((m, i) => <primitive key={i} object={m} />)}
    </group>
  );
};

/** Half-width of the link corridor (for scenery and tests). */
export const LINK_HALF_WIDTH = HALF_WIDTH;
