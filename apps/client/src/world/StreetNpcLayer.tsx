import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { GltfCharacter } from '../character/GltfCharacter';
import { createCharacterMotion, localPlayerMotion, type CharacterMotion } from '../engine/playerMotion';
import { physicsWorld } from '../engine/physics/collision';
import { registerInteractable } from '../gameplay/interactions';
import { missions } from '../gameplay/missions';
import { vehicleOccupancy } from '../gameplay/vehicleOccupancy';
import {
  buildEstateNpcSpecs,
  buildWuse2NpcSpecs,
  collectVehicleObstacles,
  registerLiveNpc,
} from '../gameplay/streetNpcs';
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
import { estateCarriageway } from './link/estateDriving';
import { onLayer, wuse2Ground } from './wuse2/wuse2Data';

interface StreetNpcLayerProps {
  district: 'abuja-estate' | 'wuse-2';
  quality: CrowdQuality;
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
export const StreetNpcLayer: React.FC<StreetNpcLayerProps> = React.memo(({ district, quality }) => {
  const groundY = useMemo(
    () =>
      district === 'abuja-estate'
        ? (x: number, z: number) => physicsWorld.getGroundHeight(x, z)
        : (x: number, z: number) => wuse2Ground(x, z),
    [district],
  );

  const isCarriageway = useMemo(
    () =>
      district === 'abuja-estate'
        ? estateCarriageway
        : (x: number, z: number) => onLayer('asphalt', x, z),
    [district],
  );

  const instances = useMemo<NpcInstance[]>(() => {
    const specs = district === 'abuja-estate' ? buildEstateNpcSpecs() : buildWuse2NpcSpecs();
    return specs.map((spec) => {
      const runtime = createNpcRuntime(spec, groundY);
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
  }, [district, groundY]);

  const qualityRef = useRef<CrowdQuality>(quality);
  qualityRef.current = quality;
  const vehiclesRef = useRef<VehicleObstacle[]>([]);
  const orderRef = useRef<{ inst: NpcInstance; dist: number }[]>([]);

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
      return physicsWorld.withoutDynamic(id, () => physicsWorld.isSpaceFree(x, y, z, 0.34, 1.75));
    };
  }, []);

  useFrame((_, delta) => {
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
      if (Math.hypot(rt.x - inst.lastPolyX, rt.z - inst.lastPolyZ) > 0.04) {
        updatePoly(inst.poly, rt.x, rt.z);
        physicsWorld.setDynamicPolygon(inst.spec.id, inst.poly, rt.y, rt.y + 1.8, 'Pedestrian');
        inst.lastPolyX = rt.x;
        inst.lastPolyZ = rt.z;
      }
    }
  });

  return (
    <group name={district === 'abuja-estate' ? 'estate-street-npcs' : 'wuse2-street-npcs'}>
      {instances.map((inst) => (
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
          gender={inst.spec.gender}
          assetId={inst.spec.assetId}
          skinTone={inst.spec.skinTone}
          clothColor={inst.spec.clothColor}
        />
      ))}
    </group>
  );
});
StreetNpcLayer.displayName = 'StreetNpcLayer';
