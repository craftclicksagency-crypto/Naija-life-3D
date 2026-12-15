import { CHARACTER_ASSETS, isChild } from '../character/config/characterAssets';
import { StreetCast, besidePlayer } from './streetCast';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { GltfCharacter } from '../character/GltfCharacter';
import { createCharacterMotion, localPlayerMotion, type CharacterMotion } from '../engine/playerMotion';
import { physicsWorld } from '../engine/physics/collision';
import { registerInteractable } from '../gameplay/interactions';
import { missions } from '../gameplay/missions';
import { vehicleOccupancy } from '../gameplay/vehicleOccupancy';
import { collectVehicleObstacles, estatePromenade, registerLiveNpc } from '../gameplay/streetNpcs';
import {
  computeNpcLod,
  createNpcRuntime,
  stepNpc,
  triggerNpcGreeting,
  type CrowdQuality,
  type NpcRuntime,
  type NpcSpec,
  type VehicleObstacle,
} from '../gameplay/streetNpcsCore';

interface StreetNpcLayerProps {
  district: 'abuja-estate' | 'wuse-2';
  quality: CrowdQuality;
  buildSpecs: () => NpcSpec[];
  groundY: (x: number, z: number) => number;
  isCarriageway: (x: number, z: number) => boolean;
}

interface NpcInstance {
  spec: NpcSpec;
  runtime: NpcRuntime;
  motion: CharacterMotion;
  lodRef: React.MutableRefObject<{ visible: boolean; animStride: number }>;
  liveRec: { visible: boolean; animStride: number };
  poly: [number, number][];
  simAccum: number;
  lastPolyX: number;
  lastPolyZ: number;
}

const PED_COLLIDER_R = 0.36;
const PED_SPACING = 0.85;

function updatePoly(poly: [number, number][], x: number, z: number) {
  poly[0][0] = x - PED_COLLIDER_R; poly[0][1] = z - PED_COLLIDER_R;
  poly[1][0] = x + PED_COLLIDER_R; poly[1][1] = z - PED_COLLIDER_R;
  poly[2][0] = x + PED_COLLIDER_R; poly[2][1] = z + PED_COLLIDER_R;
  poly[3][0] = x - PED_COLLIDER_R; poly[3][1] = z + PED_COLLIDER_R;
}

/**
 * Active street NPCs for Abuja Estate or Wuse II.
 *
 * - Drives all NPC routines in one `useFrame` via in-place `CharacterMotion` (zero React re-renders).
 * - Keeps pedestrians on sidewalks and designated crossings, yielding to vehicles.
 * - Registers low-priority greeting interactables so missions/shops/vehicles stay top priority.
 * - Applies Low-preset crowd caps and distance-based simulation/animation throttling.
 * - Cleans up all colliders, interactables, and live records on unmount (no Estate Link duplicates).
 */
export { StreetCast };

function populateStreet(specs: NpcSpec[], district: string, cast: React.ContextType<typeof StreetCast>): NpcSpec[] {
  if (!cast) return specs;
  const estate = district === 'abuja-estate';
  const roster = estate
    ? ['street_guy', 'boy9', 'girl7', 'boy10'] as const
    : ['street_guy', 'girl9', 'boy13', 'girl12'] as const;
  const walkers = [...specs];
  let next = 0;
  roster.forEach((id, i) => {
    if (id === cast.player || (!cast.family && isChild(id))) return;
    const { displayName, gender, locomotion } = CHARACTER_ASSETS[id];
    const name = id === 'street_guy' ? 'Kunle' : displayName;
    const speed = locomotion.walkSpeed;
    if (estate) {
      walkers.push(estatePromenade(id, name, gender, speed, i));
    } else {
      // Reuse established Wuse sidewalk routes without increasing its crowd budget.
      while (next < walkers.length && !walkers[next].print) next++;
      if (next >= walkers.length) return;
      walkers[next] = { ...walkers[next], id: 'npc_wuse2_' + id, name, gender, assetId: id,
        print: undefined, clothColor: null, walkSpeed: speed, greetingLine: name + ': Welcome to Wuse II!' };
      next++;
    }
  });
  // A resident in the player's own model borrows another (a printed outfit already makes it a different look).
  return walkers.map((spec) => {
    if (spec.print) return spec;
    const assetId = besidePlayer(spec.assetId, cast.player);
    return assetId === spec.assetId ? spec : { ...spec, assetId };
  });
}

