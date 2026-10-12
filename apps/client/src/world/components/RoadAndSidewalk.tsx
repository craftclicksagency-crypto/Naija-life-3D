import React from 'react';
import { envMaterials } from '../materials/EnvironmentMaterials';
import { WUSE_STREET_CONFIG } from '../config/wuseStreetConfig';

/**
 * Roadway, Sidewalks, Drainage Channels, and Striped Kerbs
 * 
 * Accurately replicates the street profile from the Wuse 2 reference image:
 * - 7.4m wide smooth asphalt roadway with subtle wear and lane markings.
 * - Elevated 4m wide pedestrian sidewalks with square concrete paving slabs.
 * - Roadside concrete drainage channel alongside kerb with heavy cast-iron storm grates.
 * - Iconic alternating black-and-white painted concrete kerbs.
 */
export const RoadAndSidewalk: React.FC = () => {
  const { streetLength, roadWidth, sidewalkWidth, sidewalkHeight } = WUSE_STREET_CONFIG;

  // Number of kerb segments along the 60m street
  const kerbSegmentLength = 1.6;
  const numKerbs = Math.floor(streetLength / kerbSegmentLength);

  return (
    <group>
      {/* 1. Base Soil / Ground under entire district */}
      <mesh receiveShadow position={[0, -0.06, 0]}>
        <boxGeometry args={[64, 0.1, streetLength + 4]} />
        <meshStandardMaterial color="#222621" roughness={0.95} />
      </mesh>

      {/* 2. Main Asphalt Roadway Surface */}
      <mesh receiveShadow position={[0, 0.005, 0]}>
        <boxGeometry args={[roadWidth, 0.02, streetLength]} />
        <primitive object={envMaterials.asphaltMaterial} attach="material" />
      </mesh>

      {/* Road Centre Dashed White Markings */}
      {Array.from({ length: 12 }).map((_, i) => (
        <mesh
          key={`center-dash-${i}`}
          receiveShadow
          position={[0, 0.018, -26 + i * 4.8]}
        >
          <boxGeometry args={[0.18, 0.005, 2.4]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
        </mesh>
      ))}

      {/* Accessible Pedestrian Crossing (Zebra) Stripes near spawn */}
      {Array.from({ length: 8 }).map((_, i) => (
        <mesh
          key={`zebra-${i}`}
          receiveShadow
          position={[-2.8 + i * 0.8, 0.018, 7.5]}
        >
          <boxGeometry args={[0.5, 0.005, 3.4]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.45} />
        </mesh>
      ))}

      {/* 3. West Sidewalk (Left side, residential walk) */}
      <group position={[-roadWidth / 2 - sidewalkWidth / 2, 0, 0]}>
        <mesh receiveShadow position={[0, sidewalkHeight / 2, 0]}>
          <boxGeometry args={[sidewalkWidth, sidewalkHeight, streetLength]} />
          <primitive object={envMaterials.paverMaterial} attach="material" />
        </mesh>
      </group>

      {/* 4. East Sidewalk (Right side, retail walk) */}
      <group position={[roadWidth / 2 + sidewalkWidth / 2, 0, 0]}>
        <mesh receiveShadow position={[0, sidewalkHeight / 2, 0]}>
          <boxGeometry args={[sidewalkWidth, sidewalkHeight, streetLength]} />
          <primitive object={envMaterials.paverMaterial} attach="material" />
        </mesh>
      </group>

      {/* 5. Nigerian Iconic Black-and-White Painted Concrete Kerbs */}
      {/* West Kerb */}
      {Array.from({ length: numKerbs }).map((_, i) => {
        const isWhite = i % 2 === 0;
        const zPos = -streetLength / 2 + i * kerbSegmentLength + kerbSegmentLength / 2;
        return (
          <mesh
            key={`west-kerb-${i}`}
            receiveShadow
            position={[-roadWidth / 2, sidewalkHeight / 2 + 0.02, zPos]}
          >
            <boxGeometry args={[0.22, sidewalkHeight + 0.04, kerbSegmentLength - 0.02]} />
            <primitive
              object={isWhite ? envMaterials.whiteKerbMat : envMaterials.blackKerbMat}
              attach="material"
            />
          </mesh>
        );
      })}

      {/* East Kerb */}
      {Array.from({ length: numKerbs }).map((_, i) => {
        const isWhite = i % 2 === 0;
        const zPos = -streetLength / 2 + i * kerbSegmentLength + kerbSegmentLength / 2;
        return (
          <mesh
            key={`east-kerb-${i}`}
            receiveShadow
            position={[roadWidth / 2, sidewalkHeight / 2 + 0.02, zPos]}
          >
            <boxGeometry args={[0.22, sidewalkHeight + 0.04, kerbSegmentLength - 0.02]} />
            <primitive
              object={isWhite ? envMaterials.whiteKerbMat : envMaterials.blackKerbMat}
              attach="material"
            />
          </mesh>
        );
      })}

      {/* 6. Roadside Open Stormwater Drainage Channel & Grates (Wuse 2 signature feature) */}
      {/* West Drainage Channel (Positioned safely between kerb and walking path) */}
      <group position={[-roadWidth / 2 - 0.35, 0, 0]}>
        {/* Recessed concrete drainage trough base */}
        <mesh receiveShadow position={[0, 0.02, 0]}>
          <boxGeometry args={[0.42, 0.06, streetLength]} />
          <primitive object={envMaterials.drainConcreteMat} attach="material" />
        </mesh>

        {/* Heavy Cast-Iron Storm Grates positioned over sections for pedestrian crossings */}
        {[-22, -14, -6, 2, 10, 18, 26].map((z, idx) => (
          <mesh key={`west-grate-${idx}`} receiveShadow position={[0, 0.065, z]}>
            <boxGeometry args={[0.4, 0.02, 1.8]} />
            <primitive object={envMaterials.drainGrateMaterial} attach="material" />
          </mesh>
        ))}
      </group>

      {/* East Drainage Channel */}
      <group position={[roadWidth / 2 + 0.35, 0, 0]}>
        <mesh receiveShadow position={[0, 0.02, 0]}>
          <boxGeometry args={[0.42, 0.06, streetLength]} />
          <primitive object={envMaterials.drainConcreteMat} attach="material" />
        </mesh>

        {[-22, -14, -6, 2, 10, 18, 26].map((z, idx) => (
          <mesh key={`east-grate-${idx}`} receiveShadow position={[0, 0.065, z]}>
            <boxGeometry args={[0.4, 0.02, 1.8]} />
            <primitive object={envMaterials.drainGrateMaterial} attach="material" />
          </mesh>
        ))}
      </group>
    </group>
  );
};
