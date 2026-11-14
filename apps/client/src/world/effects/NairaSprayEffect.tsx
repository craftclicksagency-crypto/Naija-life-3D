import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { activeNairaBurst } from '../../gameplay/nairaSpray';

const NOTE_COUNT = 24;

interface NoteSeed {
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  delay: number;
}

/**
 * 3D Naira spraying fountain: 24 crisp emerald-green banknotes that burst upward
 * from the player's position, flutter and spin in the air, and settle to the ground.
 * Uses shared geometry/material (userData.shared = true) for 0 GPU leaks on district swaps.
 */
export const NairaSprayEffect: React.FC = () => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const lastBurstId = useRef<number>(-1);

  const { geo, mat, seeds, dummy } = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.18, 0.09);
    g.userData.shared = true;
    const m = new THREE.MeshStandardMaterial({
      color: '#1b9e5a',
      emissive: '#0a4a27',
      emissiveIntensity: 0.25,
      roughness: 0.55,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    m.userData.shared = true;
    const list: NoteSeed[] = Array.from({ length: NOTE_COUNT }, (_, i) => {
      const angle = (i / NOTE_COUNT) * Math.PI * 2 + (i % 3) * 0.4;
      const speed = 1.1 + (i % 5) * 0.28;
      return {
        vx: Math.cos(angle) * speed,
        vy: 2.3 + (i % 4) * 0.45,
        vz: Math.sin(angle) * speed,
        spinX: 4.5 + (i % 3) * 2.1,
        spinY: 6.0 + (i % 4) * 1.8,
        spinZ: 3.2 + (i % 5) * 1.4,
        delay: (i % 6) * 0.05,
      };
    });
    return { geo: g, mat: m, seeds: list, dummy: new THREE.Object3D() };
  }, []);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const burst = activeNairaBurst();
    if (!burst) {
      if (mesh.visible) mesh.visible = false;
      return;
    }
    mesh.visible = true;
    if (lastBurstId.current !== burst.id) {
      lastBurstId.current = burst.id;
    }
    const elapsed = (performance.now() - burst.startedAt) / 1000;
    const gravity = 4.8;
    const groundY = burst.origin.y + 0.03;

    for (let i = 0; i < NOTE_COUNT; i++) {
      const s = seeds[i];
      const t = Math.max(0, elapsed - s.delay);
      if (t <= 0) {
        dummy.scale.setScalar(0.001);
        dummy.position.set(burst.origin.x, burst.origin.y + 1.35, burst.origin.z);
      } else {
        const flutter = Math.sin(t * 7 + i) * 0.16;
        const x = burst.origin.x + s.vx * t + flutter;
        const z = burst.origin.z + s.vz * t + Math.cos(t * 6 + i) * 0.14;
        const rawY = burst.origin.y + 1.35 + s.vy * t - 0.5 * gravity * t * t;
        const y = Math.max(groundY, rawY);
        const settled = rawY <= groundY;
        dummy.position.set(x, y, z);
        if (settled) {
          dummy.rotation.set(Math.PI / 2, i * 0.7, 0);
        } else {
          dummy.rotation.set(s.spinX * t, s.spinY * t, s.spinZ * t);
        }
        const fade = elapsed > 1.65 ? Math.max(0, 1 - (elapsed - 1.65) / 0.35) : 1;
        dummy.scale.setScalar(fade);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      name="naira-spray"
      args={[geo, mat, NOTE_COUNT]}
      visible={false}
      frustumCulled={false}
      userData={{ shared: true }}
    />
  );
};

