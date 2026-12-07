import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { convoy, useConvoy } from '../../gameplay/convoy';
import { missions, useMissions } from '../../gameplay/missions';
import { localPlayerMotion } from '../../engine/playerMotion';
import { vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { playerEvents } from '../../engine/playerEvents';
import { estateToAbuja } from '../link/abujaLink';
import type { AreaId } from '../link/networkStore';
import { FleetCar } from './FleetCar';
import type { VehiclePlacement } from './vehiclePlacements';

const AMINU_BAY: [number, number] = [-1832.57, -1122.63];
const ESTATE_STAGING: [number, number] = [-1.19, -18];

/**
 * Renders the single Presidential Candidate flagship vehicle (`century_1997`) in the active district
 * plus ground markers for the Abuja Estate staging zone and Wuse II Aminu Kano escort bay.
 * Driven by the shared Abuja-frame `convoy` store so Estate Link crossings never duplicate or lose it.
 */
export const ConvoyVehicle: React.FC<{ area: AreaId; groundY: (x: number, z: number) => number }> = ({
  area,
  groundY,
}) => {
  const cState = useConvoy();
  const mState = useMissions();
  const beaconRef = useRef<THREE.Mesh>(null);

  const placement = useMemo<VehiclePlacement>(() => {
    const pose = convoy.poseInArea(area);
    return {
      key: 'mission-convoy-lead',
      type: 'century_1997',
      s: 0,
      u: 0,
      yaw: pose.yaw,
      kind: 'road',
      drivable: false,
      location: area,
      world: {
        x: pose.x,
        y: groundY(pose.x, pose.z),
        z: pose.z,
        yaw: pose.yaw,
      },
    };
  }, [area, groundY]);

  useFrame((state, dt) => {
    const c = convoy.get();
    if (!c.active) return;

    const p = localPlayerMotion.position;
    const [playerAbujaX, playerAbujaZ] = area === 'abuja-estate' ? estateToAbuja(p.x, p.z) : [p.x, p.z];
    const inVehicle = Boolean(vehicleOccupancy.get().occupied);

    const res = convoy.step(dt, playerAbujaX, playerAbujaZ, inVehicle);
    if (res.justArrived) {
      const ev = missions.recordEvent({
        type: 'convoy_arrived',
        districtId: area,
        x: p.x,
        z: p.z,
      });
      if (ev.ok && ev.message) {
        playerEvents.emit({ type: 'notice', text: ev.message });
      }
    }

    const pose = convoy.poseInArea(area);
    const y = groundY(pose.x, pose.z);
    placement.location = area;
    placement.yaw = pose.yaw;
    placement.world = { x: pose.x, y, z: pose.z, yaw: pose.yaw };

    if (beaconRef.current) {
      const pulse = 1 + Math.sin(state.clock.elapsedTime * 5) * 0.14;
      beaconRef.current.position.set(pose.x, y + 2.35, pose.z);
      beaconRef.current.scale.set(pulse, pulse, pulse);
    }
  });

  if (!cState.active) return null;

  const isEscort = mState.activeMissionId === 'fac_pol_escort';
  const showStagingRing = isEscort && area === 'abuja-estate' && cState.phase === 'staging';
  const showEscortBay = isEscort && area === 'wuse-2';
  const bayY = showEscortBay ? groundY(AMINU_BAY[0], AMINU_BAY[1]) + 0.08 : 0;
  const stageY = showStagingRing ? groundY(ESTATE_STAGING[0], ESTATE_STAGING[1]) + 0.08 : 0;

  return (
    <group name="mission-convoy">
      <FleetCar p={placement} npcDriver={true} shadows={true} />

      {/* Amber escort beacon above the Candidate's flagship */}
      <mesh ref={beaconRef} position={[placement.world?.x ?? 0, (placement.world?.y ?? 0) + 2.35, placement.world?.z ?? 0]}>
        <octahedronGeometry args={[0.38, 0]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#f59e0b"
          emissiveIntensity={1.6}
          roughness={0.25}
          metalness={0.1}
        />
      </mesh>

      {/* Abuja Estate staging formation marker */}
      {showStagingRing && (
        <mesh position={[ESTATE_STAGING[0], stageY, ESTATE_STAGING[1]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[3.8, 4.6, 36]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.75} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Wuse II Aminu Kano marked escort bay */}
      {showEscortBay && (
        <mesh position={[AMINU_BAY[0], bayY, AMINU_BAY[1]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[4.6, 5.6, 40]} />
          <meshBasicMaterial
            color={cState.phase === 'arrived' ? '#00d67d' : '#fbbf24'}
            transparent
            opacity={0.78}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
};
