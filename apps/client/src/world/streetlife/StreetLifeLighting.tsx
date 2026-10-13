import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { seededRandom } from './layout';

/**
 * Late-afternoon light from the reference: a low warm sun ahead-left of the street
 * (tree shadows fall across the road toward the right and toward the camera), pale
 * hazy sky warming toward the horizon, scattered cumulus at upper right.
 */

/**
 * Direction the sunlight comes FROM, solved from the reference's shadows:
 *  - the left sidewalk is sunlit, with the fence shadow covering only its outer ~2.5 m
 *    (house shadows must not reach across it),
 *  - the left street trees' shadows reach diagonally across the road toward the
 *    camera and the right kerb,
 *  - right-side façades facing the road are lit.
 * With tree ≈ 12 m, house ≈ 8 m, fence 2.9 m this gives ≈ 32° elevation, azimuth
 * ≈ 58° from the cross-street axis toward ahead.
 */
export const SUN_DIRECTION = new THREE.Vector3(-0.45, 0.53, -0.72).normalize();

function skyTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  // Equirectangular: canvas top = zenith, h/2 = horizon. Stops are by elevation:
  // warm cream haze at the horizon, pale grey-blue by ~20°, soft blue overhead.
  const yAt = (elevDeg: number) => (h / 2) * (1 - elevDeg / 90);
  const g = ctx.createLinearGradient(0, 0, 0, h / 2);
  const stops: [number, string][] = [[90, '#86a6c4'], [45, '#a3bccf'], [22, '#c3cfd6'], [12, '#dcdcd2'], [6, '#ebdfca'], [2, '#f2e0c3'], [0, '#f3dcbc']];
  for (const [elev, color] of stops) g.addColorStop(yAt(elev) / (h / 2), color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h / 2);
  ctx.fillStyle = '#e9d9c0';
  ctx.fillRect(0, h / 2, w, h / 2);

  // three.js equirect lookup: u = atan2(dir.z, dir.x) / 2π + 0.5 → ahead (-Z) = 0.25, right (+X) = 0.5.
  const dirToU = (x: number, z: number) => ((Math.atan2(z, x) / (2 * Math.PI) + 0.5) % 1 + 1) % 1;
  const sunU = dirToU(SUN_DIRECTION.x, SUN_DIRECTION.z);
  const glow = ctx.createRadialGradient(sunU * w, yAt(10), 0, sunU * w, yAt(10), h * 0.3);
  glow.addColorStop(0, 'rgba(255,236,200,0.75)');
  glow.addColorStop(1, 'rgba(255,236,200,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h / 2);

  // Scattered cumulus: soft lobed blobs, lit warm on the sun side, concentrated
  // in the reference's upper-right (ahead-right) quadrant, a few elsewhere.
  const r = seededRandom(97);
  const cloud = (cx: number, cy: number, scale: number) => {
    const lobes = 7 + Math.floor(r() * 7);
    for (let i = 0; i < lobes; i++) {
      const x = cx + (r() - 0.5) * 160 * scale;
      const y = cy + (r() - 0.5) * 26 * scale;
      const rad = (22 + r() * 34) * scale;
      const lg = ctx.createRadialGradient(x - rad * 0.3, y - rad * 0.3, 0, x, y, rad);
      lg.addColorStop(0, 'rgba(255,246,232,0.85)');
      lg.addColorStop(0.6, 'rgba(240,226,210,0.55)');
      lg.addColorStop(1, 'rgba(225,215,205,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(x, y, rad * 1.6, rad * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  // Ahead (-Z) is u = 0.25; the reference's cumulus sit ahead-right, 8–25° up.
  for (let i = 0; i < 16; i++) cloud(w * (0.27 + r() * 0.12), yAt(9 + r() * 15), 0.55 + r() * 0.7);
  for (let i = 0; i < 6; i++) cloud(w * (0.2 + r() * 0.06), yAt(16 + r() * 10), 0.4 + r() * 0.4);
  for (let i = 0; i < 16; i++) cloud(w * r(), yAt(8 + r() * 30), 0.4 + r() * 0.7);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

interface Props {
  shadows: boolean;
  shadowMapSize: number;
  /** World point the shadow frustum should cover (player, or reference view focus). */
  focus: React.MutableRefObject<THREE.Vector3>;
}

export const StreetLifeLighting: React.FC<Props> = ({ shadows, shadowMapSize, focus }) => {
  const scene = useThree((s) => s.scene);
  const sun = useRef<THREE.DirectionalLight>(null);
  const sky = useMemo(skyTexture, []);

  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const prevBg = scene.background;
    const prevFog = scene.fog;
    const prevEnv = scene.environment;
    const prevEnvIntensity = scene.environmentIntensity;
    scene.background = sky;
    scene.fog = new THREE.Fog('#e3d6c2', 90, 1400);
    // Image-based ambient + reflections from the same sky (glass, paint, metal read correctly).
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromEquirectangular(sky).texture;
    pmrem.dispose();
    scene.environment = env;
    scene.environmentIntensity = 0.45;
    return () => {
      scene.background = prevBg;
      scene.fog = prevFog;
      scene.environment = prevEnv;
      scene.environmentIntensity = prevEnvIntensity;
      env.dispose();
      sky.dispose();
    };
  }, [scene, sky, gl]);

  useEffect(() => {
    const light = sun.current;
    if (!light) return;
    scene.add(light.target);
    return () => {
      scene.remove(light.target);
    };
  }, [scene]);

  // Keep a tight shadow frustum centred on the focus so detail stays sharp on mobile.
  const SHADOW_RANGE = 34;
  useFrame(() => {
    const light = sun.current;
    if (!light) return;
    const f = focus.current;
    light.target.position.set(f.x, 0, f.z);
    light.position.copy(light.target.position).addScaledVector(SUN_DIRECTION, 80);
    light.target.updateMatrixWorld();
  });

  return (
    <>
      <hemisphereLight args={['#cfd9e3', '#a07c58', 0.55]} />
      <directionalLight
        ref={sun}
        color="#ffc286"
        intensity={4.3}
        castShadow={shadows}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-camera-left={-SHADOW_RANGE}
        shadow-camera-right={SHADOW_RANGE}
        shadow-camera-top={SHADOW_RANGE}
        shadow-camera-bottom={-SHADOW_RANGE}
        shadow-camera-near={1}
        shadow-camera-far={200}
      />
    </>
  );
};
