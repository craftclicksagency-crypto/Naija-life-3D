import React from 'react';
import { Html } from '@react-three/drei';
import { envMaterials } from '../../materials/EnvironmentMaterials';

interface NeighbourhoodShopProps {
  position: [number, number, number];
  rotationY?: number;
}

/**
 * Neighbourhood Shop / Boutique Provisions & Cafe
 * 
 * Includes:
 * - Customer entrance door with glass panels.
 * - Fabric canopy / awning over front facade.
 * - Display storefront windows and signage.
 * - Outdoor potted planters.
 */
export const NeighbourhoodShop: React.FC<NeighbourhoodShopProps> = ({
  position,
  rotationY = 0,
}) => {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* 1. Main Shop Building Structure */}
      <mesh castShadow receiveShadow position={[0, 2.2, 0]}>
        <boxGeometry args={[6.5, 4.4, 8.2]} />
        <meshStandardMaterial color="#ded7cc" roughness={0.85} />
      </mesh>

      {/* Parapet Roof Border */}
      <mesh castShadow position={[-0.1, 4.5, 0]}>
        <boxGeometry args={[6.8, 0.25, 8.5]} />
        <meshStandardMaterial color="#475569" roughness={0.5} />
      </mesh>

      {/* 2. Front Awning / Canopy Overhang */}
      <group position={[-3.3, 3.2, 0]} rotation={[0, 0, -0.18]}>
        {/* Striped Green & White Fabric Canopy */}
        <mesh castShadow position={[0, 0, 0]}>
          <boxGeometry args={[1.5, 0.08, 6.8]} />
          <meshStandardMaterial color="#008751" roughness={0.9} />
        </mesh>
        {/* Canopy Support Rods */}
        {[-3, 0, 3].map((z, i) => (
          <mesh key={`canopy-rod-${i}`} castShadow position={[-0.6, -0.4, z]}>
            <cylinderGeometry args={[0.02, 0.02, 1.2, 8]} />
            <meshStandardMaterial color="#334155" metalness={0.8} />
          </mesh>
        ))}
      </group>

      {/* 3. Shopfront Glass Display Windows */}
      <group position={[-3.28, 1.6, -1.8]}>
        <mesh castShadow position={[0, 0, 0]}>
          <boxGeometry args={[0.08, 2.2, 3.2]} />
          <primitive object={envMaterials.tintedGlassMat} attach="material" />
        </mesh>
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[0.1, 2.3, 3.3]} />
          <primitive object={envMaterials.windowFrameMat} attach="material" />
        </mesh>
      </group>

      {/* 4. Customer Entrance Doorway */}
      <group position={[-3.28, 1.3, 1.8]}>
        <mesh castShadow position={[0, 0, 0]}>
          <boxGeometry args={[0.08, 2.5, 1.6]} />
          <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.2} />
        </mesh>
        {/* Glass in door */}
        <mesh position={[-0.01, 0.3, 0]}>
          <boxGeometry args={[0.02, 1.4, 1.1]} />
          <primitive object={envMaterials.tintedGlassMat} attach="material" />
        </mesh>
      </group>

      {/* 5. Shop Signboard */}
      <group position={[-3.38, 3.8, 0]}>
        <mesh castShadow position={[0, 0, 0]}>
          <boxGeometry args={[0.1, 0.75, 6.2]} />
          <meshStandardMaterial color="#0b131e" roughness={0.4} />
        </mesh>
        <Html position={[-0.06, 0, 0]} rotation={[0, -Math.PI / 2, 0]} transform center distanceFactor={12}>
          <div
            style={{
              background: '#008751',
              color: '#ffffff',
              padding: '3px 12px',
              fontFamily: 'Outfit, sans-serif',
              fontWeight: 800,
              fontSize: '12px',
              borderRadius: '4px',
              letterSpacing: '0.08em',
              whiteSpace: 'nowrap',
              boxShadow: '0 4px 12px rgba(0,0,0,0.6)',
            }}
          >
            MAMA CHIDI BOUTIQUE & PROVISIONS
          </div>
        </Html>
      </group>
    </group>
  );
};
