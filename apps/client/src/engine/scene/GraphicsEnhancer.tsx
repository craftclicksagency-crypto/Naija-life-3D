import React, { useEffect } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { GraphicsQuality } from '../../types';

const sharedPmremCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();

function getSharedUrbanEnv(gl: THREE.WebGLRenderer): THREE.Texture {
  const cached = sharedPmremCache.get(gl);
  if (cached) return cached;

  const sky = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader:
      'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vD;
      void main() {
        float y = vD.y;
        vec3 zenith = vec3(0.24, 0.48, 0.84);
        vec3 horizon = vec3(0.92, 0.88, 0.82);
        vec3 ground = vec3(0.32, 0.27, 0.22);
        vec3 col = y > 0.0
          ? mix(horizon, zenith, pow(y, 0.55))
          : mix(horizon * 0.75, ground, pow(-y, 0.45));
        // Warm Abuja sun highlight in the reflection cubemap
        vec3 sunDir = normalize(vec3(0.55, 0.65, 0.45));
        float sunAmt = max(dot(normalize(vD), sunDir), 0.0);
        col += vec3(1.0, 0.88, 0.68) * pow(sunAmt, 48.0) * 1.4;
        col += vec3(1.0, 0.90, 0.75) * pow(sunAmt, 6.0) * 0.16;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const geo = new THREE.SphereGeometry(50, 32, 16);
  const mesh = new THREE.Mesh(geo, mat);
  sky.add(mesh);

  const pmrem = new THREE.PMREMGenerator(gl);
  const rt = pmrem.fromScene(sky, 0.02);
  const tex = rt.texture;
  tex.userData.shared = true;

  // Clean up temporary generator resources; keep the shared PMREM texture cached per renderer
  pmrem.dispose();
  geo.dispose();
  mat.dispose();
  sharedPmremCache.set(gl, tex);
  return tex;
}

export interface GraphicsEnhancerProps {
  quality: GraphicsQuality;
}

/**
 * Applies cinematic ACES Filmic tone mapping, soft PCF shadows, shared procedural
 * HDR-style environment reflections, and atmospheric distance fog scaled by quality.
 */
export const GraphicsEnhancer: React.FC<GraphicsEnhancerProps> = ({ quality }) => {
  const { gl, scene } = useThree();

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = quality === 'high' ? 1.08 : quality === 'medium' ? 1.04 : 1.0;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    scene.environmentIntensity = quality === 'high' ? 0.85 : quality === 'medium' ? 0.72 : 0.5;

    if (!scene.environment) {
      scene.environment = getSharedUrbanEnv(gl);
    }

    let addedFog = false;
    if (!scene.fog && quality !== 'low') {
      scene.fog = new THREE.FogExp2('#d8e6f3', quality === 'high' ? 0.00065 : 0.00045);
      addedFog = true;
    }

    return () => {
      if (addedFog) {
        scene.fog = null;
      }
    };
  }, [gl, scene, quality]);

  return null;
};
