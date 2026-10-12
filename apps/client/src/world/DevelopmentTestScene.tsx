import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { physicsWorld } from '../engine/physics/collision';

/**
 * Realistic Modern Grey Sedan (3D Vehicle Reference from Image 3)
 */
const RealisticSedan: React.FC<{ position: [number, number, number]; rotationY?: number }> = ({
  position,
  rotationY = 0,
}) => {
  // Metallic grey automotive car paint material
  const carPaintMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#525963', // Metallic Grey matching Image 3
        metalness: 0.88,
        roughness: 0.22,
      }),
    []
  );

  const glassMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#0f172a',
        metalness: 0.95,
        roughness: 0.08,
      }),
    []
  );

  const chromeMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        metalness: 0.98,
        roughness: 0.1,
      }),
    []
  );

  const rubberMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#1a1a1a',
        roughness: 0.85,
      }),
    []
  );

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* 1. Main Lower Chassis / Body */}
      <mesh castShadow receiveShadow position={[0, 0.45, 0]}>
        <boxGeometry args={[1.9, 0.52, 4.6]} />
        <primitive object={carPaintMat} attach="material" />
      </mesh>

      {/* 2. Cabin / Glass Greenhouse (Windshield, Roof, Windows) */}
      <group position={[0, 0.95, -0.15]}>
        {/* Roof panel */}
        <mesh castShadow position={[0, 0.26, 0]}>
          <boxGeometry args={[1.5, 0.06, 2.1]} />
          <primitive object={carPaintMat} attach="material" />
        </mesh>
        {/* Glass Cabin */}
        <mesh position={[0, 0.1, 0]}>
          <boxGeometry args={[1.55, 0.38, 2.2]} />
          <primitive object={glassMat} attach="material" />
        </mesh>
        {/* Chrome Window Trims */}
        <mesh position={[0, 0.1, 0]}>
          <boxGeometry args={[1.58, 0.02, 2.24]} />
          <primitive object={chromeMat} attach="material" />
        </mesh>
      </group>

      {/* 3. Front Hood Slope */}
      <mesh castShadow position={[0, 0.62, 1.45]} rotation={[-0.14, 0, 0]}>
        <boxGeometry args={[1.82, 0.18, 1.4]} />
        <primitive object={carPaintMat} attach="material" />
      </mesh>

      {/* 4. Rear Trunk / Boot */}
      <mesh castShadow position={[0, 0.64, -1.65]} rotation={[0.08, 0, 0]}>
        <boxGeometry args={[1.82, 0.16, 1.05]} />
        <primitive object={carPaintMat} attach="material" />
      </mesh>

      {/* 5. Front Chrome Grille (Image 3 reference) */}
      <mesh position={[0, 0.42, 2.31]}>
        <boxGeometry args={[1.3, 0.24, 0.04]} />
        <meshStandardMaterial color="#1a202c" roughness={0.4} />
      </mesh>
      {/* Chrome horizontal grille slats */}
      {[-0.05, 0, 0.05].map((yOff, i) => (
        <mesh key={`grille-slat-${i}`} position={[0, 0.42 + yOff, 2.32]}>
          <boxGeometry args={[1.22, 0.015, 0.02]} />
          <primitive object={chromeMat} attach="material" />
        </mesh>
      ))}

      {/* 6. Modern Headlights */}
      <mesh position={[-0.72, 0.52, 2.24]} rotation={[0, 0.2, 0]}>
        <boxGeometry args={[0.34, 0.14, 0.12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.1} metalness={0.9} />
      </mesh>
      <mesh position={[0.72, 0.52, 2.24]} rotation={[0, -0.2, 0]}>
        <boxGeometry args={[0.34, 0.14, 0.12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.1} metalness={0.9} />
      </mesh>

      {/* 7. Taillights */}
      <mesh position={[-0.72, 0.54, -2.31]}>
        <boxGeometry args={[0.34, 0.12, 0.06]} />
        <meshStandardMaterial color="#dc2626" roughness={0.2} metalness={0.3} />
      </mesh>
      <mesh position={[0.72, 0.54, -2.31]}>
        <boxGeometry args={[0.34, 0.12, 0.06]} />
        <meshStandardMaterial color="#dc2626" roughness={0.2} metalness={0.3} />
      </mesh>

      {/* 8. 4x Alloy Wheels (Rims + Rubber Tyres matching Image 3) */}
      {[
        { x: -0.92, z: 1.35 },
        { x: 0.92, z: 1.35 },
        { x: -0.92, z: -1.35 },
        { x: 0.92, z: -1.35 },
      ].map((wheel, idx) => (
        <group key={`wheel-${idx}`} position={[wheel.x, 0.32, wheel.z]}>
          {/* Rubber Tyre */}
          <mesh castShadow rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.34, 0.34, 0.22, 20]} />
            <primitive object={rubberMat} attach="material" />
          </mesh>
          {/* Multi-Spoke Alloy Rim */}
          <mesh position={[wheel.x > 0 ? 0.04 : -0.04, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.22, 0.22, 0.18, 16]} />
            <primitive object={chromeMat} attach="material" />
          </mesh>
        </group>
      ))}

      {/* Subtle Ground Contact Shadow */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.3, 4.9]} />
        <meshBasicMaterial color="#000000" opacity={0.45} transparent depthWrite={false} />
      </mesh>
    </group>
  );
};

