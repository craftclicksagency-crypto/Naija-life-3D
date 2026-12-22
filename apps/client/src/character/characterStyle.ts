import * as THREE from 'three';

export interface CharacterDripOptions {
  skinTone: string;
  topColor: string;
  bottomColor: string;
  roughness: number;
  metalness: number;
  fila: boolean;
  shades: boolean;
  chain: boolean;
}

const ACCESSORY_GROUP_NAME = 'Character_Drip_Accessories';

function findBoneBySuffix(root: THREE.Object3D, suffix: string): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (found) return;
    if (o.name === suffix || o.name.endsWith(`:${suffix}`)) {
      found = o;
    }
  });
  return found;
}

function markShared(obj: THREE.Object3D) {
  obj.traverse((o) => {
    o.userData.shared = true;
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.userData.shared = true;
    if (m.material) {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => {
        mat.userData.shared = true;
      });
    }
  });
}

let sharedAssets: {
  filaGeo: THREE.CylinderGeometry;
  filaTrimGeo: THREE.TorusGeometry;
  filaMat: THREE.MeshStandardMaterial;
  filaTrimMat: THREE.MeshStandardMaterial;
  shadesFrameGeo: THREE.BoxGeometry;
  shadesLensGeo: THREE.BoxGeometry;
  shadesTempleGeo: THREE.BoxGeometry;
  shadesFrameMat: THREE.MeshStandardMaterial;
  shadesLensMat: THREE.MeshStandardMaterial;
  chainGeo: THREE.TorusGeometry;
  chainPendantGeo: THREE.OctahedronGeometry;
  chainMat: THREE.MeshStandardMaterial;
} | null = null;

function getSharedAccessoryAssets() {
  if (sharedAssets) return sharedAssets;
  const filaGeo = new THREE.CylinderGeometry(0.095, 0.105, 0.085, 18);
  const filaTrimGeo = new THREE.TorusGeometry(0.103, 0.008, 8, 24);
  const filaMat = new THREE.MeshStandardMaterial({ color: '#1b4332', roughness: 0.72, metalness: 0.06 });
  const filaTrimMat = new THREE.MeshStandardMaterial({ color: '#d4af37', roughness: 0.35, metalness: 0.65 });

  const shadesFrameGeo = new THREE.BoxGeometry(0.145, 0.036, 0.014);
  const shadesLensGeo = new THREE.BoxGeometry(0.056, 0.026, 0.016);
  const shadesTempleGeo = new THREE.BoxGeometry(0.01, 0.01, 0.095);
  const shadesFrameMat = new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.25, metalness: 0.6 });
  const shadesLensMat = new THREE.MeshStandardMaterial({ color: '#05080f', roughness: 0.08, metalness: 0.85 });

  const chainGeo = new THREE.TorusGeometry(0.095, 0.011, 10, 24);
  const chainPendantGeo = new THREE.OctahedronGeometry(0.02, 0);
  const chainMat = new THREE.MeshStandardMaterial({ color: '#f5c542', roughness: 0.22, metalness: 0.9 });

  [filaGeo, filaTrimGeo, shadesFrameGeo, shadesLensGeo, shadesTempleGeo, chainGeo, chainPendantGeo].forEach((g) => {
    g.userData.shared = true;
  });
  [filaMat, filaTrimMat, shadesFrameMat, shadesLensMat, chainMat].forEach((m) => {
    m.userData.shared = true;
  });

  sharedAssets = {
    filaGeo,
    filaTrimGeo,
    filaMat,
    filaTrimMat,
    shadesFrameGeo,
    shadesLensGeo,
    shadesTempleGeo,
    shadesFrameMat,
    shadesLensMat,
    chainGeo,
    chainPendantGeo,
    chainMat,
  };
  return sharedAssets;
}

/**
 * Attaches or updates procedural 3D bone accessories (Fila cap, Celebrity shades,
 * Cuban gold chain) on a cloned Mixamo character rig.
 */
