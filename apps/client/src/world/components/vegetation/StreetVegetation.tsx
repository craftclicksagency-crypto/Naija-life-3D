import React from 'react';
import { envMaterials } from '../../materials/EnvironmentMaterials';
import { WUSE_STREET_CONFIG } from '../../config/wuseStreetConfig';

/**
 * Believable Street Trees, Tropical Palms, and Sidewalk Planters
 * 
 * Replaces primitive spheres with articulated organic branching trunks,
 * layered foliage crowns, and sidewalk tree pits matching the Wuse 2 reference photo.
 */

// 1. Mature Articulated Street Shade Tree
const ShadeTree: React.FC<{ position: [number, number, number]; scale?: number }> = ({
  position,
  scale = 1.0,
}) => {
  return (
    <group position={position} scale={[scale, scale, scale]}>
      {/* Sidewalk Tree Pit Surround (Earth cutout in concrete paving) */}
      <mesh receiveShadow position={[0, 0.01, 0]}>
        <boxGeometry args={[1.5, 0.02, 1.5]} />
        <meshStandardMaterial color="#2d2218" roughness={0.95} />
      </mesh>
      {/* Dark metal tree pit border frame */}
      <mesh position={[0, 0.02, 0]}>
        <boxGeometry args={[1.54, 0.025, 1.54]} />
        <meshStandardMaterial color="#1a1e24" roughness={0.5} wireframe />
      </mesh>

      {/* Main Articulated Wooden Trunk */}
      <mesh castShadow position={[0, 1.4, 0]}>
        <cylinderGeometry args={[0.16, 0.26, 2.8, 10]} />
        <primitive object={envMaterials.barkMaterial} attach="material" />
      </mesh>

      {/* Secondary Branching Boughs (Organic split branches) */}
      <group position={[0, 2.6, 0]}>
        <mesh castShadow position={[-0.32, 0.6, 0.2]} rotation={[0.4, 0, -0.45]}>
          <cylinderGeometry args={[0.1, 0.16, 1.5, 8]} />
          <primitive object={envMaterials.barkMaterial} attach="material" />
        </mesh>
        <mesh castShadow position={[0.35, 0.65, -0.25]} rotation={[-0.35, 0, 0.4]}>
          <cylinderGeometry args={[0.09, 0.15, 1.6, 8]} />
          <primitive object={envMaterials.barkMaterial} attach="material" />
        </mesh>
        <mesh castShadow position={[0.1, 0.75, 0.35]} rotation={[0.45, 0, 0.1]}>
          <cylinderGeometry args={[0.08, 0.14, 1.5, 8]} />
          <primitive object={envMaterials.barkMaterial} attach="material" />
        </mesh>
      </group>

      {/* Layered Leaf Foliage Canopy (Cluster clouds with realistic volume) */}
      <group position={[0, 3.8, 0]}>
        {/* Main upper canopy cluster */}
        <mesh castShadow position={[0, 0.8, 0]}>
          <dodecahedronGeometry args={[1.55, 1]} />
          <primitive object={envMaterials.foliageMaterial} attach="material" />
        </mesh>
        {/* Side canopy lobes creating natural irregular silhouette */}
        <mesh castShadow position={[-0.9, 0.3, 0.5]}>
          <dodecahedronGeometry args={[1.15, 1]} />
          <primitive object={envMaterials.foliageMaterial} attach="material" />
        </mesh>
        <mesh castShadow position={[0.95, 0.35, -0.45]}>
          <dodecahedronGeometry args={[1.2, 1]} />
          <primitive object={envMaterials.foliageMaterial} attach="material" />
        </mesh>
        <mesh castShadow position={[0.2, 0.2, 0.9]}>
          <dodecahedronGeometry args={[1.05, 1]} />
          <primitive object={envMaterials.foliageMaterial} attach="material" />
        </mesh>
        <mesh castShadow position={[-0.3, 0.25, -0.85]}>
          <dodecahedronGeometry args={[1.1, 1]} />
          <primitive object={envMaterials.foliageMaterial} attach="material" />
        </mesh>
      </group>
    </group>
  );
};

// 2. Tropical Royal Palm (Peeking over residential boundary wall)
const TropicalPalm: React.FC<{ position: [number, number, number]; scale?: number }> = ({
  position,
  scale = 1.0,
}) => {
  return (
    <group position={position} scale={[scale, scale, scale]}>
      {/* Tall slender curving palm trunk */}
      <mesh castShadow position={[0, 2.8, 0]} rotation={[0.06, 0, 0.04]}>
        <cylinderGeometry args={[0.14, 0.22, 5.6, 10]} />
        <meshStandardMaterial color="#635242" roughness={0.9} />
      </mesh>

      {/* Radial Palm Fronds Crown */}
      <group position={[0.15, 5.6, 0.1]}>
        {Array.from({ length: 8 }).map((_, i) => {
          const angle = (i * Math.PI * 2) / 8;
          return (
            <group key={`palm-frond-${i}`} rotation={[0, angle, 0]}>
              <mesh
                castShadow
                position={[1.2, -0.2, 0]}
                rotation={[0, 0, -0.42]}
              >
                <boxGeometry args={[2.2, 0.04, 0.45]} />
                <meshStandardMaterial color="#2d7a33" roughness={0.7} />
              </mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
};

// 3. Sidewalk Manicured Shrub in Contemporary Dark Planter Box
const PlanterShrub: React.FC<{ position: [number, number, number]; scale?: number }> = ({
  position,
  scale = 1.0,
}) => {
  return (
    <group position={position} scale={[scale, scale, scale]}>
      {/* Modern Charcoal Square Planter Box */}
      <mesh castShadow receiveShadow position={[0, 0.35, 0]}>
        <boxGeometry args={[1.1, 0.7, 1.1]} />
        <meshStandardMaterial color="#1f242d" roughness={0.5} metalness={0.2} />
      </mesh>
      {/* Soil */}
      <mesh position={[0, 0.71, 0]}>
        <boxGeometry args={[0.96, 0.04, 0.96]} />
        <meshStandardMaterial color="#2c2118" roughness={0.95} />
      </mesh>
      {/* Conical Manicured Shrub (As seen outside retail in reference image) */}
      <mesh castShadow position={[0, 1.5, 0]}>
        <coneGeometry args={[0.65, 1.6, 12]} />
        <primitive object={envMaterials.foliageMaterial} attach="material" />
      </mesh>
    </group>
  );
};

export const StreetVegetation: React.FC = () => {
  return (
    <group>
      {WUSE_STREET_CONFIG.trees.map((tree) => {
        if (tree.type === 'shade_tree') {
          return <ShadeTree key={tree.id} position={tree.position} scale={tree.scale} />;
        }
        if (tree.type === 'palm') {
          return <TropicalPalm key={tree.id} position={tree.position} scale={tree.scale} />;
        }
        return <PlanterShrub key={tree.id} position={tree.position} scale={tree.scale} />;
      })}
    </group>
  );
};
