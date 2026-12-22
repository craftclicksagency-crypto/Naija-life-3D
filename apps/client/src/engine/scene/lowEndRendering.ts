import * as THREE from 'three';
import { lowEnd } from '../deviceProfile';
import lowModels from './lowModels.json';

/**
 * Renderer side of the low-end device profile (engine/deviceProfile.ts). Runs once, before the Canvas exists.
 *
 * 1. Lit shader: every world material is a MeshStandardMaterial, whose GGX highlights and environment reflections are the
 *    largest per-pixel cost on a Mali-T880. They are not removed (without them paint, glass, dark cloth and asphalt turn
 *    flat black) but worked out more cheaply: a short sun highlight, and a sky reflection calculated from the sky light the
 *    pixel already has, with no extra texture reads. Everything else is the standard shader.
 * 2. Models: the lighter copies made by tools/asset-pipeline/build-low-models.mjs load in place of the originals. The
 *    originals are untouched; a model with no copy loads as before.
 */
const LOW_ROOT = '/models/low/';
const available = new Set<string>(lowModels as string[]);

/** Pure: the file to load for a model on a low-end phone. */
export function lowModelUrl(url: string, has: (path: string) => boolean = (p) => available.has(p)): string {
  const at = url.indexOf('/models/');
  if (at < 0 || !url.endsWith('.glb')) return url;
  const path = url.slice(at + '/models/'.length).replace('/hq/', '/');
  return has(path) ? url.slice(0, at) + LOW_ROOT + path : url;
}

/** Replaces `find` in a shader chunk; false when this three.js version words it differently (the chunk is then left alone). */
function edit(chunk: keyof typeof THREE.ShaderChunk, find: string, put: string): boolean {
  const src = THREE.ShaderChunk[chunk];
  if (!src.includes(find)) { console.warn(`low-end profile: "${chunk}" has changed, left as it is`); return false; }
  (THREE.ShaderChunk as Record<string, string>)[chunk] = src.replace(find, put);
  return true;
}

export function simplifyLitShader(): boolean {
  return [
    // sun highlight: the GGX lobe with the shadowing and Fresnel terms folded into one division
    edit('lights_physical_pars_fragment',
      'reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );',
      `vec3 nlHalf = normalize( directLight.direction + geometryViewDir );
	float nlNH = saturate( dot( geometryNormal, nlHalf ) ), nlLH = saturate( dot( directLight.direction, nlHalf ) );
	float nlA = max( pow2( material.roughness ), 0.04 ), nlA2 = nlA * nlA, nlD = nlNH * nlNH * ( nlA2 - 1.0 ) + 1.00001;
	reflectedLight.directSpecular += irradiance * material.specularColor * ( RECIPROCAL_PI * min( nlA2 / ( nlD * nlD * max( 0.1, nlLH * nlLH ) * ( nlA * 4.0 + 2.0 ) ), 24.0 ) );`),
    // sky reflection: the sky light already read for this pixel, shaped by where the reflection points (pale horizon, sky
    // above, darker ground below), and the smoother the surface, the clearer the shape
    edit('lights_fragment_maps',
      'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
      `#if defined( RE_IndirectDiffuse ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
			float nlUp = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix ).y;
			float nlSoft = 0.06 + material.roughness;
			float nlSky = mix( 0.4, 1.45 - 0.55 * saturate( nlUp ), smoothstep( - nlSoft, nlSoft, nlUp ) );
			radiance += iblIrradiance * ( RECIPROCAL_PI * mix( nlSky, 1.0, material.roughness * material.roughness ) );
		#endif`),
  ].every(Boolean);
}

let installed = false;
export function installLowEndRendering() {
  if (installed || !lowEnd) return;
  installed = true;
  simplifyLitShader();
  THREE.DefaultLoadingManager.setURLModifier((url) => lowModelUrl(url));
}
