import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  HEIGHTS,
  LEFT_KERB,
  LateralBound,
  SECTION,
  STREET_RANGE,
  buildStripGeometry,
  leftKerbBounds,
  streetPoint,
  streetYaw,
} from './layout';
import { streetMaterials as M } from './materials';
import { CORRIDOR, J2_CUT, MAIN_STREET_END } from './estateRoads';

/**
 * Road, kerbs, sidewalks, drainage channel and markings following the street curve.
 * Repeated small parts (kerb blocks, drain covers, grates, dashes, bay lines) are
 * InstancedMeshes: one draw call per part type.
 *
 * The street ends at the roundabout approach (MAIN_STREET_END; the estate roads' surfaces take over
 * there), its right side opens at the Clinic Road mouth (J2_CUT), and its side strips stop at the
 * estate's compound walls (CORRIDOR); see estateRoads.ts.
 */
const inJ2 = (s: number) => s > J2_CUT.s0 && s < J2_CUT.s1;

interface Placement {
  s: number;
  u: number;
  y: number;
  /** Extra yaw relative to the street heading. */
  yaw?: number;
  scale?: [number, number, number];
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

/** InstancedMesh placed in the street frame. */
export const StreetInstances: React.FC<{
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  placements: Placement[];
  castShadow?: boolean;
  receiveShadow?: boolean;
}> = ({ geometry, material, placements, castShadow = false, receiveShadow = true }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    placements.forEach((p, i) => {
      streetPoint(p.s, p.u, p.y, _p);
      _q.setFromEuler(_e.set(0, streetYaw(p.s) + (p.yaw ?? 0), 0));
      _s.set(...(p.scale ?? [1, 1, 1]));
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [placements]);
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, placements.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={false}
    />
  );
};

const Strip: React.FC<{
  u: readonly [LateralBound, LateralBound];
  y: number;
  material: THREE.Material;
  from?: number;
  to?: number;
  sides?: { baseY: number; left?: boolean; right?: boolean };
  step?: number;
}> = ({ u, y, material, from = STREET_RANGE.start, to = MAIN_STREET_END, sides, step }) => {
  const [u0, u1] = u;
  const { baseY, left, right } = sides ?? {};
  // Primitive/stable deps: callers pass inline arrays/objects, which must not rebuild geometry per render.
  const geo = useMemo(
    () => buildStripGeometry(u0, u1, y, from, to, step, baseY === undefined ? undefined : { baseY, left, right }),
    [u0, u1, y, from, to, step, baseY, left, right]
  );
  useLayoutEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={material} receiveShadow />;
};

/** Left kerb boundaries as stable functions of s (stable references keep Strip memoised). */
const L = {
  edge: (s: number) => leftKerbBounds(s).edge,
  band: (s: number) => leftKerbBounds(s).band,
  gutter: (s: number) => leftKerbBounds(s).gutter,
  channel: (s: number) => leftKerbBounds(s).channel,
  kerb: (s: number) => leftKerbBounds(s).kerb,
  trenchR: (s: number) => leftKerbBounds(s).trenchR,
};

/** Drain detail is modelled only where the camera can resolve it. */
const DRAIN_DETAIL_END = 95;
const INLET_SPACING = 7.5;

export const RoadCorridor: React.FC<{ quality: 'low' | 'medium' | 'high' }> = ({ quality }) => {
  const start = STREET_RANGE.start, end = MAIN_STREET_END;

  const parts = useMemo(() => {
    const kerbBlock = new THREE.BoxGeometry(0.25, 0.2, 0.5);
    kerbBlock.translate(0, -0.1, 0);
    const apronKerb = new THREE.BoxGeometry(0.2, 0.16, 0.5);
    apronKerb.translate(0, -0.08, 0);
    const dash = new THREE.BoxGeometry(0.13, 0.01, 3);
    const bayLine = new THREE.BoxGeometry(0.1, 0.01, 1);
    const cover = new THREE.BoxGeometry(LEFT_KERB.trenchWidth + 0.04, 0.06, 0.58);
    cover.translate(0, -0.03, 0);
    const grate = new THREE.PlaneGeometry(LEFT_KERB.trenchWidth, 0.58);
    grate.rotateX(-Math.PI / 2);
    // Flat-topped stone kerb units with softened arrises and visible joints
    const stoneKerb = new RoundedBoxGeometry(LEFT_KERB.stoneKerb, 0.2, 0.97, 2, 0.03);

    const white: Placement[] = [];
    const black: Placement[] = [];
    const apronWhite: Placement[] = [];
    const apronBlack: Placement[] = [];
    let i = 0;
    for (let s = start; s < end; s += 0.5, i++) {
      if (inJ2(s + 0.25)) continue; // Clinic Road mouth
      (i % 2 ? black : white).push({ s: s + 0.25, u: (SECTION.kerbRight[0] + SECTION.kerbRight[1]) / 2, y: HEIGHTS.kerbRight + 0.005 });
      if (s < 60) {
        (i % 2 ? apronBlack : apronWhite).push({
          s: s + 0.25,
          u: (SECTION.kerbApron[0] + SECTION.kerbApron[1]) / 2,
          y: HEIGHTS.sidewalkRight + 0.005,
        });
      }
    }

    const dashes: Placement[] = [];
    for (let s = start; s < end; s += 9) dashes.push({ s: s + 1.5, u: SECTION.centreLineU, y: 0.006 });
    // Designated pedestrian zebra crossings (s = -16.5 near Mama Chidi's, s = 24.0 at Iya Bisi's aisle)
    for (const crossS of [-16.5, 24.0]) {
      for (let u = -4.2; u <= 1.8; u += 0.95) {
        dashes.push({ s: crossS, u, y: 0.008, scale: [3.4, 1, 0.75] });
      }
    }

    const bays: Placement[] = [];
    for (let s = -24; s < 58; s += 2.7) bays.push({ s, u: 11.2, y: HEIGHTS.apron + 0.006, yaw: Math.PI / 2, scale: [1, 1, 4.6] });

    // Drain trench against the stone kerb: slab covers, interrupted every INLET_SPACING
    // by a pair of grates and one open slot (reference foreground).
    const covers: Placement[] = [];
    const grates: Placement[] = [];
    const trenchMid = (s: number) => leftKerbBounds(s).trenchL + LEFT_KERB.trenchWidth / 2;
    for (let s = start; s < DRAIN_DETAIL_END; s += 0.6) {
      const phase = (((s - start) % INLET_SPACING) + INLET_SPACING) % INLET_SPACING;
      if (phase < 1.2) {
        grates.push({ s: s + 0.3, u: trenchMid(s + 0.3), y: HEIGHTS.channel - 0.005 });
        continue;
      }
      if (phase < 1.8) continue; // open slot
      covers.push({ s: s + 0.3, u: trenchMid(s + 0.3), y: HEIGHTS.channel + 0.002 });
    }

    const stones: Placement[] = [];
    for (let s = start; s < 120; s += 1.0) {
      const k = leftKerbBounds(s + 0.5);
      stones.push({ s: s + 0.5, u: (k.kerb + k.channel) / 2, y: HEIGHTS.stoneKerb - 0.1 });
    }

    return { kerbBlock, apronKerb, dash, bayLine, cover, grate, stoneKerb, white, black, apronWhite, apronBlack, dashes, bays, covers, grates, stones };
  }, [start, end]);

  useLayoutEffect(
    () => () => {
      [parts.kerbBlock, parts.apronKerb, parts.dash, parts.bayLine, parts.cover, parts.grate, parts.stoneKerb].forEach((g) => g.dispose());
    },
    [parts]
  );

  return (
    <group>
      {/* Asphalt carriageway */}
      <Strip u={[L.edge, SECTION.road[1]]} y={HEIGHTS.road} material={M.asphalt()} />

      {/* Left kerb ensemble (road → sidewalk): cream edge kerb, dark gutter, slab channel + drain, stone kerb */}
      <Strip u={[L.band, L.edge]} y={HEIGHTS.edgeBand} material={M.edgeBand()} sides={{ baseY: 0, left: true, right: true }} />
      <Strip u={[L.gutter, L.band]} y={HEIGHTS.gutter} material={M.gutter()} />
      <Strip u={[L.trenchR, L.gutter]} y={HEIGHTS.channel} material={M.channel()} sides={{ baseY: 0, right: true }} />
      <Strip
        u={[L.channel, L.trenchR]}
        y={-0.3}
        material={M.drainInner()}
        from={start}
        to={DRAIN_DETAIL_END}
        sides={{ baseY: HEIGHTS.channel, left: true, right: true }}
      />
      <Strip u={[L.channel, L.trenchR]} y={HEIGHTS.channel} material={M.channel()} from={DRAIN_DETAIL_END} />
      <StreetInstances geometry={parts.cover} material={M.channel()} placements={parts.covers} />
      <StreetInstances geometry={parts.grate} material={M.grate()} placements={parts.grates} />
      <Strip u={[L.kerb, L.channel]} y={HEIGHTS.stoneKerb - 0.02} material={M.kerbStone()} sides={{ baseY: HEIGHTS.channel - 0.02, right: true }} />
      {quality !== 'low' && <StreetInstances geometry={parts.stoneKerb} material={M.kerbStone()} placements={parts.stones} />}
      <Strip u={[SECTION.sidewalkLeftOuter, L.kerb]} y={HEIGHTS.sidewalkLeft} material={M.slabsLeft()} sides={{ baseY: 0, left: true }} />

      {/* Right side: alternating black/white kerb, sidewalk, apron kerb, parking apron */}
      <StreetInstances geometry={parts.kerbBlock} material={M.kerbWhite()} placements={parts.white} />
      <StreetInstances geometry={parts.kerbBlock} material={M.kerbBlack()} placements={parts.black} />
      <Strip u={SECTION.sidewalkRight} y={HEIGHTS.sidewalkRight} material={M.slabsRight()} to={J2_CUT.s0} sides={{ baseY: 0, left: true, right: true }} />
      <Strip u={SECTION.sidewalkRight} y={HEIGHTS.sidewalkRight} material={M.slabsRight()} from={J2_CUT.s1} sides={{ baseY: 0, left: true, right: true }} />
      <StreetInstances geometry={parts.apronKerb} material={M.kerbWhite()} placements={parts.apronWhite} />
      <StreetInstances geometry={parts.apronKerb} material={M.kerbBlack()} placements={parts.apronBlack} />
      <Strip u={[SECTION.kerbApron[1], CORRIDOR.u1]} y={HEIGHTS.apron} material={M.apron()} to={J2_CUT.s0} sides={{ baseY: 0, left: true }} />
      <Strip u={[SECTION.kerbApron[1], CORRIDOR.u1]} y={HEIGHTS.apron} material={M.apron()} from={J2_CUT.s1} sides={{ baseY: 0, left: true }} />
      <Strip u={[CORRIDOR.u0, SECTION.sidewalkLeftOuter]} y={HEIGHTS.sidewalkLeft} material={M.planting()} />

      {/* Markings */}
      <StreetInstances geometry={parts.dash} material={M.roadPaint()} placements={parts.dashes} />
      <StreetInstances geometry={parts.bayLine} material={M.roadPaint()} placements={parts.bays} />
    </group>
  );
};
