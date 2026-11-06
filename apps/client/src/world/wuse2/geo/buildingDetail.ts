/**
 * GEO-3B.2 near-camera architectural detail as real geometry (dev viewer only). Pure functions,
 * no three.js (tests/geo/building-detail.test.ts).
 *
 * Truth levels: everything here is TYPICAL (window, door, shopfront, sill, burglar-bar, column,
 * step and coping types seen in the Abuja references) or ARTISTIC (exact sizes, curtains,
 * shutters, colours). The footprint, wall planes, recorded height and roof envelope are unchanged:
 * openings are cut into the existing walls; only sills (5 cm), plinth ledges (3 cm), floor bands
 * (3.5 cm), shop columns and sign bands (12 cm), steps and the existing eaves project beyond the
 * wall line. Nothing within 0.5 m of the ground is placed on a road surface or sidewalk (steps,
 * plinth ledges and shop columns are left out where a sidewalk meets the wall); sills project 5 cm;
 * eaves, soffits and sign bands above 2.4 m may overhang a sidewalk, as on real buildings.
 *
 * Two outputs per building:
 *  - near: walls with real openings, frames, glass, interiors, bars, doors, shutters, sills
 *    (shown within the near-detail distance; the shader facade is drawn beyond it);
 *  - always: masses that shape the silhouette at every distance (shop columns, sign bands,
 *    parapet coping), plus soffits and ridge caps in the roof mesh. Steps, thresholds, plinth
 *    ledges and floor bands are near detail; the far facade paints the ledges and bands, and the
 *    near/far cross-fade hides the switch.
 * The opening rules match the facade shader (GeoBuildings.tsx) exactly, including the
 * deterministic shutter and sign choices, so near and far versions agree.
 */
import {
  PALETTE, PLINTH, ROOF, addPolygon, gableRidge, isPitched, packGround, packStyle, classify, cross3, distTo, dot, emptyMesh, hexRgb, hipFaces, len, norm, norm3, offsetRing, orient,
  outward, rng, roofPieces, sub,
  type BuildOptions, type KitBuilding, type Massing, type MeshArrays, type V3, type VertAttrs, type XZ,
} from './buildingKit.ts';
import { boxK, boxS, emptySimple, mulV, proj, quadS, type SimpleMesh } from './meshOps.ts';
import { FAMILIES, FAMILY_INDEX } from './familyPresets.ts';
import { buildFamilyDetail } from './designFamilies.ts';
import { DOORS } from './variation.ts';

const familyById = (index: number) => Object.values(FAMILIES).find((f) => FAMILY_INDEX[f.id] === index);

export { emptySimple, type SimpleMesh };

export interface DetailOut {
  /** Near only: walls with openings (kit wall material). */
  walls: MeshArrays;
  /** Near only: painted aluminium and steel (frames, mullions, bars, doors, handles, gaskets). */
  metal: SimpleMesh;
  /** Near only: glazing (premultiplied glass material, vertex-coloured tint). */
  glass: SimpleMesh;
  /** Near only: unlit interiors behind the glass (rooms, shelves, ceiling lights, curtains). */
  interior: SimpleMesh;
  /** Always: architectural masses in the kit wall material. */
  trim: MeshArrays;
  /** Always: thin design-family pieces (bands, pilasters, fins); the viewer draws them only within ~90 m. */
  trimThin: MeshArrays;
  /** Always: soffits and ridge caps (kit roof material). */
  roofs: MeshArrays;
}
export const emptyDetail = (): DetailOut => ({ walls: emptyMesh(), metal: emptySimple(), glass: emptySimple(), interior: emptySimple(), trim: emptyMesh(), trimThin: emptyMesh(), roofs: emptyMesh() });

export type OpeningKind = 'window' | 'door' | 'shop' | 'ribbon' | 'glazing' | 'entrance';
export interface Opening {
  edge: number; kind: OpeningKind; u0: number; u1: number; v0: number; v1: number; storey: number; bay: number;
  /** Shop bays: roller-shutter bottom (v, metres) or null when open. */
  shutterV: number | null;
  /** Shop bays: generic sign colour index (0 cream, 1 blue). */
  sign: number;
}

/** Per-building integer seed, identical to the facade shader's decoding of the seed attribute. */
export const seedInt = (osmId: number) => osmId % 997;

/**
 * Window, door and shopfront positions: the same rules as the facade shader, so near (geometry)
 * and far (shader) versions agree exactly.
 */
