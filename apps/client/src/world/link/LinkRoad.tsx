import { UploadedTrees, type TreeSite } from '../UploadedTrees';
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  ESTATE_DY, ESTATE_FRAME, HALF_WIDTH, LINK_Y, PROFILE, RETAINING_DEPTH, SEGMENTS, T, dE,
  type LinkSegment, type XZ,
} from './abujaLink';
import { J1_ALONG, LINK_J1_SIDE } from '../streetlife/estateRoads';
import { useLampPlace } from './estateFrame';
import { addLamps, followDaylight, glowAtNight, wetWithRain } from '../../engine/sky/nightLights';
import { lampsInBoxes } from '../sky/WorldSky';

/**
 * Abuja Estate's entrance road, from T (12 m in from the real street's centreline) to the main street. The mouth out to the street is
 * drawn with that street's own section (estateMouth.ts). One geometry, three draw calls: everything vertex-coloured, lamp heads
 * (emissive), and the signs.
 *
 * Cross-section (PROFILE): 7 m carriageway with centre dashes and edge lines, kerbs, 2.4 m sidewalks, grass verges with trees and
 * streetlights, and rendered walls at the corridor's edge.
 */
const BOARD_IN = 9;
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

function buildLink() {
  const trees: TreeSite[] = [];
  const B = new Builder(), heads = new Builder();
  const y0 = LINK_Y, p = PROFILE, H = p.heights;
  // meet RoadCorridor at s = -40 with a 0.2 m overlap (zero crack)
  const segs: LinkSegment[] = SEGMENTS.map((s) => ({ ...s, to: s.to - 7.8 }));
  const V = (s: LinkSegment, a: number, v: number, y: number) => {
    const X = s.a0[0] + s.d[0] * a - s.d[1] * v, Z = s.a0[1] + s.d[1] * a + s.d[0] * v;
    return new THREE.Vector3(X, y, Z);
  };
  const band = (s: LinkSegment, v0: number, v1: number, y: number, rgb: [number, number, number], step = 12) => {
    for (let a = s.from; a < s.to; a += step) {
      const a1 = Math.min(s.to, a + step);
      B.quad(V(s, a, v0, y), V(s, a, v1, y), V(s, a1, v1, y), V(s, a1, v0, y), rgb);
    }
  };
  const side = (s: LinkSegment, v: number, yb: number, yt: number, rgb: [number, number, number], flip: boolean) => {
    { const a0 = s.from, a1 = s.to;
      if (flip) B.quad(V(s, a0, v, yb), V(s, a0, v, yt), V(s, a1, v, yt), V(s, a1, v, yb), rgb);
      else B.quad(V(s, a1, v, yb), V(s, a1, v, yt), V(s, a0, v, yt), V(s, a0, v, yb), rgb);
    }
  };
  const r = p.road, k = r + p.kerb, w = k + p.sidewalk, g = w + p.verge, wallV = HALF_WIDTH - p.wall / 2;
  let seed = 37;
  // Abuja Estate: the estate piece's left side opens at J1, where the estate's Back Lane joins (estateRoads.ts
  // draws the junction there). A side's pieces: the whole segment, or the two parts either side of J1.
  const opensAtJ1 = (s: LinkSegment, sg: number) => s.side === 'estate' && sg === LINK_J1_SIDE;
  const sidePieces = (s: LinkSegment, sg: number): LinkSegment[] =>
    opensAtJ1(s, sg) ? [{ ...s, to: Math.min(s.to, J1_ALONG.a0) }, { ...s, from: Math.max(s.from, J1_ALONG.a1) }].filter((q) => q.to > q.from) : [s];
  const inJ1 = (s: LinkSegment, sg: number, a: number) => opensAtJ1(s, sg) && a > J1_ALONG.a0 - 1 && a < J1_ALONG.a1 + 1;
  for (const s of segs) {
    // surfaces (left and right of the centreline); inside the data only the carriageway and sidewalks
    band(s, -r, r, y0 + H.road, lin(C.asphalt));
    for (const sg of [-1, 1]) {
      for (const segSide of sidePieces(s, sg)) {
        band(segSide, sg < 0 ? -k : r, sg < 0 ? -r : k, y0 + H.kerb, lin(C.kerb));
        band(segSide, sg < 0 ? -w : k, sg < 0 ? -k : w, y0 + H.sidewalk, lin(C.walk));
        band(segSide, sg < 0 ? -g : w, sg < 0 ? -w : g, y0 + H.verge, lin(C.verge));
      }
    }
    for (const q of sidePieces(s, -1)) side(q, -r, y0, y0 + H.kerb, lin(C.kerb), true);
    side(s, r, y0, y0 + H.kerb, lin(C.kerb), false);
    // markings: centre dashes and edge lines
    for (let a = s.from + 1; a < s.to - 2; a += 9) {
      const a1 = Math.min(s.to - 0.5, a + 3.0);
      B.quad(V(s, a, -0.07, y0 + 0.012), V(s, a, 0.07, y0 + 0.012), V(s, a1, 0.07, y0 + 0.012), V(s, a1, -0.07, y0 + 0.012), lin(C.line));
    }
    for (const v of [-(r - 0.25), r - 0.25]) {
      for (const q of sidePieces(s, Math.sign(v))) band(q, v - 0.06, v + 0.06, y0 + 0.012, lin(C.line));
    }
    // walls with pillars and coping
    const wf = s.from;
    for (const sg of [-1, 1]) for (const q of sidePieces(s, sg)) {
      const len = q.to - q.from, c = V(s, q.from + len / 2, sg * wallV, y0 + H.verge + 0.9);
      B.box(c, s.d, len / 2, 0.9, p.wall / 2, lin(C.wall));
      B.box(V(s, q.from + len / 2, sg * wallV, y0 + H.verge + 1.85), s.d, len / 2, 0.05, p.wall / 2 + 0.05, lin(C.coping));
      for (let a = wf; a <= s.to; a += 6) if (a >= q.from - 1e-6 && a <= q.to + 1e-6) B.box(V(s, a, sg * wallV, y0 + H.verge + 1.0), s.d, 0.22, 1.0, 0.22, lin(C.coping));
      // a pillar closes each wall end at J1
      if (opensAtJ1(s, sg)) for (const a of [q.from, q.to]) if (a > wf + 1e-6 && a < s.to - 1e-6) B.box(V(s, a, sg * wallV, y0 + H.verge + 1.0), s.d, 0.22, 1.0, 0.22, lin(C.coping));
      // the wall goes on down as a retaining wall, past the bank outside it
      B.box(V(s, q.from + len / 2, sg * wallV, y0 + H.verge - RETAINING_DEPTH / 2), s.d, len / 2, RETAINING_DEPTH / 2, p.wall / 2, lin(C.wall));
    }
    // trees on both verges, lights alternating
    for (let a = wf + 6; a < s.to - 3; a += 14) for (const sg of [-1, 1]) {
      const jitter = (hash(seed++) - 0.5) * 3, q = V(s, a + jitter, sg * (w + p.verge / 2), y0 + H.verge);
      const h = 2.6 + hash(seed++) * 1.6, rr = 1.8 + hash(seed++) * 1.1;
      if (inJ1(s, sg, a + jitter)) { seed++; continue; } // (same seed sequence: the other trees keep their look)
      trees.push({ x:q.x, y:q.y, z:q.z, height:h + rr*1.5, yaw:hash(seed++)*6.28, model:seed%2 ? 'urban' : 'conifer' });
    }
    let alt = 0;
    for (let a = wf + 12; a < s.to - 2; a += 30, alt++) {
      const sg = alt % 2 ? 1 : -1, q = V(s, a, sg * (k + 0.5), y0 + H.sidewalk);
      if (inJ1(s, sg, a)) continue;
      B.cyl(q.x, q.y, q.z, 0.08, 6.2, 6, lin(C.pole), 0.05);
      const head = V(s, a, sg * (k + 0.5) - sg * 1.1, y0 + H.sidewalk + 6.1);
      B.box(new THREE.Vector3((q.x + head.x) / 2, head.y + 0.05, (q.z + head.z) / 2), [-s.d[1], s.d[0]], 0.6, 0.04, 0.05, lin(C.pole));
      heads.box(head, s.d, 0.35, 0.06, 0.16, [1, 0.95, 0.8]);
    }
  }
  // Roadside Nigerian green-and-white steel-post signboard on the verge, BOARD_IN metres inside the entrance
  const nE: XZ = [-dE[1], dE[0]];
  const signV = w + 1.15;
  const board: XZ = [T[0] + dE[0] * BOARD_IN + nE[0] * signV, T[1] + dE[1] * BOARD_IN + nE[1] * signV];
  for (const dv of [-0.95, 0.95]) B.cyl(board[0] + nE[0] * dv, y0, board[1] + nE[1] * dv, 0.07, 2.9, 8, lin(C.pole), 0.07);
  B.box(new THREE.Vector3(board[0], y0 + 2.15, board[1]), [nE[0], nE[1]], 1.45, 0.72, 0.06, lin('#008751'));
  return { trees, main: B.geometry(), heads: heads.geometry(), board: { at: board, along: dE, y: y0 + 2.15 } };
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

/** The estate's entrance road, in the estate's coordinates. */
export const LinkRoad: React.FC<{ shadows?: boolean }> = ({ shadows = true }) => {
  const placeLamps = useLampPlace();
  const built = useMemo(() => {
    const b = buildLink();
    const toWorld = new THREE.Matrix4();
    {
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
      { tex: signTexture('WELCOME TO ABUJA ESTATE', 'SANI ABACHA WAY · WUSE II'), face: 1 }, // seen when driving from Wuse II into Abuja Estate
      { tex: signTexture('WUSE II, ABUJA', 'DRIVE SAFELY'), face: -1 },   // seen when leaving Abuja Estate into Wuse II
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
  }, []);
  const road = useRef<THREE.MeshStandardMaterial>(null), lamps = useRef<THREE.MeshStandardMaterial>(null);
  useEffect(() => {
    const undo = [addLamps(placeLamps(lampsInBoxes(built.heads, 30))), wetWithRain(road.current!, 0.5), glowAtNight(lamps.current!, 2.2, 0.15), ...built.faces.map((f) => followDaylight(f.material as THREE.MeshBasicMaterial, 0.6))];
    return () => undo.forEach((u) => u());
  }, [built, placeLamps]);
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
        <meshStandardMaterial ref={road} vertexColors roughness={0.92} metalness={0.02} />
      </mesh>
      <mesh geometry={built.heads}>
        <meshStandardMaterial ref={lamps} color="#fff6d8" emissive="#ffe9b0" emissiveIntensity={0.6} />
      </mesh>
      {built.faces.map((m, i) => <primitive key={i} object={m} />)}
    </group>
  );
};

/** Half-width of the link corridor (for scenery and tests). */
export const LINK_HALF_WIDTH = HALF_WIDTH;
