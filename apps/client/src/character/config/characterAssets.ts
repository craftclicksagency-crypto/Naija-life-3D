import { AnimationState, type CareerPillar } from '@naija-life/shared';

export type CharacterAssetId =
  | 'citizen_female'
  | 'citizen_male'
  | 'politician_agbada'
  | 'musician_star'
  | 'business_mogul'
  | 'woman_muslim'
  | 'woman_ankara';

/**
 * Character Asset Configuration and Pipeline Contracts
 * Defines asset loading, alignment, explicit clip bindings and metadata
 * for the rigged GLB characters in NAIJA Life.
 */

/** Clip key for the procedural idle generated when an asset ships no usable idle clip. */
export const PROCEDURAL_IDLE_CLIP = 'procedural:idle';
/** Clip key for a standing pose derived from an embedded clip (see deriveStandingPoseClip). */
export const DERIVED_STANDING_CLIP = 'derived:standing';

export interface StateClipBinding {
  /** Exact embedded clip name (as authored in the GLB), PROCEDURAL_IDLE_CLIP or DERIVED_STANDING_CLIP. */
  clip: string;
  /** Optional case-insensitive substring matchers (e.g. ['walk'] matches 'Walking'). */
  clipMatch?: string[];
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
  /** Set when the clip stands in for a missing animation (shown in docs/tools, never as a genuine clip). */
  substituteNote?: string;
}

/** Per-character controller speeds, chosen to match the character's clips. */
export interface LocomotionConfig {
  /** Walk speed (m/s). Match the walk clip's measured stride so playback runs at 1x. */
  walkSpeed: number;
  /** Sprint speed (m/s) while the sprint modifier is held. */
  sprintSpeed: number;
}

/** Gameplay actions that need dedicated clips. */
export interface SupportedActions {
  wave: boolean;
  sit: boolean;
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
  id: CharacterAssetId;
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
  /** Optional last-resort embedded clip name when no state/chain clip is present in the GLB. */
  fallbackClip?: string;
  /** Cross-fade duration between different clips (seconds). */
  crossFadeSeconds: number;
  locomotion: LocomotionConfig;
  clothingAudit: ClothingAuditNotes;
  metadata: AssetSourceMetadata;
}

export const POLITICIAN_AGBADA_URL = '/models/outfits/politician_agbada.glb';
export const MUSICIAN_STAR_URL = '/models/outfits/musician_star.glb';
export const BUSINESS_MOGUL_URL = '/models/outfits/business_mogul.glb';
export const WOMAN_MUSLIM_URL = '/models/characters/Meshy_AI_Emerald_Grace_20261208_animate.glb';
export const WOMAN_ANKARA_URL = '/models/characters/Meshy_AI_Regal_Ankara_Grace_20261209_animate.glb';