export function syncCharacterAccessories(
  root: THREE.Object3D,
  opts: Pick<CharacterDripOptions, 'fila' | 'shades' | 'chain'>,
) {
  const assets = getSharedAccessoryAssets();
  const headBone = findBoneBySuffix(root, 'Head');
  const neckBone = findBoneBySuffix(root, 'Neck') ?? findBoneBySuffix(root, 'Spine2');

  if (headBone) {
    let headGroup = headBone.getObjectByName(`${ACCESSORY_GROUP_NAME}_Head`) as THREE.Group | undefined;
    if (!headGroup) {
      headGroup = new THREE.Group();
      headGroup.name = `${ACCESSORY_GROUP_NAME}_Head`;

      // Fila Cap: slightly tilted Nigerian traditional cap on top of Head bone
      const fila = new THREE.Group();
      fila.name = 'Accessory_Fila';
      fila.position.set(0, 0.145, -0.01);
      fila.rotation.set(-0.18, 0, -0.08);
      const capBody = new THREE.Mesh(assets.filaGeo, assets.filaMat);
      const capTrim = new THREE.Mesh(assets.filaTrimGeo, assets.filaTrimMat);
      capTrim.rotation.x = Math.PI / 2;
      capTrim.position.y = -0.036;
      fila.add(capBody, capTrim);

      // Celebrity Dark Shades: positioned over eyes on Head bone (+Z forward in Mixamo local)
      const shades = new THREE.Group();
      shades.name = 'Accessory_Shades';
      shades.position.set(0, 0.048, 0.102);
      const frame = new THREE.Mesh(assets.shadesFrameGeo, assets.shadesFrameMat);
      const lensL = new THREE.Mesh(assets.shadesLensGeo, assets.shadesLensMat);
      lensL.position.set(-0.036, 0, 0.002);
      const lensR = new THREE.Mesh(assets.shadesLensGeo, assets.shadesLensMat);
      lensR.position.set(0.036, 0, 0.002);
      const templeL = new THREE.Mesh(assets.shadesTempleGeo, assets.shadesFrameMat);
      templeL.position.set(-0.068, 0, -0.045);
      const templeR = new THREE.Mesh(assets.shadesTempleGeo, assets.shadesFrameMat);
      templeR.position.set(0.068, 0, -0.045);
      shades.add(frame, lensL, lensR, templeL, templeR);

      headGroup.add(fila, shades);
      markShared(headGroup);
      headBone.add(headGroup);
    }

    const filaObj = headGroup.getObjectByName('Accessory_Fila');
    const shadesObj = headGroup.getObjectByName('Accessory_Shades');
    if (filaObj) filaObj.visible = opts.fila;
    if (shadesObj) shadesObj.visible = opts.shades;
  }

  if (neckBone) {
    let neckGroup = neckBone.getObjectByName(`${ACCESSORY_GROUP_NAME}_Neck`) as THREE.Group | undefined;
    if (!neckGroup) {
      neckGroup = new THREE.Group();
      neckGroup.name = `${ACCESSORY_GROUP_NAME}_Neck`;

      const chain = new THREE.Group();
      chain.name = 'Accessory_Chain';
      chain.position.set(0, -0.02, 0.015);
      chain.rotation.x = Math.PI / 2 + 0.25;
      const ring = new THREE.Mesh(assets.chainGeo, assets.chainMat);
      const pendant = new THREE.Mesh(assets.chainPendantGeo, assets.chainMat);
      pendant.position.set(0, 0.102, 0.006);
      chain.add(ring, pendant);

      neckGroup.add(chain);
      markShared(neckGroup);
      neckBone.add(neckGroup);
    }
    const chainObj = neckGroup.getObjectByName('Accessory_Chain');
    if (chainObj) chainObj.visible = opts.chain;
  }
}

// ---------------------------------------------------------------------------
// Right-hand weapon (procedural, shared geometry/materials; never disposed per character)
// ---------------------------------------------------------------------------
export type HeldWeaponKind = 'none' | 'pistol' | 'rifle';
const WEAPON_GROUP_NAME = 'Character_Weapon_RightHand';

let weaponAssets: {
  pistolSlide: THREE.BoxGeometry;
  pistolGrip: THREE.BoxGeometry;
  rifleBody: THREE.BoxGeometry;
  rifleBarrel: THREE.CylinderGeometry;
  rifleMag: THREE.BoxGeometry;
  rifleStock: THREE.BoxGeometry;
  flash: THREE.ConeGeometry;
  metal: THREE.MeshStandardMaterial;
  polymer: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  flashMat: THREE.MeshBasicMaterial;
} | null = null;

