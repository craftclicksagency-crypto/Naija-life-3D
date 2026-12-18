/**
 * Materials of the bridge kit, from the images of kitTextures.ts. The parts share as few shader programs as possible:
 * every plain part uses one (painted and steel parts read a white texture), the signs a second, the lamps a third and
 * their light a fourth. Linking programs is what froze the first frame that drew a kit (docs/abuja/wuse2-stage-c4a2.md).
 * Day and night differ only in numbers (setNight), so the change needs no new program either.
 */
import * as THREE from 'three';
import type { KitPart } from './meshData.ts';
import { TEXTURES, type TextureName } from './kitTextures.ts';

export type KitImages = Record<TextureName, ImageBitmap | HTMLCanvasElement>;
export type KitMaterials = Record<KitPart, THREE.Material>;

/**
 * Light thrown back up by the ground: the scene's lights leave the underside of a deck almost black. Added to every part
 * by how far it faces down (vertical faces get half), in the colour of sunlit ground by day and of the lamps by night.
 */
const DAY = new THREE.Color(0.3, 0.265, 0.2), NIGHT = new THREE.Color(0.085, 0.062, 0.034);

export function bridgeMaterials(images: KitImages): KitMaterials {
  const tex = Object.fromEntries((Object.keys(TEXTURES) as TextureName[]).map((k) => {
    const image = images[k], t = new THREE.Texture(image), m = TEXTURES[k].metres;
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
    if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) t.flipY = false; // the worker flips bitmaps itself
    if (m) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / m, 1 / m); }
    return [k, t];
  })) as Record<TextureName, THREE.Texture>;
  const bounce = { value: DAY.clone() };
  const std = (o: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, map: tex.white, ...o });
    m.onBeforeCompile = (s) => {
      s.uniforms.uBounce = bounce;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDown;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDown = 0.5 - 0.5 * normalize(mat3(modelMatrix) * normal).y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDown;\nuniform vec3 uBounce;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uBounce * vDown;');
    };
    m.customProgramCacheKey = () => 'bridge-kit-bounce';
    m.userData.bounce = bounce;
    return m;
  };
  const basic = (o: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial({ map: tex.white, toneMapped: false, ...o });
  const over = (n: number) => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n });
  const mats: KitMaterials = {
    asphalt: std({ map: tex.asphalt, roughness: 0.78, envMapIntensity: 0.45 }), // as the game's roads
    concrete: std({ map: tex.concrete, roughness: 0.92 }),
    wall: std({ map: tex.wall, roughness: 0.95 }),
    paving: std({ map: tex.paving, roughness: 0.9 }),
    paint: std({ color: '#e9e7e0', roughness: 0.7, ...over(2) }),
    steel: std({ color: '#b3bac0', roughness: 0.5, metalness: 0.35 }),
    sign: std({ map: tex.sign, roughness: 0.5, emissive: new THREE.Color('#ffffff'), emissiveMap: tex.sign, emissiveIntensity: 0 }),
    lamp: basic({}),
    glow: basic({ map: tex.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, ...over(6) }),
    foundation: std({ color: '#c46a3a', roughness: 1 }),
  };
  setNight(mats, false);
  return mats;
}
export function setNight(m: KitMaterials, night: boolean) {
  (m.concrete.userData.bounce as { value: THREE.Color }).value.copy(night ? NIGHT : DAY);
  (m.sign as THREE.MeshStandardMaterial).emissiveIntensity = night ? 0.35 : 0;
  (m.lamp as THREE.MeshBasicMaterial).color.set(night ? '#ffe3b0' : '#d9dcd8');
}
export const texturesOf = (m: KitMaterials) => [...new Set(Object.values(m).map((x) => (x as THREE.MeshStandardMaterial).map).filter((x): x is THREE.Texture => x != null))];
export function disposeMaterials(m: KitMaterials) {
  for (const t of texturesOf(m)) { t.dispose(); (t.image as Partial<ImageBitmap>).close?.(); }
  for (const x of Object.values(m)) x.dispose();
}
