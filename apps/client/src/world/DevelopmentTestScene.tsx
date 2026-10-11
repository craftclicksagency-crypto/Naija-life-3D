import React, { useEffect } from 'react';
import { Html } from '@react-three/drei';
import { physicsWorld } from '../engine/physics/collision';

export const DevelopmentTestScene: React.FC = () => {
  // Register colliders in physicsWorld on mount
  useEffect(() => {
    physicsWorld.clear();

    // 1. Concrete road barriers (Crash blocks)
    physicsWorld.addBox('barrier_left', [-2.0, 0.45, 12], [2.2, 0.9, 0.8], 'Crash Barrier');
    physicsWorld.addBox('barrier_right', [2.0, 0.45, 12], [2.2, 0.9, 0.8], 'Crash Barrier');

    // 2. Roadside Kiosk / Suya & Drinks Stall
    physicsWorld.addBox('kiosk_main', [5.5, 1.4, 2], [3.2, 2.8, 2.6], 'Abuja Corner Kiosk');

    // 3. Shaded Bus Shelter / Transit Bench
    physicsWorld.addBox('transit_shelter', [-5.5, 1.3, -4], [3.6, 2.6, 1.8], 'Transit Shelter');

    // 4. Concrete Bollards along sidewalk
    physicsWorld.addCylinder('bollard_1', -3.6, 6, 0.22, 0, 0.85, 'Safety Bollard');
    physicsWorld.addCylinder('bollard_2', -3.6, 2, 0.22, 0, 0.85, 'Safety Bollard');
    physicsWorld.addCylinder('bollard_3', -3.6, -2, 0.22, 0, 0.85, 'Safety Bollard');
    physicsWorld.addCylinder('bollard_4', -3.6, -6, 0.22, 0, 0.85, 'Safety Bollard');

    physicsWorld.addCylinder('bollard_5', 3.6, 6, 0.22, 0, 0.85, 'Safety Bollard');
    physicsWorld.addCylinder('bollard_6', 3.6, -2, 0.22, 0, 0.85, 'Safety Bollard');
    physicsWorld.addCylinder('bollard_7', 3.6, -6, 0.22, 0, 0.85, 'Safety Bollard');

    // 5. Solar Street Lamps
    physicsWorld.addCylinder('lamp_1', 5.8, 14, 0.25, 0, 5.0, 'Street Lamp');
    physicsWorld.addCylinder('lamp_2', -5.8, 14, 0.25, 0, 5.0, 'Street Lamp');
    physicsWorld.addCylinder('lamp_3', 5.8, -14, 0.25, 0, 5.0, 'Street Lamp');
    physicsWorld.addCylinder('lamp_4', -5.8, -14, 0.25, 0, 5.0, 'Street Lamp');

    // 6. Perimeter boundary blocks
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
      {/* 1. Large Development Test Scene Overhead Billboard */}
      <group position={[0, 4.2, -28]}>
        <mesh receiveShadow castShadow>
          <boxGeometry args={[18, 2.6, 0.4]} />
          <meshStandardMaterial color="#0c131c" roughness={0.7} />
        </mesh>
        <Html position={[0, 0, 0.25]} transform center>
          <div
            style={{
              width: '560px',
              padding: '16px',
              background: 'linear-gradient(135deg, rgba(14,21,30,0.95), rgba(0,135,81,0.25))',
              border: '2px solid #00d67d',
              borderRadius: '8px',
              textAlign: 'center',
              color: '#ffffff',
              fontFamily: 'Outfit, sans-serif',
              boxShadow: '0 8px 30px rgba(0,0,0,0.8)',
            }}
          >
            <div style={{ fontSize: '13px', fontWeight: 800, color: '#00d67d', letterSpacing: '0.12em' }}>
              DEVELOPMENT TEST SCENE
            </div>
            <div style={{ fontSize: '18px', fontWeight: 700, margin: '4px 0' }}>
              Naija Life 3D — Movement & Collision Test Strip
            </div>
            <div style={{ fontSize: '11px', color: '#f5a623' }}>
              ⚠️ Milestone 1 Test Environment — Not an accurate Wuse 2 recreation
            </div>
          </div>
        </Html>
      </group>

      {/* 2. Main Ground Plate (Grass/Dirt verge) */}
      <mesh receiveShadow position={[0, -0.05, 0]}>
        <boxGeometry args={[64, 0.1, 64]} />
        <meshStandardMaterial color="#2d372d" roughness={0.9} />
      </mesh>

      {/* 3. Asphalt Roadway (7m wide, extending -30m to +30m) */}
      <mesh receiveShadow position={[0, 0.005, 0]}>
        <boxGeometry args={[7.2, 0.02, 60]} />
        <meshStandardMaterial color="#22252a" roughness={0.8} />
      </mesh>

      {/* Road Centre Dashed Line */}
      {Array.from({ length: 12 }).map((_, i) => (
        <mesh key={`dash-${i}`} receiveShadow position={[0, 0.02, -26 + i * 4.8]}>
          <boxGeometry args={[0.2, 0.005, 2.4]} />
          <meshStandardMaterial color="#ffffff" roughness={0.4} />
        </mesh>
      ))}

      {/* Zebra Crossing near spawn */}
      {Array.from({ length: 8 }).map((_, i) => (
        <mesh key={`zebra-${i}`} receiveShadow position={[-2.8 + i * 0.8, 0.02, 7]}>
          <boxGeometry args={[0.5, 0.005, 3.2]} />
          <meshStandardMaterial color="#ffffff" roughness={0.4} />
        </mesh>
      ))}

      {/* 4. Sidewalk Pavements (Elevated 0.18m with kerb borders) */}
      {/* West Sidewalk */}
      <mesh receiveShadow position={[-5.6, 0.09, 0]}>
        <boxGeometry args={[4.0, 0.18, 60]} />
        <meshStandardMaterial color="#50565e" roughness={0.7} />
      </mesh>
      {/* West Kerb stone */}
      <mesh receiveShadow position={[-3.6, 0.1, 0]}>
        <boxGeometry args={[0.2, 0.2, 60]} />
        <meshStandardMaterial color="#737982" roughness={0.6} />
      </mesh>

      {/* East Sidewalk */}
      <mesh receiveShadow position={[5.6, 0.09, 0]}>
        <boxGeometry args={[4.0, 0.18, 60]} />
        <meshStandardMaterial color="#50565e" roughness={0.7} />
      </mesh>
      {/* East Kerb stone */}
      <mesh receiveShadow position={[3.6, 0.1, 0]}>
        <boxGeometry args={[0.2, 0.2, 60]} />
        <meshStandardMaterial color="#737982" roughness={0.6} />
      </mesh>

      {/* 5. Obstacles */}

      {/* A. Concrete Crash Barriers (Yellow and Black Hazard Stripes) */}
      <group position={[-2.0, 0.45, 12]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[2.2, 0.9, 0.8]} />
          <meshStandardMaterial color="#e5a93c" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.41]}>
          <boxGeometry args={[2.0, 0.3, 0.02]} />
          <meshStandardMaterial color="#1f2327" />
        </mesh>
      </group>

      <group position={[2.0, 0.45, 12]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[2.2, 0.9, 0.8]} />
          <meshStandardMaterial color="#e5a93c" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.41]}>
          <boxGeometry args={[2.0, 0.3, 0.02]} />
          <meshStandardMaterial color="#1f2327" />
        </mesh>
      </group>

      {/* B. Roadside Corner Kiosk (Abuja Market Stall with Canopy) */}
      <group position={[5.5, 0, 2]}>
        {/* Stall Counter & Base */}
        <mesh castShadow receiveShadow position={[0, 0.9, 0]}>
          <boxGeometry args={[3.0, 1.8, 2.4]} />
          <meshStandardMaterial color="#6e4d34" roughness={0.8} />
        </mesh>
        {/* Green/White Canopy Roof */}
        <mesh castShadow position={[0, 2.3, 0]} rotation={[0.08, 0, 0]}>
          <boxGeometry args={[3.4, 0.15, 2.8]} />
          <meshStandardMaterial color="#008751" roughness={0.5} />
        </mesh>
        {/* Stall Signboard */}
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

      {/* C. Transit Bus Shelter / Bench */}
      <group position={[-5.5, 0, -4]}>
        {/* Shelter Roof */}
        <mesh castShadow position={[0, 2.4, 0]}>
          <boxGeometry args={[3.6, 0.12, 1.8]} />
          <meshStandardMaterial color="#2c3a4a" roughness={0.3} metalness={0.6} />
        </mesh>
        {/* Support Pillars */}
        <mesh castShadow position={[-1.6, 1.2, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 2.4, 12]} />
          <meshStandardMaterial color="#88929e" metalness={0.8} />
        </mesh>
        <mesh castShadow position={[1.6, 1.2, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 2.4, 12]} />
          <meshStandardMaterial color="#88929e" metalness={0.8} />
        </mesh>
        {/* Bench */}
        <mesh castShadow receiveShadow position={[0, 0.45, 0]}>
          <boxGeometry args={[2.8, 0.1, 0.5]} />
          <meshStandardMaterial color="#8b5a2b" roughness={0.7} />
        </mesh>
      </group>

      {/* D. Concrete Sidewalk Bollards */}
      {[-6, -2, 2, 6].map((zPos, idx) => (
        <React.Fragment key={`bollards-${idx}`}>
          <group position={[-3.6, 0, zPos]}>
            <mesh castShadow receiveShadow position={[0, 0.42, 0]}>
              <cylinderGeometry args={[0.18, 0.22, 0.85, 16]} />
              <meshStandardMaterial color="#68707a" roughness={0.7} />
            </mesh>
          </group>
          {zPos !== 2 && (
            <group position={[3.6, 0, zPos]}>
              <mesh castShadow receiveShadow position={[0, 0.42, 0]}>
                <cylinderGeometry args={[0.18, 0.22, 0.85, 16]} />
                <meshStandardMaterial color="#68707a" roughness={0.7} />
              </mesh>
            </group>
          )}
        </React.Fragment>
      ))}

      {/* E. Solar Street Lamps */}
      {[
        { x: 5.8, z: 14 },
        { x: -5.8, z: 14 },
        { x: 5.8, z: -14 },
        { x: -5.8, z: -14 },
      ].map((lamp, idx) => (
        <group key={`lamp-${idx}`} position={[lamp.x, 0, lamp.z]}>
          {/* Mast */}
          <mesh castShadow position={[0, 2.6, 0]}>
            <cylinderGeometry args={[0.08, 0.12, 5.2, 12]} />
            <meshStandardMaterial color="#374151" metalness={0.7} roughness={0.3} />
          </mesh>
          {/* Lamp Arm & LED Fixture */}
          <mesh castShadow position={[lamp.x > 0 ? -0.4 : 0.4, 5.1, 0]}>
            <boxGeometry args={[0.9, 0.12, 0.3]} />
            <meshStandardMaterial color="#1f2937" metalness={0.6} />
          </mesh>
          {/* Solar Panel on Top */}
          <mesh position={[0, 5.3, 0]} rotation={[0.4, 0, 0]}>
            <boxGeometry args={[0.8, 0.05, 0.7]} />
            <meshStandardMaterial color="#112233" metalness={0.9} roughness={0.1} />
          </mesh>
        </group>
      ))}

      {/* 6. Perimeter Boundary Posts & Warning Fences */}
      <group position={[0, 0.8, 30]}>
        <mesh receiveShadow>
          <boxGeometry args={[60, 1.6, 0.2]} />
          <meshStandardMaterial color="#3b434e" roughness={0.8} />
        </mesh>
      </group>
      <group position={[0, 0.8, -30]}>
        <mesh receiveShadow>
          <boxGeometry args={[60, 1.6, 0.2]} />
          <meshStandardMaterial color="#3b434e" roughness={0.8} />
        </mesh>
      </group>
      <group position={[30, 0.8, 0]} rotation={[0, Math.PI / 2, 0]}>
        <mesh receiveShadow>
          <boxGeometry args={[60, 1.6, 0.2]} />
          <meshStandardMaterial color="#3b434e" roughness={0.8} />
        </mesh>
      </group>
      <group position={[-30, 0.8, 0]} rotation={[0, Math.PI / 2, 0]}>
        <mesh receiveShadow>
          <boxGeometry args={[60, 1.6, 0.2]} />
          <meshStandardMaterial color="#3b434e" roughness={0.8} />
        </mesh>
      </group>
    </group>
  );
};
