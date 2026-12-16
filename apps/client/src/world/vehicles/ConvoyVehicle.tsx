import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { convoy, sampleConvoyRoute, useConvoy } from '../../gameplay/convoy';
import { PRESIDENT_CAR, formation } from '../../gameplay/motorcade';
import { externalMotion } from '../../gameplay/vehicleDriving';
import { streetPoint, streetYaw } from '../streetlife/layout';
import { missions, useMissions } from '../../gameplay/missions';
import { localPlayerMotion } from '../../engine/playerMotion';
import { vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { playerEvents } from '../../engine/playerEvents';
import { abujaToEstate, abujaYawToEstate, estateToAbuja, estateYawToAbuja } from '../link/abujaLink';
import type { AreaId } from '../link/networkStore';
import { FleetCar } from './FleetCar';
import type { VehiclePlacement } from './vehiclePlacements';

const AMINU_BAY: [number, number] = [-1832.57, -1122.63];
const ESTATE_STAGING: [number, number] = [-1.19, -18];

/**
 * Renders the Presidential Candidate flagship and six accompanying cars in the active district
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

  const cars = useMemo<VehiclePlacement[]>(() => formation('politician').map(member => {
    const pose = convoy.poseInArea(area);
    return {
      key: member.index === 0 ? 'mission-convoy-lead' : 'mission-escort-' + member.index,
      // the flagship carrying the candidate is the President's car (the 2021 Cadillac Escalade)
      type: member.index === 0 ? PRESIDENT_CAR : member.type,
      motorcade: {
        ...member, passenger: member.index === 0 ? 'politician_agbada' : undefined,
        security: member.index === 1 || member.index === 6,
      },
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
  }), [area, groundY]);
  const placement = cars[0];
  React.useEffect(() => {
    if (!cState.active) return;
    for (const car of cars) externalMotion.set(car.key, { speed: 0, steer: 0, maxSteer: 0.6 });
    return () => { for (const car of cars) externalMotion.delete(car.key); };
  }, [cars, cState.active]);

  useFrame((state, dt) => {
    const c = convoy.get();
    if (!c.active) return;

    const p = localPlayerMotion.position;
    const [playerAbujaX, playerAbujaZ] = area === 'abuja-estate' ? estateToAbuja(p.x, p.z) : [p.x, p.z];
    const inVehicle = Boolean(vehicleOccupancy.get().occupied);

    const res = convoy.step(dt, playerAbujaX, playerAbujaZ, inVehicle);
    for (const car of cars) {
      const motion = externalMotion.get(car.key);
      if (motion) motion.speed = res.speed;
    }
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
    // Sample the road behind the lead, including the curved Estate approach
    // before the start marker. Clamping negative distances stacks the cars.
    for (let i = 1; i < cars.length; i++) {
      const d = res.distAlong - i * 8;
      const w = cars[i].world!;
      if (d < 0) {
        const point = streetPoint(18 - d, -1.19);
        const yaw = streetYaw(18 - d);
        [w.x, w.z] = area === 'abuja-estate' ? [point.x, point.z] : estateToAbuja(point.x, point.z);
        w.yaw = area === 'abuja-estate' ? yaw : estateYawToAbuja(yaw);
      } else {
        const sample = sampleConvoyRoute(d);
        [w.x, w.z] = area === 'abuja-estate' ? abujaToEstate(sample.X, sample.Z) : [sample.X, sample.Z];
        w.yaw = area === 'abuja-estate' ? abujaYawToEstate(sample.yaw) : sample.yaw;
      }
      w.y = groundY(w.x, w.z);
    }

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
      {cars.map(p => <FleetCar key={p.key} p={p} npcDriver shadows />)}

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