export const StreetNpcLayer: React.FC<StreetNpcLayerProps> = React.memo(
  ({ district, quality, buildSpecs, groundY, isCarriageway }) => {
    const cast = React.useContext(StreetCast);
  const base = useMemo(buildSpecs, [buildSpecs]);
  const instances = useMemo<NpcInstance[]>(() => {
    const specs = populateStreet(base, district, cast);
    const earlier: NpcRuntime[] = [];
    return specs.map((spec) => {
      const runtime = createNpcRuntime(spec, groundY);
      // Delay alone cannot separate two routines that start at the same doorway.
      const startX = runtime.x, startZ = runtime.z;
      const publicSpace = (x: number, z: number) => !isCarriageway(x, z) &&
        earlier.every(other => Math.hypot(x - other.x, z - other.z) >= PED_SPACING) &&
        physicsWorld.isSpaceFree(x, groundY(x, z), z, PED_COLLIDER_R, 1.75);
      if (earlier.some(other => Math.hypot(startX - other.x, startZ - other.z) < PED_SPACING)) {
        const first = spec.legPaths[0]?.find(wp => Math.hypot(wp.x - startX, wp.z - startZ) > .3);
        const yaw = first ? Math.atan2(first.x - startX, first.z - startZ) : runtime.yaw;
        for (const angle of [yaw, yaw + Math.PI, yaw - Math.PI / 2, yaw + Math.PI / 2]) {
          const x = startX + Math.sin(angle) * 1.05, z = startZ + Math.cos(angle) * 1.05;
          if (!publicSpace(x, z)) continue;
          Object.assign(runtime, {x, z, y: groundY(x, z)});
          break;
        }
      }
      earlier.push(runtime);
      const motion = createCharacterMotion({ x: runtime.x, y: runtime.y, z: runtime.z }, runtime.yaw);
      const poly: [number, number][] = [
        [runtime.x - PED_COLLIDER_R, runtime.z - PED_COLLIDER_R],
        [runtime.x + PED_COLLIDER_R, runtime.z - PED_COLLIDER_R],
        [runtime.x + PED_COLLIDER_R, runtime.z + PED_COLLIDER_R],
        [runtime.x - PED_COLLIDER_R, runtime.z + PED_COLLIDER_R],
      ];
      return {
        spec,
        runtime,
        motion,
        lodRef: { current: { visible: true, animStride: 1 } },
        liveRec: { visible: true, animStride: 1 },
        poly,
        simAccum: 0,
        lastPolyX: NaN,
        lastPolyZ: NaN,
      };
    });
  }, [base, groundY, district, cast, isCarriageway]);

  const qualityRef = useRef<CrowdQuality>(quality);
  qualityRef.current = quality;
  const vehiclesRef = useRef<VehicleObstacle[]>([]);
  const orderRef = useRef<{ inst: NpcInstance; dist: number }[]>([]);
  const [mountedNpcs, setMountedNpcs] = useState<ReadonlySet<NpcInstance>>(() => new Set());
  const requestedNpcs = useRef({ instances, npcs: new Set<NpcInstance>() });

  // Register dynamic colliders, live registry records, and greeting interactables; clean up on unmount.
  useEffect(() => {
    const cleanups: (() => void)[] = [];

    for (const inst of instances) {
      const { spec, runtime, poly } = inst;
      updatePoly(poly, runtime.x, runtime.z);
      physicsWorld.setDynamicPolygon(spec.id, poly, runtime.y, runtime.y + 1.8, 'Pedestrian');
      inst.lastPolyX = runtime.x;
      inst.lastPolyZ = runtime.z;

      const liveRec = {
        spec,
        runtime,
        get visible() { return inst.liveRec.visible; },
        get animStride() { return inst.liveRec.animStride; },
        greet: (px: number, pz: number) => triggerNpcGreeting(runtime, px, pz, 3.8),
      };
      cleanups.push(registerLiveNpc(liveRec));

      // Priority 2 keeps mission objectives (10), vehicles (7–20), and shop stations (4–6) reachable first.
      cleanups.push(
        registerInteractable({
          id: `greet_${spec.id}`,
          label: () => `Greet ${spec.name}`,
          icon: '👋',
          s: 0,
          u: 0,
          radius: 2.6,
          priority: 2,
          location: district,
          at: () => [runtime.x, runtime.z],
          available: () => !vehicleOccupancy.get().occupied && inst.lodRef.current.visible,
          run: (px, pz) => {
            triggerNpcGreeting(runtime, px, pz, 3.8);
            return { toast: { ok: true, text: spec.greetingLine } };
          },
        }),
      );
    }

    return () => {
      cleanups.forEach((off) => off());
      for (const inst of instances) {
        physicsWorld.removeDynamic(inst.spec.id);
      }
    };
  }, [instances, district]);

  const canStand = useMemo(() => {
    return (id: string, x: number, y: number, z: number): boolean => {
      // Avoid walking into the player on foot
      if (!vehicleOccupancy.get().occupied) {
        const me = localPlayerMotion.position;
        if ((x - me.x) ** 2 + (z - me.z) ** 2 < 0.65 * 0.65) return false;
      }
      if (instances.some(other => other.spec.id !== id && other.liveRec.visible &&
        Math.hypot(x - other.runtime.x, z - other.runtime.z) < PED_SPACING)) return false;
      return physicsWorld.withoutDynamic(id, () => physicsWorld.isSpaceFree(x, y, z, 0.34, 1.75));
    };
  }, [instances]);

  useFrame((_, delta) => {
    if (requestedNpcs.current.instances !== instances) {
      requestedNpcs.current = { instances, npcs: new Set<NpcInstance>() };
    }
    const requested = requestedNpcs.current.npcs;
    const previousCount = requested.size;
    const dt = Math.min(delta, 0.1);
    const me = localPlayerMotion.position;
    const vehicles = collectVehicleObstacles(district, vehiclesRef.current);
    const activeMissionPlaceId = missions.currentObjective()?.dest.id ?? null;

    // Sort NPCs by distance to player so closest NPCs always receive the active crowd slots
    const order = orderRef.current;
    order.length = instances.length;
    for (let i = 0; i < instances.length; i++) {
      const inst = instances[i];
      const dist = Math.hypot(inst.runtime.x - me.x, inst.runtime.z - me.z);
      if (order[i]) {
        order[i].inst = inst;
        order[i].dist = dist;
      } else {
        order[i] = { inst, dist };
      }
    }
    order.sort((a, b) => a.dist - b.dist);

    const env = {
      vehicles,
      groundY,
      canStand,
      activeMissionPlaceId,
      isCarriageway,
    };

    for (let rank = 0; rank < order.length; rank++) {
      const { inst, dist } = order[rank];
      const lod = computeNpcLod(dist, qualityRef.current, rank);
      // Only request models for NPCs in the active crowd. Keep each rig mounted after its first appearance.
      if (lod.visible) requested.add(inst);
      if (!lod.visible && inst.liveRec.visible) {
        physicsWorld.removeDynamic(inst.spec.id);
        inst.lastPolyX = NaN;
      }
      inst.lodRef.current.visible = lod.visible;
      inst.lodRef.current.animStride = lod.animStride;
      inst.liveRec.visible = lod.visible;
      inst.liveRec.animStride = lod.animStride;

      inst.simAccum += dt;
      if (lod.simInterval > 0 && inst.simAccum < lod.simInterval) {
        continue;
      }
      const stepDt = inst.simAccum;
      inst.simAccum = 0;

      stepNpc(inst.runtime, inst.spec, stepDt, env);

      // Sync motion in place (zero React re-renders)
      const rt = inst.runtime;
      const m = inst.motion;
      m.position.set(rt.x, rt.y, rt.z);
      m.rotationY = rt.yaw;
      m.velocity.set(rt.vx, 0, rt.vz);
      m.animation = rt.animation;
      m.playbackRate = rt.playbackRate;

      // Update pedestrian collider when moved (> 4cm) so players and vehicles never clip into NPCs
      if (lod.visible && (Number.isNaN(inst.lastPolyX) || Math.hypot(rt.x - inst.lastPolyX, rt.z - inst.lastPolyZ) > 0.04)) {
        updatePoly(inst.poly, rt.x, rt.z);
        physicsWorld.setDynamicPolygon(inst.spec.id, inst.poly, rt.y, rt.y + 1.8, 'Pedestrian');
        inst.lastPolyX = rt.x;
        inst.lastPolyZ = rt.z;
      }
    }
    if (requested.size !== previousCount) setMountedNpcs(new Set(requested));
  });

  return (
    <group name={district === 'abuja-estate' ? 'estate-street-npcs' : 'wuse2-street-npcs'}>
      {instances.filter((inst) => mountedNpcs.has(inst)).map((inst) => (
        <GltfCharacter
          key={inst.spec.id}
          position={{ x: 0, y: 0, z: 0 }}
          rotationY={0}
          velocity={{ x: 0, y: 0, z: 0 }}
          animation="idle"
          motion={inst.motion}
          lodRef={inst.lodRef}
          displayName={inst.spec.name}
          isLocalPlayer={false}
          npc
          gender={inst.spec.gender}
          assetId={inst.spec.assetId}
          skinTone={inst.spec.skinTone}
          residentId={inst.spec.id}
          print={inst.spec.print}
          clothColor={inst.spec.clothColor}
        />
      ))}
    </group>
  );
});
StreetNpcLayer.displayName = 'StreetNpcLayer';
