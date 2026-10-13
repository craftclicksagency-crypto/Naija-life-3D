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
import { registerStreetPhysics } from './physics';
import { physicsWorld } from '../../engine/physics/collision';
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

    return (
      <group>
        <StreetLifeLighting shadows={shadows} shadowMapSize={shadowMapSize} focus={focus} />
        <RoadCorridor quality={quality} />
        <StreetContent quality={quality} onColliders={onColliders} />
        <Backdrop />
        {/* Enterable buildings (interior detail loads only nearby) */}
        <MamaChidiShop playerRef={focus} />
        <RestaurantBuilding playerRef={focus} />
        <StarterHome playerRef={focus} />
        <VehicleFleet playerRef={focus} quality={quality} />
      </group>
    );
  }
);
StreetLifeScene.displayName = 'StreetLifeScene';
