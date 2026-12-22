import { physicsWorld } from '../../engine/physics/collision';
import { D0, ESTATE_DY, HALF_WIDTH, LINK_Y, PROFILE, T, abujaToEstate, corridorPolygons, dE, dK, estateToAbuja, linkHeightAt, onLink, onLinkRoad, onMouth, onMouthRoad, onWuseLink, SEGMENTS, type XZ } from './abujaLink';
import { ESTATE_OUTLINE } from './estatePad';
import { J1_ALONG, LINK_J1_SIDE } from '../streetlife/estateRoads';
import { CITY_GATE_BASE_Y, CITY_GATE_TOP_Y, cityGateLegs } from './cityGatePlace';

/**
 * Abuja Estate's entrance road in the physics of the side the player is on. Called after that side's own registration;
 * everything is removed by physicsWorld.clear().
 */
const WALL_H = 1.95, ESTATE_WALL_H = 2.4;

function inside(poly: XZ[], x: number, z: number) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (poly[i][1] > z !== poly[j][1] > z && x < ((poly[j][0] - poly[i][0]) * (z - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c;
  return c;
}
/** The estate's walls seen from outside (Abuja frame): its outline, open only across the entrance road at T. */
export function estateOuterWalls(): [XZ, XZ][] {
  const out: [XZ, XZ][] = [];
  ESTATE_OUTLINE.forEach((poly, k) => poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 2)), at = (t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    let from = -1;
    for (let q = 0; q <= n; q++) {
      const m = at((q + 0.5) / n), along = (m[0] - T[0]) * dE[0] + (m[1] - T[1]) * dE[1];
      const wall = q < n && Math.abs(along) > 0.4 && !ESTATE_OUTLINE.some((p, o) => o !== k && inside(p, m[0], m[1]));
      if (wall && from < 0) from = q;
      if (!wall && from >= 0) { out.push([at(from / n), at(q / n)]); from = -1; }
    }
  }));
  return out;
}

/** Wuse II: the estate's walls, the stub of its entrance road up to where its own side takes over, and the city gate's legs. */
export function registerLinkWuse() {
  physicsWorld.boundsExtensions = corridorPolygons('wuse');
  estateOuterWalls().forEach(([a, b], i) => physicsWorld.addSegment(`estate_outer_${i}`, a, b, PROFILE.wall, LINK_Y - 14, LINK_Y + ESTATE_WALL_H, 'Wall'));
  cityGateLegs().forEach((leg, i) => physicsWorld.addPolygon(`city_gate_leg_${i}`, leg, CITY_GATE_BASE_Y - 4, CITY_GATE_TOP_Y, 'Gate'));
  const ground = physicsWorld.groundSampler, floor = physicsWorld.cameraFloor;
  const own = (x: number, z: number) => { const l = onWuseLink(x, z); return l ? linkHeightAt(l.v) : null; };
  physicsWorld.groundSampler = (x, z) => own(x, z) ?? (ground ? ground(x, z) : 0);
  physicsWorld.cameraFloor = (x, z) => { const g = own(x, z); return g != null ? g + 0.45 : floor ? floor(x, z) : -Infinity; };
}
/** Drivable test including the entrance road's first metres and its mouth, also before the mouth's tile has loaded (Wuse II world coordinates). */
export const withLinkRoad = (fn: (x: number, z: number) => boolean) => (x: number, z: number) => fn(x, z) || onLinkRoad(x, z) || onMouthRoad(x, z);

/**
 * Abuja Estate (its own coordinates; its physics frame is the street frame, which on the straight entrance road is the world
 * frame itself). `streetS` maps a world point to its street s. The mouth out to the street is walkable here too, so the
 * player is never held at T while Wuse II gets ready.
 */
export function registerLinkEstate(streetS: (x: number, z: number) => number, estateOwns: (x: number, z: number) => boolean = () => false) {
  const toEstate = (p: XZ): XZ => abujaToEstate(p[0], p[1]);
  const inner = HALF_WIDTH - PROFILE.wall, Q = (a: number, v: number): XZ => toEstate([D0[0] + dK[0] * a - dK[1] * v, D0[1] + dK[1] * a + dK[0] * v]), P = (a: number, v: number): XZ => toEstate([T[0] + dE[0] * a - dE[1] * v, T[1] + dE[1] * a + dE[0] * v]);
  physicsWorld.boundsExtensions = [...corridorPolygons('estate').map((poly) => poly.map(toEstate)), [Q(0, -inner), P(0.5, -inner), P(0.5, inner), Q(0, inner)]];
  const v = HALF_WIDTH - PROFILE.wall / 2, base = PROFILE.heights.verge;
  let n = 0;
  for (const s of SEGMENTS) for (const sg of [-1, 1]) {
    // the left wall opens at J1, where the estate's Back Lane joins (estateRoads.ts)
    const pieces: [number, number][] = sg === LINK_J1_SIDE ? [[s.from, J1_ALONG.a0], [J1_ALONG.a1, s.to]] : [[s.from, s.to]];
    for (const [a0, a1] of pieces) physicsWorld.addSegment(`link_wall_${n++}`, P(a0, sg * v), P(a1, sg * v), PROFILE.wall, base - 1, base + WALL_H, 'Wall');
  }
  const ground = physicsWorld.groundSampler;
  physicsWorld.groundSampler = (x, z) => {
    // behind the estate street (s = -40 join): the entrance road, except where the estate roads own the ground (J1)
    if (z > 39.8 && streetS(x, z) < -39.8 && !estateOwns(x, z)) {
      const [X, Z] = estateToAbuja(x, z), l = onLink(X, Z);
      if (l) return linkHeightAt(l.v) - ESTATE_DY;
      if (onMouth(X, Z)) return 0; // level with the estate (estatePad.ts)
    }
    return ground ? ground(x, z) : 0;
  };
  return { walls: n };
}
