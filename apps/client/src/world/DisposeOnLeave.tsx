import React, { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';

/**
 * Frees the GPU resources of a location when the player leaves it (travel unmounts the whole
 * world): geometries, materials and textures under this group. Collected in a layout cleanup
 * (before the children are detached) and disposed LATER ms afterwards, so React StrictMode's simulated
 * remount (dev) never disposes a live world. What the place now on show also draws is kept: Abuja Estate and
 * Wuse II are one city, each drawing the other, and freeing that made the GPU take all of it again at the
 * entrance. Objects named in `keep` (read when leaving) are skipped (resources shared with other locations). three.js re-uploads anything used again, so shared caches stay usable.
 */
const LATER = 8000;
interface Found { geos: Set<THREE.BufferGeometry>; mats: Set<THREE.Material>; texs: Set<THREE.Texture> }
function collect(root: THREE.Object3D, keep: string[] = []): Found {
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
  walk(root);
  return { geos, mats, texs };
}
/** Shaders stay built after their materials are freed: they are few and small, and building one again takes up to half a second. */
const built = new WeakSet<object>();
function keepPrograms(gl: THREE.WebGLRenderer) {
  for (const p of gl.info.programs ?? []) if (!built.has(p)) { built.add(p); p.usedTimes++; }
}

export const DisposeOnLeave: React.FC<{ name: string; keep?: string[]; children: React.ReactNode }> = ({ name, keep = [], children }) => {
  const root = useRef<THREE.Group>(null);
  const mounted = useRef(false);
  const kept = useRef(keep); kept.current = keep;
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene);
  useLayoutEffect(() => {
    mounted.current = true;
    const group = root.current;
    return () => {
      mounted.current = false;
      if (!group) return;
      const { geos, mats, texs } = collect(group, kept.current);
      setTimeout(() => {
        if (mounted.current) return;
        const live = collect(scene);
        live.geos.forEach((g) => geos.delete(g)); live.mats.forEach((m) => mats.delete(m)); live.texs.forEach((t) => texs.delete(t));
        keepPrograms(gl);
        geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); texs.forEach((t) => t.dispose());
        if (import.meta.env.DEV) console.info(`${name} disposed`, geos.size, 'geometries', mats.size, 'materials', texs.size, 'textures');
      }, LATER);
    };
  }, [name, gl, scene]);
  return <group name={name} ref={root}>{children}</group>;
};
