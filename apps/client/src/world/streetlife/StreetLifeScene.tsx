import React, { useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoadCorridor } from './RoadCorridor';
import { StreetLifeLighting } from './StreetLifeLighting';
import { StreetContent, StreetColliders } from './StreetContent';
import { Backdrop } from './Backdrop';
import { MamaChidiShop } from '../buildings/MamaChidiShop';
import { RestaurantBuilding } from '../buildings/RestaurantBuilding';
import { StarterHome } from '../buildings/StarterHomeBuilding';
import { VehicleFleet } from '../vehicles/VehicleFleet';
import { LinkRoad } from '../link/LinkRoad';
import { LinkWatcher } from '../link/LinkWatcher';
import { VEHICLE_MODELS_ACTIVE } from '../vehicles/vehicleAvailability';
import { registerStreetPhysics } from './physics';
import { physicsWorld } from '../../engine/physics/collision';
import { FleetVehicles } from '../vehicles/FleetVehicles';
import { ConvoyVehicle } from '../vehicles/ConvoyVehicle';
import { TrafficLayer } from '../vehicles/TrafficLayer';
import { traffic } from '../../gameplay/traffic';
import { abujaNet } from '../link/networkStore';
import { setDrivableArea } from '../../gameplay/vehicleDriving';
import { estateCarriageway, estateDrivable } from '../link/estateDriving';
import { NairaSprayEffect } from '../effects/NairaSprayEffect';
import { MusicBillboard } from '../effects/MusicBillboard';
import { GltfCharacter } from '../../character/GltfCharacter';

const estateGround = (x: number, z: number) => physicsWorld.getGroundHeight(x, z);
const ESTATE_STREET_NPCS = [
  { id: 'npc_estate_amina', name: 'Amina', x: -8.2, y: 0.2, z: 6.5, rotY: 0.9, skinTone: undefined as string | undefined, clothColor: null as string | null },
  { id: 'npc_estate_zainab', name: 'Zainab', x: 4.5, y: 0.18, z: -4.5, rotY: -1.1, skinTone: '#824d35', clothColor: '#542c78' },
];
const npcPoly = (x: number, z: number, r = 0.38): [number, number][] => [
  [x - r, z - r],
  [x + r, z - r],
  [x + r, z + r],
  [x - r, z + r],
];
import type { GraphicsQuality } from '../../types';

export interface StreetLifeSceneProps {
  shadows?: boolean;
  shadowMapSize?: number;
  /** Detail level: leaf density and small kerb details. Layout is identical at every level. */
  quality?: GraphicsQuality;
  /** Point the sun's shadow frustum follows (player position in gameplay). */
  focusRef?: React.MutableRefObject<THREE.Vector3>;
  /** Register colliders and ground profile with the shared physics world (gameplay). */
  registerPhysics?: boolean;
}

/**
 * Wuse 2 Street Life — playable reconstruction of docs/reference/wuse2_street_life.webp.
 * Memoised: App re-renders every frame for HUD state, the street never needs to.
 */
export const StreetLifeScene: React.FC<StreetLifeSceneProps> = React.memo(
  ({ shadows = true, shadowMapSize = 1024, quality = 'medium', focusRef, registerPhysics = false }) => {
    const fallbackFocus = useRef(new THREE.Vector3(-6, 0, -8));
    const focus = focusRef ?? fallbackFocus;

    const onColliders = useCallback(
      (colliders: StreetColliders) => {
        if (registerPhysics) registerStreetPhysics(colliders);
      },
      [registerPhysics]
    );
    useEffect(() => () => {
      if (registerPhysics) physicsWorld.clear();
    }, [registerPhysics]);
    // cars of the approved collection drive on the street and the Estate Link
    useEffect(() => {
      if (!registerPhysics) return;
      setDrivableArea(estateDrivable);
      const offCarriage = traffic.setCarriageway('abuja-estate', estateCarriageway);
      void abujaNet.load().catch(() => undefined);
      return () => { setDrivableArea(null); offCarriage(); };
    }, [registerPhysics]);

    return (
      <group>
        <StreetLifeLighting shadows={shadows} shadowMapSize={shadowMapSize} focus={focus} />
        <RoadCorridor quality={quality} />
        <StreetContent quality={quality} onColliders={onColliders} />
        <Backdrop />
        {/* the Estate Link road behind the street, to Wuse II */}
        <LinkRoad world="estate" shadows={shadows} />
        <LinkWatcher world="estate" />
        {/* Enterable buildings (interior detail loads only nearby) */}
        <MamaChidiShop playerRef={focus} />
        <RestaurantBuilding playerRef={focus} />
        <StarterHome playerRef={focus} />
        {VEHICLE_MODELS_ACTIVE && <VehicleFleet playerRef={focus} quality={quality} />}
        {registerPhysics && <FleetVehicles area="abuja-estate" groundY={estateGround} />}
        {registerPhysics && <ConvoyVehicle area="abuja-estate" groundY={estateGround} />}
        {registerPhysics && <TrafficLayer />}
        {registerPhysics && <NairaSprayEffect />}
        {registerPhysics && <EstateStreetNpcs />}
        <MusicBillboard position={[-11.5, 0, -28]} rotationY={0.45} />
      </group>
    );
  }
);
StreetLifeScene.displayName = 'StreetLifeScene';

/** Sidewalk street NPCs in Abuja Estate with solid pedestrian colliders so vehicles and players never clip into them. */
const EstateStreetNpcs: React.FC = () => {
  useEffect(() => {
    for (const n of ESTATE_STREET_NPCS) {
      physicsWorld.setDynamicPolygon(n.id, npcPoly(n.x, n.z), n.y, n.y + 1.8, 'Pedestrian');
    }
    return () => {
      for (const n of ESTATE_STREET_NPCS) physicsWorld.removeDynamic(n.id);
    };
  }, []);
  return (
    <group name="estate-street-npcs">
      {ESTATE_STREET_NPCS.map((n) => (
        <GltfCharacter
          key={n.id}
          position={{ x: n.x, y: n.y, z: n.z }}
          rotationY={n.rotY}
          velocity={{ x: 0, y: 0, z: 0 }}
          animation="idle"
          displayName={n.name}
          isLocalPlayer={false}
          gender="female"
          assetId="woman_muslim"
          skinTone={n.skinTone}
          clothColor={n.clothColor}
        />
      ))}
    </group>
  );
};
