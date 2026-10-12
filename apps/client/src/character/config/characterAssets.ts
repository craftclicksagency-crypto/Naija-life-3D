import { AnimationState } from '@naija-life/shared';

/**
 * Character Asset Configuration and Pipeline Contracts
 * Defines asset loading, alignment, explicit clip bindings and metadata
 * for the rigged GLB characters in Naija Life 3D.
 */

/** Clip key for the procedural idle generated when an asset ships no usable idle clip. */
export const PROCEDURAL_IDLE_CLIP = 'procedural:idle';
/** Clip key for a standing pose derived from an embedded clip (see deriveStandingPoseClip). */
export const DERIVED_STANDING_CLIP = 'derived:standing';

export interface StateClipBinding {
  /** Exact embedded clip name (as authored in the GLB), PROCEDURAL_IDLE_CLIP or DERIVED_STANDING_CLIP. */
  clip: string;
  /** For DERIVED_STANDING_CLIP: the embedded clip whose mean upper-body pose is used. */
  derivedFrom?: string;
  /**
   * Ground speed (m/s) the clip's feet cover at timeScale 1. When set, playback
   * speed follows the controller's horizontal speed to keep feet planted.
   */
  groundSpeed?: number;
  /** Fixed playback speed when groundSpeed is not set. Defaults to 1. */
  timeScale?: number;
  /** Clamp for stride-matched playback. */
  minTimeScale?: number;
  maxTimeScale?: number;
}

export interface ClothingAuditNotes {
  topType: string;
  bottomType: string;
  headwearType: string;
  footwearType: string;
  deformationNotes: string;
  clippingRiskNotes: string;
}

export interface AssetSourceMetadata {
  status: 'pending_asset' | 'ready' | 'missing' | 'integrated_scan';
  expectedSkeleton: string;
  license: string;
  referenceSource: string;
  referenceCoverage: 'full_body' | 'upper_body_only';
  missingReferenceNotes?: string;
  sourceNotes: string;
}

export interface CharacterAssetConfig {
  id: 'citizen_female' | 'citizen_male';
  displayName: string;
  gender: 'female' | 'male';
  /** Path to rigged GLB file. If not present on server, GltfCharacter safely renders procedural fallback */
  glbUrl: string | null;
  scale: [number, number, number];
  rotationOffset: [number, number, number];
  /** Vertical offset (m) applied after centring the hips, so soles rest on y = 0. */
  groundOffset: number;
  /** State → clip. States without a binding use `stateFallbacks`. */
  clipBindings: Partial<Record<AnimationState, StateClipBinding>>;
  /** Ordered fallbacks for states the asset has no clip for. Ends at idle. */
  stateFallbacks: Partial<Record<AnimationState, AnimationState[]>>;
  /** Cross-fade duration between different clips (seconds). */
  crossFadeSeconds: number;
  clothingAudit: ClothingAuditNotes;
  metadata: AssetSourceMetadata;
}

/**
 * "9ja Life character test.glb" (Mixamo Ch20, 65-joint mixamorig6 skeleton).
 * Source kept unchanged at assets/source/characters/9ja_life_character_test.glb;
 * the served file is the mobile-optimised copy (see tools/asset-pipeline).
 *
 * Embedded clip audit (verified frame-by-frame, see docs/character-9ja-clip-audit.md):
 *   "Armature.001|mixamo.com|Layer0"      1.07 s, 32 keys — the only unique motion: in-place walk cycle
 *   "Armature.001|mixamo.com|Layer0.001"  5.27 s — same walk cycle looped 5×, plus a fixed
 *                                         armature-object offset (dropped by the clip pipeline)
 *   "Armature.002|…" … "Armature|…"       2 STEP keys holding the bind T-pose — no motion, unusable
 */
const NAIJA_CITIZEN_9JA_URL = '/models/characters/naija_citizen_9ja.glb';
const WALK_CLIP = 'Armature.001|mixamo.com|Layer0';