const POLITICIAN_AGBADA_BASE: Omit<CharacterAssetConfig, 'id' | 'gender' | 'displayName'> = {
  glbUrl: POLITICIAN_AGBADA_URL,
  scale: [1, 1, 1],
  rotationOffset: [0, 0, 0],
  groundOffset: 0,
  clipBindings: {
    // Straight upright static standing stance (no hunching, no breathing, no moving in place)
    idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
    walk: { clip: 'Walking', clipMatch: ['walk'], groundSpeed: 2.3, minTimeScale: 0.75, maxTimeScale: 1.35 },
    run: { clip: 'Running', clipMatch: ['run'], groundSpeed: 4.8, minTimeScale: 0.9, maxTimeScale: 1.45 },
    turn: { clip: 'Walking', clipMatch: ['walk'], timeScale: 0.7 },
    wave: { clip: 'Dance', clipMatch: ['dance'] },
    dance: { clip: 'Dance', clipMatch: ['dance'] },
    spray_cash: { clip: 'SprayCash', clipMatch: ['spray', 'cash'] },
    action: { clip: 'SprayCash', clipMatch: ['spray', 'cash'] },
    sit_down: { clip: 'Sit', clipMatch: ['sit'] },
    seated_idle: { clip: 'Sit', clipMatch: ['sit'] },
    stand_up: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
  },
  stateFallbacks: {
    wave: ['dance', 'action', 'idle'],
    dance: ['wave', 'idle'],
    spray_cash: ['action', 'dance', 'idle'],
    action: ['spray_cash', 'dance', 'idle'],
    sit_down: ['seated_idle', 'idle'],
    seated_idle: ['sit_down', 'idle'],
    stand_up: ['idle'],
    run: ['walk', 'idle'],
    turn: ['walk', 'idle'],
  },
  fallbackClip: 'Confused_Scratch',
  crossFadeSeconds: 0.2,
  locomotion: {
    walkSpeed: 2.3,
    sprintSpeed: 6.2,
  },
  clothingAudit: {
    topType: 'White & gold embroidered Nigerian Agbada robe',
    bottomType: 'Matching white & gold sokoto trousers',
    headwearType: 'Supports mixamorig:Head Fila cap & shades attachments',
    footwearType: 'Formal leather shoes',
    deformationNotes:
      'Rigged on Armature (output_unwrapped / mixamorig:*) with mixamorig:Head and mixamorig:RightHand bones; upright standing idle derived from Walking, embedded Walking and Running clips with 0.2s crossfades.',
    clippingRiskNotes: 'In-place locomotion; horizontal hips drift stripped by clipPipeline; left-arm clearance clamped.',
  },
  metadata: {
    status: 'ready',
    expectedSkeleton: 'Armature (mixamorig:Head, mixamorig:RightHand)',
    license: 'Project Asset',
    referenceSource: '/models/outfits/politician_agbada.glb',
    referenceCoverage: 'full_body',
    sourceNotes: 'Primary Politician Agbada model (1.71 MB) and fallback target for character/driver rigs.',
  },
};

