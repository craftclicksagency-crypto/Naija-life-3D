import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoadCorridor } from './RoadCorridor';
import { EstateRoadSurfaces } from './EstateRoadSurfaces';
import { StreetLifeLighting } from './StreetLifeLighting';
import { StreetContent, StreetColliders } from './StreetContent';
import { prepareStreet } from './streetStore';
import { inSlices, setPace } from '../../engine/timeSlice';
import { warmPrograms } from '../../engine/scene/warmScene';
import { Backdrop } from './Backdrop';
import { MamaChidiShop } from '../buildings/MamaChidiShop';
import { RestaurantBuilding } from '../buildings/RestaurantBuilding';
import { StarterHome } from '../buildings/StarterHomeBuilding';
import { EstateAdditions } from '../buildings/EstateBuildings';
import { VehicleFleet } from '../vehicles/VehicleFleet';
import { LinkRoad } from '../link/LinkRoad';
import { StreetsAround } from '../link/StreetsAround';
import { LinkWatcher } from '../link/LinkWatcher';
import { VEHICLE_MODELS_ACTIVE } from '../vehicles/vehicleAvailability';
import { registerStreetPhysics } from './physics';
import { physicsWorld } from '../../engine/physics/collision';
import { FleetVehicles } from '../vehicles/FleetVehicles';
import { ConvoyVehicle } from '../vehicles/ConvoyVehicle';
import { TrafficLayer } from '../vehicles/TrafficLayer';
import { traffic } from '../../gameplay/traffic';
import { abujaNet } from '../link/networkStore';
import { clearDrivableArea, setBeyondArea, setDrivableArea } from '../../gameplay/vehicleDriving';
import { estateCarriageway, estateDrivable, pastEntrance } from '../link/estateDriving';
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
  /**
   * The game is opening, under its loading cover: prepare the street first, then mount the estate one part per frame,
   * and report when all of it stands. Read once, at mount; otherwise (arriving by road) everything mounts at once.
   */
  onAllMounted?: () => void;
}

/** Lighting; road; street with its colliders; the land around; buildings; vehicles and people. */
const LAST_STEP = 5;

/**
 * Wuse 2 Street Life — playable reconstruction of docs/reference/wuse2_street_life.webp.
 * Memoised: App re-renders every frame for HUD state, the street never needs to.
 */
export const StreetLifeScene: React.FC<StreetLifeSceneProps> = React.memo(
  ({ shadows = true, shadowMapSize = 1024, quality = 'medium', focusRef, registerPhysics = false, playActive = false, prewarmLinkAtSpawn, onAllMounted }) => {
    const [step, setStep] = useState(() => (onAllMounted ? 0 : LAST_STEP));
    const [prepared, setPrepared] = useState(!onAllMounted);
    const allMounted = useRef(onAllMounted);
    const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene), camera = useThree((s) => s.camera);
    const gone = useRef(false);
    useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
    useEffect(() => {
      if (prepared) return;
      let live = true;
      setPace('covered');
      void prepareStreet(quality).then(() => { if (live) { setPace('play'); setPrepared(true); } });
      return () => { live = false; setPace('play'); };
    }, [prepared, quality]);
    useFrame(() => {
      if (!prepared || !allMounted.current) return;
      if (step < LAST_STEP) setStep(step + 1);
      else {
        const tell = allMounted.current; allMounted.current = undefined;
        // all of it stands: build its shaders one at a time, still under the cover, then open
        setPace('covered');
        void inSlices(warmPrograms(gl, scene, camera), () => gone.current)
          .catch((e) => console.error('shaders not prepared:', e)) // they are then built when first drawn, as before
          .finally(() => { setPace('play'); if (!gone.current) tell(); });
      }
    });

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
      setBeyondArea(pastEntrance);
      const offCarriage = traffic.setCarriageway('abuja-estate', estateCarriageway);
      void abujaNet.load().catch(() => undefined);
      return () => { clearDrivableArea('abuja-estate'); offCarriage(); };
    }, [registerPhysics]);

    return (
      <group>
        <StreetLifeLighting shadows={shadows} shadowMapSize={shadowMapSize} focus={focus} />
        {step >= 1 && <RoadCorridor quality={quality} />}
        {/* the estate's own roads: roundabout, Back Lane, Service Road, Clinic Road, two stubs (Phase 1 Stage B) */}
        {step >= 1 && <EstateRoadSurfaces shadows={shadows} />}
        {step >= 2 && <StreetContent quality={quality} onColliders={onColliders} />}
        {step >= 3 && <>
        <Backdrop />
        {/* the estate's entrance road, to the real street outside */}
        <LinkRoad shadows={shadows} />
        {/* the real streets and ground of Wuse II around the estate, at their true place */}
        <StreetsAround active={playActive} />
        {playActive && <LinkWatcher world="estate" prewarmAtSpawn={prewarmLinkAtSpawn} />}
        </>}
        {step >= 4 && <>
        {/* Enterable buildings (interior detail loads only nearby) */}
        <MamaChidiShop playerRef={focus} />
        <RestaurantBuilding playerRef={focus} active={playActive} lowQuality={quality === 'low'} />
        <StarterHome playerRef={focus} />
        <EstateAdditions active={playActive} quality={quality} playerRef={focus} />
        </>}
        {step >= 5 && <>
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
        </>}
      </group>
    );
  }
);
StreetLifeScene.displayName = 'StreetLifeScene';

/**
 * The estate as it stands in Wuse II, seen from outside it: the same street, roads and buildings, without its sky, physics, cars
 * and people (they belong to the side the player is on). EstateInWuse.tsx puts it at its place in the city.
 */
export const EstateStanding: React.FC<{ quality: GraphicsQuality; shadows: boolean; active: boolean; focusRef: React.MutableRefObject<THREE.Vector3> }> = React.memo(({ quality, shadows, active, focusRef }) => {
  const [step, setStep] = useState(0);
  useFrame(() => { if (step < 3) setStep(step + 1); });
  return (
    <group>
      <RoadCorridor quality={quality} />
      <EstateRoadSurfaces shadows={shadows} />
      {step >= 1 && <StreetContent quality={quality} />}
      {step >= 2 && <LinkRoad shadows={shadows} />}
      {step >= 3 && <>
        <MamaChidiShop playerRef={focusRef} />
        <RestaurantBuilding playerRef={focusRef} active={active} lowQuality={quality === 'low'} />
        <StarterHome playerRef={focusRef} />
        <EstateAdditions active={active} quality={quality} playerRef={focusRef} />
        <MusicBillboard position={[-11.5, 0, -28]} rotationY={0.45} />
      </>}
    </group>
  );
});
EstateStanding.displayName = 'EstateStanding';