export const DevelopmentTestScene: React.FC = () => {
  // Register all colliders in physicsWorld
  useEffect(() => {
    physicsWorld.clear();

    // 1. Parked Realistic Grey Sedan Collider (Image 3 reference)
    physicsWorld.addBox('sedan_parked', [-1.8, 0.7, -8], [2.2, 1.4, 4.8], 'Parked Sedan');

    // 2. Concrete Road Crash Barriers
    physicsWorld.addBox('barrier_left', [-2.0, 0.45, 14], [2.2, 0.9, 0.8], 'Crash Barrier');
    physicsWorld.addBox('barrier_right', [2.0, 0.45, 14], [2.2, 0.9, 0.8], 'Crash Barrier');

    // 3. Mama Chidi Corner Kiosk / Provisions
    physicsWorld.addBox('kiosk_main', [5.6, 1.4, 2], [3.2, 2.8, 2.6], 'Abuja Corner Kiosk');

    // 4. Transit Bus Shelter / Bench
    physicsWorld.addBox('transit_shelter', [-5.6, 1.3, -4], [3.6, 2.6, 1.8], 'Transit Shelter');

    // 5. Wuse 2 Commercial Plaza Buildings (East & West Street Facades)
    physicsWorld.addBox('building_west_1', [-13.5, 3.5, 0], [10, 7, 56], 'Wuse 2 Commercial Plaza');
    physicsWorld.addBox('building_east_1', [13.5, 3.5, 0], [10, 7, 56], 'Residential Compound');

    // 6. Sidewalk Bollards
    physicsWorld.addCylinder('bollard_1', -3.6, 6, 0.22, 0, 0.85, 'Safety Bollard');
    physicsWorld.addCylinder('bollard_2', -3.6, 2, 0.22, 0, 0.85, 'Safety Bollard');
    physicsWorld.addCylinder('bollard_3', -3.6, -2, 0.22, 0, 0.85, 'Safety Bollard');
    physicsWorld.addCylinder('bollard_4', 3.6, 6, 0.22, 0, 0.85, 'Safety Bollard');
    physicsWorld.addCylinder('bollard_5', 3.6, -2, 0.22, 0, 0.85, 'Safety Bollard');

    // 7. Modern Solar Street Lamps (Image 4 reference)
    physicsWorld.addCylinder('lamp_1', 5.8, 16, 0.25, 0, 5.0, 'Street Lamp');
    physicsWorld.addCylinder('lamp_2', -5.8, 16, 0.25, 0, 5.0, 'Street Lamp');
    physicsWorld.addCylinder('lamp_3', 5.8, -16, 0.25, 0, 5.0, 'Street Lamp');
    physicsWorld.addCylinder('lamp_4', -5.8, -16, 0.25, 0, 5.0, 'Street Lamp');

    // 8. Perimeter boundary limits
    physicsWorld.addBox('bound_north', [0, 1.5, 30.5], [64, 3, 1], 'Boundary North');
    physicsWorld.addBox('bound_south', [0, 1.5, -30.5], [64, 3, 1], 'Boundary South');
    physicsWorld.addBox('bound_east', [30.5, 1.5, 0], [1, 3, 64], 'Boundary East');
    physicsWorld.addBox('bound_west', [-30.5, 1.5, 0], [1, 3, 64], 'Boundary West');

    return () => {
      physicsWorld.clear();
    };
  }, []);

  return (
    <group>
      {/* 1. Distant Abuja Rolling Hills Horizon (Image 4 reference) */}
      <group position={[0, 8, -60]}>
        <mesh position={[-16, 6, 0]}>
          <coneGeometry args={[26, 16, 16]} />
          <meshStandardMaterial color="#334155" roughness={0.9} />
        </mesh>
        <mesh position={[14, 5, -5]}>
          <coneGeometry args={[24, 14, 16]} />
          <meshStandardMaterial color="#475569" roughness={0.9} />
        </mesh>
        <mesh position={[0, 4, 5]}>
          <coneGeometry args={[28, 12, 16]} />
          <meshStandardMaterial color="#3b4859" roughness={0.9} />
        </mesh>
      </group>

      {/* 2. Development Scene Billboard */}
      <group position={[0, 4.4, -28]}>
        <mesh receiveShadow castShadow>
          <boxGeometry args={[18, 2.6, 0.4]} />
          <meshStandardMaterial color="#0c131c" roughness={0.7} />
        </mesh>
        <Html position={[0, 0, 0.25]} transform center>
          <div
            style={{
              width: '560px',
              padding: '16px',
              background: 'linear-gradient(135deg, rgba(14,21,30,0.96), rgba(0,135,81,0.3))',
              border: '2px solid #00d67d',
              borderRadius: '8px',
              textAlign: 'center',
              color: '#ffffff',
              fontFamily: 'Outfit, sans-serif',
              boxShadow: '0 8px 30px rgba(0,0,0,0.8)',
            }}
          >
            <div style={{ fontSize: '13px', fontWeight: 800, color: '#00d67d', letterSpacing: '0.12em' }}>
              WUSE 2, ABUJA â€” MOVEMENT & ENVIRONMENT PROTOTYPE
            </div>
            <div style={{ fontSize: '17px', fontWeight: 700, margin: '4px 0' }}>
              Adetokunbo Ademola & Aminu Kano Reference Test Strip
            </div>
            <div style={{ fontSize: '11px', color: '#f5a623' }}>
              Modeled after authentic Abuja street architecture, striped kerbs, and vehicles
            </div>
          </div>
        </Html>
      </group>

      {/* 3. Base Ground / Grass Verge */}
      <mesh receiveShadow position={[0, -0.05, 0]}>
        <boxGeometry args={[64, 0.1, 64]} />
        <meshStandardMaterial color="#2d372d" roughness={0.9} />
      </mesh>

      {/* 4. Smooth Asphalt Roadway (7.2m wide, extending 60m) */}
      <mesh receiveShadow position={[0, 0.005, 0]}>
        <boxGeometry args={[7.2, 0.02, 60]} />
        <meshStandardMaterial color="#1e2024" roughness={0.92} />
      </mesh>

      {/* Road Centre Dashed White Line */}
      {Array.from({ length: 12 }).map((_, i) => (
        <mesh key={`dash-${i}`} receiveShadow position={[0, 0.02, -26 + i * 4.8]}>
          <boxGeometry args={[0.2, 0.005, 2.4]} />
          <meshStandardMaterial color="#ffffff" roughness={0.4} />
        </mesh>
      ))}

      {/* Zebra Crossing Road Markings near spawn */}
      {Array.from({ length: 8 }).map((_, i) => (
        <mesh key={`zebra-${i}`} receiveShadow position={[-2.8 + i * 0.8, 0.02, 7]}>
          <boxGeometry args={[0.5, 0.005, 3.2]} />
          <meshStandardMaterial color="#ffffff" roughness={0.4} />
        </mesh>
      ))}

      {/* 5. Sidewalks (Elevated 0.18m with wide concrete paving slabs) */}
      {/* West Sidewalk */}
      <mesh receiveShadow position={[-5.6, 0.09, 0]}>
        <boxGeometry args={[4.0, 0.18, 60]} />
        <meshStandardMaterial color="#4a5058" roughness={0.88} />
      </mesh>
      {/* East Sidewalk */}
      <mesh receiveShadow position={[5.6, 0.09, 0]}>
        <boxGeometry args={[4.0, 0.18, 60]} />
        <meshStandardMaterial color="#4a5058" roughness={0.88} />
      </mesh>

      {/* 6. Iconic Nigerian Alternating Black-and-White Striped Kerbs (Image 4 Reference) */}
      {/* West Kerb alternating segments */}
      {Array.from({ length: 36 }).map((_, i) => {
        const isWhite = i % 2 === 0;
        return (
          <mesh
            key={`w-kerb-${i}`}
            receiveShadow
            position={[-3.6, 0.11, -28 + i * 1.6]}
          >
            <boxGeometry args={[0.22, 0.22, 1.58]} />
            <meshStandardMaterial
              color={isWhite ? '#f8fafc' : '#171717'}
              roughness={0.65}
            />
          </mesh>
        );
      })}

      {/* East Kerb alternating segments */}
      {Array.from({ length: 36 }).map((_, i) => {
        const isWhite = i % 2 === 0;
        return (
          <mesh
            key={`e-kerb-${i}`}
            receiveShadow
            position={[3.6, 0.11, -28 + i * 1.6]}
          >
            <boxGeometry args={[0.22, 0.22, 1.58]} />
            <meshStandardMaterial
              color={isWhite ? '#f8fafc' : '#171717'}
              roughness={0.65}
            />
          </mesh>
        );
      })}

      {/* 7. Parked Realistic Grey Sedan (Image 3 Reference) */}
      <RealisticSedan position={[-1.8, 0, -8]} rotationY={Math.PI} />

      {/* Marked Roadside Parking Bay lines for the Sedan */}
      <mesh receiveShadow position={[-1.8, 0.02, -8]}>
        <boxGeometry args={[2.4, 0.005, 5.4]} />
        <meshBasicMaterial color="#ffffff" wireframe />
      </mesh>

      {/* 8. Wuse 2 Contemporary Architecture Facades (Image 4 Reference) */}
      {/* West Commercial Plaza: 2-storey modern building with glass storefronts and stone finish */}
      <group position={[-13.5, 0, 0]}>
        {/* Main Building Plaster Wall */}
        <mesh castShadow receiveShadow position={[0, 4.0, 0]}>
          <boxGeometry args={[10, 8.0, 56]} />
          <meshStandardMaterial color="#d8cfc4" roughness={0.85} />
        </mesh>
        {/* Stone Accent Paneling */}
        <mesh castShadow position={[4.6, 2.5, 0]}>
          <boxGeometry args={[0.2, 4.8, 54]} />
          <meshStandardMaterial color="#a89f91" roughness={0.9} />
        </mesh>
        {/* Ground Floor Tinted Glass Storefronts */}
        {[-18, -6, 6, 18].map((zPos, i) => (
          <group key={`store-${i}`} position={[4.8, 1.6, zPos]}>
            <mesh castShadow position={[0, 0, 0]}>
              <boxGeometry args={[0.1, 2.8, 8.5]} />
              <meshStandardMaterial color="#0f172a" metalness={0.9} roughness={0.1} />
            </mesh>
            {/* Store Signage */}
            <mesh position={[0.1, 1.8, 0]}>
              <boxGeometry args={[0.08, 0.6, 6.0]} />
              <meshStandardMaterial color="#008751" roughness={0.4} />
            </mesh>
          </group>
        ))}
      </group>

      {/* East Contemporary Compound: Perimeter Wall & Modern Gate (Image 4 Reference) */}
      <group position={[13.5, 0, 0]}>
        {/* Building Facade */}
        <mesh castShadow receiveShadow position={[0, 4.0, 0]}>
          <boxGeometry args={[10, 8.0, 56]} />
          <meshStandardMaterial color="#e0e2e5" roughness={0.85} />
        </mesh>
        {/* Security Perimeter Wall along sidewalk */}
        <mesh castShadow receiveShadow position={[-4.5, 1.4, 0]}>
          <boxGeometry args={[0.3, 2.8, 54]} />
          <meshStandardMaterial color="#d1d5db" roughness={0.8} />
        </mesh>
        {/* Black Iron Security Railing on Wall Top */}
        <mesh castShadow position={[-4.5, 2.9, 0]}>
          <boxGeometry args={[0.1, 0.8, 54]} />
          <meshStandardMaterial color="#111827" metalness={0.8} roughness={0.3} />
        </mesh>
      </group>

      {/* 9. Sidewalk Planter Boxes & Lush Greenery (Image 4 Reference) */}
      {[-18, -6, 8, 20].map((zPos, idx) => (
        <group key={`planter-${idx}`} position={[-6.2, 0.18, zPos]}>
          {/* Concrete Planter Box Border */}
          <mesh castShadow receiveShadow position={[0, 0.2, 0]}>
            <boxGeometry args={[1.6, 0.4, 1.6]} />
            <meshStandardMaterial color="#78716c" roughness={0.8} />
          </mesh>
          {/* Soil */}
          <mesh position={[0, 0.38, 0]}>
            <boxGeometry args={[1.4, 0.05, 1.4]} />
            <meshStandardMaterial color="#3f2e21" roughness={0.9} />
          </mesh>
          {/* Bush / Shrub Foliage */}
          <mesh castShadow position={[0, 0.9, 0]}>
            <sphereGeometry args={[0.65, 12, 12]} />
            <meshStandardMaterial color="#15803d" roughness={0.9} />
          </mesh>
          {/* Tree Trunk */}
          <mesh castShadow position={[0, 0.6, 0]}>
            <cylinderGeometry args={[0.07, 0.09, 0.8, 8]} />
            <meshStandardMaterial color="#44281d" roughness={0.8} />
          </mesh>
        </group>
      ))}

      {/* 10. Mama Chidi Corner Kiosk Stall */}
      <group position={[5.6, 0, 2]}>
        <mesh castShadow receiveShadow position={[0, 0.9, 0]}>
          <boxGeometry args={[3.0, 1.8, 2.4]} />
          <meshStandardMaterial color="#6e4d34" roughness={0.8} />
        </mesh>
        <mesh castShadow position={[0, 2.3, 0]} rotation={[0.08, 0, 0]}>
          <boxGeometry args={[3.4, 0.15, 2.8]} />
          <meshStandardMaterial color="#008751" roughness={0.5} />
        </mesh>
        <mesh position={[0, 2.65, 1.2]}>
          <boxGeometry args={[2.6, 0.45, 0.06]} />
          <meshStandardMaterial color="#ffffff" />
        </mesh>
        <Html position={[0, 2.65, 1.25]} transform center distanceFactor={10}>
          <div
            style={{
              background: '#008751',
              color: '#ffffff',
              padding: '2px 8px',
              fontFamily: 'Outfit, sans-serif',
              fontWeight: 800,
              fontSize: '12px',
              borderRadius: '3px',
              whiteSpace: 'nowrap',
            }}
          >
            MAMA CHIDI PROVISIONS
          </div>
        </Html>
      </group>

      {/* 11. Transit Shelter & Bench */}
      <group position={[-5.6, 0, -4]}>
        <mesh castShadow position={[0, 2.4, 0]}>
          <boxGeometry args={[3.6, 0.12, 1.8]} />
          <meshStandardMaterial color="#2c3a4a" roughness={0.3} metalness={0.6} />
        </mesh>
        <mesh castShadow position={[-1.6, 1.2, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 2.4, 12]} />
          <meshStandardMaterial color="#88929e" metalness={0.8} />
        </mesh>
        <mesh castShadow position={[1.6, 1.2, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 2.4, 12]} />
          <meshStandardMaterial color="#88929e" metalness={0.8} />
        </mesh>
        <mesh castShadow receiveShadow position={[0, 0.45, 0]}>
          <boxGeometry args={[2.8, 0.1, 0.5]} />
          <meshStandardMaterial color="#8b5a2b" roughness={0.7} />
        </mesh>
      </group>

      {/* 12. Modern Solar Streetlights (Image 4 Reference) */}
      {[
        { x: 5.8, z: 16 },
        { x: -5.8, z: 16 },
        { x: 5.8, z: -16 },
        { x: -5.8, z: -16 },
      ].map((lamp, idx) => (
        <group key={`lamp-${idx}`} position={[lamp.x, 0, lamp.z]}>
          {/* Tall Steel Mast */}
          <mesh castShadow position={[0, 3.2, 0]}>
            <cylinderGeometry args={[0.08, 0.12, 6.4, 14]} />
            <meshStandardMaterial color="#374151" metalness={0.7} roughness={0.3} />
          </mesh>
          {/* Dual Luminaire Arms (Over road and sidewalk) */}
          <mesh castShadow position={[lamp.x > 0 ? -0.5 : 0.5, 6.3, 0]}>
            <boxGeometry args={[1.2, 0.1, 0.25]} />
            <meshStandardMaterial color="#1f2937" metalness={0.8} />
          </mesh>
          {/* Angled Solar Panel on Mast Peak */}
          <mesh position={[0, 6.55, 0]} rotation={[0.42, 0, 0]}>
            <boxGeometry args={[0.9, 0.04, 0.75]} />
            <meshStandardMaterial color="#0f172a" metalness={0.95} roughness={0.08} />
          </mesh>
        </group>
      ))}

      {/* 13. Sidewalk Concrete Bollards */}
      {[-6, -2, 2, 6].map((zPos, idx) => (
        <group key={`bollard-w-${idx}`} position={[-3.6, 0, zPos]}>
          <mesh castShadow receiveShadow position={[0, 0.42, 0]}>
            <cylinderGeometry args={[0.18, 0.22, 0.85, 16]} />
            <meshStandardMaterial color="#68707a" roughness={0.7} />
          </mesh>
        </group>
      ))}

      {/* 14. Road Crash Barriers */}
      <group position={[-2.0, 0.45, 14]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[2.2, 0.9, 0.8]} />
          <meshStandardMaterial color="#e5a93c" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.41]}>
          <boxGeometry args={[2.0, 0.3, 0.02]} />
          <meshStandardMaterial color="#1f2327" />
        </mesh>
      </group>
      <group position={[2.0, 0.45, 14]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[2.2, 0.9, 0.8]} />
          <meshStandardMaterial color="#e5a93c" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.41]}>
          <boxGeometry args={[2.0, 0.3, 0.02]} />
          <meshStandardMaterial color="#1f2327" />
        </mesh>
      </group>
    </group>
  );
};