function getWeaponAssets() {
  if (weaponAssets) return weaponAssets;
  weaponAssets = {
    pistolSlide: new THREE.BoxGeometry(0.03, 0.16, 0.04),
    pistolGrip: new THREE.BoxGeometry(0.028, 0.05, 0.085),
    rifleBody: new THREE.BoxGeometry(0.045, 0.42, 0.07),
    rifleBarrel: new THREE.CylinderGeometry(0.009, 0.009, 0.26, 8),
    rifleMag: new THREE.BoxGeometry(0.03, 0.05, 0.12),
    rifleStock: new THREE.BoxGeometry(0.04, 0.2, 0.08),
    flash: new THREE.ConeGeometry(0.035, 0.12, 8, 1, true),
    metal: new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.35, metalness: 0.8 }),
    polymer: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.7, metalness: 0.1 }),
    wood: new THREE.MeshStandardMaterial({ color: '#6b3a1e', roughness: 0.8, metalness: 0.05 }),
    flashMat: new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.9, depthWrite: false }),
  };
  return weaponAssets;
}

function buildWeapon(kind: 'pistol' | 'rifle'): THREE.Group {
  const a = getWeaponAssets();
  const g = new THREE.Group();
  g.name = `Weapon_${kind}`;
  // Mixamo RightHand local frame: +Y runs along the fingers; the barrel follows the fingers.
  let muzzleY: number;
  if (kind === 'pistol') {
    const slide = new THREE.Mesh(a.pistolSlide, a.metal);
    slide.position.set(0, 0.07, 0.035);
    const grip = new THREE.Mesh(a.pistolGrip, a.polymer);
    grip.position.set(0, 0.02, -0.005);
    grip.rotation.x = -0.25;
    g.add(slide, grip);
    muzzleY = 0.16;
  } else {
    const body = new THREE.Mesh(a.rifleBody, a.metal);
    body.position.set(0, 0.12, 0.04);
    const barrel = new THREE.Mesh(a.rifleBarrel, a.metal);
    barrel.position.set(0, 0.45, 0.05);
    const mag = new THREE.Mesh(a.rifleMag, a.polymer);
    mag.position.set(0, 0.2, -0.04);
    mag.rotation.x = 0.3;
    const stock = new THREE.Mesh(a.rifleStock, a.wood);
    stock.position.set(0, -0.18, 0.03);
    g.add(body, barrel, mag, stock);
    muzzleY = 0.6;
  }
  const flash = new THREE.Mesh(a.flash, a.flashMat);
  flash.name = 'Weapon_MuzzleFlash';
  flash.position.set(0, muzzleY + 0.05, kind === 'pistol' ? 0.035 : 0.05);
  flash.rotation.x = Math.PI; // cone opens away from the barrel
  flash.visible = false;
  g.add(flash);
  return g;
}

/** Shows the held weapon (pistol / rifle) on the Mixamo RightHand bone, or hides it ('none'). */
export function syncCharacterWeapon(root: THREE.Object3D, kind: HeldWeaponKind) {
  const hand = findBoneBySuffix(root, 'RightHand');
  if (!hand) return;
  let group = hand.getObjectByName(WEAPON_GROUP_NAME) as THREE.Group | undefined;
  if (!group) {
    if (kind === 'none') return;
    group = new THREE.Group();
    group.name = WEAPON_GROUP_NAME;
    group.add(buildWeapon('pistol'), buildWeapon('rifle'));
    markShared(group);
    hand.add(group);
  }
  for (const c of group.children) c.visible = c.name === `Weapon_${kind}`;
}

/** Brief muzzle flash on the held weapon. */
export function flashWeaponMuzzle(root: THREE.Object3D, ms = 70) {
  const hand = findBoneBySuffix(root, 'RightHand');
  const group = hand?.getObjectByName(WEAPON_GROUP_NAME);
  if (!group) return;
  const flashes: THREE.Object3D[] = [];
  group.traverse((o) => { if (o.name === 'Weapon_MuzzleFlash' && o.parent?.visible) flashes.push(o); });
  flashes.forEach((f) => { f.visible = true; f.rotation.y = Math.random() * Math.PI; });
  setTimeout(() => flashes.forEach((f) => { f.visible = false; }), ms);
}

interface DripUniforms {
  uSkinTone: { value: THREE.Color };
  uTopColor: { value: THREE.Color };
  uBottomColor: { value: THREE.Color };
  uEnabled: { value: number };
}

/**
 * Clones materials on a character rig once and attaches a lightweight shader hook
 * so skin tone and outfit top/bottom colors can be updated live without recompiling.
 */
