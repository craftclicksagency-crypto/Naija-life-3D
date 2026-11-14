import React, { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * Frees the GPU resources of a location when the player leaves it (travel unmounts the whole
 * world): geometries, materials and textures under this group. Collected in a layout cleanup
 * (before the children are detached) and disposed one tick later, so React StrictMode's simulated
 * remount (dev) never disposes a live world. Objects named in `keep` are skipped (resources shared
 * with other locations). three.js re-uploads anything used again, so shared caches stay usable.
 */
export const DisposeOnLeave: React.FC<{ name: string; keep?: string[]; children: React.ReactNode }> = ({ name, keep = [], children }) => {
  const root = useRef<THREE.Group>(null);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    const group = root.current;
    return () => {
      mounted.current = false;
      if (!group) return;
      const geos = new Set<THREE.BufferGeometry>(), mats = new Set<THREE.Material>(), texs = new Set<THREE.Texture>();
      const walk = (o: THREE.Object3D) => {
        if (keep.includes(o.name)) return;
        const m = o as THREE.Mesh;
        if (m.geometry && !m.geometry.userData?.shared) geos.add(m.geometry);
        for (const mat of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) {
          if (!mat.userData?.shared) mats.add(mat);
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture && !v.userData?.shared) texs.add(v);
          const u = (mat as THREE.ShaderMaterial).uniforms ?? (mat.userData?.uniforms as Record<string, { value?: unknown }> | undefined);
          if (u) for (const x of Object.values(u)) if (x?.value instanceof THREE.Texture && !x.value.userData?.shared) texs.add(x.value);
        }
        if (m.customDepthMaterial && !m.customDepthMaterial.userData?.shared) mats.add(m.customDepthMaterial);
        o.children.forEach(walk);
      };
      walk(group);
      setTimeout(() => {
        if (mounted.current) return;
        geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); texs.forEach((t) => t.dispose());
        if (import.meta.env.DEV) console.info(`${name} disposed`, geos.size, 'geometries', mats.size, 'materials', texs.size, 'textures');
      }, 0);
    };
  }, [name, keep]);
  return <group name={name} ref={root}>{children}</group>;
};
