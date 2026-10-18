import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AnimationState, Vector3D } from '@naija-life/shared';
import { Billboard } from '@react-three/drei';
import { CanvasTextPanel } from '../world/components/CanvasTextPanel';
import type { PlayerLiveTransform } from '../engine/playerState';

export interface CharacterViewProps {
  position: Vector3D;
  rotationY: number;
  velocity: Vector3D;
  /**
   * When set, the avatar follows these live values every frame instead of the position, rotation
   * and velocity props (which then only seed the first render). Used by the local player, whose
   * transform changes every frame without re-rendering React.
   */
  transformSource?: PlayerLiveTransform;
  animation: AnimationState;
  displayName?: string;
  isLocalPlayer?: boolean;
  gender?: 'male' | 'female';
  shirtColor?: string;
  skinTone?: string;
  denimShade?: string;
  isSeated?: boolean;
}

/**
 * High-Fidelity Procedural African Citizen Avatar
 *
 * Appearance Targets:
 * - Female: Olive hijab (#526233), cream blouse (#f7f2e7), charcoal wide-leg trousers (#2d3036), white trainers.
 * - Male: Short textured fade haircut, trimmed beard, beige overshirt (#c8ab80), black inner shirt (#1c1c1c),
 *         charcoal trousers, white sneakers. (Male reference upper body only; lower body harmonized).
 *
 * Animation States Supported:
 * - Idle, Walk, Run, Turn, Wave, Sit Down, Seated Idle, Stand Up
 */