export const CHARACTER_ASSETS: Record<CharacterAssetId, CharacterAssetConfig> = {
  /** Reserved for NPC drivers (taxi/ride-hailing, traffic, and auto-drive chauffeur). */
  citizen_male: {
    ...POLITICIAN_AGBADA_BASE,
    id: 'citizen_male',
    gender: 'male',
    displayName: 'NPC Driver · Politician Agbada Rig',
  },
  /** Primary playable Politician / Citizen Agbada model. */
  politician_agbada: {
    ...POLITICIAN_AGBADA_BASE,
    id: 'politician_agbada',
    gender: 'male',
    displayName: 'Politician · White & Gold Agbada',
  },
  /** Dedicated playable Musician / Celebrity Afrobeats Star model. */
  musician_star: {
    id: 'musician_star',
    displayName: 'Musician · Afrobeats Star',
    gender: 'male',
    glbUrl: MUSICIAN_STAR_URL,
    scale: [1, 1, 1],
    rotationOffset: [0, 0, 0],
    groundOffset: 0,
    clipBindings: {
      // Straight upright static standing stance (no walking in place or idle sway)
      idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
      walk: {
        clip: 'Walking',
        clipMatch: ['walk', 'stage_walk', 'excited_walk'],
        groundSpeed: 2.3,
        minTimeScale: 0.75,
        maxTimeScale: 1.35,
      },
      run: { clip: 'Running', clipMatch: ['run'], groundSpeed: 4.8, minTimeScale: 0.9, maxTimeScale: 1.45 },
      turn: { clip: 'Walking', clipMatch: ['walk', 'stage_walk'], timeScale: 0.7 },
      wave: { clip: 'Stage_Walk', clipMatch: ['dance', 'stage_walk'] },
      dance: { clip: 'Stage_Walk', clipMatch: ['dance', 'stage_walk'] },
      spray_cash: { clip: 'Stage_Walk', clipMatch: ['spray', 'cash', 'stage_walk'] },
      action: { clip: 'Stage_Walk', clipMatch: ['spray', 'cash', 'stage_walk'] },
      sit_down: { clip: 'Sit', clipMatch: ['sit'] },
      seated_idle: { clip: 'Sit', clipMatch: ['sit'] },
      stand_up: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
    },
    stateFallbacks: {
      wave: ['dance', 'idle'],
      dance: ['wave', 'idle'],
      spray_cash: ['dance', 'idle'],
      action: ['dance', 'idle'],
      sit_down: ['seated_idle', 'idle'],
      seated_idle: ['sit_down', 'idle'],
      stand_up: ['idle'],
      run: ['walk', 'idle'],
      turn: ['walk', 'idle'],
    },
    fallbackClip: 'Stage_Walk',
    crossFadeSeconds: 0.2,
    locomotion: {
      walkSpeed: 1.55,
      sprintSpeed: 2.6,
    },
    clothingAudit: {
      topType: 'Afrobeats star performance streetwear & stage fit',
      bottomType: 'Tailored stage trousers',
      headwearType: 'Supports mixamorig:Head shades & chain attachments',
      footwearType: 'Stage sneakers / boots',
      deformationNotes:
        'Rigged on Armature (output_unwrapped / mixamorig:*) with Stage_Walk, Excited_Walk_F, Walking, and Running clips.',
      clippingRiskNotes: 'In-place locomotion; horizontal hips drift stripped by clipPipeline.',
    },
    metadata: {
      status: 'ready',
      expectedSkeleton: 'Armature (mixamorig:Head, mixamorig:RightHand)',
      license: 'Project Asset',
      referenceSource: '/models/outfits/musician_star.glb',
      referenceCoverage: 'full_body',
      sourceNotes: 'Dedicated Musician / Celebrity pillar character model (1.33 MB).',
    },
  },
  /** Dedicated playable Business Mogul executive suit model. */
  business_mogul: {
    id: 'business_mogul',
    displayName: 'Business Mogul · Executive Suit',
    gender: 'male',
    glbUrl: BUSINESS_MOGUL_URL,
    scale: [1, 1, 1],
    rotationOffset: [0, 0, 0],
    groundOffset: 0,
    clipBindings: {
      // Straight upright static standing stance derived from Walking
      idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
      walk: { clip: 'Walking', clipMatch: ['walk'], groundSpeed: 2.3, minTimeScale: 0.75, maxTimeScale: 1.35 },
      run: { clip: 'Running', clipMatch: ['run'], groundSpeed: 4.8, minTimeScale: 0.9, maxTimeScale: 1.45 },
      turn: { clip: 'Walking', clipMatch: ['walk'], timeScale: 0.7 },
      wave: { clip: 'Dance', clipMatch: ['dance'] },
      dance: { clip: 'Dance', clipMatch: ['dance'] },
      spray_cash: { clip: 'SprayCash', clipMatch: ['spray', 'cash'] },
      action: { clip: 'SprayCash', clipMatch: ['spray', 'cash'] },
      sit_down: { clip: 'Sit', clipMatch: ['sit'] },
      seated_idle: { clip: 'Sit', clipMatch: ['sit'] },
      stand_up: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
    },
    stateFallbacks: {
      wave: ['dance', 'idle'],
      dance: ['wave', 'idle'],
      spray_cash: ['dance', 'idle'],
      action: ['dance', 'idle'],
      sit_down: ['seated_idle', 'idle'],
      seated_idle: ['sit_down', 'idle'],
      stand_up: ['idle'],
      run: ['walk', 'idle'],
      turn: ['walk', 'idle'],
    },
    fallbackClip: 'Walking',
    crossFadeSeconds: 0.2,
    locomotion: {
      walkSpeed: 1.55,
      sprintSpeed: 2.6,
    },
    clothingAudit: {
      topType: 'Tailored executive business suit jacket & dress shirt',
      bottomType: 'Matching tailored suit trousers',
      headwearType: 'Supports mixamorig:Head shades & chain attachments',
      footwearType: 'Formal executive dress shoes',
      deformationNotes:
        'Rigged on Armature (output_unwrapped / mixamorig:*) with embedded Walking and Running clips and upright derived standing idle.',
      clippingRiskNotes: 'In-place locomotion; horizontal hips drift stripped by clipPipeline.',
    },
    metadata: {
      status: 'ready',
      expectedSkeleton: 'Armature (mixamorig:Head, mixamorig:RightHand)',
      license: 'Project Asset',
      referenceSource: '/models/outfits/business_mogul.glb',
      referenceCoverage: 'full_body',
      sourceNotes: 'Dedicated Business Mogul pillar character model (1.21 MB).',
    },
  },
  /** Dedicated playable & NPC female citizen model (Emerald Grace, full-quality 1.70m). */
  woman_muslim: {
    id: 'woman_muslim',
    displayName: 'Female Citizen · Emerald Grace',
    gender: 'female',
    glbUrl: WOMAN_MUSLIM_URL,
    scale: [1, 1, 1],
    rotationOffset: [0, 0, 0],
    groundOffset: 0,
    clipBindings: {
      idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking_Woman' },
      walk: { clip: 'Walking_Woman', clipMatch: ['walking_woman', 'walk'], groundSpeed: 2.2, minTimeScale: 0.75, maxTimeScale: 1.35 },
      run: { clip: 'Running', clipMatch: ['run'], groundSpeed: 4.6, minTimeScale: 0.9, maxTimeScale: 1.45 },
      turn: { clip: 'Walking_Woman', clipMatch: ['walking_woman', 'walk'], timeScale: 0.7 },
      wave: { clip: 'Dance', clipMatch: ['dance'] },
      dance: { clip: 'Dance', clipMatch: ['dance'] },
      spray_cash: { clip: 'SprayCash', clipMatch: ['spray', 'cash'] },
      action: { clip: 'SprayCash', clipMatch: ['spray', 'cash'] },
      sit_down: { clip: 'Sit', clipMatch: ['sit'] },
      seated_idle: { clip: 'Sit', clipMatch: ['sit'] },
      stand_up: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking_Woman' },
    },
    stateFallbacks: {
      wave: ['dance', 'idle'],
      dance: ['wave', 'idle'],
      spray_cash: ['dance', 'idle'],
      action: ['dance', 'idle'],
      sit_down: ['seated_idle', 'idle'],
      seated_idle: ['sit_down', 'idle'],
      stand_up: ['idle'],
      run: ['walk', 'idle'],
      turn: ['walk', 'idle'],
    },
    fallbackClip: 'Walking_Woman',
    crossFadeSeconds: 0.2,
    locomotion: {
      walkSpeed: 2.2,
      sprintSpeed: 6.0,
    },
    clothingAudit: {
      topType: 'Emerald Grace full-length gown (full-quality PBR)',
      bottomType: 'Full-length gown',
      headwearType: 'Supports mixamorig:Head attachments',
      footwearType: 'Flat shoes',
      deformationNotes:
        'Rigged on Mixamo skeleton (mixamorig:*, 34 joints) with embedded Walking_Woman, Walking, and Running clips (72 channels) and upright derived standing idle.',
      clippingRiskNotes: 'In-place locomotion; horizontal hips drift stripped by clipPipeline.',
    },
    metadata: {
      status: 'ready',
      expectedSkeleton: 'Mixamo (mixamorig:Head, mixamorig:RightHand)',
      license: 'Project Asset',
      referenceSource: '/models/characters/Meshy_AI_Emerald_Grace_20261208_animate.glb',
      referenceCoverage: 'full_body',
      sourceNotes: 'Playable and NPC female citizen model (Emerald Grace, untouched full quality 35.88 MB, 1.70m).',
    },
  },
  /** Dedicated playable & NPC female citizen model (Regal Ankara Grace, full-quality 1.70m). */
  woman_ankara: {
    id: 'woman_ankara',
    displayName: 'Female Citizen · Regal Ankara Grace',
    gender: 'female',
    glbUrl: WOMAN_ANKARA_URL,
    scale: [1, 1, 1],
    rotationOffset: [0, 0, 0],
    groundOffset: 0,
    clipBindings: {
      idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking_Woman' },
      walk: { clip: 'Walking_Woman', clipMatch: ['walking_woman', 'walk'], groundSpeed: 2.2, minTimeScale: 0.75, maxTimeScale: 1.35 },
      run: { clip: 'Running', clipMatch: ['run'], groundSpeed: 4.6, minTimeScale: 0.9, maxTimeScale: 1.45 },
      turn: { clip: 'Walking_Woman', clipMatch: ['walking_woman', 'walk'], timeScale: 0.7 },
      wave: { clip: 'Dance', clipMatch: ['dance'] },
      dance: { clip: 'Dance', clipMatch: ['dance'] },
      spray_cash: { clip: 'SprayCash', clipMatch: ['spray', 'cash'] },
      action: { clip: 'SprayCash', clipMatch: ['spray', 'cash'] },
      sit_down: { clip: 'Sit', clipMatch: ['sit'] },
      seated_idle: { clip: 'Sit', clipMatch: ['sit'] },
      stand_up: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking_Woman' },
    },
    stateFallbacks: {
      wave: ['dance', 'idle'],
      dance: ['wave', 'idle'],
      spray_cash: ['dance', 'idle'],
      action: ['dance', 'idle'],
      sit_down: ['seated_idle', 'idle'],
      seated_idle: ['sit_down', 'idle'],
      stand_up: ['idle'],
      run: ['walk', 'idle'],
      turn: ['walk', 'idle'],
    },
    fallbackClip: 'Walking_Woman',
    crossFadeSeconds: 0.2,
    locomotion: {
      walkSpeed: 2.2,
      sprintSpeed: 6.0,
    },
    clothingAudit: {
      topType: 'Regal Ankara wax-print gown & headwear (full-quality PBR)',
      bottomType: 'Full-length Regal Ankara gown',
      headwearType: 'Supports mixamorig:Head attachments',
      footwearType: 'Flat shoes',
      deformationNotes:
        'Rigged on Mixamo skeleton (mixamorig:*, 66 joints) with embedded Walking_Woman, Walking, and Running clips (198 channels) and upright derived standing idle.',
      clippingRiskNotes: 'In-place locomotion; horizontal hips drift stripped by clipPipeline.',
    },
    metadata: {
      status: 'ready',
      expectedSkeleton: 'Mixamo (mixamorig:Head, mixamorig:RightHand)',
      license: 'Project Asset',
      referenceSource: '/models/characters/Meshy_AI_Regal_Ankara_Grace_20261209_animate.glb',
      referenceCoverage: 'full_body',
      sourceNotes: 'Playable and NPC female citizen model (Regal Ankara Grace, untouched full quality 14.82 MB, 1.70m).',
    },
  },
  // Legacy female alias mapped directly to woman_muslim so it always loads cleanly.
  citizen_female: {
    ...POLITICIAN_AGBADA_BASE,
    id: 'citizen_female',
    gender: 'female',
    displayName: 'Female Citizen · Emerald Grace',
    glbUrl: WOMAN_MUSLIM_URL,
    metadata: {
      status: 'ready',
      expectedSkeleton: 'Mixamo (mixamorig:Head, mixamorig:RightHand)',
      license: 'Project Asset',
      referenceSource: '/models/characters/Meshy_AI_Emerald_Grace_20261208_animate.glb',
      referenceCoverage: 'full_body',
      sourceNotes: 'Alias to Meshy_AI_Emerald_Grace_20261208_animate.glb.',
    },
  },
};

