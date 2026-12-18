import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoadCorridor } from './RoadCorridor';
import { EstateRoadSurfaces } from './EstateRoadSurfaces';
import { StreetLifeLighting } from './StreetLifeLighting';
import { StreetContent, StreetColliders } from './StreetContent';
import { Backdrop } from './Backdrop';
import { MamaChidiShop } from '../buildings/MamaChidiShop';
import { RestaurantBuilding } from '../buildings/RestaurantBuilding';
import { StarterHome } from '../buildings/StarterHomeBuilding';
import { EstateAdditions } from '../buildings/EstateBuildings';
import { VehicleFleet } from '../vehicles/VehicleFleet';
import { LinkRoad } from '../link/LinkRoad';
import { LinkGate } from '../link/LinkGate';
import { EstateSurroundings } from '../link/EstateSurroundings';
import { LinkWatcher } from '../link/LinkWatcher';
import { VEHICLE_MODELS_ACTIVE } from '../vehicles/vehicleAvailability';
import { registerStreetPhysics } from './physics';
import { physicsWorld } from '../../engine/physics/collision';
import { FleetVehicles } from '../vehicles/FleetVehicles';
import { ConvoyVehicle } from '../vehicles/ConvoyVehicle';
import { TrafficLayer } from '../vehicles/TrafficLayer';
import { traffic } from '../../gameplay/traffic';
import { abujaNet } from '../link/networkStore';
import { clearDrivableArea, setDrivableArea } from '../../gameplay/vehicleDriving';
import { estateCarriageway, estateDrivable } from '../link/estateDriving';
import { MusicBillboard } from '../effects/MusicBillboard';
import { StreetNpcLayer } from '../StreetNpcLayer';
import { buildEstateNpcSpecs } from '../../gameplay/streetNpcs';
import type { GraphicsQuality } from '../../types';

const estateGround = (x: number, z: number) => physicsWorld.getGroundHeight(x, z);

export interface StreetLifeSceneProps {
  shadows?: boolean;
  shadowMapSize?: number;
  /** Detail level: leaf density and small kerb details. Layout is identical at every level. */
  quality?: GraphicsQuality;
  /** Point the sun's shadow frustum follows (player position in gameplay). */
  focusRef?: React.MutableRefObject<THREE.Vector3>;
  /** Register colliders and ground profile with the shared physics world (gameplay). */
  registerPhysics?: boolean;
  playActive?: boolean;
  prewarmLinkAtSpawn?: boolean;
}

/**
 * Wuse 2 Street Life — playable reconstruction of docs/reference/wuse2_street_life.webp.
 * Memoised: App re-renders every frame for HUD state, the street never needs to.
 */
export const StreetLifeScene: React.FC<StreetLifeSceneProps> = React.memo(
  ({ shadows = true, shadowMapSize = 1024, quality = 'medium', focusRef, registerPhysics = false, playActive = false, prewarmLinkAtSpawn }) => {
    const fallbackFocus = useRef(new THREE.Vector3(-6, 0, -8));
    const focus = focusRef ?? fallbackFocus;

    const onColliders = useCallback(
      (colliders: StreetColliders) => {
        if (registerPhysics) registerStreetPhysics(colliders);
      },
      [registerPhysics]
    );
    useLayoutEffect(() => () => {
      if (registerPhysics) physicsWorld.clearIfOwner('abuja-estate');
    }, [registerPhysics]);
    // cars of the approved collection drive on the street and the Estate Link
    useEffect(() => {
      if (!registerPhysics) return;
      setDrivableArea(estateDrivable, 'abuja-estate');
      const offCarriage = traffic.setCarriageway('abuja-estate', estateCarriageway);
      void abujaNet.load().catch(() => undefined);
      return () => { clearDrivableArea('abuja-estate'); offCarriage(); };
    }, [registerPhysics]);

    return (
      <group>
        <StreetLifeLighting shadows={shadows} shadowMapSize={shadowMapSize} focus={focus} />
        <RoadCorridor quality={quality} />
        {/* the estate's own roads: roundabout, Back Lane, Service Road, Clinic Road, two stubs (Phase 1 Stage B) */}
        <EstateRoadSurfaces shadows={shadows} />
        <StreetContent quality={quality} onColliders={onColliders} />
        <Backdrop />
        {/* the Estate Link road behind the street, to Wuse II */}
        <LinkRoad world="estate" shadows={shadows} />
        <LinkGate world="estate" active={playActive} lowQuality={quality === 'low'} focusRef={focus} />
        {/* real Wuse II around the estate, beyond its walls (Wuse II Stage B: massing and the Ahmadu Bello Way junction) */}
        <EstateSurroundings active={playActive} />
        {playActive && <LinkWatcher world="estate" prewarmAtSpawn={prewarmLinkAtSpawn} />}
        {/* Enterable buildings (interior detail loads only nearby) */}
        <MamaChidiShop playerRef={focus} />
        <RestaurantBuilding playerRef={focus} active={playActive} lowQuality={quality === 'low'} />
        <StarterHome playerRef={focus} />
        <EstateAdditions active={playActive} quality={quality} playerRef={focus} />
        {VEHICLE_MODELS_ACTIVE && <VehicleFleet playerRef={focus} quality={quality} />}
        {registerPhysics && <FleetVehicles area="abuja-estate" groundY={estateGround} proxiesOnly={!playActive} />}
        {registerPhysics && playActive && <ConvoyVehicle area="abuja-estate" groundY={estateGround} />}
        {registerPhysics && playActive && <TrafficLayer />}
        {registerPhysics && playActive && (
          <StreetNpcLayer
            district="abuja-estate"
            quality={quality}
            buildSpecs={buildEstateNpcSpecs}
            groundY={estateGround}
            isCarriageway={estateCarriageway}
          />
        )}
        <MusicBillboard position={[-11.5, 0, -28]} rotationY={0.45} />
      </group>
    );
  }
);
StreetLifeScene.displayName = 'StreetLifeScene';
