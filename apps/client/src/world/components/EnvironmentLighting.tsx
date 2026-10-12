import React, { useRef } from 'react';
import * as THREE from 'three';

interface EnvironmentLightingProps {
  shadows?: boolean;
  shadowMapSize?: number;
}

/**
 * Warm Abuja Daylight, Atmospheric Sky Dome & Soft Horizon
 *
 * Fixes the black sky by rendering a large sky-dome with a canvas-gradient
 * from deep Abuja blue at the zenith to a warm hazy horizon hue.
 * Adds soft distant ridge geometry to replace the sharp triangular cones.
 *
 * Notes:
 *  - side={THREE.BackSide} renders the sphere from inside — the camera is enclosed.
 *  - The sky sphere radius (200) is just inside the far-plane (200) so it fills the view.
 *  - fog start/end is dialled to gently dissolve the far hills without killing close detail.
 */

/** Build a canvas gradient sky texture (zenith → horizon) */
function createSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  // Vertical linear gradient: top = deep Abuja sky blue, bottom = warm hazy peach-white
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#2a72c4');   // deep noon-sky zenith
  grad.addColorStop(0.35, '#5ea0e0');  // mid-sky blue
  grad.addColorStop(0.7,  '#a8c8ec');  // pale horizon blue
  grad.addColorStop(0.88, '#cfdde8');  // hazy light band near horizon
  grad.addColorStop(1.0,  '#d8e8f0');  // horizon glow / atmospheric dust
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}


/** Wide flattened ridge built from a scaled hemisphere */
const FlatRidge: React.FC<{
  position: [number, number, number];
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  color: string;
}> = ({ position, scaleX, scaleY, scaleZ, color }) => (
  <mesh position={position} scale={[scaleX, scaleY, scaleZ]}>
    <sphereGeometry args={[1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
    <meshStandardMaterial color={color} roughness={1} fog={true} />
  </mesh>
);

export const EnvironmentLighting: React.FC<EnvironmentLightingProps> = ({
  shadows = true,
  shadowMapSize = 1024,
}) => {
  const skyTexRef = useRef<THREE.CanvasTexture | null>(null);
  if (!skyTexRef.current) {
    skyTexRef.current = createSkyTexture();
  }

  return (
    <group>
      {/* ════════════════════════════════════════════════
          SKY DOME — gradient sphere visible from inside
          ════════════════════════════════════════════════ */}
      <mesh renderOrder={-1}>
        <sphereGeometry args={[195, 32, 16]} />
        <meshBasicMaterial
          map={skyTexRef.current}
          side={THREE.BackSide}
          fog={false}
          depthWrite={false}
        />
      </mesh>

      {/* ════════════════════════════════════════════════
          LIGHTING — Warm Abuja afternoon sun
          ════════════════════════════════════════════════ */}

      {/* 1. Sky hemisphere fill (matches sky dome hue) */}
      <ambientLight intensity={0.48} />
      <hemisphereLight
        color="#b8d8f8"      // Sky-side blue
        groundColor="#4a5548" // Earth-bounce warm green
        intensity={0.7}
      />

      {/* 2. Warm Abuja afternoon key sun (angled from North-West) */}
      <directionalLight
        position={[-18, 26, 14]}
        intensity={1.55}
        color="#fff2d8"
        castShadow={shadows}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={0.5}
        shadow-camera-far={80}
        shadow-camera-left={-30}
        shadow-camera-right={30}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-bias={-0.0004}
      />

      {/* 3. Soft east fill (prevents overly dark right-facing facades) */}
      <directionalLight
        position={[16, 10, -8]}
        intensity={0.30}
        color="#c8ddf0"
      />

      {/* 4. Ground-level warm bounce (warm terracotta / laterite soil colour) */}
      <pointLight
        position={[0, 0.3, 0]}
        intensity={0.12}
        color="#c8a86e"
        distance={28}
        decay={2}
      />

      {/* ════════════════════════════════════════════════
          ATMOSPHERIC FOG — hazy tropical air
          ════════════════════════════════════════════════ */}
      {/* Fog colour matches the horizon band in the sky gradient */}
      <fog attach="fog" args={['#cad8e6', 45, 120]} />

      {/* ════════════════════════════════════════════════
          DISTANT HORIZON TOPOGRAPHY
          Soft rolling Abuja-style ridges (Katampe / Aso Rock silhouettes)
          Placed far enough that fog dissolves their base into the sky.
          ════════════════════════════════════════════════ */}

      {/* Main background ridge — wide & very far */}
      <FlatRidge
        position={[-5, -2, -85]}
        scaleX={80}
        scaleY={22}
        scaleZ={45}
        color="#3d5068"
      />

      {/* Left hill cluster */}
      <FlatRidge
        position={[-48, -2, -75]}
        scaleX={48}
        scaleY={18}
        scaleZ={30}
        color="#445566"
      />

      {/* Right hill cluster */}
      <FlatRidge
        position={[52, -2, -80]}
        scaleX={55}
        scaleY={16}
        scaleZ={32}
        color="#3b4d5e"
      />

      {/* Foreground lower ridge — adds depth layering */}
      <FlatRidge
        position={[12, -1, -65]}
        scaleX={35}
        scaleY={10}
        scaleZ={20}
        color="#4a5c6e"
      />
    </group>
  );
};
