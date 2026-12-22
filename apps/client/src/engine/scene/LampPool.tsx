import React, { createContext, useContext, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { lowEnd } from '../deviceProfile';

/**
 * The small lamps of the game world (a room's ceiling light, the nightclub's glow, the soft light on the player's face) share a fixed
 * set of point lights. three.js builds every lit material's shader for an exact number of lights, so a lamp that comes or goes with a
 * building or a hidden player rebuilds them all: walking from Abuja Estate into Wuse II stopped the game for 11 seconds (19 Dec 2026).
 * Here the number never changes: each frame the lights stand at the lamps nearest the camera, and the rest are dark.
 * On low-end phones there are none, as before. Outside the game world (the creation and wardrobe screens) a lamp is its own light.
 */
const LIGHTS = 4, REACH = 60;
export interface Lamp { at: THREE.Object3D; color: THREE.Color; distance: number; decay: number; intensity: number }
const Pool = createContext<Set<Lamp> | null>(null);

interface LampProps { position: [number, number, number]; color: string; intensity: number; distance: number; decay: number }
/** A lamp; `ref` gives an object whose `intensity` may be changed every frame. */
export const PooledLamp = React.forwardRef<{ intensity: number }, LampProps>(({ position, color, intensity, distance, decay }, ref) => {
  const pool = useContext(Pool), group = useRef<THREE.Group>(null);
  const lamp = useMemo<Lamp>(() => ({ at: null as unknown as THREE.Object3D, color: new THREE.Color(), distance: 0, decay: 2, intensity: 0 }), []);
  lamp.color.set(color); lamp.distance = distance; lamp.decay = decay;
  useEffect(() => { lamp.intensity = intensity; }, [lamp, intensity]);
  const own = useRef<THREE.PointLight>(null);
  useImperativeHandle(ref, () => (pool ? lamp : own.current!), [pool, lamp]);
  useEffect(() => {
    if (!pool || !group.current) return;
    lamp.at = group.current; pool.add(lamp);
    return () => { pool.delete(lamp); };
  }, [pool, lamp]);
  return pool ? <group ref={group} position={position} /> : <pointLight ref={own} position={position} color={color} intensity={intensity} distance={distance} decay={decay} castShadow={false} />;
});
PooledLamp.displayName = 'PooledLamp';

const shown = (o: THREE.Object3D | null) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

export const LampPool: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const lamps = useMemo(() => new Set<Lamp>(), []), lights = useRef<(THREE.PointLight | null)[]>([]);
  const near = useRef<{ lamp: Lamp; p: THREE.Vector3; d: number }[]>([]);
  useFrame(({ camera }) => {
    const list = near.current; let n = 0;
    for (const lamp of lamps) {
      if (lamp.intensity <= 0 || !shown(lamp.at)) continue;
      const e = (list[n] ??= { lamp, p: new THREE.Vector3(), d: 0 });
      lamp.at.updateWorldMatrix(true, false);
      e.lamp = lamp; e.d = e.p.setFromMatrixPosition(lamp.at.matrixWorld).distanceTo(camera.position) - lamp.distance;
      if (e.d < REACH) n++;
    }
    list.length = n; list.sort((a, b) => a.d - b.d);
    lights.current.forEach((l, i) => {
      if (!l) return;
      const e = list[i];
      if (!e) { l.intensity = 0; return; }
      l.position.copy(e.p); l.color.copy(e.lamp.color); l.distance = e.lamp.distance; l.decay = e.lamp.decay; l.intensity = e.lamp.intensity;
    });
  });
  return (
    <Pool.Provider value={lamps}>
      {!lowEnd && <group name="lamp-pool">{Array.from({ length: LIGHTS }, (_, i) => <pointLight key={i} ref={(l) => { lights.current[i] = l; }} intensity={0} castShadow={false} />)}</group>}
      {children}
    </Pool.Provider>
  );
};