/**
 * Finds the best embedded clip name for a binding: exact match first, then
 * case-insensitive exact match, then case-insensitive substring match against `clipMatch`.
 */
export function findMatchingClipName(
  binding: StateClipBinding,
  available: ReadonlySet<string>
): string | null {
  if (available.has(binding.clip)) return binding.clip;
  const targetLower = binding.clip.toLowerCase();
  for (const name of available) {
    if (name.toLowerCase() === targetLower) return name;
  }
  if (binding.clipMatch?.length) {
    for (const token of binding.clipMatch) {
      const needle = token.toLowerCase();
      for (const name of available) {
        if (name.toLowerCase().includes(needle)) return name;
      }
    }
  }
  return null;
}

/**
 * Resolves the clip binding for a gameplay state, following the asset's
 * explicit fallback chain (with optional case-insensitive/substring matching
 * for assets that declare `clipMatch`).
 */
export function resolveClipBinding(
  state: AnimationState,
  config: CharacterAssetConfig,
  available: ReadonlySet<string>
): StateClipBinding | null {
  const chain: AnimationState[] = [state, ...(config.stateFallbacks[state] ?? []), 'idle'];
  for (const candidate of chain) {
    const binding = config.clipBindings[candidate];
    if (!binding) continue;
    const matched = findMatchingClipName(binding, available);
    if (matched) return matched === binding.clip ? binding : { ...binding, clip: matched };
  }
  if (config.fallbackClip) {
    const matched = findMatchingClipName({ clip: config.fallbackClip, clipMatch: [config.fallbackClip] }, available);
    if (matched) return { clip: matched };
  }
  return null;
}

