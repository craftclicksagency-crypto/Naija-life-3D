import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { WUSE_STREET_CONFIG } from '../config/wuseStreetConfig';

/**
 * Modern Grey Sedan (Retained as temporary testing vehicle asset)
 */
const ParkedSedan: React.FC<{ position: [number, number, number]; rotationY?: number }> = ({
  position,
  rotationY = 0,
}) => {
  const carPaintMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#4b525d', // Metallic Grey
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
      {/* 1. Main Lower Chassis */}
      <mesh castShadow receiveShadow position={[0, 0.45, 0]}>
        <boxGeometry args={[1.9, 0.52, 4.6]} />
        <primitive object={carPaintMat} attach="material" />
      </mesh>

      {/* 2. Cabin / Glass Greenhouse */}
      <group position={[0, 0.95, -0.15]}>
        <mesh castShadow position={[0, 0.26, 0]}>
          <boxGeometry args={[1.5, 0.06, 2.1]} />
          <primitive object={carPaintMat} attach="material" />
        </mesh>
        <mesh position={[0, 0.1, 0]}>
          <boxGeometry args={[1.55, 0.38, 2.2]} />
          <primitive object={glassMat} attach="material" />
        </mesh>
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

      {/* 4. Rear Trunk */}
      <mesh castShadow position={[0, 0.64, -1.65]} rotation={[0.08, 0, 0]}>
        <boxGeometry args={[1.82, 0.16, 1.05]} />
        <primitive object={carPaintMat} attach="material" />
      </mesh>

      {/* 5. Front Chrome Grille */}
      <mesh position={[0, 0.42, 2.31]}>
        <boxGeometry args={[1.3, 0.24, 0.04]} />
        <meshStandardMaterial color="#1a202c" roughness={0.4} />
      </mesh>

      {/* 6. Headlights */}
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

      {/* 8. 4x Wheels */}
      {[
        { x: -0.92, z: 1.35 },
        { x: 0.92, z: 1.35 },
        { x: -0.92, z: -1.35 },
        { x: 0.92, z: -1.35 },
      ].map((wheel, idx) => (
        <group key={`wheel-${idx}`} position={[wheel.x, 0.32, wheel.z]}>
          <mesh castShadow rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.34, 0.34, 0.22, 18]} />
            <primitive object={rubberMat} attach="material" />
          </mesh>
          <mesh position={[wheel.x > 0 ? 0.04 : -0.04, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.22, 0.22, 0.18, 14]} />
            <primitive object={chromeMat} attach="material" />
          </mesh>
        </group>
      ))}

      {/* Ground Contact Shadow */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.3, 4.9]} />
        <meshBasicMaterial color="#000000" opacity={0.45} transparent depthWrite={false} />
      </mesh>
    </group>
  );
};

// Modern Solar Streetlight (Iconic Abuja solar street lighting)
const SolarStreetlight: React.FC<{ position: [number, number, number]; rotationY?: number }> = ({
  position,
  rotationY = 0,
}) => {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Steel Base Flange */}
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.18, 0.22, 0.2, 10]} />
        <meshStandardMaterial color="#374151" metalness={0.8} />
      </mesh>

      {/* Tall Steel Mast */}
      <mesh castShadow position={[0, 3.2, 0]}>
        <cylinderGeometry args={[0.07, 0.11, 6.2, 12]} />
        <meshStandardMaterial color="#4b5563" metalness={0.7} roughness={0.3} />
      </mesh>

      {/* Curved Overhead Luminaire Arm */}
      <group position={[0, 6.1, 0]}>
        <mesh castShadow position={[-0.55, 0.2, 0]}>
          <boxGeometry args={[1.2, 0.08, 0.16]} />
          <meshStandardMaterial color="#1f2937" metalness={0.8} />
        </mesh>
        {/* LED Luminaire Head */}
        <mesh position={[-1.1, 0.16, 0]}>
          <boxGeometry args={[0.45, 0.06, 0.2]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.1} />
        </mesh>
      </group>

      {/* Angled High-Efficiency Solar Panel on Mast Peak */}
      <mesh position={[0, 6.45, 0]} rotation={[0.45, 0, 0]}>
        <boxGeometry args={[0.85, 0.04, 0.95]} />
        <meshStandardMaterial color="#0f172a" metalness={0.95} roughness={0.06} />
      </mesh>
    </group>
  );
};

// Contemporary Sidewalk Bench
const SidewalkBench: React.FC<{ position: [number, number, number]; rotationY?: number }> = ({
  position,
  rotationY = 0,
}) => {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Dark Steel Stanchions / Legs */}
      <mesh castShadow position={[-0.8, 0.25, 0]}>
        <boxGeometry args={[0.1, 0.5, 0.5]} />
        <meshStandardMaterial color="#1f2937" metalness={0.8} />
      </mesh>
      <mesh castShadow position={[0.8, 0.25, 0]}>
        <boxGeometry args={[0.1, 0.5, 0.5]} />
        <meshStandardMaterial color="#1f2937" metalness={0.8} />
      </mesh>
      {/* Hardwood Seat Slats */}
      <mesh castShadow position={[0, 0.48, 0]}>
        <boxGeometry args={[1.9, 0.06, 0.52]} />
        <meshStandardMaterial color="#784b25" roughness={0.7} />
      </mesh>
      {/* Backrest */}
      <mesh castShadow position={[0, 0.78, -0.22]}>
        <boxGeometry args={[1.9, 0.35, 0.06]} />
        <meshStandardMaterial color="#784b25" roughness={0.7} />
      </mesh>
    </group>
  );
};

// Sidewalk Waste Bin
const SidewalkBin: React.FC<{ position: [number, number, number] }> = ({ position }) => {
  return (
    <group position={position}>
      <mesh castShadow position={[0, 0.45, 0]}>
        <cylinderGeometry args={[0.22, 0.2, 0.9, 14]} />
        <meshStandardMaterial color="#374151" metalness={0.6} roughness={0.4} />
      </mesh>
    </group>
  );
};

export const StreetProps: React.FC = () => {
  return (
    <group>
      {/* Solar Streetlights */}
      {WUSE_STREET_CONFIG.streetlights.map((l) => (
        <SolarStreetlight key={l.id} position={l.position} rotationY={l.rotationY} />
      ))}

      {/* Sidewalk Benches */}
      {WUSE_STREET_CONFIG.benches.map((b) => (
        <SidewalkBench key={b.id} position={b.position} rotationY={b.rotationY} />
      ))}

      {/* Waste Bins */}
      {WUSE_STREET_CONFIG.bins.map((bin) => (
        <SidewalkBin key={bin.id} position={bin.position} />
      ))}

      {/* Parked Sedan Testing Asset in Retail Parking Bay */}
      <ParkedSedan position={[7.8, 0.08, -10]} rotationY={Math.PI / 2} />

      {/* Street Signboard / District Marker */}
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
              WUSE 2, ABUJA — DISTRICT STREETWALK
            </div>
            <div style={{ fontSize: '17px', fontWeight: 700, margin: '4px 0' }}>
              Adetokunbo Ademola & Aminu Kano Crescent Corridor
            </div>
            <div style={{ fontSize: '11px', color: '#f5a623' }}>
              Wuse 2-inspired architecture, paved sidewalks, drainage channels, and native landscaping
            </div>
          </div>
        </Html>
      </group>
    </group>
  );
};