export function prepareCharacterDripMaterials(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const mats: THREE.MeshStandardMaterial[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.material) return;
    if (m.userData.shared) return;
    const cloned = Array.isArray(m.material)
      ? m.material.map((x) => x.clone())
      : m.material.clone();
    m.material = cloned;
    const list = Array.isArray(cloned) ? cloned : [cloned];
    for (const mat of list) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      const uniforms: DripUniforms = {
        uSkinTone: { value: new THREE.Color('#5c3324') },
        uTopColor: { value: new THREE.Color('#2f6f9f') },
        uBottomColor: { value: new THREE.Color('#3b3f46') },
        uEnabled: { value: 1.0 },
      };
      mat.userData.dripUniforms = uniforms;
      mat.customProgramCacheKey = () => 'naija_character_drip_v1';
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uSkinTone = uniforms.uSkinTone;
        shader.uniforms.uTopColor = uniforms.uTopColor;
        shader.uniforms.uBottomColor = uniforms.uBottomColor;
        shader.uniforms.uEnabled = uniforms.uEnabled;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vDripBindY;\nvarying float vDripBindX;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDripBindY = position.y;\nvDripBindX = abs(position.x);');
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            '#include <common>\nuniform vec3 uSkinTone;\nuniform vec3 uTopColor;\nuniform vec3 uBottomColor;\nuniform float uEnabled;\nvarying float vDripBindY;\nvarying float vDripBindX;',
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            if (uEnabled > 0.5) {
              // Skin regions: head/neck (>1.48m) or exposed hands/forearms (far X)
              float isHead = smoothstep(1.46, 1.54, vDripBindY);
              float isHand = smoothstep(0.26, 0.36, vDripBindX) * smoothstep(0.65, 0.90, vDripBindY);
              float isSkin = clamp(max(isHead, isHand), 0.0, 1.0);
              float isTorso = smoothstep(0.88, 0.98, vDripBindY) * (1.0 - isHead) * (1.0 - isHand);
              float isLegs = (1.0 - smoothstep(0.84, 0.94, vDripBindY)) * smoothstep(0.10, 0.22, vDripBindY);
              vec3 skinTint = mix(vec3(1.0), uSkinTone * 2.1, 0.65);
              vec3 topTint = mix(vec3(1.0), uTopColor * 1.65, 0.72);
              vec3 bottomTint = mix(vec3(1.0), uBottomColor * 1.65, 0.72);
              vec3 zoneTint = mix(vec3(1.0), bottomTint, isLegs);
              zoneTint = mix(zoneTint, topTint, isTorso);
              zoneTint = mix(zoneTint, skinTint, isSkin);
              diffuseColor.rgb *= zoneTint;
            }`,
          );
      };
      mats.push(mat);
    }
  });
  return mats;
}

export function updateCharacterDripMaterials(
  mats: THREE.MeshStandardMaterial[],
  opts: Pick<CharacterDripOptions, 'skinTone' | 'topColor' | 'bottomColor' | 'roughness' | 'metalness'>,
) {
  for (const mat of mats) {
    const u = mat.userData.dripUniforms as DripUniforms | undefined;
    if (u) {
      u.uSkinTone.value.set(opts.skinTone);
      u.uTopColor.value.set(opts.topColor);
      u.uBottomColor.value.set(opts.bottomColor);
    }
    mat.roughness = opts.roughness;
    mat.metalness = opts.metalness;
  }
}

interface AuthoredOutfitUniforms {
  uSkinTone: { value: THREE.Color };
  uSkinOverride: { value: number };
  uClothColor: { value: THREE.Color };
  uClothOverride: { value: number };
}

/**
 * Clones materials for authored-outfit GLBs (`politician_agbada.glb`, `musician_star.glb`,
 * `business_mogul.glb`, `woman_muslim.glb`, etc.) without attaching the legacy drip shader,
 * neutralizes glossy baked roughness/metalness maps so sky/ground reflections do not split
 * garments (keeping `map` and `normalMap` intact with softened `normalScale = (0.35, 0.35)`
 * and `side = THREE.FrontSide`), and supports live skin-tone & cloth-color customization via
 * chromaticity-classified fragment uniforms without shader recompilation.
 */
export function prepareAuthoredOutfitMaterials(
  root: THREE.Object3D,
  opts?: {
    roughness?: number;
    metalness?: number;
    envMapIntensity?: number;
    print?: { accent: string; pattern: number };
    preservePbrMaps?: boolean;
    normalScale?: number;
  },
): THREE.MeshStandardMaterial[] {
  const preservePbrMaps = Boolean(opts?.preservePbrMaps);
  const baseRoughness = opts?.roughness ?? (preservePbrMaps ? 1 : 0.88);
  const baseMetalness = opts?.metalness ?? (preservePbrMaps ? 1 : 0.02);
  const baseEnvMapIntensity = opts?.envMapIntensity ?? (preservePbrMaps ? 0.32 : 0.20);
  const baseNormalScale = opts?.normalScale ?? (preservePbrMaps ? 0.92 : 0.35);
  const mats: THREE.MeshStandardMaterial[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.material) return;
    if (m.userData.shared) return;
    m.castShadow = true;
    m.receiveShadow = true;
    const cloned = Array.isArray(m.material)
      ? m.material.map((x) => x.clone())
      : m.material.clone();
    m.material = cloned;
    const list = Array.isArray(cloned) ? cloned : [cloned];
    for (const mat of list) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      mat.color.set('#ffffff');
      mat.side = preservePbrMaps ? THREE.DoubleSide : THREE.FrontSide;
      // "keep the PBR maps" means metalness and roughness come from the model's map; a copy without that map (the
      // low-end phone models drop it) would otherwise be drawn as solid metal, which looks almost black
      const fromMaps = preservePbrMaps && !!(mat.metalnessMap || mat.roughnessMap);
      mat.metalness = fromMaps || opts?.metalness !== undefined ? baseMetalness : 0.02;
      mat.roughness = fromMaps || opts?.roughness !== undefined ? baseRoughness : 0.88;
      mat.envMapIntensity = baseEnvMapIntensity;
      if (!preservePbrMaps) {
        mat.metalnessMap = null;
        mat.roughnessMap = null;
      }
      if (mat.map) {
        mat.map.anisotropy = Math.max(mat.map.anisotropy ?? 1, 8);
      }
      if (mat.normalMap) {
        mat.normalMap.anisotropy = Math.max(mat.normalMap.anisotropy ?? 1, 8);
        mat.normalScale.set(baseNormalScale, baseNormalScale);
      }
      const uniforms: AuthoredOutfitUniforms = {
        uSkinTone: { value: new THREE.Color('#5c3324') },
        uSkinOverride: { value: 0.0 },
        uClothColor: { value: new THREE.Color('#ffffff') },
        uClothOverride: { value: 0.0 },
      };
      mat.userData.authoredUniforms = uniforms;
      mat.customProgramCacheKey = () =>
        opts?.print ? 'ankara_print_v1' : preservePbrMaps ? 'naija_authored_outfit_pbr_v6_maps' : 'naija_authored_outfit_pbr_v5';
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uSkinTone = uniforms.uSkinTone;
        shader.uniforms.uSkinOverride = uniforms.uSkinOverride;
        shader.uniforms.uClothColor = uniforms.uClothColor;
        shader.uniforms.uClothOverride = uniforms.uClothOverride;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vAgbadaBindY;\nvarying float vAgbadaBindX;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAgbadaBindY = position.y;\nvAgbadaBindX = abs(position.x);');
        if (opts?.print) {
          // The Ankara atlas contains indigo and orange wax print alongside skin and hair.
          // Select the two saturated dyes in linear colour space. Keep the baked shading.
          shader.uniforms.uAccent = { value: new THREE.Color(opts.print.accent) };
          shader.uniforms.uPattern = { value: opts.print.pattern };
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
              uniform vec3 uClothColor;
              uniform vec3 uAccent;
              uniform float uPattern;
              varying float vAgbadaBindY;
              varying float vAgbadaBindX;`)
            .replace('#include <color_fragment>', `#include <color_fragment>
              {
                vec3 c = diffuseColor.rgb;
                float blue = smoothstep(0.012, 0.065, c.b - max(c.r, c.g));
                float orange = smoothstep(0.20, 0.42, c.r - c.g) * (1.0 - smoothstep(0.03, 0.09, c.b));
                vec2 p = vec2(vAgbadaBindX, vAgbadaBindY) * (36.0 + 3.0 * uPattern);
                float motif = sin(p.y);
                if (uPattern > 0.5) motif = sin(p.y + p.x);
                if (uPattern > 1.5) motif = cos(p.x) * cos(p.y);
                if (uPattern > 2.5) motif = sin(p.y + 1.8 * sin(p.x));
                if (uPattern > 3.5) motif = cos(p.x) + cos(p.y);
                vec3 baseDye = mix(uClothColor, uAccent, 0.6 * smoothstep(0.68, 0.84, motif));
                diffuseColor.rgb = mix(c, baseDye * clamp(c.b * 5.0, 0.18, 1.3), blue);
                diffuseColor.rgb = mix(diffuseColor.rgb, uAccent * c.r, orange);
              }`);
          return;
        }
        if (preservePbrMaps) {
          // Physically authored PBR maps (e.g. upgraded woman_muslim.glb):
          // Keep authored 2K normalMap and calibrated metallicRoughnessMap intact while
          // supporting independent live Skin Tone and Cloth Color swatches.
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
              uniform vec3 uSkinTone;
              uniform float uSkinOverride;
              uniform vec3 uClothColor;
              uniform float uClothOverride;
              varying float vAgbadaBindY;
              varying float vAgbadaBindX;
              float authoredSkinPixel;`,
            )
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              {
                // Head/face, hands, and sandal feet zones
                float headZone = smoothstep(1.38, 1.46, vAgbadaBindY);
                float handZone = smoothstep(0.58, 0.66, vAgbadaBindX) * smoothstep(1.20, 1.28, vAgbadaBindY);
                float footZone = 1.0 - smoothstep(0.08, 0.14, vAgbadaBindY);
                float skinZone = clamp(max(max(headZone, handZone), footZone), 0.0, 1.0);

                float luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
                float maxC = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
                float minC = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
                float sat = maxC - minC;

                // Warm melanin skin (R > G > B), strictly excluding emerald hijab, eye whites, pupils/lashes & gold
                float notEmerald = 1.0 - smoothstep(0.005, 0.030, diffuseColor.g - diffuseColor.r);
                float warmRG = smoothstep(0.012, 0.045, diffuseColor.r - diffuseColor.g);
                float warmGB = smoothstep(0.006, 0.028, diffuseColor.g - diffuseColor.b);
                float notEyeWhite = 1.0 - (smoothstep(0.28, 0.44, luma) * (1.0 - smoothstep(0.04, 0.14, sat)));
                float notDarkEye = smoothstep(0.014, 0.038, luma);
                float melaninChroma = notEmerald * warmRG * warmGB * notEyeWhite * notDarkEye;

                authoredSkinPixel = clamp(skinZone * melaninChroma, 0.0, 1.0);

                // Gold embroidery mask (warm yellow-gold, excludes skin and emerald)
                float warmRB = smoothstep(0.06, 0.16, diffuseColor.r - diffuseColor.b);
                float warmGoldGB = smoothstep(0.03, 0.10, diffuseColor.g - diffuseColor.b);
                float goldMask = warmRB * warmGoldGB * smoothstep(0.16, 0.30, luma) * (1.0 - authoredSkinPixel) * notEmerald;

                // Live Cloth/Outfit Color override (tints fabric only; preserves gold embroidery, skin, eyes & feet)
                if (uClothOverride > 0.5) {
                  float clothMask = clamp((1.0 - authoredSkinPixel) * (1.0 - footZone) * (1.0 - goldMask * 0.85), 0.0, 1.0);
                  float shade = clamp(luma * 1.65 + 0.14, 0.16, 1.22);
                  vec3 recoloredCloth = uClothColor * shade;
                  diffuseColor.rgb = mix(diffuseColor.rgb, recoloredCloth, clothMask * 0.90);
                }

                // Live Melanin Skin Tone override (skin pixels only; preserves eyes, lashes & cloth)
                if (uSkinOverride > 0.5 && authoredSkinPixel > 0.01) {
                  float skinShade = clamp(pow(max(luma, 0.005) / 0.10, 0.68), 0.38, 1.48);
                  vec3 targetSkin = uSkinTone * skinShade;
                  diffuseColor.rgb = mix(diffuseColor.rgb, targetSkin, authoredSkinPixel * 0.82);
                }
              }`,
            )
            .replace(
              '#include <emissivemap_fragment>',
              `#include <emissivemap_fragment>
              {
                // Subtle warm shade readability bounce on melanin skin only (keeps daylight contrast intact)
                totalEmissiveRadiance += diffuseColor.rgb * vec3(0.11, 0.085, 0.068) * authoredSkinPixel;
              }`,
            );
          return;
        }
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform vec3 uSkinTone;
            uniform float uSkinOverride;
            uniform vec3 uClothColor;
            uniform float uClothOverride;
            varying float vAgbadaBindY;
            varying float vAgbadaBindX;
            float agbadaMaskSkin;
            float agbadaMaskDarkSkin;
            float agbadaMaskGold;
            float agbadaMaskCloth;
            float agbadaMaskDarkCloth;
            float agbadaMaskShoe;
            float agbadaWeaveGrain;
            float agbadaSuitTwill;`,
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            {
              // Covers neck, jawline, ears, face, wrists, hands, and fingers (works for 1.70m-1.78m rigs)
              float agbadaHead = smoothstep(1.30, 1.40, vAgbadaBindY);
              float agbadaHand = smoothstep(0.22, 0.32, vAgbadaBindX) * smoothstep(0.58, 1.05, vAgbadaBindY);
              float agbadaSkinZone = clamp(max(agbadaHead, agbadaHand), 0.0, 1.0);

              float agbadaLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
              float agbadaMaxC = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
              float agbadaMinC = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
              float agbadaSat = agbadaMaxC - agbadaMinC;

              // Warm melanin skin chromaticity (R > G > B), excluding bright sclera/teeth & pure black pupils/hair
              float warmRG = smoothstep(0.004, 0.035, diffuseColor.r - diffuseColor.g);
              float warmGB = smoothstep(0.003, 0.025, diffuseColor.g - diffuseColor.b);
              float notEyeWhite = 1.0 - (smoothstep(0.32, 0.50, agbadaLuma) * (1.0 - smoothstep(0.04, 0.14, agbadaSat)));
              float notBlackHair = smoothstep(0.008, 0.028, agbadaLuma);
              float melaninChroma = warmRG * warmGB * notEyeWhite * notBlackHair;

              agbadaMaskSkin = agbadaSkinZone;
              float agbadaDarkMask = 1.0 - smoothstep(0.26, 0.48, agbadaLuma);
              agbadaMaskDarkSkin = agbadaSkinZone * max(agbadaDarkMask * 0.65, melaninChroma);
              float skinPixel = clamp(agbadaSkinZone * melaninChroma, 0.0, 1.0);

              // Warm metallic gold embroidery / hardware on robe, cap, or suit accessories (excludes skin)
              float warmRB = smoothstep(0.05, 0.17, diffuseColor.r - diffuseColor.b);
              float warmGoldGB = smoothstep(0.02, 0.10, diffuseColor.g - diffuseColor.b);
              agbadaMaskGold = warmRB * warmGoldGB * smoothstep(0.12, 0.28, agbadaLuma) * (1.0 - skinPixel) * (1.0 - agbadaMaskDarkSkin * 0.7);

              // Polished leather shoes at foot height
              agbadaMaskShoe = (1.0 - smoothstep(0.11, 0.17, vAgbadaBindY)) * (1.0 - smoothstep(0.08, 0.24, agbadaLuma));

              // Light woven cotton/shirt/Agbada fabric
              agbadaMaskCloth = smoothstep(0.28, 0.52, agbadaLuma) * (1.0 - agbadaMaskGold) * (1.0 - skinPixel);

              // Dark tailored wool / suiting / gown fabric (excludes skin, shoes, gold & light cloth)
              agbadaMaskDarkCloth =
                (1.0 - skinPixel) *
                (1.0 - agbadaMaskShoe) *
                (1.0 - agbadaMaskGold) *
                (1.0 - agbadaMaskCloth);

              // Live Cloth/Outfit Color override (preserves baked folds/luminance, never tints skin or shoes)
              if (uClothOverride > 0.5) {
                float clothMask = clamp((1.0 - skinPixel) * (1.0 - agbadaMaskShoe) * (1.0 - agbadaMaskGold * 0.55), 0.0, 1.0);
                // Preserve baked fold shading while re-coloring fabric cleanly
                float shade = clamp(agbadaLuma * 1.45 + 0.16, 0.18, 1.25);
                vec3 recoloredCloth = uClothColor * shade;
                diffuseColor.rgb = mix(diffuseColor.rgb, recoloredCloth, clothMask * 0.88);
              }

              agbadaWeaveGrain = 0.0;
              agbadaSuitTwill = 0.0;
              #ifdef USE_MAP
                float threadX = sin(vMapUv.x * 1650.0);
                float threadY = sin(vMapUv.y * 1650.0);
                float slub = sin(vMapUv.x * 420.0 + sin(vMapUv.y * 190.0) * 1.4);
                agbadaWeaveGrain = (threadX * threadY) * 0.65 + slub * 0.35;

                float twillA = sin((vMapUv.x + vMapUv.y) * 1850.0);
                float twillB = sin((vMapUv.x - vMapUv.y) * 1850.0);
                float herringbone = mix(twillA, twillB, step(0.0, sin(vMapUv.x * 320.0)));
                agbadaSuitTwill = herringbone * 0.7 + slub * 0.3;

                diffuseColor.rgb *=
                  1.0 +
                  agbadaWeaveGrain * (0.032 * agbadaMaskCloth + 0.038 * agbadaMaskGold) +
                  agbadaSuitTwill * (0.055 * agbadaMaskDarkCloth);
              #endif

              // Live Melanin Skin Tone shift (skin pixels only; keeps eyes, teeth & cloth natural)
              if (uSkinOverride > 0.5 && skinPixel > 0.01) {
                float skinShade = clamp(pow(max(agbadaLuma, 0.005) / 0.10, 0.65), 0.35, 1.55);
                vec3 targetSkin = uSkinTone * skinShade;
                diffuseColor.rgb = mix(diffuseColor.rgb, targetSkin, skinPixel * 0.82);
              } else {
                // Gentle readability lift on default dark skin without blowing out seam pixels
                vec3 liftedSkin = pow(max(diffuseColor.rgb, vec3(0.001)), vec3(0.88)) * 1.12;
                diffuseColor.rgb = mix(diffuseColor.rgb, liftedSkin, agbadaMaskDarkSkin * 0.45);
              }
            }`,
          )
          .replace(
            '#include <normal_fragment_maps>',
            `vec3 agbadaSmoothNormal = normal;
            #include <normal_fragment_maps>
            // Suppress tangent-space normal map creases along skin UV island seams (jawline, ear/neck, knuckles)
            normal = normalize(mix(normal, agbadaSmoothNormal, agbadaMaskSkin));`,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            {
              // Matte cotton/brocade light fabric (0.85-0.94)
              roughnessFactor = clamp(roughnessFactor + agbadaWeaveGrain * 0.03 * agbadaMaskCloth, 0.85, 0.94);
              // Tailored wool suiting & modest gown sheen with twill micro-roughness (0.74-0.86)
              float suitRough = clamp(0.80 + agbadaSuitTwill * 0.05, 0.74, 0.86);
              roughnessFactor = mix(roughnessFactor, suitRough, agbadaMaskDarkCloth);
              // Soft matte-satin skin (0.84) so specular never blows out UV edges into white/silver lines
              roughnessFactor = mix(roughnessFactor, 0.84, agbadaMaskSkin);
              // Woven gold thread / hardware
              roughnessFactor = mix(roughnessFactor, 0.42, agbadaMaskGold);
              // Polished leather shoes
              roughnessFactor = mix(roughnessFactor, 0.34, agbadaMaskShoe);
            }`,
          )
          .replace(
            '#include <metalnessmap_fragment>',
            `#include <metalnessmap_fragment>
            {
              metalnessFactor = mix(0.02, 0.40, agbadaMaskGold);
            }`,
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            {
              totalEmissiveRadiance += diffuseColor.rgb * vec3(0.20, 0.16, 0.13) * agbadaMaskDarkSkin;
            }`,
          );
      };
      mat.needsUpdate = true;
      mats.push(mat);
    }
  });
  return mats;
}

/**
 * Updates live skin-tone and cloth-color uniforms on authored-outfit GLB materials
 * without recompiling WebGL shaders. Pass `null` to keep the model's original baked look.
 */
export function updateAuthoredOutfitMaterials(
  mats: THREE.MeshStandardMaterial[],
  opts: { skinTone?: string | null; clothColor?: string | null },
) {
  for (const mat of mats) {
    const u = mat.userData.authoredUniforms as AuthoredOutfitUniforms | undefined;
    if (!u) continue;
    if (opts.skinTone) {
      u.uSkinTone.value.set(opts.skinTone);
      u.uSkinOverride.value = 1.0;
    } else {
      u.uSkinOverride.value = 0.0;
    }
    if (opts.clothColor) {
      u.uClothColor.value.set(opts.clothColor);
      u.uClothOverride.value = 1.0;
    } else {
      u.uClothOverride.value = 0.0;
    }
  }
}

