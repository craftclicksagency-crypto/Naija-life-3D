import * as THREE from 'three';
import { GeometryBatcher, localMatrix, meterBox, streetMatrix } from './batcher';
import { buildSolarLight } from './props';
import { at } from './landscape';
import type { TreeModel } from '../UploadedTrees';
import type { Job } from '../../engine/timeSlice';
import {
  ESTATE_ROAD_LIGHTS, ESTATE_ROAD_TREES, ESTATE_WALLS, HEIGHT, STUB_GATES, estateRoadMarkings, surfaceAt, type WallBox,
} from './estateRoads';

/**
 * The estate roads' furniture (Phase 1 Stage B), merged into the street's batcher: the perimeter and
 * compound walls (rendered plaster with pillars and coping, in short panels so they follow the curved
 * street frame), the steel gates closing the two stub roads, solar lights, verge trees and the road
 * markings. Positions come from estateRoads.ts; physics.ts registers the matching colliders.
 */

const PANEL = 3.2; // pillar spacing, as the original compound fence
const SINK = 0.25;
const groundY = (s: number, u: number) => HEIGHT[surfaceAt(s, u)];

function buildWall(b: GeometryBatcher, w: WallBox, gates: typeof STUB_GATES) {
  const alongS = w.s1 - w.s0 >= w.u1 - w.u0;
  const len = alongS ? w.s1 - w.s0 : w.u1 - w.u0;
  const thick = alongS ? w.u1 - w.u0 : w.s1 - w.s0;
  const cs = (w.s0 + w.s1) / 2, cu = (w.u0 + w.u1) / 2;
  // the gate opening in a closing wall
  const gate = w.style === 'gate' ? gates.find((g) => (alongS ? Math.abs(g.u - cu) < 1 : Math.abs(g.s - cs) < 1)) : undefined;
  const gateC = gate ? (alongS ? gate.s : gate.u) : 0;
  const start = alongS ? w.s0 : w.u0;
  const n = Math.max(1, Math.round(len / PANEL));
  const step = len / n;
  const yaw = alongS ? 0 : Math.PI / 2;
  const point = (t: number): [number, number] => (alongS ? [start + t, cu] : [cs, start + t]);
  for (let i = 0; i < n; i++) {
    const t0 = i * step, t1 = t0 + step, tm = (t0 + t1) / 2;
    const [s, u] = point(tm);
    const y = groundY(s, u);
    const inGate = gate && Math.abs(start + tm - gateC) < gate.width / 2;
    if (inGate) {
      // steel gate leaf: frame and vertical bars (closed; the road beyond is planned, Stage D)
      const m = streetMatrix(s, u, y, yaw);
      b.add('fenceMetal', meterBox(0.08, 0.08, step), localMatrix(m, 0, 0.15, 0));
      b.add('fenceMetal', meterBox(0.08, 0.08, step), localMatrix(m, 0, 2.1, 0));
      for (let k = 0; k < 14; k++) b.add('fenceMetal', meterBox(0.035, 2.0, 0.035), localMatrix(m, 0, 1.1, -step / 2 + (k + 0.5) * (step / 14)));
      continue;
    }
    // plaster panel (footed SINK m below the ground, which steps between surfaces) and its coping
    b.add('plasterWhite', meterBox(thick, w.h - 0.12 + SINK, step), streetMatrix(s, u, y + (w.h - 0.12 - SINK) / 2, yaw));
    b.add('pillar', meterBox(thick + 0.08, 0.12, step), streetMatrix(s, u, y + w.h - 0.06, yaw));
  }
  // pillars at the panel joints (and both ends)
  for (let i = 0; i <= n; i++) {
    const [s, u] = point(i * step);
    const y = groundY(s, u);
    b.add('pillar', meterBox(thick + 0.2, w.h + 0.25 + SINK, 0.45), streetMatrix(s, u, y + (w.h + 0.25 - SINK) / 2, yaw));
  }
}

export function* estateRoadFurnitureJob(b: GeometryBatcher, tree: (p: THREE.Vector3, height: number, model: TreeModel) => void): Job {
  for (const w of ESTATE_WALLS) { buildWall(b, w, STUB_GATES); yield; }
  for (const l of ESTATE_ROAD_LIGHTS) buildSolarLight(b, l.s, l.u, groundY(l.s, l.u), 1, 8.2, l.yaw);
  for (const t of ESTATE_ROAD_TREES) tree(at(t.s, t.u, groundY(t.s, t.u)), t.height, t.model);
  for (const m of estateRoadMarkings()) b.add('roadPaint', meterBox(m.width, 0.01, m.length), streetMatrix(m.s, m.u, 0.006, m.yaw));
}
