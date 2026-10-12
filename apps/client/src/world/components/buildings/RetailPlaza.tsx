import React from 'react';
import { envMaterials } from '../../materials/EnvironmentMaterials';

interface RetailPlazaProps {
  position: [number, number, number];
  rotationY?: number;
}

/**
 * Contemporary Two-Storey Commercial Retail Plaza (Right side of reference image)
 *
 * Visual refinements:
 * - Recessed ground-floor storefronts: columns set 0.9m proud of the facade creating genuine depth.
 * - Interior warm-hint planes just behind each glass bay so the glass reads as glazing, not opaque panel.
 * - Upper-storey ribbon windows with a subtle aluminium reveal frame.
 * - Roof parapet with a pronounced shadow line.
 * - Front parking apron with marked bays.
 * - Facade articulation via a horizontal band change at floor level.
 */
export const RetailPlaza: React.FC<RetailPlazaProps> = ({
  position,
  rotationY = 0,
}) => {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* ══════════════════════════════════════════════════
          1. MAIN 2-STOREY BUILDING SHELL
          ══════════════════════════════════════════════════ */}

      {/* Core Building Structure (main body) */}
      <mesh castShadow receiveShadow position={[0, 4.2, 0]}>
        <boxGeometry args={[12, 8.4, 34]} />
        <meshStandardMaterial color="#f1ede6" roughness={0.88} />
      </mesh>

      {/* Ground-floor plinth band — darker accent at base */}
      <mesh castShadow receiveShadow position={[0, 0.22, 0]}>
        <boxGeometry args={[12.1, 0.44, 34.1]} />
        <meshStandardMaterial color="#cacac0" roughness={0.9} />
      </mesh>

      {/* Floor division horizontal band (between GF and 1F) */}
      <mesh castShadow position={[-0.05, 3.55, 0]}>
        <boxGeometry args={[12.2, 0.28, 34.2]} />
        <meshStandardMaterial color="#d8d4cc" roughness={0.7} metalness={0.05} />
      </mesh>

      {/* Upper Storey Dark Charcoal Cladding Accent Band (West / street face) */}
      <mesh castShadow position={[-6.05, 5.8, 0]}>
        <boxGeometry args={[0.15, 3.2, 33.6]} />
        <primitive object={envMaterials.commercialPanelMaterial} attach="material" />
      </mesh>

      {/* Roof Parapet Coping (casts strong shadow line on facade) */}
      <mesh castShadow position={[-0.25, 8.58, 0]}>
        <boxGeometry args={[12.6, 0.38, 34.6]} />
        <meshStandardMaterial color="#353f4e" roughness={0.4} metalness={0.6} />
      </mesh>

      {/* Parapet front projection shadow ledge */}
      <mesh castShadow position={[-6.35, 8.42, 0]}>
        <boxGeometry args={[0.55, 0.25, 34.4]} />
        <meshStandardMaterial color="#2c3441" roughness={0.3} metalness={0.7} />
      </mesh>

      {/* ══════════════════════════════════════════════════
          2. UPPER STOREY RIBBON WINDOWS
          ══════════════════════════════════════════════════ */}
      {[-11, -3, 5, 12].map((z, idx) => (
        <group key={`upper-win-${idx}`} position={[-6.1, 5.8, z]}>
          {/* Aluminium reveal / shadow box */}
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.14, 1.9, 5.5]} />
            <meshStandardMaterial color="#2e3540" roughness={0.3} metalness={0.7} />
          </mesh>
          {/* Dark Frame */}
          <mesh position={[-0.02, 0, 0]}>
            <boxGeometry args={[0.08, 1.8, 5.4]} />
            <primitive object={envMaterials.windowFrameMat} attach="material" />
          </mesh>
          {/* Glass Pane */}
          <mesh position={[-0.06, 0, 0]}>
            <boxGeometry args={[0.04, 1.65, 5.25]} />
            <primitive object={envMaterials.tintedGlassMat} attach="material" />
          </mesh>
          {/* Interior hint (subtle warm light behind glass) */}
          <mesh position={[-0.3, 0, 0]}>
            <boxGeometry args={[0.02, 1.5, 5.0]} />
            <primitive object={envMaterials.interiorWarmMat} attach="material" />
          </mesh>
        </group>
      ))}

      {/* ══════════════════════════════════════════════════
          3. RECESSED GROUND-FLOOR GLASS STOREFRONTS
             Columns stand 0.9m proud of facade face.
             Glass and interior hints sit 0.65m behind column face.
          ══════════════════════════════════════════════════ */}

      {/* Structural Support Columns (load-bearing appearance, project from facade) */}
      {[-14, -7, 0, 7, 14].map((z, colIdx) => (
        <group key={`col-${colIdx}`} position={[-6.05, 1.85, z]}>
          {/* Column shaft */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.75, 3.7, 0.72]} />
            <meshStandardMaterial color="#e2dcd4" roughness={0.72} />
          </mesh>
          {/* Column base plinth */}
          <mesh castShadow receiveShadow position={[0, -1.97, 0]}>
            <boxGeometry args={[0.9, 0.22, 0.9]} />
            <meshStandardMaterial color="#cac4bc" roughness={0.8} />
          </mesh>
          {/* Column capital / top cap */}
          <mesh castShadow position={[0, 1.98, 0]}>
            <boxGeometry args={[0.85, 0.18, 0.82]} />
            <meshStandardMaterial color="#cac4bc" roughness={0.75} />
          </mesh>
        </group>
      ))}

      {/* Ground Floor Storefront Bays (Recessed 0.65m behind columns) */}
      {[-10.5, -3.5, 3.5, 10.5].map((z, bayIdx) => (
        <group key={`store-bay-${bayIdx}`} position={[-5.45, 1.85, z]}>
          {/* Interior warm-hint panel (furthest back — hints at shop interior) */}
          <mesh position={[0.65, 0, 0]}>
            <boxGeometry args={[0.03, 3.0, 5.6]} />
            <primitive object={envMaterials.interiorWarmMat} attach="material" />
          </mesh>

          {/* Aluminum Frame Border */}
          <mesh position={[0, 0, 0]}>
            <boxGeometry args={[0.1, 3.25, 5.9]} />
            <primitive object={envMaterials.windowFrameMat} attach="material" />
          </mesh>

          {/* Glass Storefront display (semi-transparent) */}
          <mesh position={[-0.04, 0, 0]}>
            <boxGeometry args={[0.06, 3.1, 5.75]} />
            <primitive object={envMaterials.tintedGlassMat} attach="material" />
          </mesh>

          {/* Storefront Signboard Fascia */}
          <mesh castShadow position={[-0.08, 1.95, 0]}>
            <boxGeometry args={[0.18, 0.68, 5.4]} />
            <meshStandardMaterial
              color={bayIdx % 2 === 0 ? '#111827' : '#006b3c'}
              roughness={0.4}
            />
          </mesh>

          {/* Signage embossed letter hint (coloured strip) */}
          <mesh position={[-0.14, 1.95, 0]}>
            <boxGeometry args={[0.02, 0.28, 4.8]} />
            <meshStandardMaterial
              color={bayIdx % 2 === 0 ? '#e8b04a' : '#f0f0f0'}
              emissive={bayIdx % 2 === 0 ? '#6b4a10' : '#888888'}
              emissiveIntensity={0.3}
              roughness={0.3}
            />
          </mesh>
        </group>
      ))}

      {/* ══════════════════════════════════════════════════
          4. OUTDOOR PARKING APRON
             Concrete paved forecourt between building and sidewalk
          ══════════════════════════════════════════════════ */}
      <group position={[-7.8, 0, 0]}>
        {/* Paved Parking Bay Pavement */}
        <mesh receiveShadow position={[0, 0.08, 0]}>
          <boxGeometry args={[3.2, 0.16, 34]} />
          <primitive object={envMaterials.paverMaterial} attach="material" />
        </mesh>

        {/* Painted White Parking Bay Demarcation Lines */}
        {[-12, -6, 0, 6, 12].map((z, lineIdx) => (
          <mesh key={`park-line-${lineIdx}`} receiveShadow position={[0, 0.17, z]}>
            <boxGeometry args={[2.8, 0.005, 0.12]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.4} />
          </mesh>
        ))}
      </group>
    </group>
  );
};