export function openingsFor(m: Massing, f0: XZ[], osmId: number): Opening[] {
  const f = orient(f0);
  const out: Opening[] = [];
  const ws = m.style.windowStyle, gType = m.style.groundType;
  const sH = m.storeyHeight;
  const sI = seedInt(osmId);
  const storefront = m.classification.storefront;
  // Design-family overrides (familyPresets.ts; the shader uses the same table).
  const fo = familyById(m.style.family)?.openings ?? {};
  f.forEach((a, i) => {
    const b = f[(i + 1) % f.length];
    const L = len(sub(b, a));
    if (L <= 1.6) return;
    const nb = Math.max(1, Math.floor(L / (ws < 2 && fo.bayT ? fo.bayT : ws === 0 ? 3.0 : ws === 1 ? 3.3 : 1.5)));
    const bw = L / nb;
    const shopFace = storefront && m.roadFacing.includes(i);
    for (let si = 0; si < m.storeys; si++) {
      const ground = si === 0;
      for (let bi = 0; bi < nb; bi++) {
        const cu = (bi + 0.5) * bw;
        let hw = 0.6, sill = 0.9, head = Math.min(2.1, sH - 0.45);
        let kind: OpeningKind = 'window';
        if (ws === 1) { hw = 0.75; sill = 0.85; head = Math.min(2.4, sH - 0.4); }
        if (ws === 2) { hw = bw * 0.5 - 0.04; sill = 1.0; head = sH - 0.7; kind = 'ribbon'; if (bi % 3 === 2) hw = 0; }
        if (fo.window && ws < 2) { hw = fo.window.hw; sill = fo.window.sill; head = Math.min(fo.window.headMax, sH - fo.window.headGap); }
        const middleFront = ground && i === m.frontEdge && bi === Math.floor(nb / 2);
        if (ground && gType === 2) { hw = bw * 0.5 - 0.03; sill = 0.15; head = sH - 0.55; kind = middleFront ? 'entrance' : 'glazing'; }
        else if (ground && gType === 1 && shopFace) { hw = bw * 0.5 - 0.22; sill = 0.3; head = Math.min(3.0, sH - 0.65); kind = middleFront ? 'entrance' : 'shop'; }
        else if (middleFront) { hw = ws > 0 ? 0.8 : 0.5; sill = 0; head = Math.min(2.2, sH - 0.3); kind = 'door'; if (fo.door) { hw = fo.door.hw; head = Math.min(fo.door.headMax, sH - fo.door.headGap); } }
        if (fo.upperFrontMiddle && kind === 'window' && !ground && i === m.frontEdge && bi === Math.floor(nb / 2)) { hw = fo.upperFrontMiddle.hw; sill = fo.upperFrontMiddle.sill; }
        if (hw <= 0) continue;
        if (kind === 'entrance') sill = 0;
        const fl = PLINTH + si * sH;
        let shutterV: number | null = null;
        if (kind === 'shop' && (bi * 7 + sI) % 3 === 0) {
          const level = 0.2 + 0.8 * (((bi + 1) * 0.618 + sI * 0.013) % 1);
          shutterV = fl + head - (head - sill) * level;
        }
        out.push({ edge: i, kind, u0: cu - hw, u1: cu + hw, v0: fl + sill, v1: fl + head, storey: si, bay: bi, shutterV, sign: (bi + sI) % 2 });
      }
    }
  });
  return out;
}

export const DETAIL = {
  wallDepth: 0.2,
  frame: 0.05, frameDepth: [0.08, 0.15] as [number, number],
  glassDepth: 0.12, interiorDepth: 0.75, shopInterior: 2.2,
  sillOut: 0.05, sillDrop: 0.07, sillExtra: 0.06,
  bar: 0.014, barPitch: 0.13,
  plinthOut: 0.03, band: 0.035,
  column: { width: 0.5, depth: 0.12 }, signOut: 0.08,
  recess: 1.2,
  step: { rise: 0.15, going: 0.3, extra: 0.3 },
  ridgeCap: 0.14,
  /** Distance (m) where the far shader facade takes over; dithered across ±10 m (35–55 m). At 55 m a
   * window frame is a few pixels wide and the far facade draws the same openings (tested). */
  nearDistance: 45,
};

// Shader flags (vP2.w): 8 wall under an eave, 16 openings are geometry (shader draws plain wall),
// 32 granite (sills, steps, thresholds, coping), 64 sign panel, 128 roller shutter.
const F = { eave: 8, geo: 16, granite: 32, sign: 64, shutter: 128 };

/** Which parts to build: the viewer builds 'always' for every building at load and 'near' on demand. */
export interface DetailParts { near?: boolean; always?: boolean }