/**
 * Picks the playable character asset. `citizen_male` is restricted strictly to NPC drivers;
 * Musician / Celebrity pillar or Musician wardrobe outfit resolves to `musician_star`;
 * Business Mogul pillar or Business Mogul wardrobe outfit resolves to `business_mogul`;
 * Politician / default resolves to `politician_agbada`.
 */
export function resolveCharacterAsset(
  assetId?: CharacterAssetId,
  gender?: 'male' | 'female',
  opts?: { outfitId?: string | null; pillar?: CareerPillar; allowNpcDriverMesh?: boolean }
): CharacterAssetConfig {
  if (assetId === 'citizen_male' && opts?.allowNpcDriverMesh) {
    return CHARACTER_ASSETS.citizen_male;
  }
  const outfitId = opts?.outfitId ?? null;
  const pillar = opts?.pillar as string | undefined;
  const explicitlyAgbada = outfitId === 'agbada_white_gold' || outfitId === 'm_agbada_set';
  const explicitlyMusicianOutfit = outfitId === 'musician_star';
  const explicitlyMogulOutfit = outfitId === 'business_mogul';
  const explicitlyWomanMuslim = outfitId === 'woman_muslim';
  const explicitlyWomanAnkara = outfitId === 'woman_ankara' || outfitId === 'f_starter_ankara';

  if (explicitlyWomanAnkara) return CHARACTER_ASSETS.woman_ankara;
  if (explicitlyWomanMuslim) return CHARACTER_ASSETS.woman_muslim;
  if (explicitlyMogulOutfit) return CHARACTER_ASSETS.business_mogul;
  if (explicitlyMusicianOutfit) return CHARACTER_ASSETS.musician_star;
  if (explicitlyAgbada) return CHARACTER_ASSETS.politician_agbada;

  if (assetId === 'woman_ankara') {
    return CHARACTER_ASSETS.woman_ankara;
  }
  if (assetId === 'woman_muslim' || assetId === 'citizen_female' || gender === 'female') {
    return CHARACTER_ASSETS.woman_muslim;
  }

  if (pillar !== undefined) {
    if (pillar === 'mogul' || pillar === 'business' || pillar === 'business_mogul') {
      return CHARACTER_ASSETS.business_mogul;
    }
    if (pillar === 'celebrity' || pillar === 'musician') {
      return CHARACTER_ASSETS.musician_star;
    }
  } else {
    if (assetId === 'business_mogul') return CHARACTER_ASSETS.business_mogul;
    if (assetId === 'musician_star') return CHARACTER_ASSETS.musician_star;
  }

  return CHARACTER_ASSETS.politician_agbada;
}

/**
 * Actions are offered only when the character has real clips for them, so a missing
 * clip never falls back to an unrelated pose (e.g. standing on a bench).
 */
export function getSupportedActions(config: CharacterAssetConfig): SupportedActions {
  const has = (state: AnimationState) => !!config.clipBindings[state];
  return {
    wave: has('wave'),
    sit: has('sit_down') && has('seated_idle') && has('stand_up'),
  };
}