const NAIJA_CITIZEN_9JA_BASE: Omit<CharacterAssetConfig, 'id' | 'gender'> = {
  displayName: '9ja Life Citizen · Textured Mixamo Character',
  glbUrl: NAIJA_CITIZEN_9JA_URL,
  scale: [1, 1, 1],
  rotationOffset: [0, 0, 0],
  // Measured in ?clipPreview: lowest sole sits between -1.1 cm and +0.4 cm over the walk cycle.
  groundOffset: 0.011,
  clipBindings: {
    // No embedded idle exists. The procedural idle was tested on this rig and leaves one arm
    // horizontal, so idle is a static stance built from bind-pose legs + mean walk upper body.
    idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: WALK_CLIP },
    // Measured planted-foot speed 1.55 m/s at 1x. The controller walks at 4.2 m/s and runs at
    // 8.2 m/s, so playback is capped (beyond ~2x a walk cycle looks frantic) and feet slide at top speed.
    walk: { clip: WALK_CLIP, groundSpeed: 1.55, minTimeScale: 0.6, maxTimeScale: 2.0 },
    run: { clip: WALK_CLIP, groundSpeed: 1.55, minTimeScale: 1.6, maxTimeScale: 2.4 },
    turn: { clip: WALK_CLIP, timeScale: 0.7 },
  },
  stateFallbacks: {
    wave: ['idle'],
    action: ['idle'],
    sit_down: ['idle'],
    seated_idle: ['idle'],
    stand_up: ['idle'],
  },
  crossFadeSeconds: 0.25,
  clothingAudit: {
    topType: 'Red and white armoured suit (PBR diffuse, normal, packed metal/roughness, specular)',
    bottomType: 'Integrated suit legs',
    headwearType: 'Integrated helmet',
    footwearType: 'Integrated armoured boots',
    deformationNotes:
      'Single skinned mesh, 27,488 vertices, 65 joints. Walk uses the embedded clip; idle is a static stance derived from embedded data because every non-walk clip is a T-pose. No procedural bone animation is used.',
    clippingRiskNotes: 'In-place locomotion; horizontal hips drift removed so the LocalPlayer collider owns movement.',
  },
  metadata: {
    status: 'ready',
    expectedSkeleton: 'Mixamo mixamorig6 (65 joints, skin weighted)',
    license: 'User Uploaded GLB',
    referenceSource: '9ja Life character test.glb -> naija_citizen_9ja.glb (mobile optimised)',
    referenceCoverage: 'full_body',
    missingReferenceNotes:
      'No embedded Idle, Run, Wave, Sit or Stand clips: 7 of 9 clips are static T-poses. Run plays the walk cycle faster.',
    sourceNotes:
      'Original 56.2 MB (4× 4096² PNG). Served copy 8.1 MB: textures resized and WebP-encoded; geometry, skin weights and animation tracks verified identical.',
  },
};

export const CHARACTER_ASSETS: Record<'citizen_female' | 'citizen_male', CharacterAssetConfig> = {
  citizen_female: { ...NAIJA_CITIZEN_9JA_BASE, id: 'citizen_female', gender: 'female' },
  citizen_male: { ...NAIJA_CITIZEN_9JA_BASE, id: 'citizen_male', gender: 'male' },
};

/**
 * Resolves the clip binding for a gameplay state, following the asset's
 * explicit fallback chain (never matching clips by substring or order).
 */
export function resolveClipBinding(
  state: AnimationState,
  config: CharacterAssetConfig,
  available: ReadonlySet<string>
): StateClipBinding | null {
  const chain: AnimationState[] = [state, ...(config.stateFallbacks[state] ?? []), 'idle'];
  for (const candidate of chain) {
    const binding = config.clipBindings[candidate];
    if (binding && available.has(binding.clip)) return binding;
  }
  return null;
}
