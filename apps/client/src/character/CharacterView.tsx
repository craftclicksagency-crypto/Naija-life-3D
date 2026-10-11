import React, { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AnimationState, Vector3D } from '@naija-life/shared';
import { Html } from '@react-three/drei';

export interface CharacterViewProps {
  position: Vector3D;
  rotationY: number;
  velocity: Vector3D;
  animation: AnimationState;
  displayName?: string;
  isLocalPlayer?: boolean;
}

export const CharacterView: React.FC<CharacterViewProps> = ({
  position,
  rotationY,
  animation,
  displayName = 'Dev Prototype Avatar',
  isLocalPlayer = true,
}) => {
  const groupRef = useRef<THREE.Group>(null);

  // Limb references for procedural animation
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);

  // Animation phase timer
  const animTimeRef = useRef(0);

  // Procedural Ankara/Wax texture generated via canvas for African design flair
  const ankaraTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Base vibrant teal/emerald background
      ctx.fillStyle = '#0a4d3c';
      ctx.fillRect(0, 0, 256, 256);

      // Gold geometric diamonds
      ctx.fillStyle = '#e5a93c';
      for (let x = 0; x < 256; x += 32) {
        for (let y = 0; y < 256; y += 32) {
          ctx.beginPath();
          ctx.moveTo(x + 16, y);
          ctx.lineTo(x + 32, y + 16);
          ctx.lineTo(x + 16, y + 32);
          ctx.lineTo(x, y + 16);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Crimson accent circles
      ctx.fillStyle = '#c23b22';
      for (let x = 16; x < 256; x += 32) {
        for (let y = 16; y < 256; y += 32) {
          ctx.beginPath();
          ctx.arc(x, y, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2, 2);
    return texture;
  }, []);

  useFrame((_, delta) => {
    if (!groupRef.current) return;

    // Smoothly position and rotate character container
    groupRef.current.position.set(position.x, position.y, position.z);
    groupRef.current.rotation.y = rotationY;

    // Determine animation cadence
    let speedMult = 1.0;
    if (animation === 'walk') speedMult = 7.0;
    else if (animation === 'run') speedMult = 13.0;
    else if (animation === 'idle') speedMult = 2.0;
    else if (animation === 'action') speedMult = 5.0;

    animTimeRef.current += delta * speedMult;
    const t = animTimeRef.current;

    // Joint kinematic animations
    if (animation === 'idle') {
      // Gentle breathing & weight sway
      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.sin(t) * 0.015;
        torsoRef.current.rotation.z = Math.sin(t * 0.5) * 0.015;
      }
      if (headRef.current) {
        headRef.current.rotation.x = Math.sin(t * 0.8) * 0.02;
      }
      if (leftArmRef.current) leftArmRef.current.rotation.x = 0.08 + Math.sin(t) * 0.04;
      if (rightArmRef.current) rightArmRef.current.rotation.x = 0.08 - Math.sin(t) * 0.04;
      if (leftLegRef.current) leftLegRef.current.rotation.x = 0;
      if (rightLegRef.current) rightLegRef.current.rotation.x = 0;
    } else if (animation === 'walk') {
      const stride = Math.sin(t) * 0.55;
      if (leftLegRef.current) leftLegRef.current.rotation.x = stride;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -stride;
      if (leftArmRef.current) leftArmRef.current.rotation.x = -stride * 0.7;
      if (rightArmRef.current) rightArmRef.current.rotation.x = stride * 0.7;

      if (torsoRef.current) {
        torsoRef.current.position.y = 1.05 + Math.abs(Math.sin(t)) * 0.04;
        torsoRef.current.rotation.y = Math.sin(t) * 0.08;
      }
    } else if (animation === 'run') {
      const stride = Math.sin(t) * 0.95;
      if (leftLegRef.current) leftLegRef.current.rotation.x = stride;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -stride;
      if (leftArmRef.current) leftArmRef.current.rotation.x = -stride * 0.95;
      if (rightArmRef.current) rightArmRef.current.rotation.x = stride * 0.95;

      if (torsoRef.current) {
        // Forward running lean
        torsoRef.current.position.y = 1.05 + Math.abs(Math.sin(t)) * 0.07;
        torsoRef.current.rotation.x = 0.22;
        torsoRef.current.rotation.y = Math.sin(t) * 0.12;
      }
    } else if (animation === 'action') {
      // Nigerian friendly greeting wave / gesture
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x = -1.8;
        rightArmRef.current.rotation.z = -0.4 + Math.sin(t * 2) * 0.35;
      }
      if (leftArmRef.current) leftArmRef.current.rotation.x = 0.1;
      if (leftLegRef.current) leftLegRef.current.rotation.x = 0;
      if (rightLegRef.current) rightLegRef.current.rotation.x = 0;
    }
  });

  return (
    <group ref={groupRef}>
      {/* 1. Overhead Developer Tag & Status */}
      <Html position={[0, 2.25, 0]} center distanceFactor={14}>
        <div
          style={{
            background: 'rgba(9, 13, 18, 0.88)',
            border: '1px solid #00d67d',
            borderRadius: '6px',
            padding: '3px 8px',
            color: '#fff',
            fontFamily: 'Outfit, sans-serif',
            fontSize: '11px',
            whiteSpace: 'nowrap',
            boxShadow: '0 4px 12px rgba(0,0,0,0.6)',
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontWeight: 700, color: '#00d67d' }}>
            {displayName} {isLocalPlayer ? '(You)' : ''}
          </div>
          <div style={{ fontSize: '9px', color: '#f5a623', letterSpacing: '0.04em' }}>
            [TEMP CHARACTER PLACEHOLDER]
          </div>
        </div>
      </Html>

      {/* 2. Pelvis & Torso Hierarchy */}
      <group ref={torsoRef} position={[0, 1.05, 0]}>
        {/* Torso / Ankara Tunic */}
        <mesh castShadow receiveShadow position={[0, 0.28, 0]}>
          <boxGeometry args={[0.42, 0.54, 0.26]} />
          <meshStandardMaterial map={ankaraTexture} roughness={0.6} />
        </mesh>

        {/* Traditional Neck Sash / Agbada trim */}
        <mesh position={[0, 0.38, 0.14]}>
          <boxGeometry args={[0.18, 0.32, 0.02]} />
          <meshStandardMaterial color="#f5a623" metalness={0.4} roughness={0.3} />
        </mesh>

        {/* Head & Traditional Fila Cap */}
        <group ref={headRef} position={[0, 0.68, 0]}>
          {/* Head */}
          <mesh castShadow receiveShadow>
            <sphereGeometry args={[0.15, 18, 18]} />
            <meshStandardMaterial color="#4d2f1f" roughness={0.8} />
          </mesh>

          {/* Traditional Nigerian Cap (Fila / Gobi) */}
          <mesh position={[0, 0.11, -0.02]} rotation={[0.15, 0, 0.1]}>
            <cylinderGeometry args={[0.14, 0.15, 0.16, 16]} />
            <meshStandardMaterial color="#008751" roughness={0.6} />
          </mesh>

          {/* Modern Sunglasses */}
          <mesh position={[0, 0.02, 0.14]}>
            <boxGeometry args={[0.22, 0.05, 0.04]} />
            <meshStandardMaterial color="#111111" metalness={0.9} roughness={0.1} />
          </mesh>
        </group>

        {/* Left Arm */}
        <group ref={leftArmRef} position={[-0.27, 0.48, 0]}>
          <mesh castShadow position={[0, -0.22, 0]}>
            <cylinderGeometry args={[0.065, 0.055, 0.44, 12]} />
            <meshStandardMaterial map={ankaraTexture} roughness={0.6} />
          </mesh>
          {/* Hand */}
          <mesh castShadow position={[0, -0.47, 0]}>
            <sphereGeometry args={[0.06, 12, 12]} />
            <meshStandardMaterial color="#4d2f1f" roughness={0.8} />
          </mesh>
        </group>

        {/* Right Arm */}
        <group ref={rightArmRef} position={[0.27, 0.48, 0]}>
          <mesh castShadow position={[0, -0.22, 0]}>
            <cylinderGeometry args={[0.065, 0.055, 0.44, 12]} />
            <meshStandardMaterial map={ankaraTexture} roughness={0.6} />
          </mesh>
          {/* Hand */}
          <mesh castShadow position={[0, -0.47, 0]}>
            <sphereGeometry args={[0.06, 12, 12]} />
            <meshStandardMaterial color="#4d2f1f" roughness={0.8} />
          </mesh>
        </group>
      </group>

      {/* 3. Left Leg & Shoe */}
      <group ref={leftLegRef} position={[-0.13, 0.95, 0]}>
        <mesh castShadow position={[0, -0.44, 0]}>
          <cylinderGeometry args={[0.08, 0.065, 0.88, 12]} />
          <meshStandardMaterial color="#1b2838" roughness={0.8} />
        </mesh>
        {/* Green/White Sneaker */}
        <mesh castShadow position={[0, -0.9, 0.07]}>
          <boxGeometry args={[0.13, 0.1, 0.28]} />
          <meshStandardMaterial color="#008751" roughness={0.4} />
        </mesh>
      </group>

      {/* 4. Right Leg & Shoe */}
      <group ref={rightLegRef} position={[0.13, 0.95, 0]}>
        <mesh castShadow position={[0, -0.44, 0]}>
          <cylinderGeometry args={[0.08, 0.065, 0.88, 12]} />
          <meshStandardMaterial color="#1b2838" roughness={0.8} />
        </mesh>
        {/* Green/White Sneaker */}
        <mesh castShadow position={[0, -0.9, 0.07]}>
          <boxGeometry args={[0.13, 0.1, 0.28]} />
          <meshStandardMaterial color="#008751" roughness={0.4} />
        </mesh>
      </group>

      {/* 5. Contact Shadow Disk (Smooth subtle ground grounding) */}
      <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0, 0.45, 24]} />
        <meshBasicMaterial color="#000000" opacity={0.35} transparent depthWrite={false} />
      </mesh>
    </group>
  );
};
