import React from 'react';
import { envMaterials } from '../../materials/EnvironmentMaterials';

interface ResidentialCompoundProps {
  position: [number, number, number];
  rotationY?: number;
}

/**
 * Contemporary Abuja Residential Compound (Left side of reference image)
 * 
 * Includes:
 * - High-end boundary wall with warm stucco pillars, pyramid caps, and vertical security railings.
 * - Pedestrian access gate with modern brushed metal hardware.
 * - Two-storey luxury villa with cantilevered balconies, tinted floor-to-ceiling windows,
 *   warm limestone plaster, and dark bronze frames.
 */
export const ResidentialCompound: React.FC<ResidentialCompoundProps> = ({
  position,
  rotationY = 0,
}) => {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* ══════════════════════════════════════════════════
          1. BOUNDARY PERIMETER WALL & SECURITY RAILING
             Sits along the inner sidewalk edge (X = 6.6 relative to building origin)
          ══════════════════════════════════════════════════ */}
      <group position={[6.6, 0, 0]}>
        {/* Basalt Stone Wall Plinth / Curb Base */}
        <mesh castShadow receiveShadow position={[0, 0.35, 0]}>
          <boxGeometry args={[0.45, 0.7, 24]} />
          <primitive object={envMaterials.darkStoneBaseMat} attach="material" />
        </mesh>

        {/* Boundary Pillars (Placed every 4m along the wall) */}
        {[-10, -6, -2, 2, 6, 10].map((z, idx) => (
          <group key={`pillar-${idx}`} position={[0, 0, z]}>
            {/* Main Pillar Body */}
            <mesh castShadow receiveShadow position={[0, 1.45, 0]}>
              <boxGeometry args={[0.55, 2.2, 0.55]} />
              <primitive object={envMaterials.residentialPlasterMat} attach="material" />
            </mesh>
            {/* Flat Pillar Cap Overhang (Signature Abuja villa finish) */}
            <mesh castShadow position={[0, 2.6, 0]}>
              <boxGeometry args={[0.68, 0.12, 0.68]} />
              <primitive object={envMaterials.residentialTrimMat} attach="material" />
            </mesh>
          </group>
        ))}

        {/* Vertical Black Iron Security Railings between pillars */}
        {[-8, -4, 4, 8].map((z, idx) => (
          <group key={`railing-bay-${idx}`} position={[0, 1.45, z]}>
            {/* Top and Bottom Horizontal Rails */}
            <mesh castShadow position={[0, 0.8, 0]}>
              <boxGeometry args={[0.08, 0.06, 3.4]} />
              <primitive object={envMaterials.metalRailingMat} attach="material" />
            </mesh>
            <mesh castShadow position={[0, -0.75, 0]}>
              <boxGeometry args={[0.08, 0.06, 3.4]} />
              <primitive object={envMaterials.metalRailingMat} attach="material" />
            </mesh>
            {/* Vertical Bars */}
            {Array.from({ length: 14 }).map((_, barIdx) => (
              <mesh
                key={`bar-${idx}-${barIdx}`}
                castShadow
                position={[0, 0.02, -1.5 + barIdx * 0.23]}
              >
                <boxGeometry args={[0.03, 1.55, 0.03]} />
                <primitive object={envMaterials.metalRailingMat} attach="material" />
              </mesh>
            ))}
          </group>
        ))}

        {/* Pedestrian Entrance Gate (at Z = 0) */}
        <group position={[0, 1.35, 0]}>
          <mesh castShadow position={[0, 0, 0]}>
            <boxGeometry args={[0.08, 2.0, 1.6]} />
            <primitive object={envMaterials.metalRailingMat} attach="material" />
          </mesh>
          {/* Gate Handle */}
          <mesh position={[0.08, 0, 0.5]}>
            <cylinderGeometry args={[0.02, 0.02, 0.35, 8]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
          </mesh>
        </group>
      </group>

      {/* ══════════════════════════════════════════════════
          2. TWO-STOREY CONTEMPORARY VILLA BUILDING
             Offset back into the compound behind the garden
          ══════════════════════════════════════════════════ */}
      <group position={[-0.5, 0, 0]}>
        {/* Main Ground Floor Structure */}
        <mesh castShadow receiveShadow position={[0, 1.8, 0]}>
          <boxGeometry args={[11, 3.6, 22]} />
          <primitive object={envMaterials.residentialPlasterMat} attach="material" />
        </mesh>

        {/* Upper Second Floor Structure with cantilevered volumes */}
        <mesh castShadow receiveShadow position={[0.4, 5.2, 0]}>
          <boxGeometry args={[10.2, 3.4, 21]} />
          <primitive object={envMaterials.residentialPlasterMat} attach="material" />
        </mesh>

        {/* Roof Parapet & Shadow-Casting Overhang */}
        <mesh castShadow position={[0.5, 7.05, 0]}>
          <boxGeometry args={[11.5, 0.35, 22.5]} />
          <primitive object={envMaterials.residentialTrimMat} attach="material" />
        </mesh>

        {/* Cantilevered Front Balcony (Facing the street) */}
        <group position={[5.2, 3.7, -2]}>
          {/* Balcony Concrete Slab */}
          <mesh castShadow receiveShadow position={[0, -0.1, 0]}>
            <boxGeometry args={[1.8, 0.22, 6.5]} />
            <primitive object={envMaterials.residentialTrimMat} attach="material" />
          </mesh>
          {/* Tinted Glass Balustrade with Dark Handrail */}
          <mesh position={[0.85, 0.45, 0]}>
            <boxGeometry args={[0.06, 0.9, 6.4]} />
            <primitive object={envMaterials.tintedGlassMat} attach="material" />
          </mesh>
          <mesh position={[0.85, 0.92, 0]}>
            <boxGeometry args={[0.1, 0.06, 6.45]} />
            <primitive object={envMaterials.metalRailingMat} attach="material" />
          </mesh>
        </group>

        {/* Modern Large Floor-to-Ceiling Windows */}
        {/* Ground Floor Windows */}
        {[-6, 4].map((z, i) => (
          <group key={`gf-win-${i}`} position={[5.52, 1.7, z]}>
            {/* Recessed reveal surround (shadow box) */}
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[0.22, 2.3, 3.4]} />
              <meshStandardMaterial color="#d4cec6" roughness={0.85} />
            </mesh>
            {/* Outer Frame */}
            <mesh position={[-0.04, 0, 0]}>
              <boxGeometry args={[0.08, 2.2, 3.2]} />
              <primitive object={envMaterials.windowFrameMat} attach="material" />
            </mesh>
            {/* Tinted Reflective Glass Pane */}
            <mesh position={[-0.08, 0, 0]}>
              <boxGeometry args={[0.04, 2.05, 3.05]} />
              <primitive object={envMaterials.tintedGlassMat} attach="material" />
            </mesh>
            {/* Interior warm-light hint */}
            <mesh position={[-0.35, 0, 0]}>
              <boxGeometry args={[0.02, 1.8, 2.8]} />
              <primitive object={envMaterials.interiorWarmMat} attach="material" />
            </mesh>
          </group>
        ))}

        {/* Second Floor Windows */}
        {[-7, 5].map((z, i) => (
          <group key={`2f-win-${i}`} position={[5.52, 5.2, z]}>
            {/* Recessed reveal surround */}
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[0.2, 2.0, 3.0]} />
              <meshStandardMaterial color="#d0cbc3" roughness={0.85} />
            </mesh>
            <mesh position={[-0.04, 0, 0]}>
              <boxGeometry args={[0.08, 1.9, 2.8]} />
              <primitive object={envMaterials.windowFrameMat} attach="material" />
            </mesh>
            <mesh position={[-0.08, 0, 0]}>
              <boxGeometry args={[0.04, 1.75, 2.65]} />
              <primitive object={envMaterials.tintedGlassMat} attach="material" />
            </mesh>
            {/* Interior warm-light hint */}
            <mesh position={[-0.35, 0, 0]}>
              <boxGeometry args={[0.02, 1.6, 2.5]} />
              <primitive object={envMaterials.interiorWarmMat} attach="material" />
            </mesh>
          </group>
        ))}

        {/* Architectural Timber Accent Louvres (Sun shading) */}
        <group position={[5.54, 5.2, -1]}>
          {[-0.6, -0.2, 0.2, 0.6].map((yOff, lIdx) => (
            <mesh key={`louvre-${lIdx}`} castShadow position={[0, yOff, 0]}>
              <boxGeometry args={[0.12, 0.08, 3.0]} />
              <primitive object={envMaterials.woodLouvreMat} attach="material" />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
};
