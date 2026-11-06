/**
 * Boutique facade assembled from the user-supplied reference "Niger Life building 001.glb"
 * (dev viewer only). Pure functions, no three.js (tests/geo/glb-boutique.test.ts).
 *
 * The GLB is a modular kit, not a finished building: 3 m wide ground-floor walls (rusticated stone:
 * plain, door, windows), ground-floor corner pillars, 3 m upper-floor walls (ochre stucco: plain,
 * one large window, two windows), quoin pilasters, a 3 m modillion cornice ("trimm") and roof
 * props. Its six materials are flat colours with no textures. The file is parsed once; its modules
 * are placed along the walls of one real footprint, scaled to the recorded storey height and to a
 * whole number of modules per wall, and merged into a few meshes (no per-building GLB copies).
 *
 * Geography: the rusticated ground-floor face stands exactly on the OSM footprint outline; the
 * upper floor and cornice step back inside it, as in the kit. Storeys = OSM building:levels
 * (3.2 m each); the cornice is the parapet the massing already adds above them (ARTISTIC). Nothing
 * stands outside the footprint except the entrance steps, which are kept off road surfaces.
 *
 * Distance detail: `lod: 'far'` builds a light version for viewing from afar (no roof props, no
 * frames, glass rooms or quoin pilasters, the modillion cornice as a plain stepped band).
 */
import {
  LAYER, PLINTH, addPolygon, hexRgb, len, norm3, offsetRing, orient, outward, packGround, packStyle, sub, triangulate,
  type BuildOptions, type KitBuilding, type Massing, type MeshArrays, type V3, type XZ,
} from './buildingKit.ts';
import { boxK, quadS, type SimpleMesh } from './meshOps.ts';
import { FAMILIES } from './familyPresets.ts';
import type { GlbInfo } from './glbFile.ts';

export { parseGlb, type GlbInfo, type GlbModule, type GlbPrimitive } from './glbFile.ts';

/** PBR replacement of the GLB's six flat proxy colours (ARTISTIC; documented in the style kit). */
export const GLB_MATERIALS = {
  stone: { tint: FAMILIES.boutique.stone, layer: LAYER[FAMILIES.boutique.stoneLayer], note: 'proxy_mat_stone → cast stone: grey_plaster grain (CC0), sunlit warm grey' },
  yellow: { tint: FAMILIES.boutique.wall!, layer: LAYER.stucco, note: 'proxy_mat_yellow → ochre stucco: white_stucco_02 (CC0) tinted to the GLB hue' },
  grey: { colour: [0.146, 0.146, 0.146] as V3, note: 'proxy_mat_grey → painted aluminium frames and doors (the GLB value, linear), semi-matt metal' },
  reflective: { note: 'proxy_mat_general_reflective → glazing: the viewer glass material (environment reflections, Fresnel)' },
};

export interface GlbFacadeOut { walls: MeshArrays; roofs: MeshArrays; metal: SimpleMesh; glass: SimpleMesh; interior: SimpleMesh }
export interface GlbFacadeReport {
  modules: Record<string, number>; triangles: number; edges: { length: number; ground: number; upper: number; scaleGround: number; scaleUpper: number }[];
  storeyScale: number; steps: number; stepsSkipped: number; props: number; frontLine: 'footprint'; notes: string[]; lod: 'near' | 'far';
}

const FL = { geo: 16, granite: 32, art: 256 };
/** Local z of the rusticated ground-floor face: every wall module shares this origin, as in the kit. */
const FACE_Z = 0.56;

/**
 * Place the kit on footprint b (massing m: storeys, storey height, eave, top) and merge it.
 * Uses ground_floor_wall_01/02/03, ground_floor_pillar, middle_floor_wall_01/02/03,
 * middle_floor_pillar, trimm and low roof props (nothing taller than the parapet).
 */