export const CharacterView: React.FC<CharacterViewProps> = ({
  position,
  rotationY,
  transformSource,
  animation,
  displayName = 'Dev Prototype Avatar',
  isLocalPlayer = true,
  gender = 'male',
  shirtColor,
  skinTone = '#422817', // Rich warm African complexion
  denimShade = '#25282e', // Charcoal slate
  isSeated = false,
}) => {
  const groupRef = useRef<THREE.Group>(null);

  // Articulated joint hierarchy refs
  const rootPelvisRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const leftForearmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);

  // Animation phase timer
  const animTimeRef = useRef(0);
  const seatedProgressRef = useRef(isSeated ? 1.0 : 0.0);

  const isFemale = gender === 'female';

  // 1. Olive Hijab Drapery Texture (rich woven matte olive fabric)
  const oliveHijabTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#4c5c2d';
      ctx.fillRect(0, 0, 256, 256);
      // Subtle linen warp and weft
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1.0;
      for (let i = 0; i < 256; i += 4) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
      for (let j = 0; j < 256; j += 4) {
        ctx.beginPath();
        ctx.moveTo(0, j);
        ctx.lineTo(256, j);
        ctx.stroke();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    return texture;
  }, []);

  // 2. Cream Blouse Fabric Texture (soft draping silk-cotton)
  const creamBlouseTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = shirtColor || '#f7f2e8';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = 'rgba(235, 226, 212, 0.5)';
      for (let x = 0; x < 256; x += 4) {
        for (let y = 0; y < 256; y += 4) {
          if ((x + y) % 8 === 0) ctx.fillRect(x, y, 2, 2);
        }
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    return texture;
  }, [shirtColor]);

  // 3. Beige Safari Overshirt Texture (Male reference)
  const beigeOvershirtTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#caa97e';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.07)';
      ctx.lineWidth = 1;
      for (let x = 0; x < 256; x += 6) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 256);
        ctx.stroke();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    return texture;
  }, []);

  // 4. Charcoal Wide-Leg / Denim Trouser Texture
  const charcoalTrouserTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = denimShade || '#26292f';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1.0;
      for (let i = 0; i < 256; i += 3) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 128, 256);
        ctx.stroke();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 4);
    return texture;
  }, [denimShade]);

  // Proportions matching reference figures
  const shoulderWidth = isFemale ? 0.38 : 0.46;
  const waistWidth = isFemale ? 0.28 : 0.34;
  const hipWidth = isFemale ? 0.36 : 0.34;
  const armThickness = isFemale ? 0.046 : 0.06;
  // Wide leg trousers for female per reference spec
  const legThickness = isFemale ? 0.098 : 0.086;

  useFrame((_, delta) => {
    if (!groupRef.current) return;

    // Smoothly update root transform
    const at = transformSource ? transformSource.position : position;
    groupRef.current.position.set(at.x, at.y, at.z);
    groupRef.current.rotation.y = transformSource ? transformSource.rotationY : rotationY;

    // Determine animation speed multiplier
    let cadence = 1.0;
    if (animation === 'walk') cadence = 6.2;
    else if (animation === 'run') cadence = 11.5;
    else if (animation === 'idle') cadence = 2.0;
    else if (animation === 'turn') cadence = 4.0;
    else if (animation === 'wave') cadence = 5.0;
    else if (animation === 'sit_down' || animation === 'stand_up') cadence = 2.5;

    animTimeRef.current += delta * cadence;
    const t = animTimeRef.current;

    // Smooth transition into seated posture (0 = standing, 1 = seated)
    const targetSeated =
      animation === 'sit_down' || animation === 'seated_idle' ? 1.0 : 0.0;
    seatedProgressRef.current = THREE.MathUtils.lerp(
      seatedProgressRef.current,
      targetSeated,
      1.0 - Math.exp(-6.0 * delta)
    );
    const seatAlpha = seatedProgressRef.current;

    // Reset default joint rotations before applying state calculations
    const isSeatedState = seatAlpha > 0.05;

    if (isSeatedState) {
      // ==========================================
      // SEATED / SIT DOWN POSTURE
      // ==========================================
      const seatHeightDrop = 0.48 * seatAlpha; // Drop pelvis to standard bench height (0.45m)
      if (rootPelvisRef.current) {
        rootPelvisRef.current.position.y = -seatHeightDrop;
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.sin(t) * 0.008;
        torsoRef.current.rotation.x = 0.08 * seatAlpha; // Slight upright recline
        torsoRef.current.rotation.y = 0;
        torsoRef.current.rotation.z = 0;
      }

      // Hips bend forward at 90 degrees (Math.PI / 2)
      const hipAngle = (Math.PI / 2) * seatAlpha;
      if (leftLegRef.current) {
        leftLegRef.current.rotation.x = hipAngle;
        leftLegRef.current.rotation.z = -0.06 * seatAlpha;
      }
      if (rightLegRef.current) {
        rightLegRef.current.rotation.x = hipAngle;
        rightLegRef.current.rotation.z = 0.06 * seatAlpha;
      }

      // Knees bend backward at 90 degrees to drop calves down to the ground
      const kneeAngle = -(Math.PI / 2) * seatAlpha;
      if (leftKneeRef.current) leftKneeRef.current.rotation.x = kneeAngle;
      if (rightKneeRef.current) rightKneeRef.current.rotation.x = kneeAngle;

      // Rest hands comfortably on lap / thighs
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = 0.42 * seatAlpha;
        leftArmRef.current.rotation.z = -0.15;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x = 0.42 * seatAlpha;
        rightArmRef.current.rotation.z = 0.15;
      }
      if (leftForearmRef.current) leftForearmRef.current.rotation.x = 0.65 * seatAlpha;
      if (rightForearmRef.current) rightForearmRef.current.rotation.x = 0.65 * seatAlpha;

      if (headRef.current) {
        headRef.current.rotation.x = Math.sin(t * 0.6) * 0.02;
        headRef.current.rotation.y = Math.sin(t * 0.3) * 0.03;
      }
    } else if (animation === 'wave') {
      // ==========================================
      // WAVE / GREETING GESTURE
      // ==========================================
      if (rootPelvisRef.current) rootPelvisRef.current.position.y = 0;
      if (leftLegRef.current) leftLegRef.current.rotation.x = 0;
      if (rightLegRef.current) rightLegRef.current.rotation.x = 0;
      if (leftKneeRef.current) leftKneeRef.current.rotation.x = 0;
      if (rightKneeRef.current) rightKneeRef.current.rotation.x = 0;

      // Right arm raised high waving side to side
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x = -1.75;
        rightArmRef.current.rotation.z = -0.32 + Math.sin(t * 2.5) * 0.34;
      }
      if (rightForearmRef.current) {
        rightForearmRef.current.rotation.x = 0.48;
      }

      // Left arm relaxed at side
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = 0.08;
        leftArmRef.current.rotation.z = -0.06;
      }
      if (leftForearmRef.current) leftForearmRef.current.rotation.x = 0.12;

      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.sin(t) * 0.01;
        torsoRef.current.rotation.y = 0.04;
      }
      if (headRef.current) {
        headRef.current.rotation.y = 0.08 + Math.sin(t * 0.8) * 0.03;
      }
    } else if (animation === 'run') {
      // ==========================================
      // RUNNING LOCOMOTION
      // ==========================================
      if (rootPelvisRef.current) rootPelvisRef.current.position.y = 0;
      const runStride = Math.sin(t) * 0.94;

      if (leftLegRef.current) leftLegRef.current.rotation.x = runStride;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -runStride;

      // Knee flexion during swing phase
      if (leftKneeRef.current) {
        leftKneeRef.current.rotation.x = Math.max(0, -runStride * 1.25);
      }
      if (rightKneeRef.current) {
        rightKneeRef.current.rotation.x = Math.max(0, runStride * 1.25);
      }

      // Athletic arm pumping with 90-degree elbows
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = -runStride * 1.1;
        leftArmRef.current.rotation.z = -0.12;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x = runStride * 1.1;
        rightArmRef.current.rotation.z = 0.12;
      }
      if (leftForearmRef.current) leftForearmRef.current.rotation.x = 0.85;
      if (rightForearmRef.current) rightForearmRef.current.rotation.x = 0.85;

      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.abs(Math.sin(t)) * 0.068;
        torsoRef.current.rotation.x = 0.22; // Athletic forward lean
        torsoRef.current.rotation.y = Math.sin(t) * 0.12;
      }
    } else if (animation === 'walk') {
      // ==========================================
      // WALKING LOCOMOTION
      // ==========================================
      if (rootPelvisRef.current) rootPelvisRef.current.position.y = 0;
      const legStride = Math.sin(t) * 0.54;
      const armStride = Math.sin(t) * 0.48;

      if (leftLegRef.current) leftLegRef.current.rotation.x = legStride;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -legStride;

      // Natural knee flexion
      if (leftKneeRef.current) {
        leftKneeRef.current.rotation.x = Math.max(0, -legStride * 0.85);
      }
      if (rightKneeRef.current) {
        rightKneeRef.current.rotation.x = Math.max(0, legStride * 0.85);
      }

      // Counter-phase arms
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = -armStride;
        leftArmRef.current.rotation.z = -0.05;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x = armStride;
        rightArmRef.current.rotation.z = 0.05;
      }
      if (leftForearmRef.current) leftForearmRef.current.rotation.x = 0.25;
      if (rightForearmRef.current) rightForearmRef.current.rotation.x = 0.25;

      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.abs(Math.sin(t)) * 0.035;
        torsoRef.current.rotation.x = 0.05;
        torsoRef.current.rotation.y = Math.sin(t) * 0.06;
      }
    } else if (animation === 'turn') {
      // ==========================================
      // TURNING IN PLACE
      // ==========================================
      if (rootPelvisRef.current) rootPelvisRef.current.position.y = 0;
      const step = Math.sin(t) * 0.25;
      if (leftLegRef.current) leftLegRef.current.rotation.x = step;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -step;
      if (leftKneeRef.current) leftKneeRef.current.rotation.x = Math.max(0, -step * 0.5);
      if (rightKneeRef.current) rightKneeRef.current.rotation.x = Math.max(0, step * 0.5);
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05;
        torsoRef.current.rotation.y = Math.sin(t) * 0.1;
      }
    } else {
      // ==========================================
      // IDLE BREATHING & POSTURE
      // ==========================================
      if (rootPelvisRef.current) rootPelvisRef.current.position.y = 0;
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.sin(t) * 0.012;
        torsoRef.current.rotation.x = 0;
        torsoRef.current.rotation.y = 0;
        torsoRef.current.rotation.z = Math.sin(t * 0.5) * 0.01;
        torsoRef.current.scale.set(1.0 + Math.sin(t) * 0.01, 1.0, 1.0 + Math.sin(t) * 0.015);
      }
      if (headRef.current) {
        headRef.current.rotation.x = Math.sin(t * 0.8) * 0.015;
        headRef.current.rotation.y = Math.sin(t * 0.4) * 0.02;
      }
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = 0.06 + Math.sin(t) * 0.03;
        leftArmRef.current.rotation.z = -0.08;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x = 0.06 - Math.sin(t) * 0.03;
        rightArmRef.current.rotation.z = 0.08;
      }
      if (leftForearmRef.current) leftForearmRef.current.rotation.x = 0.12;
      if (rightForearmRef.current) rightForearmRef.current.rotation.x = 0.12;

      if (leftLegRef.current) leftLegRef.current.rotation.x = 0;
      if (rightLegRef.current) rightLegRef.current.rotation.x = 0;
      if (leftKneeRef.current) leftKneeRef.current.rotation.x = 0;
      if (rightKneeRef.current) rightKneeRef.current.rotation.x = 0;
    }
  });

  return (
    <group ref={groupRef}>
      {/* 1. Overhead Citizen Nameplate (Hidden for local player by default per UI spec; compact for other players) */}
      {!isLocalPlayer && (
        <Billboard position={[0, 2.25, 0]}>
          <CanvasTextPanel
            width={1.1}
            height={0.3}
            background="rgba(8, 11, 15, 0.88)"
            border={{ color: 'rgba(0, 214, 125, 0.45)', width: 0.03 }}
            radius={0.16}
            pixelsPerMetre={400}
            lines={[
              { text: displayName, size: 0.38, weight: 700, color: '#00d67d' },
              { text: isFemale ? 'Citizen · Amina (Abuja)' : 'Citizen · Emeka (Abuja)', size: 0.26, weight: 500, color: '#f5a623', letterSpacing: 0.04 },
            ]}
          />
        </Billboard>
      )}

      {/* Articulated Body Hierarchy with Root Pelvis Transform */}
      <group ref={rootPelvisRef}>
        {/* 2. Pelvis, Torso, and Head Hierarchy */}
        <group ref={torsoRef} position={[0, 1.05, 0]}>
          {/* Main Chest & Torso */}
          {isFemale ? (
            /* FEMALE TOP: Cream Blouse (Reference 1) */
            <group position={[0, 0.28, 0]}>
              <mesh castShadow receiveShadow>
                <cylinderGeometry args={[shoulderWidth * 0.42, waistWidth * 0.42, 0.54, 16]} />
                <meshStandardMaterial map={creamBlouseTexture} roughness={0.78} />
              </mesh>
              {/* Subtle V-neck / collar seam */}
              <mesh position={[0, 0.24, 0.12]} rotation={[0.2, 0, 0]}>
                <boxGeometry args={[0.08, 0.14, 0.02]} />
                <meshStandardMaterial color="#ede6d8" roughness={0.8} />
              </mesh>
            </group>
          ) : (
            /* MALE TOP: Layered Beige Overshirt over Black Inner Tee (Reference 2) */
            <group position={[0, 0.28, 0]}>
              {/* Inner Black T-Shirt Core */}
              <mesh castShadow receiveShadow>
                <cylinderGeometry args={[shoulderWidth * 0.44, waistWidth * 0.44, 0.54, 16]} />
                <meshStandardMaterial color="#1a1a1a" roughness={0.85} />
              </mesh>
              {/* Layered Beige Safari Overshirt Jacket Exterior */}
              <mesh castShadow receiveShadow scale={[1.04, 1.02, 1.04]}>
                <cylinderGeometry args={[shoulderWidth * 0.44, waistWidth * 0.44, 0.54, 16]} />
                <meshStandardMaterial map={beigeOvershirtTexture} roughness={0.82} />
              </mesh>
              {/* Overshirt Front Placket Opening (exposing black tee down center chest) */}
              <mesh position={[0, 0.05, 0.16]}>
                <boxGeometry args={[0.07, 0.46, 0.02]} />
                <meshStandardMaterial color="#171717" roughness={0.9} />
              </mesh>
              {/* Overshirt Folded Collar Lapels */}
              <mesh position={[-0.08, 0.25, 0.15]} rotation={[0, 0, -0.2]}>
                <boxGeometry args={[0.05, 0.12, 0.03]} />
                <meshStandardMaterial map={beigeOvershirtTexture} roughness={0.8} />
              </mesh>
              <mesh position={[0.08, 0.25, 0.15]} rotation={[0, 0, 0.2]}>
                <boxGeometry args={[0.05, 0.12, 0.03]} />
                <meshStandardMaterial map={beigeOvershirtTexture} roughness={0.8} />
              </mesh>
            </group>
          )}

          {/* Neck */}
          <mesh castShadow position={[0, 0.58, 0]}>
            <cylinderGeometry args={[0.056, 0.066, 0.16, 16]} />
            <meshStandardMaterial color={skinTone} roughness={0.7} metalness={0.08} />
          </mesh>

          {/* Head & Authentic Nigerian Styling Structure */}
          <group ref={headRef} position={[0, 0.76, 0]}>
            {/* Cranium & Face */}
            <mesh castShadow receiveShadow position={[0, 0, 0]}>
              <sphereGeometry args={[0.132, 24, 24]} />
              <meshStandardMaterial color={skinTone} roughness={0.65} metalness={0.06} />
            </mesh>

            {/* Jaw / Chin structure */}
            <mesh castShadow position={[0, -0.06, 0.04]}>
              <boxGeometry args={[0.118, 0.09, 0.12]} />
              <meshStandardMaterial color={skinTone} roughness={0.65} />
            </mesh>

            {/* Eyes (Subtle dark iris) */}
            <mesh position={[-0.044, 0.012, 0.118]}>
              <sphereGeometry args={[0.014, 12, 12]} />
              <meshStandardMaterial color="#1a1512" roughness={0.2} metalness={0.5} />
            </mesh>
            <mesh position={[0.044, 0.012, 0.118]}>
              <sphereGeometry args={[0.014, 12, 12]} />
              <meshStandardMaterial color="#1a1512" roughness={0.2} metalness={0.5} />
            </mesh>

            {/* Nose bridge */}
            <mesh position={[0, -0.018, 0.134]}>
              <coneGeometry args={[0.022, 0.045, 8]} />
              <meshStandardMaterial color={skinTone} roughness={0.7} />
            </mesh>

            {/* HEADWEAR & HAIR MATCHING USER REFERENCE PHOTOS: */}
            {isFemale ? (
              /* FEMALE HEADWEAR: Olive Draped Hijab (Reference 1) */
              <group position={[0, 0.02, 0]}>
                {/* Crown & Back Wrap */}
                <mesh castShadow receiveShadow>
                  <sphereGeometry args={[0.148, 24, 24]} />
                  <meshStandardMaterial map={oliveHijabTexture} roughness={0.88} />
                </mesh>
                {/* Forehead Band Reveal */}
                <mesh position={[0, 0.06, 0.08]} rotation={[-0.3, 0, 0]}>
                  <torusGeometry args={[0.12, 0.024, 12, 24, Math.PI]} />
                  <meshStandardMaterial map={oliveHijabTexture} roughness={0.9} />
                </mesh>
                {/* Draped Neck and Shoulder Swathe */}
                <mesh castShadow position={[0, -0.16, 0.02]}>
                  <cylinderGeometry args={[0.14, 0.22, 0.24, 18]} />
                  <meshStandardMaterial map={oliveHijabTexture} roughness={0.88} />
                </mesh>
                {/* Graceful chest drape fold */}
                <mesh position={[0.04, -0.22, 0.12]} rotation={[0.15, -0.1, -0.1]}>
                  <boxGeometry args={[0.14, 0.18, 0.04]} />
                  <meshStandardMaterial map={oliveHijabTexture} roughness={0.88} />
                </mesh>
              </group>
            ) : (
              /* MALE HAIR & BEARD: Short Textured Fade Hair & Trimmed Beard (Reference 2) */
              <group position={[0, 0.04, 0]}>
                {/* Textured Fade Hair on Crown */}
                <mesh castShadow position={[0, 0.035, -0.01]}>
                  <sphereGeometry args={[0.14, 20, 20]} />
                  <meshStandardMaterial color="#100e0c" roughness={0.95} />
                </mesh>
                {/* Trimmed Jawline Beard & Goatee */}
                <mesh position={[0, -0.085, 0.046]}>
                  <boxGeometry args={[0.124, 0.055, 0.11]} />
                  <meshStandardMaterial color="#100e0c" roughness={0.95} />
                </mesh>
                {/* Mustache bridge */}
                <mesh position={[0, -0.052, 0.125]}>
                  <boxGeometry args={[0.07, 0.018, 0.02]} />
                  <meshStandardMaterial color="#100e0c" roughness={0.95} />
                </mesh>
              </group>
            )}
          </group>

          {/* Left Arm & Shoulder Sleeve */}
          <group ref={leftArmRef} position={[-shoulderWidth * 0.52, 0.44, 0]}>
            {/* Upper Sleeve (Cream blouse or Beige overshirt) */}
            <mesh castShadow position={[0, -0.08, 0]}>
              <cylinderGeometry args={[armThickness * 1.15, armThickness * 1.05, 0.16, 14]} />
              <meshStandardMaterial
                map={isFemale ? creamBlouseTexture : beigeOvershirtTexture}
                roughness={0.8}
              />
            </mesh>
            {/* Forearm Skin or Blouse Sleeve (Blouse long sleeve for female) */}
            <mesh castShadow position={[0, -0.22, 0]}>
              <cylinderGeometry args={[armThickness, armThickness * 0.92, 0.18, 14]} />
              <meshStandardMaterial
                color={isFemale ? '#ede6d8' : skinTone}
                roughness={isFemale ? 0.8 : 0.7}
              />
            </mesh>
            {/* Left Forearm & Hand */}
            <group ref={leftForearmRef} position={[0, -0.32, 0]}>
              <mesh castShadow position={[0, -0.16, 0]}>
                <cylinderGeometry args={[armThickness * 0.9, armThickness * 0.78, 0.28, 14]} />
                <meshStandardMaterial
                  color={isFemale ? '#ede6d8' : skinTone}
                  roughness={isFemale ? 0.8 : 0.7}
                />
              </mesh>
              {/* Left Hand */}
              <mesh castShadow position={[0, -0.34, 0]}>
                <boxGeometry args={[0.045, 0.09, 0.065]} />
                <meshStandardMaterial color={skinTone} roughness={0.75} />
              </mesh>
            </group>
          </group>

          {/* Right Arm & Shoulder Sleeve */}
          <group ref={rightArmRef} position={[shoulderWidth * 0.52, 0.44, 0]}>
            <mesh castShadow position={[0, -0.08, 0]}>
              <cylinderGeometry args={[armThickness * 1.15, armThickness * 1.05, 0.16, 14]} />
              <meshStandardMaterial
                map={isFemale ? creamBlouseTexture : beigeOvershirtTexture}
                roughness={0.8}
              />
            </mesh>
            <mesh castShadow position={[0, -0.22, 0]}>
              <cylinderGeometry args={[armThickness, armThickness * 0.92, 0.18, 14]} />
              <meshStandardMaterial
                color={isFemale ? '#ede6d8' : skinTone}
                roughness={isFemale ? 0.8 : 0.7}
              />
            </mesh>
            {/* Right Forearm & Hand */}
            <group ref={rightForearmRef} position={[0, -0.32, 0]}>
              <mesh castShadow position={[0, -0.16, 0]}>
                <cylinderGeometry args={[armThickness * 0.9, armThickness * 0.78, 0.28, 14]} />
                <meshStandardMaterial
                  color={isFemale ? '#ede6d8' : skinTone}
                  roughness={isFemale ? 0.8 : 0.7}
                />
              </mesh>
              {/* Right Hand */}
              <mesh castShadow position={[0, -0.34, 0]}>
                <boxGeometry args={[0.045, 0.09, 0.065]} />
                <meshStandardMaterial color={skinTone} roughness={0.75} />
              </mesh>
            </group>
          </group>
        </group>

        {/* 3. Lower Pelvis & Trouser Waistband */}
        <group position={[0, 0.98, 0]}>
          <mesh castShadow receiveShadow position={[0, 0, 0]}>
            <cylinderGeometry args={[waistWidth * 0.46, hipWidth * 0.48, 0.16, 16]} />
            <meshStandardMaterial map={charcoalTrouserTexture} roughness={0.75} />
          </mesh>
        </group>

        {/* 4. Left Leg — Charcoal Wide-Leg / Denim Trousers */}
        <group ref={leftLegRef} position={[-hipWidth * 0.26, 0.92, 0]}>
          {/* Thigh */}
          <mesh castShadow receiveShadow position={[0, -0.22, 0]}>
            <cylinderGeometry args={[legThickness, legThickness * (isFemale ? 0.98 : 0.88), 0.42, 16]} />
            <meshStandardMaterial map={charcoalTrouserTexture} roughness={0.75} />
          </mesh>
          {/* Knee & Calf & Wide Hem */}
          <group ref={leftKneeRef} position={[0, -0.42, 0]}>
            <mesh castShadow receiveShadow position={[0, -0.22, 0]}>
              <cylinderGeometry
                args={[
                  legThickness * (isFemale ? 0.98 : 0.86),
                  legThickness * (isFemale ? 1.05 : 0.82), // Wide-leg silhouette flare at ankle for female
                  0.44,
                  16,
                ]}
              />
              <meshStandardMaterial map={charcoalTrouserTexture} roughness={0.75} />
            </mesh>
            {/* Crisp White Platform Trainers (Both Female & Male references) */}
            <group position={[0, -0.44, 0.05]}>
              <mesh castShadow position={[0, -0.045, 0]}>
                <boxGeometry args={[0.12, 0.038, 0.28]} />
                <meshStandardMaterial color="#ffffff" roughness={0.8} />
              </mesh>
              <mesh castShadow position={[0, -0.015, -0.01]}>
                <boxGeometry args={[0.115, 0.055, 0.26]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.05} />
              </mesh>
              <mesh castShadow position={[0, -0.02, 0.09]}>
                <cylinderGeometry args={[0.055, 0.058, 0.04, 12]} />
                <meshStandardMaterial color="#ffffff" roughness={0.5} />
              </mesh>
            </group>
          </group>
        </group>

        {/* 5. Right Leg — Charcoal Wide-Leg / Denim Trousers */}
        <group ref={rightLegRef} position={[hipWidth * 0.26, 0.92, 0]}>
          {/* Thigh */}
          <mesh castShadow receiveShadow position={[0, -0.22, 0]}>
            <cylinderGeometry args={[legThickness, legThickness * (isFemale ? 0.98 : 0.88), 0.42, 16]} />
            <meshStandardMaterial map={charcoalTrouserTexture} roughness={0.75} />
          </mesh>
          {/* Knee & Calf & Wide Hem */}
          <group ref={rightKneeRef} position={[0, -0.42, 0]}>
            <mesh castShadow receiveShadow position={[0, -0.22, 0]}>
              <cylinderGeometry
                args={[
                  legThickness * (isFemale ? 0.98 : 0.86),
                  legThickness * (isFemale ? 1.05 : 0.82),
                  0.44,
                  16,
                ]}
              />
              <meshStandardMaterial map={charcoalTrouserTexture} roughness={0.75} />
            </mesh>
            {/* Crisp White Platform Trainers */}
            <group position={[0, -0.44, 0.05]}>
              <mesh castShadow position={[0, -0.045, 0]}>
                <boxGeometry args={[0.12, 0.038, 0.28]} />
                <meshStandardMaterial color="#ffffff" roughness={0.8} />
              </mesh>
              <mesh castShadow position={[0, -0.015, -0.01]}>
                <boxGeometry args={[0.115, 0.055, 0.26]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.05} />
              </mesh>
              <mesh castShadow position={[0, -0.02, 0.09]}>
                <cylinderGeometry args={[0.055, 0.058, 0.04, 12]} />
                <meshStandardMaterial color="#ffffff" roughness={0.5} />
              </mesh>
            </group>
          </group>
        </group>
      </group>

      {/* 6. Soft Ambient Contact Shadow under character */}
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0, 0.48, 32]} />
        <meshBasicMaterial color="#000000" opacity={0.4} transparent depthWrite={false} />
      </mesh>
    </group>
  );
};