/** Near-camera and always-visible detail for one building (see the module comment). */
export function buildNearDetail(b: KitBuilding, m: Massing, opt: BuildOptions, out: DetailOut, parts: DetailParts = {}) {
  const wantNear = parts.near ?? true, wantAlways = parts.always ?? true;
  const f = orient(b.footprint);
  const c = classify(b);
  if (c.heightPlaceholder) return { openings: [] as Opening[], steps: 0, caps: 0 }; // UNKNOWN height: no invented detail
  const openings = openingsFor(m, f, b.osmId);
  const st = m.style;
  const tint = hexRgb(st.wall), trim = hexRgb(st.trim);
  const trimLin = trim.map((v) => Math.pow(v, 2.2)) as V3;
  const floor0 = m.floor0;
  const base = Math.min(...f.map(([x, z]) => opt.groundY(x, z))) - 0.3;
  const vb = base - floor0;
  const pitched = isPitched(st.roofForm);
  const gable = m.gable;
  const wallTop = pitched ? m.eave : m.top;
  const seedZ = st.wallLayer * 16 + st.plinthLayer + seedInt(b.osmId) / 1000;
  const flags = (pitched ? F.eave : 0) + F.geo;
  // Gable end walls carry no eave shading (they rise to the ridge).
  const flagsOf = (i: number) => (gable && gable.ends.includes(i) ? F.geo : flags);
  const r = rng(b.osmId * 7919);
  const sillTint = hexRgb('#D9D4C9'), stepTint = hexRgb('#BDB7AC');
  const doorCol: V3 = DOORS[st.door]?.linear ?? DOORS[0].linear; // painted steel; 0 = dark bronze (ARTISTIC colour)
  const black: V3 = [0.012, 0.012, 0.013], gasket: V3 = [0.006, 0.006, 0.007];
  const signCols = [hexRgb('#D9D4C7'), hexRgb('#29456B')];
  let perimeter = 0, steps = 0;
  const onRoad = opt.onRoadSurface ?? (() => false);
  /** Does a road surface or sidewalk touch this wall (sampled 15 cm in front of it)? */
  const touchesRoad = (i: number) => {
    const a = f[i], c = f[(i + 1) % f.length];
    const L = len(sub(c, a));
    const o = outward(a, c);
    for (let t = 0.25; t < L; t += 0.5) {
      const x = a[0] + ((c[0] - a[0]) * t) / L + o[0] * 0.15, z = a[1] + ((c[1] - a[1]) * t) / L + o[1] * 0.15;
      if (onRoad(x, z)) return true;
    }
    return false;
  };
  const roadEdge = f.map((_, i) => touchesRoad(i));

  /** Glass pane with a dark gasket strip round it; the tint varies slightly per pane. */
  const pane = (P: (u: number, v: number, d: number) => V3, n: V3, u0: number, v0: number, u1: number, v1: number, d: number, gaskets = true) => {
    const k = 0.92 + 0.12 * r();
    quadS(out.glass, [P(u0, v0, d), P(u1, v0, d), P(u1, v1, d), P(u0, v1, d)], n, [0.8 * k, 0.9 * k, 0.92 * k]);
    if (!gaskets) return;
    const g = 0.012, dg = d - 0.004;
    quadS(out.metal, [P(u0, v0, dg), P(u1, v0, dg), P(u1, v0 + g, dg), P(u0, v0 + g, dg)], n, gasket);
    quadS(out.metal, [P(u0, v1 - g, dg), P(u1, v1 - g, dg), P(u1, v1, dg), P(u0, v1, dg)], n, gasket);
    quadS(out.metal, [P(u0, v0 + g, dg), P(u0 + g, v0 + g, dg), P(u0 + g, v1 - g, dg), P(u0, v1 - g, dg)], n, gasket);
    quadS(out.metal, [P(u1 - g, v0 + g, dg), P(u1, v0 + g, dg), P(u1, v1 - g, dg), P(u1 - g, v1 - g, dg)], n, gasket);
  };

  f.forEach((a, i) => {
    const bb = f[(i + 1) % f.length];
    const L = len(sub(bb, a));
    if (L < 0.05) return;
    const o = outward(a, bb);
    const n: V3 = [o[0], 0, o[1]];
    const t: V3 = norm3([bb[0] - a[0], 0, bb[1] - a[1]]);
    const u0w = perimeter;
    perimeter += L;
    // Point on this wall: distance u along it, height v above floor0, depth d behind its face.
    const P = (u: number, v: number, d: number): V3 => [a[0] + t[0] * u - n[0] * d, floor0 + v, a[1] + t[2] * u - n[2] * d];
    const attrs = (tintV: V3, extra = 0) => (p: V3): VertAttrs => {
      const du = (p[0] - a[0]) * t[0] + (p[2] - a[1]) * t[2];
      return { uv: [du, p[1] - floor0], uv2: [u0w + du, p[1] - floor0], p1: [m.storeyHeight, m.storeys, packGround(st), packStyle(st)], p2: [L, PLINTH, seedZ, flagsOf(i) + extra], tint: tintV, trim };
    };
    const A = attrs(tint);
    // Gable end above the eave (near version of the massing's wall triangle).
    if (wantNear && gable && gable.ends.includes(i)) addPolygon(out.walls, [P(0, wallTop, 0), P(L / 2, m.top, 0), P(L, wallTop, 0)], n, t, [0, 1, 0], A);
    const ex = t, ey: V3 = [0, 1, 0], ez = mulV(n, -1); // along the wall, up, into the wall
    const holes = openings.filter((op) => op.edge === i);
    // Wall face with rectangular holes, by vertical slicing at the hole edges (near only).
    const xs = [...new Set([0, L, ...holes.flatMap((h) => [h.u0, h.u1])])].sort((p, q) => p - q);
    for (let k = 0; wantNear && k < xs.length - 1; k++) {
      const xa = xs[k], xb = xs[k + 1];
      if (xb - xa < 1e-6) continue;
      const cut = holes.filter((h) => h.u0 <= xa + 1e-6 && h.u1 >= xb - 1e-6).sort((p, q) => p.v0 - q.v0);
      let vLo = vb;
      for (const h of [...cut, { v0: wallTop, v1: wallTop }]) {
        if (h.v0 - vLo > 1e-6) addPolygon(out.walls, [P(xa, h.v0, 0), P(xb, h.v0, 0), P(xb, vLo, 0), P(xa, vLo, 0)], n, t, [0, 1, 0], A);
        vLo = Math.max(vLo, h.v1);
      }
    }
    for (const h of holes) {
      const W = h.u1 - h.u0, Hh = h.v1 - h.v0;
      if (wantNear && (h.kind === 'door' || h.kind === 'entrance')) {
        if (h.kind === 'door') boxK(out.walls, P(h.u0, h.v0 - 0.03, 0), mulV(ex, W), mulV(ey, 0.03), mulV(ez, DETAIL.wallDepth), attrs(sillTint, F.granite));
        // Entrance steps down to the ground, if the road is well clear (TYPICAL).
        const nSteps = Math.round(h.v0 / DETAIL.step.rise);
        const mid: XZ = [(a[0] + bb[0]) / 2, (a[1] + bb[1]) / 2];
        const stepClear = (() => {
          const depth = nSteps * DETAIL.step.going;
          for (let su = -DETAIL.step.extra; su <= W + DETAIL.step.extra + 1e-6; su += 0.25)
            for (let sd = 0.05; sd <= depth + 1e-6; sd += 0.15) { const q = P(h.u0 + su, 0, -sd); if (onRoad(q[0], q[2])) return false; }
          return true;
        })();
        if (nSteps > 0 && stepClear && opt.roadDistance(mid, o) > nSteps * DETAIL.step.going + 1.5) {
          for (let k = 0; k < nSteps; k++) {
            const topV = h.v0 - k * DETAIL.step.rise;
            const outD = (k + 1) * DETAIL.step.going;
            boxK(out.walls, P(h.u0 - DETAIL.step.extra, vb, -outD), mulV(ex, W + 2 * DETAIL.step.extra), mulV(ey, topV - vb), mulV(ez, outD), attrs(stepTint, F.granite));
          }
          steps += nSteps;
        }
      }
      if (!wantNear) continue;
      const recess = h.kind === 'entrance' ? DETAIL.recess : 0;
      const D = DETAIL.wallDepth + recess;
      // Reveals (and the lining of a recessed entrance), wall material; lobby floor in granite.
      addPolygon(out.walls, [P(h.u0, h.v1, 0), P(h.u0, h.v1, D), P(h.u0, h.v0, D), P(h.u0, h.v0, 0)], t, n, [0, 1, 0], proj(A, n, [0, 1, 0]));
      addPolygon(out.walls, [P(h.u1, h.v1, 0), P(h.u1, h.v1, D), P(h.u1, h.v0, D), P(h.u1, h.v0, 0)], mulV(t, -1), n, [0, 1, 0], proj(A, n, [0, 1, 0]));
      addPolygon(out.walls, [P(h.u0, h.v1, 0), P(h.u1, h.v1, 0), P(h.u1, h.v1, D), P(h.u0, h.v1, D)], [0, -1, 0], t, n, proj(A, t, n));
      addPolygon(out.walls, [P(h.u0, h.v0, 0), P(h.u1, h.v0, 0), P(h.u1, h.v0, D), P(h.u0, h.v0, D)], [0, 1, 0], t, n, proj(recess ? attrs(sillTint, F.granite) : A, t, n));
      const fw = DETAIL.frame, [fd0, fd1] = DETAIL.frameDepth;
      // Interior box behind the glazing (unlit colours).
      const room = (d0: number, d1: number, back: V3, side: V3, ceil: V3, floor: V3) => {
        quadS(out.interior, [P(h.u0, h.v0, d1), P(h.u1, h.v0, d1), P(h.u1, h.v1, d1), P(h.u0, h.v1, d1)], n, back);
        if (h.storey > 0) { quadS(out.interior, [P(h.u0, h.v1, d0), P(h.u1, h.v1, d0), P(h.u1, h.v1, d1), P(h.u0, h.v1, d1)], [0, -1, 0], ceil); return; }
        quadS(out.interior, [P(h.u0, h.v0, d0), P(h.u0, h.v0, d1), P(h.u0, h.v1, d1), P(h.u0, h.v1, d0)], t, side);
        quadS(out.interior, [P(h.u1, h.v0, d0), P(h.u1, h.v0, d1), P(h.u1, h.v1, d1), P(h.u1, h.v1, d0)], mulV(t, -1), side);
        quadS(out.interior, [P(h.u0, h.v1, d0), P(h.u1, h.v1, d0), P(h.u1, h.v1, d1), P(h.u0, h.v1, d1)], [0, -1, 0], ceil);
        quadS(out.interior, [P(h.u0, h.v0, d0), P(h.u1, h.v0, d0), P(h.u1, h.v0, d1), P(h.u0, h.v0, d1)], [0, 1, 0], floor);
      };
      const dim: V3 = [0.03, 0.028, 0.026];
      const frame4 = (fwX: number, d0: number, fd: number) => {
        boxS(out.metal, P(h.u0, h.v0, d0), mulV(ex, fwX), mulV(ey, Hh), mulV(ez, fd), trimLin, { back: true, ends: 'y' });
        boxS(out.metal, P(h.u1 - fwX, h.v0, d0), mulV(ex, fwX), mulV(ey, Hh), mulV(ez, fd), trimLin, { back: true, ends: 'y' });
        boxS(out.metal, P(h.u0 + fwX, h.v1 - fwX, d0), mulV(ex, W - 2 * fwX), mulV(ey, fwX), mulV(ez, fd), trimLin, { back: true, ends: 'x' });
        boxS(out.metal, P(h.u0 + fwX, h.v0, d0), mulV(ex, W - 2 * fwX), mulV(ey, fwX), mulV(ez, fd), trimLin, { back: true, ends: 'x' });
      };
      if (h.kind === 'window') {
        room(DETAIL.wallDepth, DETAIL.interiorDepth, dim, mulV(dim, 0.8), mulV(dim, 1.3), mulV(dim, 0.6));
        // Curtain behind some windows: a folded sheet drawn to one side (ARTISTIC).
        const cr = r();
        if (cr < 0.45) {
          const cloth: V3 = cr < 0.15 ? [0.2, 0.16, 0.11] : cr < 0.3 ? [0.26, 0.26, 0.25] : [0.11, 0.025, 0.025];
          const w = W * (0.3 + 0.35 * r());
          const cu0 = r() < 0.5 ? h.u0 : h.u1 - w;
          const nf = Math.max(3, Math.round(w / 0.07));
          for (let k = 0; k < nf; k++) {
            const ua = cu0 + (w * k) / nf, ub = cu0 + (w * (k + 1)) / nf;
            const da = 0.3 + (k % 2) * 0.04, db = 0.3 + ((k + 1) % 2) * 0.04;
            quadS(out.interior, [P(ua, h.v0 + 0.02, da), P(ub, h.v0 + 0.02, db), P(ub, h.v1 - 0.02, db), P(ua, h.v1 - 0.02, da)], n, mulV(cloth, k % 2 ? 0.75 : 1));
          }
        }
        // Aluminium frame and two sliding sashes meeting at the centre.
        frame4(fw, fd0, fd1 - fd0);
        const cu = (h.u0 + h.u1) / 2;
        boxS(out.metal, P(cu - 0.035, h.v0 + fw, fd0 + 0.01), mulV(ex, 0.035), mulV(ey, Hh - 2 * fw), mulV(ez, 0.03), trimLin, { back: true, ends: 'y' });
        boxS(out.metal, P(cu, h.v0 + fw, fd0 + 0.04), mulV(ex, 0.035), mulV(ey, Hh - 2 * fw), mulV(ez, 0.03), trimLin, { back: true, ends: 'y' });
        pane(P, n, h.u0 + fw, h.v0 + fw, cu - 0.035, h.v1 - fw, DETAIL.glassDepth - 0.015, h.storey === 0);
        pane(P, n, cu, h.v0 + fw, h.u1 - fw, h.v1 - fw, DETAIL.glassDepth + 0.015, h.storey === 0);
        // Precast sill projecting 5 cm beyond the wall face.
        boxK(out.walls, P(h.u0 - DETAIL.sillExtra, h.v0 - DETAIL.sillDrop, -DETAIL.sillOut), mulV(ex, W + 2 * DETAIL.sillExtra), mulV(ey, DETAIL.sillDrop), mulV(ez, DETAIL.sillOut + DETAIL.wallDepth - 0.02), attrs(sillTint, F.granite));
        // Burglar bars on ground-floor house windows (TYPICAL in the references).
        if (h.storey === 0 && st.windowStyle === 0) {
          const nBars = Math.max(2, Math.floor((W - 0.06) / DETAIL.barPitch));
          const pitch = (W - 0.06) / nBars;
          for (let k = 1; k < nBars; k++) boxS(out.metal, P(h.u0 + 0.03 + k * pitch - DETAIL.bar / 2, h.v0, 0.025), mulV(ex, DETAIL.bar), mulV(ey, Hh), mulV(ez, DETAIL.bar), black, { back: true, ends: 'y' });
          for (const fr of [0.12, 0.5, 0.88]) boxS(out.metal, P(h.u0, h.v0 + Hh * fr - 0.015, 0.02), mulV(ex, W), mulV(ey, 0.03), mulV(ez, 0.008), black, { back: true, ends: 'x' });
        }
      } else if (h.kind === 'ribbon' || h.kind === 'glazing') {
        // Curtain-wall / ribbon glazing: fixed lights in a slim frame; offices (dim, ceiling light
        // strip) above, a bright shop interior on the ground floor.
        if (h.kind === 'glazing') {
          room(DETAIL.wallDepth, DETAIL.shopInterior, [0.16, 0.15, 0.14], [0.1, 0.095, 0.09], [0.13, 0.13, 0.12], [0.08, 0.075, 0.07]);
          quadS(out.interior, [P(h.u0 + 0.2, h.v1 - 0.01, 0.6), P(h.u1 - 0.2, h.v1 - 0.01, 0.6), P(h.u1 - 0.2, h.v1 - 0.01, 0.9), P(h.u0 + 0.2, h.v1 - 0.01, 0.9)], [0, -1, 0], [0.85, 0.84, 0.8]);
        } else {
          room(DETAIL.wallDepth, 1.6, [0.05, 0.05, 0.05], [0.04, 0.04, 0.04], [0.06, 0.06, 0.06], [0.03, 0.03, 0.03]);
          quadS(out.interior, [P(h.u0 + 0.1, h.v1 - 0.01, 0.7), P(h.u1 - 0.1, h.v1 - 0.01, 0.7), P(h.u1 - 0.1, h.v1 - 0.01, 0.85), P(h.u0 + 0.1, h.v1 - 0.01, 0.85)], [0, -1, 0], [0.5, 0.5, 0.48]);
        }
        const fwc = 0.04;
        frame4(fwc, 0.05, 0.09);
        pane(P, n, h.u0 + fwc, h.v0 + fwc, h.u1 - fwc, h.v1 - fwc, 0.1, h.storey === 0);
        // Mullion cap over the narrow pier to the next light (pressure-plate look).
        const next = openings.find((q) => q.edge === i && q.storey === h.storey && q.u0 > h.u1 - 1e-6 && q.u0 - h.u1 < 0.3);
        if (next) boxS(out.metal, P(h.u1 - 0.03, h.v0 - 0.02, -0.05), mulV(ex, next.u0 - h.u1 + 0.06), mulV(ey, Hh + 0.04), mulV(ez, 0.05), trimLin, true);
      } else if (h.kind === 'shop') {
        // Shopfront: aluminium frame, mullions about every 1.3 m, transom at 2.1 m (fanlight
        // above), glazing over a lit shop interior with shelving; some bays shuttered.
        room(DETAIL.wallDepth, DETAIL.shopInterior, [0.13, 0.12, 0.11], [0.09, 0.085, 0.08], [0.11, 0.11, 0.1], [0.07, 0.065, 0.06]);
        for (const sv of [0.5, 1.1, 1.7]) quadS(out.interior, [P(h.u0 + 0.1, h.v0 + sv, DETAIL.shopInterior - 0.01), P(h.u1 - 0.1, h.v0 + sv, DETAIL.shopInterior - 0.01), P(h.u1 - 0.1, h.v0 + sv + 0.05, DETAIL.shopInterior - 0.35), P(h.u0 + 0.1, h.v0 + sv + 0.05, DETAIL.shopInterior - 0.35)], [0, 1, 0], [0.24, 0.22, 0.19]);
        quadS(out.interior, [P(h.u0 + 0.3, h.v1 - 0.01, 0.8), P(h.u1 - 0.3, h.v1 - 0.01, 0.8), P(h.u1 - 0.3, h.v1 - 0.01, 1.1), P(h.u0 + 0.3, h.v1 - 0.01, 1.1)], [0, -1, 0], [0.85, 0.84, 0.8]);
        const fws = 0.06, fd = 0.1, d0 = 0.08;
        frame4(fws, d0, fd);
        const nP = Math.max(1, Math.round((W - 2 * fws) / 1.3));
        const pw = (W - 2 * fws) / nP;
        for (let k = 1; k < nP; k++) boxS(out.metal, P(h.u0 + fws + k * pw - 0.025, h.v0 + fws, d0), mulV(ex, 0.05), mulV(ey, Hh - 2 * fws), mulV(ez, fd), trimLin, { back: true, ends: 'y' });
        const tr = h.v0 + 2.1 < h.v1 - 0.4 ? h.v0 + 2.1 : null;
        if (tr) boxS(out.metal, P(h.u0 + fws, tr, d0), mulV(ex, W - 2 * fws), mulV(ey, 0.05), mulV(ez, fd), trimLin, { back: true, ends: 'x' });
        for (let k = 0; k < nP; k++) {
          const pu0 = h.u0 + fws + k * pw + (k ? 0.025 : 0), pu1 = h.u0 + fws + (k + 1) * pw - (k < nP - 1 ? 0.025 : 0);
          if (tr) { pane(P, n, pu0, h.v0 + fws, pu1, tr, 0.13); pane(P, n, pu0, tr + 0.05, pu1, h.v1 - fws, 0.13); }
          else pane(P, n, pu0, h.v0 + fws, pu1, h.v1 - fws, 0.13);
        }
        // Roller shutter: slatted curtain drawn down to shutterV, under a housing at the head.
        if (h.shutterV != null) {
          addPolygon(out.walls, [P(h.u0, h.v1, 0.05), P(h.u1, h.v1, 0.05), P(h.u1, h.shutterV, 0.05), P(h.u0, h.shutterV, 0.05)], n, t, [0, 1, 0], attrs([0.55, 0.57, 0.58], F.shutter));
        }
        boxS(out.metal, P(h.u0, h.v1 - 0.22, 0.02), mulV(ex, W), mulV(ey, 0.22), mulV(ez, 0.03), [0.18, 0.18, 0.19], true);
      } else if (h.kind === 'entrance') {
        // Recessed entrance: lobby set back 1.2 m with lined reveals and soffit, a glazed screen
        // and a pair of glass doors with bar handles.
        const d = D;
        room(d, d + 2.0, [0.13, 0.12, 0.11], [0.09, 0.085, 0.08], [0.11, 0.11, 0.1], [0.08, 0.075, 0.07]);
        const fws = 0.06;
        boxS(out.metal, P(h.u0, h.v0, d - 0.1), mulV(ex, fws), mulV(ey, Hh), mulV(ez, 0.1), trimLin);
        boxS(out.metal, P(h.u1 - fws, h.v0, d - 0.1), mulV(ex, fws), mulV(ey, Hh), mulV(ez, 0.1), trimLin);
        boxS(out.metal, P(h.u0 + fws, h.v1 - fws, d - 0.1), mulV(ex, W - 2 * fws), mulV(ey, fws), mulV(ez, 0.1), trimLin);
        const dw = Math.max(0.9, Math.min(1.8, W - 2 * fws - 0.6)), du0 = (h.u0 + h.u1) / 2 - dw / 2, dh = Math.min(2.3, Hh - 0.3);
        boxS(out.metal, P(du0 - 0.05, h.v0, d - 0.1), mulV(ex, 0.05), mulV(ey, dh + 0.05), mulV(ez, 0.1), trimLin);
        boxS(out.metal, P(du0 + dw, h.v0, d - 0.1), mulV(ex, 0.05), mulV(ey, dh + 0.05), mulV(ez, 0.1), trimLin);
        boxS(out.metal, P(du0, h.v0 + dh, d - 0.1), mulV(ex, dw), mulV(ey, 0.05), mulV(ez, 0.1), trimLin);
        boxS(out.metal, P(du0 + dw / 2 - 0.02, h.v0, d - 0.09), mulV(ex, 0.04), mulV(ey, dh), mulV(ez, 0.08), trimLin);
        pane(P, n, du0, h.v0 + 0.05, du0 + dw / 2 - 0.02, h.v0 + dh, d - 0.05);
        pane(P, n, du0 + dw / 2 + 0.02, h.v0 + 0.05, du0 + dw, h.v0 + dh, d - 0.05);
        if (du0 - 0.05 - (h.u0 + fws) > 0.1) pane(P, n, h.u0 + fws, h.v0 + 0.05, du0 - 0.05, h.v1 - fws, d - 0.05);
        if (h.u1 - fws - (du0 + dw + 0.05) > 0.1) pane(P, n, du0 + dw + 0.05, h.v0 + 0.05, h.u1 - fws, h.v1 - fws, d - 0.05);
        if (h.v1 - fws - (h.v0 + dh + 0.05) > 0.1) pane(P, n, du0, h.v0 + dh + 0.05, du0 + dw, h.v1 - fws, d - 0.05);
        for (const hu of [du0 + dw / 2 - 0.1, du0 + dw / 2 + 0.07]) boxS(out.metal, P(hu, h.v0 + 0.8, d - 0.14), mulV(ex, 0.03), mulV(ey, 0.6), mulV(ez, 0.04), [0.6, 0.6, 0.58]);
      } else {
        // Painted steel door: frame, one or two leaves with raised panels, handle, threshold.
        room(DETAIL.wallDepth, DETAIL.interiorDepth, dim, dim, dim, dim);
        const df = 0.07;
        boxS(out.metal, P(h.u0, h.v0, 0.04), mulV(ex, df), mulV(ey, Hh), mulV(ez, 0.13), doorCol, true);
        boxS(out.metal, P(h.u1 - df, h.v0, 0.04), mulV(ex, df), mulV(ey, Hh), mulV(ez, 0.13), doorCol, true);
        boxS(out.metal, P(h.u0 + df, h.v1 - df, 0.04), mulV(ex, W - 2 * df), mulV(ey, df), mulV(ez, 0.13), doorCol, true);
        const leaves = W > 1.2 ? 2 : 1;
        const lw = (W - 2 * df) / leaves;
        for (let k = 0; k < leaves; k++) {
          const lu = h.u0 + df + k * lw;
          boxS(out.metal, P(lu + 0.004, h.v0 + 0.01, 0.11), mulV(ex, lw - 0.008), mulV(ey, Hh - df - 0.01), mulV(ez, 0.045), doorCol, true);
          const raised = doorCol.map((x) => x * 1.3) as V3;
          boxS(out.metal, P(lu + 0.1, h.v0 + 0.25, 0.095), mulV(ex, lw - 0.2), mulV(ey, 0.7), mulV(ez, 0.015), raised, true);
          boxS(out.metal, P(lu + 0.1, h.v0 + 1.15, 0.095), mulV(ex, lw - 0.2), mulV(ey, Hh - df - 1.29), mulV(ez, 0.015), raised, true);
          const hu = leaves === 1 || k === 1 ? lu + 0.06 : lu + lw - 0.1;
          boxS(out.metal, P(hu, h.v0 + 1.0, 0.07), mulV(ex, 0.04), mulV(ey, 0.14), mulV(ez, 0.04), [0.55, 0.54, 0.5], true);
        }
      }
    }
    // Shop columns between storefront bays, and the sign band over each bay (always visible).
    const shops = wantAlways ? holes.filter((h) => h.kind === 'shop' || (h.kind === 'entrance' && st.groundType === 1)).sort((p, q) => p.u0 - q.u0) : [];
    for (let k = 0; k < shops.length; k++) {
      const h = shops[k];
      if (k > 0 && !roadEdge[i]) {
        const cu = (shops[k - 1].u1 + h.u0) / 2;
        boxK(out.trim, P(cu - DETAIL.column.width / 2, vb, -DETAIL.column.depth), mulV(ex, DETAIL.column.width), mulV(ey, h.v1 + 0.6 - vb), mulV(ez, DETAIL.column.depth), A);
      }
      const sv0 = h.v1 + 0.12, sv1 = h.v1 + 0.6;
      if (sv1 < wallTop - 0.1 && (!roadEdge[i] || sv0 >= 2.4)) boxK(out.trim, P(h.u0 - 0.1, sv0, -DETAIL.signOut), mulV(ex, W(h) + 0.2), mulV(ey, sv1 - sv0), mulV(ez, DETAIL.signOut), attrs(signCols[h.sign], F.sign));
    }
  });

  // Plinth ledge (3 cm proud), floor bands at each upper floor (3.5 cm proud), parapet coping.
  const ring = (dest: MeshArrays, d: number, v0: number, v1: number, extra: number, tintV: V3, top = true, bottom = false, skip: (i: number, A2: XZ, B2: XZ) => boolean = () => false) => {
    const R = offsetRing(f, d);
    let per = 0;
    f.forEach((a, i) => {
      const j = (i + 1) % f.length, bb = f[j];
      const L = len(sub(bb, a));
      if (L < 0.05) return;
      const o = outward(a, bb);
      const t: V3 = norm3([bb[0] - a[0], 0, bb[1] - a[1]]);
      const u0w = per;
      per += L;
      const at = (p: V3): VertAttrs => {
        const du = (p[0] - a[0]) * t[0] + (p[2] - a[1]) * t[2];
        return { uv: [du, p[1] - floor0], uv2: [u0w + du, p[1] - floor0], p1: [m.storeyHeight, m.storeys, packGround(st), packStyle(st)], p2: [L, PLINTH, seedZ, flagsOf(i) + extra], tint: tintV, trim };
      };
      const A2 = R[i], B2 = R[j];
      if (skip(i, A2, B2)) return;
      const y0 = floor0 + v0, y1 = floor0 + v1;
      addPolygon(dest, [[A2[0], y1, A2[1]], [B2[0], y1, B2[1]], [B2[0], y0, B2[1]], [A2[0], y0, A2[1]]], [o[0], 0, o[1]], t, [0, 1, 0], at);
      if (top) addPolygon(dest, [[a[0], y1, a[1]], [bb[0], y1, bb[1]], [B2[0], y1, B2[1]], [A2[0], y1, A2[1]]], [0, 1, 0], t, [-o[0], 0, -o[1]], proj(at, t, [o[0], 0, o[1]]));
      if (bottom) addPolygon(dest, [[a[0], y0, a[1]], [bb[0], y0, bb[1]], [B2[0], y0, B2[1]], [A2[0], y0, A2[1]]], [0, -1, 0], t, [o[0], 0, o[1]], proj(at, t, [o[0], 0, o[1]]));
    });
  };
  // Plinth ledge and floor bands are near detail (the far facade paints them); coping is always.
  if (wantNear) ring(out.walls, DETAIL.plinthOut, vb, PLINTH - 0.005, 0, tint, true, false, (i, A2, B2) => roadEdge[i] || onRoad(A2[0], A2[1]) || onRoad(B2[0], B2[1]));
  for (let si = 1; wantNear && si < m.storeys; si++) {
    const v = PLINTH + si * m.storeyHeight;
    ring(out.walls, DETAIL.band, v - 0.02, v + 0.16, 0, tint, true, true);
  }
  if (wantAlways && !pitched) ring(out.trim, 0.04, m.top - 0.06, m.top, F.granite, sillTint, true, true); // coping, within the recorded top

  let caps = 0;
  if (wantAlways && pitched && m.pitchDeg != null) {
    const tanP = Math.tan((m.pitchDeg * Math.PI) / 180);
    const roofTint = hexRgb(st.roof ?? PALETTE.deck);
    // Soffit: a flat ceiling board under the eaves, from the wall to the bottom of the fascia.
    const ySoffit = floor0 + m.eave - tanP * ROOF.overhang - ROOF.fascia;
    const eOut = offsetRing(f, ROOF.overhang);
    f.forEach((a, i) => {
      const j = (i + 1) % f.length, bb = f[j];
      if (len(sub(bb, a)) < 0.05 || (gable && gable.ends.includes(i))) return;
      const dir = norm(sub(bb, a));
      addPolygon(out.roofs, [[a[0], ySoffit, a[1]], [bb[0], ySoffit, bb[1]], [eOut[j][0], ySoffit, eOut[j][1]], [eOut[i][0], ySoffit, eOut[i][1]]], [0, -1, 0], [dir[0], 0, dir[1]], [0, 0, 1],
        (p) => ({ uv: [dot(sub([p[0], p[2]], a), dir), 0], p1: [5, 0, 0, 0], p2: [0, 0, 0, 0], tint: roofTint, trim }));
    });
    // Gable: one ridge cap from verge to verge, at the recorded top.
    if (gable) {
      const [r0, r1] = gableRidge(f, gable);
      const dir = norm(sub(r1, r0)), side: XZ = [-dir[1], dir[0]], w = DETAIL.ridgeCap, yT = floor0 + m.top;
      for (const sgn of [-1, 1]) {
        const e0: V3 = [r0[0] + side[0] * w * sgn, yT - tanP * w + 0.02, r0[1] + side[1] * w * sgn], e1: V3 = [r1[0] + side[0] * w * sgn, yT - tanP * w + 0.02, r1[1] + side[1] * w * sgn];
        const a0: V3 = [r0[0], yT, r0[1]], a1: V3 = [r1[0], yT, r1[1]];
        let nn = norm3(cross3([a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]], [e0[0] - a0[0], e0[1] - a0[1], e0[2] - a0[2]]));
        if (nn[1] < 0) nn = mulV(nn, -1);
        addPolygon(out.roofs, [a0, a1, e1, e0], nn, [dir[0], 0, dir[1]], [0, 1, 0], (pp) => ({ uv: [dot(sub([pp[0], pp[2]], r0), dir), 0], p1: [6, 0, 0, st.roofMaterial], p2: [0, 0, 0, 0], tint: roofTint, trim }));
      }
      caps++;
    }
    // Ridge and hip caps along every line where two roof planes meet above the eave.
    const pieces = gable ? [] : roofPieces(f) ?? [];
    const capDist = st.roofForm === 'truncated-hip' ? (m.top - m.eave) / tanP : null;
    const roofY = (x: XZ) => {
      let best = -Infinity;
      for (const lines of pieces) {
        let d = Infinity;
        for (const L of lines) d = Math.min(d, distTo(L, x));
        best = Math.max(best, floor0 + m.eave + tanP * Math.min(d, capDist ?? Infinity));
      }
      return best;
    };
    const seen = new Set<string>();
    for (const Fc of pieces.flatMap((L) => hipFaces(L, capDist).faces)) {
      if (Fc.flat || !Fc.line) continue;
      for (let k = 0; k < Fc.poly.length; k++) {
        const p = Fc.poly[k], q = Fc.poly[(k + 1) % Fc.poly.length];
        const dp = distTo(Fc.line, p), dq = distTo(Fc.line, q);
        if ((dp < 0.05 && dq < 0.05) || len(sub(q, p)) < 0.3) continue; // the eave edge itself
        const key = [p, q].map((v) => v.map((x) => x.toFixed(2)).join(',')).sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        // Lines inside another roof block (overlapping pieces on concave footprints) are hidden.
        const midP: XZ = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        if (roofY(midP) > floor0 + m.eave + tanP * Math.min((dp + dq) / 2, capDist ?? Infinity) + 0.05) continue;
        const dir = norm(sub(q, p));
        const side: XZ = [-dir[1], dir[0]];
        const w = DETAIL.ridgeCap;
        // Caps never rise above the recorded height (the ridge itself is at it): clamped to m.top.
        const yMax = floor0 + m.top;
        const edgePt = (x: XZ, s: number): V3 => { const y: XZ = [x[0] + side[0] * w * s, x[1] + side[1] * w * s]; return [y[0], Math.min(yMax, roofY(y) + 0.02), y[1]]; };
        const topPt = (x: XZ): V3 => [x[0], Math.min(yMax, roofY(x) + 0.06), x[1]];
        for (const s of [-1, 1]) {
          const a0 = topPt(p), a1 = topPt(q), b1 = edgePt(q, s), b0 = edgePt(p, s);
          let nn = norm3(cross3([a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]], [b0[0] - a0[0], b0[1] - a0[1], b0[2] - a0[2]]));
          if (nn[1] < 0) nn = mulV(nn, -1);
          addPolygon(out.roofs, [a0, a1, b1, b0], nn, [dir[0], 0, dir[1]], [0, 1, 0], (pp) => ({ uv: [dot(sub([pp[0], pp[2]], p), dir), 0], p1: [6, 0, 0, 0], p2: [0, 0, 0, 0], tint: roofTint, trim }));
        }
        caps++;
      }
    }
  }
  // Design-family architecture (ARTISTIC; only buildings with a design family under review).
  const family = st.family ? buildFamilyDetail(b, m, opt, out, { openings, roadEdge, near: wantNear, always: wantAlways, vb, wallTop, pitched }) : null;
  return { openings, steps, caps, family };
}

const W = (h: Opening) => h.u1 - h.u0;