export function assembleGlbFacade(b: KitBuilding, m: Massing, opt: BuildOptions, glb: GlbInfo, out: GlbFacadeOut, lod: 'near' | 'far' = 'near'): GlbFacadeReport {
  const far = lod === 'far';
  const f = orient(b.footprint);
  const n = f.length;
  const floor0 = m.floor0, sH = m.storeyHeight;
  const base = Math.min(...f.map(([x, z]) => opt.groundY(x, z))) - 0.3;
  const vb = base - floor0;
  const st = m.style;
  const seed = (b.osmId % 997) / 1000;
  const onRoad = opt.onRoadSurface ?? (() => false);
  const sy = sH / 3; // modules are 3 m tall; storeys are 3.2 m (OSM levels)
  const report: GlbFacadeReport = { modules: {}, triangles: 0, edges: [], storeyScale: sy, steps: 0, stepsSkipped: 0, props: 0, frontLine: 'footprint', notes: [], lod };
  const mod = (name: string) => { const g = glb.modules.get(name); if (!g) throw new Error(`GLB module missing: ${name}`); return g; };
  const stoneT = hexRgb(GLB_MATERIALS.stone.tint), ochreT = hexRgb(GLB_MATERIALS.yellow.tint), trimT = hexRgb(st.trim);
  const p1 = [sH, m.storeys, packGround(st), packStyle(st)];
  const convex = f.map((a, i) => { const p = f[(i - 1 + n) % n], c = f[(i + 1) % n]; return (a[0] - p[0]) * (c[1] - a[1]) - (a[1] - p[1]) * (c[0] - a[0]) > 0; }); // at vertex i
  const pierW = 0.55;
  const triCount = (dst: { index: number[] }, before: number) => { report.triangles += (dst.index.length - before) / 3; };

  let perimeter = 0;
  f.forEach((a, i) => {
    const bb = f[(i + 1) % n];
    const L = len(sub(bb, a));
    if (L < 2) return;
    const o = outward(a, bb);
    const N: V3 = [o[0], 0, o[1]];
    const T: V3 = norm3([bb[0] - a[0], 0, bb[1] - a[1]]);
    const u0w = perimeter;
    perimeter += L;
    const P = (u: number, v: number, d: number): V3 => [a[0] + T[0] * u - N[0] * d, floor0 + v, a[1] + T[2] * u - N[2] * d];
    const kitAttrs = (tint: V3, layer: number, extra: number) => (p: V3) => {
      const du = (p[0] - a[0]) * T[0] + (p[2] - a[1]) * T[2];
      return { uv: [du, p[1] - floor0] as [number, number], uv2: [u0w + du, p[1] - floor0] as [number, number], p1, p2: [1000, -10, layer * 16 + st.plinthLayer + seed, FL.geo + FL.art + extra], tint, trim: trimT };
    };
    /**
     * One module instance: local x along the wall (mirrored, so the mapping is a rotation), y up,
     * z out of the wall (flip: the module faces −z, as the corner pillars do).
     */
    const place = (name: string, uc: number, v0: number, sx: number, syM: number, flip = false, zFace = FACE_Z) => {
      const g = mod(name);
      report.modules[name] = (report.modules[name] ?? 0) + 1;
      for (const pr of g.prims) {
        const isStone = pr.material === 'proxy_mat_stone', isYellow = pr.material === 'proxy_mat_yellow';
        const isGlass = pr.material === 'proxy_mat_general_reflective';
        if (far && !isStone && !isYellow && !isGlass) continue; // frames and doors: near only
        const W = (x: number, y: number, z: number): V3 => {
          const lx = flip ? -x : x, lz = flip ? -z : z, zf = flip ? -zFace : zFace;
          return P(uc - lx * sx, v0 + y * syM, -(lz - zf));
        };
        const Nw = (x: number, y: number, z: number): V3 => {
          const lx = flip ? -x : x, lz = flip ? -z : z;
          const nx = lx / sx, ny = y / syM; // inverse-transpose of the scale
          return norm3([-T[0] * nx + N[0] * lz, ny, -T[2] * nx + N[2] * lz]);
        };
        const pos = pr.position, nor = pr.normal, idx = pr.index;
        report.triangles += idx.length / 3;
        if (isStone || isYellow) {
          const dst = out.walls, base0 = dst.position.length / 3;
          const at = isStone ? kitAttrs(stoneT, GLB_MATERIALS.stone.layer, 0) : kitAttrs(ochreT, GLB_MATERIALS.yellow.layer, 0);
          for (let k = 0; k < pos.length; k += 3) {
            const p = W(pos[k], pos[k + 1], pos[k + 2]);
            const nw = Nw(nor[k], nor[k + 1], nor[k + 2]);
            // Texture projected on the dominant plane (metres), tangent along its u axis.
            let tg: V3, uv2: [number, number];
            if (Math.abs(nw[1]) > 0.7) { tg = T; uv2 = [p[0] * T[0] + p[2] * T[2], p[0] * N[0] + p[2] * N[2]]; }
            else { tg = norm3([nw[2], 0, -nw[0]]); uv2 = [p[0] * tg[0] + p[2] * tg[2], p[1] - floor0]; }
            const bit = [nw[1] * tg[2] - nw[2] * tg[1], nw[2] * tg[0] - nw[0] * tg[2], nw[0] * tg[1] - nw[1] * tg[0]];
            const w = Math.abs(nw[1]) > 0.7 ? (bit[0] * N[0] + bit[2] * N[2] >= 0 ? 1 : -1) : (bit[1] >= 0 ? 1 : -1);
            const A = at(p);
            dst.position.push(...p); dst.normal.push(...nw); dst.uv.push(...A.uv); dst.uv2.push(...uv2); dst.tangent.push(tg[0], tg[1], tg[2], w);
            dst.p1.push(...A.p1); dst.p2.push(...A.p2); dst.tint.push(...A.tint); dst.trim.push(...A.trim);
          }
          for (let k = 0; k < idx.length; k++) dst.index.push(base0 + idx[k]);
        } else {
          // Far: glass panes become plain dark wall-coloured panels (no reflections or rooms needed).
          const dst = isGlass ? (far ? out.metal : out.glass) : out.metal, base0 = dst.position.length / 3;
          const col: V3 = isGlass ? (far ? [0.03, 0.035, 0.04] : [0.8, 0.9, 0.92]) : GLB_MATERIALS.grey.colour;
          for (let k = 0; k < pos.length; k += 3) { dst.position.push(...W(pos[k], pos[k + 1], pos[k + 2])); dst.normal.push(...Nw(nor[k], nor[k + 1], nor[k + 2])); dst.color.push(...col); }
          for (let k = 0; k < idx.length; k++) dst.index.push(base0 + idx[k]);
          if (isGlass && !far) {
            // Dim room behind the glass (the kit has none: it would show the hollow modules).
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, zg = -Infinity;
            for (let k = 0; k < pos.length; k += 3) { x0 = Math.min(x0, pos[k]); x1 = Math.max(x1, pos[k]); y0 = Math.min(y0, pos[k + 1]); y1 = Math.max(y1, pos[k + 1]); zg = Math.max(zg, pos[k + 2]); }
            const zb = zg - 0.7, dim: V3 = [0.03, 0.028, 0.026], side: V3 = [0.024, 0.022, 0.021];
            quadS(out.interior, [W(x0, y0, zb), W(x1, y0, zb), W(x1, y1, zb), W(x0, y1, zb)], N, dim);
            quadS(out.interior, [W(x0, y0, zg), W(x0, y0, zb), W(x0, y1, zb), W(x0, y1, zg)], T, side);
            quadS(out.interior, [W(x1, y0, zg), W(x1, y0, zb), W(x1, y1, zb), W(x1, y1, zg)], [-T[0], 0, -T[2]], side);
            quadS(out.interior, [W(x0, y1, zg), W(x1, y1, zg), W(x1, y1, zb), W(x0, y1, zb)], [0, -1, 0], side);
            quadS(out.interior, [W(x0, y0, zg), W(x1, y0, zg), W(x1, y0, zb), W(x0, y0, zb)], [0, 1, 0], side);
          }
        }
      }
    };
    const roadFacing = m.roadFacing.includes(i);
    // Granite plinth under the ground-floor modules, flush with the footprint line (ARTISTIC addition).
    let t0 = out.walls.index.length;
    boxK(out.walls, P(0, vb, 0), [T[0] * L, 0, T[2] * L], [0, PLINTH - vb, 0], [-N[0] * 0.76, 0, -N[2] * 0.76], kitAttrs(hexRgb('#9C978F'), LAYER.granite, FL.granite), true);
    triCount(out.walls, t0);
    // Ground floor: corner pillar at a convex start corner (its finished side faces the previous wall),
    // then whole 3 m modules up to where the next wall's pillar begins.
    const startPillar = convex[i], endPillar = convex[(i + 1) % n];
    const g0 = startPillar ? 1.0 : 0, g1 = L - (endPillar ? 0.96 : 0);
    const nG = Math.max(1, Math.round((g1 - g0) / 3)), sxG = (g1 - g0) / (3 * nG);
    if (startPillar) place('ground_floor_pillar', 0.51, PLINTH, 1, sH / 3.0685, true, -0.7585);
    const doors: number[] = [];
    for (let k = 0; k < nG; k++) {
      const uc = g0 + (k + 0.5) * 3 * sxG;
      // Pattern (ARTISTIC): on road-facing walls an entrance every six modules, blank stone between units.
      const kind = roadFacing && nG >= 4 && k % 6 === 2 ? 'ground_floor_wall_01' : roadFacing && k % 6 === 5 ? 'ground_floor_wall_02' : 'ground_floor_wall_03';
      if (kind === 'ground_floor_wall_01') doors.push(uc);
      place(kind, uc, PLINTH, sxG, sy);
    }
    // Upper floors: stucco modules between the corner piers, quoin pilasters at every second joint.
    const m0 = startPillar ? pierW - 0.02 : 0, m1 = L - (endPillar ? pierW - 0.02 : 0);
    const nM = Math.max(1, Math.round((m1 - m0) / 3)), sxM = (m1 - m0) / (3 * nM);
    for (let s = 1; s < m.storeys; s++) {
      const v0 = PLINTH + s * sH;
      for (let k = 0; k < nM; k++) {
        const uc = m0 + (k + 0.5) * 3 * sxM;
        const overDoor = doors.some((d) => Math.abs(d - uc) < 1.5 * sxM + 0.6);
        place(overDoor ? 'middle_floor_wall_03' : roadFacing && k % 6 === 5 ? 'middle_floor_wall_01' : 'middle_floor_wall_02', uc, v0, sxM, sy);
      }
      if (!far) for (let k = 2; k < nM; k += 2) place('middle_floor_pillar', m0 + k * 3 * sxM, v0, 1, sy);
    }
    // Cornice (the kit's modillion "trimm") as the parapet, between the corner piers.
    const nT = Math.max(1, Math.round((m1 - m0) / 3)), sxT = (m1 - m0) / (3 * nT);
    const eave = PLINTH + m.storeys * sH;
    const syT = (m.top - eave) / 1.0;
    if (!far) for (let k = 0; k < nT; k++) place('trimm', m0 + (k + 0.5) * 3 * sxT, eave, sxT, syT);
    else {
      // Far: the cornice's envelope as two stepped stone bands (same depth and height as "trimm").
      t0 = out.walls.index.length;
      const A = kitAttrs(stoneT, GLB_MATERIALS.stone.layer, 0);
      boxK(out.walls, P(m0, eave, 0.26), [T[0] * (m1 - m0), 0, T[2] * (m1 - m0)], [0, m.top - eave, 0], [-N[0] * 0.7, 0, -N[2] * 0.7], A);
      boxK(out.walls, P(m0, eave + (m.top - eave) * 0.55, 0.26 - 0.12), [T[0] * (m1 - m0), 0, T[2] * (m1 - m0)], [0, (m.top - eave) * 0.45, 0], [-N[0] * 0.12, 0, -N[2] * 0.12], A, true);
      triCount(out.walls, t0);
    }
    report.edges.push({ length: +L.toFixed(2), ground: nG, upper: nM, scaleGround: +sxG.toFixed(3), scaleUpper: +sxM.toFixed(3) });
    // Corner pier (stone, quoined) rising from the ground-floor pillar to the parapet: its outer
    // faces lie on the two footprint lines (ARTISTIC: the kit's corner quoins as one pier).
    if (startPillar) {
      t0 = out.walls.index.length;
      const v0 = PLINTH + sH, v1 = m.top;
      const core = kitAttrs(stoneT, GLB_MATERIALS.stone.layer, 0);
      boxK(out.walls, P(0.04, v0, 0.04), [T[0] * (pierW - 0.04), 0, T[2] * (pierW - 0.04)], [0, v1 - v0, 0], [-N[0] * (pierW - 0.04), 0, -N[2] * (pierW - 0.04)], core);
      for (let y = v0; !far && y < v1 - 0.05; y += 0.4) {
        const h = Math.min(0.37, v1 - y);
        boxK(out.walls, P(0, y, 0), [T[0] * pierW, 0, T[2] * pierW], [0, h, 0], [-N[0] * pierW, 0, -N[2] * pierW], core);
      }
      if (far) boxK(out.walls, P(0, v0, 0), [T[0] * pierW, 0, T[2] * pierW], [0, v1 - v0, 0], [-N[0] * pierW, 0, -N[2] * pierW], core);
      triCount(out.walls, t0);
    }
    // Entrance steps in front of each door (granite), unless they would reach a road surface.
    for (const uc of doors) {
      const W = 1.24 * sxG + 0.6, nS = Math.round(PLINTH / 0.15);
      let clear = true;
      for (let su = -W / 2; su <= W / 2 + 1e-6; su += 0.25) for (let d = 0.1; d <= nS * 0.3 + 0.3; d += 0.15) { const q = P(uc + su, 0, -d); if (onRoad(q[0], q[2])) clear = false; }
      if (!clear) { report.stepsSkipped++; continue; }
      t0 = out.walls.index.length;
      for (let k = 0; k < nS; k++) {
        const topV = PLINTH - k * 0.15, outD = (k + 1) * 0.3;
        boxK(out.walls, P(uc - W / 2, vb, -outD), [T[0] * W, 0, T[2] * W], [0, topV - vb, 0], [-N[0] * outD, 0, -N[2] * outD], kitAttrs(hexRgb('#BDB7AC'), LAYER.granite, FL.granite));
      }
      triCount(out.walls, t0);
      report.steps += nS;
    }
  });

  // Roof deck inside the cornice, and a few low props from the kit (all below the parapet top).
  const eave = PLINTH + m.storeys * sH;
  const inner = offsetRing(f, -0.9);
  const yD = floor0 + eave, deck = hexRgb('#9A968E');
  for (const [i0, i1, i2] of triangulate(inner)) {
    addPolygon(out.roofs, [inner[i0], inner[i1], inner[i2]].map(([x, z]) => [x, yD, z] as V3), [0, 1, 0], [1, 0, 0], [0, 0, -1], (p) => ({ uv: [p[0], -p[2]], p1: [1, 0, 0, 0], p2: [0, 0, 0, 0], tint: deck, trim: trimT }));
  }
  if (far) return report;
  // Props on the long axis of the roof, ≥ 1.5 m inside the cornice; tops stay below m.top.
  const long = f.map((a, i) => ({ a, b: f[(i + 1) % n], L: len(sub(f[(i + 1) % n], a)) })).sort((p, q) => q.L - p.L)[0];
  const dir = norm3([long.b[0] - long.a[0], 0, long.b[1] - long.a[1]]);
  const cx = f.reduce((s, p) => s + p[0], 0) / n, cz = f.reduce((s, p) => s + p[1], 0) / n;
  const props = ['air_vent_roof_a', 'rotating_chimney', 'air_vent_roof_b', 'air_vent_b', 'small_chimney_round'];
  const deckIn = offsetRing(f, -1.5);
  const insideRing = (p: XZ, r: XZ[]) => { let ins = false; for (let k = 0, j = r.length - 1; k < r.length; j = k++) { const [xi, zi] = r[k], [xj, zj] = r[j]; if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) ins = !ins; } return ins; };
  for (let k = -3; k <= 3; k++) {
    const name = props[(k + 3) % props.length];
    const g = mod(name);
    if (yD + g.max[1] > floor0 + m.top - 0.02) continue;
    const s = k * 9, side = (k % 2 ? 1 : -1) * 1.2;
    const at: XZ = [cx + dir[0] * s - dir[2] * side, cz + dir[2] * s + dir[0] * side];
    if (!insideRing(at, deckIn)) continue;
    for (const pr of g.prims) {
      const dst = out.metal, b0 = dst.position.length / 3;
      for (let q = 0; q < pr.position.length; q += 3) {
        const x = pr.position[q], y = pr.position[q + 1], z = pr.position[q + 2];
        dst.position.push(at[0] + dir[0] * x - dir[2] * z, yD + y, at[1] + dir[2] * x + dir[0] * z);
        const nx = pr.normal[q], ny = pr.normal[q + 1], nz = pr.normal[q + 2];
        dst.normal.push(dir[0] * nx - dir[2] * nz, ny, dir[2] * nx + dir[0] * nz);
        dst.color.push(0.2, 0.2, 0.21);
      }
      for (let q = 0; q < pr.index.length; q++) dst.index.push(b0 + pr.index[q]);
      report.triangles += pr.index.length / 3;
    }
    report.modules[name] = (report.modules[name] ?? 0) + 1;
    report.props++;
  }
  report.notes.push(`Storeys ${m.storeys} × ${sH.toFixed(2)} m from OSM building:levels; GLB modules scaled ${sy.toFixed(3)} vertically`);
  return report;
}
