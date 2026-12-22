import { AnimationState, type CareerPillar } from '@naija-life/shared';

export const CHILD_HEIGHTS = { boy9: 1.34, boy10: 1.4, boy13: 1.59, girl7: 1.23, girl9: 1.35, girl12: 1.53 } as const;
export type ChildId = keyof typeof CHILD_HEIGHTS;
export function isChild(id?: string): id is ChildId {
  return !!id && Object.hasOwn(CHILD_HEIGHTS, id);
}
export function isNewResident(id?: string): id is ChildId | 'street_guy' | 'red_rider' {
  return isChild(id) || id === 'street_guy' || id === 'red_rider';
}

export type CharacterAssetId =
  | ChildId
  | 'rider'
  | 'red_rider'
  | 'street_guy'
  | 'citizen_female'
  | 'citizen_male'
  | 'politician_agbada'
  | 'musician_star'
  | 'business_mogul'
  | 'woman_muslim'
  | 'woman_ankara'
  | 'street_resident'
  | 'amara'
  | 'zara'
  | 'iron_sentinel'
  | 'sulex'
  | 'kareem'
  | 'police_officer'
  | 'young_hustler'
  | 'taxi_driver'
  | 'mama_chidi'
  | 'woman_hustler'
  | 'mask_man'
  | 'shadow_figure'
  | 'gost'
  | 'street_runner'
  | 'ankara_elegance';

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

// Stable save IDs for complete rigged looks. Explicit clothing takes priority over career.
export const STARTER_MODELS: Record<string, CharacterAssetId> = {
  m_starter_boy9: 'boy9',
  m_starter_boy10: 'boy10',
  m_starter_boy13: 'boy13',
  f_starter_girl7: 'girl7',
  f_starter_girl9: 'girl9',
  f_starter_girl12: 'girl12',
  m_starter_street_guy: 'street_guy',
  m_starter_rider: 'red_rider',
  m_starter_casual: 'musician_star',
  m_starter_kaftan: 'business_mogul',
  m_starter_ankara: 'politician_agbada',
  f_starter_long: 'woman_muslim',
  f_starter_ankara: 'woman_ankara',
  f_starter_amara: 'amara',
  f_starter_zara: 'zara',
  m_starter_sentinel: 'iron_sentinel',
  m_starter_sulex: 'sulex',
  m_starter_kareem: 'kareem',
  m_starter_police: 'police_officer',
  m_starter_hustler: 'young_hustler',
  m_starter_driver: 'taxi_driver',
  f_starter_hustler: 'woman_hustler',
  f_starter_mama_chidi: 'mama_chidi',
  m_starter_mask: 'mask_man',
  m_starter_shadow: 'shadow_figure',
  m_starter_gost: 'gost',
  m_starter_runner: 'street_runner',
  f_starter_casual: 'ankara_elegance',
};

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
  /**
   * Lighter copy of the same model for NPC use (street residents, counter staff, NPC drivers and passengers):
   * same rig and clips, 1024 px textures, and usually half the triangles (tools/asset-pipeline/make-npc-character.mjs).
   * Mama Chidi's copy keeps the full mesh and the woman hustler's keeps 70%: fewer triangles marked their faces.
   * The player, character creation and the wardrobe always load `glbUrl`.
   */
  npcGlbUrl?: string;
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
/** The politician character (replaced 15 Dec 2026); the old agbada file above is kept for NPC drivers. */
export const POLITICIAN_URL = '/models/characters/politician_cream_agbada.glb';
export const MUSICIAN_STAR_URL = '/models/outfits/musician_star.glb';
export const BUSINESS_MOGUL_URL = '/models/outfits/business_mogul.glb';
export const WOMAN_MUSLIM_URL = '/models/characters/emerald_grace.glb';
export const WOMAN_ANKARA_URL = '/models/characters/regal_ankara_grace.glb';
const RED_RIDER_WALK = 'Armature.001|mixamo.com|Layer0';

const POLITICIAN_AGBADA_BASE: Omit<CharacterAssetConfig, 'id' | 'gender' | 'displayName'> = {
  glbUrl: POLITICIAN_AGBADA_URL,
  scale: [1, 1, 1],
  rotationOffset: [0, 0, 0],
  groundOffset: 0,
  clipBindings: {
    // Straight upright static standing stance (no hunching, no breathing, no moving in place).
    // The embedded Idle_6 was compared on 14 Dec 2026 and not used: wide lopsided stance, left hand lost inside the agbada sleeve.
    idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
    walk: { clip: 'Walking', clipMatch: ['walk'], groundSpeed: 2.3, minTimeScale: 0.75, maxTimeScale: 1.35 },
    run: { clip: 'Running', clipMatch: ['run'], groundSpeed: 4.8, minTimeScale: 0.9, maxTimeScale: 1.45 },
    turn: { clip: 'Walking', clipMatch: ['walk'], timeScale: 0.7 },
    wave: { clip: 'Dance', clipMatch: ['dance'] },
    dance: { clip: 'Dance', clipMatch: ['dance'] },
    give_cash: { clip: 'GiveCash', clipMatch: ['give_cash', 'hand_over', 'handover'] },
    action: { clip: 'GiveCash', clipMatch: ['give_cash', 'hand_over', 'handover'] },
    sit_down: { clip: 'Sit', clipMatch: ['sit'] },
    seated_idle: { clip: 'Sit', clipMatch: ['sit'] },
    stand_up: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
  },
  stateFallbacks: {
    wave: ['dance', 'action', 'idle'],
    dance: ['wave', 'idle'],
    give_cash: ['idle'],
    action: ['give_cash', 'dance', 'idle'],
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

const baseAssets: Record<Exclude<CharacterAssetId, "street_resident">, CharacterAssetConfig> = {
  /** Reserved for NPC drivers (taxi/ride-hailing, traffic, and auto-drive chauffeur). */
  citizen_male: {
    ...POLITICIAN_AGBADA_BASE,
    id: 'citizen_male',
    gender: 'male',
    displayName: 'NPC Driver · Politician Agbada Rig',
  },
  /** Primary playable Politician / Citizen Agbada model. */
  // The politician (owner's replacement model, 15 Dec 2026). The id stays 'politician_agbada' so saves, the
  // motorcade VIP, the convoy candidate and the default male character all use it. The old agbada model
  // (POLITICIAN_AGBADA_BASE) now serves only the NPC drivers (citizen_male).
  politician_agbada: meshyWalker('politician_agbada', 'Politician', 'politician.glb', 91,
    'Politician, owner upload 15 Dec 2026 (49-joint Mixamo rig, no Spine1). 53.4 MB -> 10.5 MB.', POLITICIAN_URL),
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
      give_cash: { clip: 'GiveCash', clipMatch: ['give_cash', 'hand_over', 'handover'] },
      action: { clip: 'Stage_Walk', clipMatch: ['stage_walk'] },
      sit_down: { clip: 'Sit', clipMatch: ['sit'] },
      seated_idle: { clip: 'Sit', clipMatch: ['sit'] },
      stand_up: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
    },
    stateFallbacks: {
      wave: ['dance', 'idle'],
      dance: ['wave', 'idle'],
      give_cash: ['idle'],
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
      give_cash: { clip: 'GiveCash', clipMatch: ['give_cash', 'hand_over', 'handover'] },
      action: { clip: 'GiveCash', clipMatch: ['give_cash', 'hand_over', 'handover'] },
      sit_down: { clip: 'Sit', clipMatch: ['sit'] },
      seated_idle: { clip: 'Sit', clipMatch: ['sit'] },
      stand_up: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
    },
    stateFallbacks: {
      wave: ['dance', 'idle'],
      dance: ['wave', 'idle'],
      give_cash: ['idle'],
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
      give_cash: { clip: 'GiveCash', clipMatch: ['give_cash', 'hand_over', 'handover'] },
      action: { clip: 'GiveCash', clipMatch: ['give_cash', 'hand_over', 'handover'] },
      sit_down: { clip: 'Sit', clipMatch: ['sit'] },
      seated_idle: { clip: 'Sit', clipMatch: ['sit'] },
      stand_up: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking_Woman' },
    },
    stateFallbacks: {
      wave: ['dance', 'idle'],
      dance: ['wave', 'idle'],
      give_cash: ['idle'],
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
      sourceNotes: 'Playable and NPC female citizen model (Emerald Grace, 1.70m). Rebuilt 15 Dec 2026 at the owner\'s request with optimize-character.mjs --full (textures at original size, 4096 px): 37.6 MB to 16.8 MB, verify-character passes.',
    },
  },
  /** Dedicated playable & NPC female citizen model (Regal Ankara Grace, full-quality 1.70m). */
  boy9: residentModel('boy9', 'Tobi', CHILD_HEIGHTS.boy9, '9_Years_Old_Boy_.glb'),
  boy10: residentModel('boy10', 'Emeka', CHILD_HEIGHTS.boy10, '10_Years_Old_boy_.glb'),
  boy13: residentModel('boy13', 'Daniel', CHILD_HEIGHTS.boy13, 'Boy_13_years.glb'),
  girl7: residentModel('girl7', 'Ada', CHILD_HEIGHTS.girl7, '7 Years Old Girl.glb'),
  girl9: residentModel('girl9', 'Zainah', CHILD_HEIGHTS.girl9, '9 Years Old girl.glb'),
  girl12: residentModel('girl12', 'Ife', CHILD_HEIGHTS.girl12, '12 Years Old Girl.glb'),
  street_guy: residentModel('street_guy', 'Skater', 1.8, 'Street guy.glb'),
  rider: residentModel('rider', 'White Helmet Rider', 1.82, 'Bike Rider.glb'),
  red_rider: {
    id: 'red_rider',
    displayName: 'Red Rider',
    gender: 'male',
    glbUrl: '/models/characters/naija_citizen_9ja.glb',
    scale: [1, 1, 1],
    rotationOffset: [0, 0, 0],
    groundOffset: 0.011,
    clipBindings: {
      idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: RED_RIDER_WALK },
      walk: { clip: RED_RIDER_WALK, groundSpeed: 1.55, minTimeScale: 0.6, maxTimeScale: 2 },
      run: { clip: RED_RIDER_WALK, groundSpeed: 1.55, minTimeScale: 1.6, maxTimeScale: 2.4 },
      turn: { clip: RED_RIDER_WALK, timeScale: 0.7 },
    },
    stateFallbacks: { wave: ['idle'] },
    fallbackClip: RED_RIDER_WALK,
    crossFadeSeconds: 0.25,
    locomotion: { walkSpeed: 1.55, sprintSpeed: 3.7 },
    clothingAudit: {
      topType: 'Original red and white riding jacket',
      bottomType: 'Integrated riding trousers',
      headwearType: 'Integrated black helmet',
      footwearType: 'Armoured riding boots',
      deformationNotes: 'Uses the original Mixamo walk and a standing pose derived from it.',
      clippingRiskNotes: 'The runtime motorcycle pose fits the handlebars and foot pegs.',
    },
    metadata: {
      status: 'ready', expectedSkeleton: 'Mixamo (65 joints)', license: 'User supplied',
      referenceSource: '9ja Life character test.glb', referenceCoverage: 'full_body',
      sourceNotes: 'Original red riding suit with mobile-optimised PBR textures.',
    },
  },
  amara: dressModel('amara', 'Amara', 'Meshy_AI_Character_2_20261211_animate.glb'),
  zara: dressModel('zara', 'Zara', 'Meshy_AI_Zara_20261211_animate.glb'),
  // Owner uploads (Meshy, Walking and Running only), optimised with npm run optimize:character and
  // checked with verify-character (all checks passed).
  iron_sentinel: meshyWalker('iron_sentinel', 'Iron Sentinel', 'Meshy_AI_Iron_Sentinel_20261212_animate.glb', 106,
    'Owner upload (Meshy), 14 Dec 2026. 50.5 MB -> 10.9 MB.'),
  sulex: meshyWalker('sulex', 'Sulex', 'Sulex Character (2).glb', 108,
    'Replacement owner upload. 92.34 MB to 9.38 MB.', '/models/characters/sulex.glb?v=2'),
  kareem: meshyWalker('kareem', 'Kareem', 'AK Character.glb', 99,
    'Owner upload. 35.00 MB to 7.14 MB. The 360 spin jump clip is preserved in the GLB.'),
  young_hustler: meshyWalker('young_hustler', 'Young Hustler', 'young Hustler.glb', 98,
    'Street hustler, owner upload 15 Dec 2026. 43.8 MB -> 9.3 MB.'),
  // Owner uploads 15 Dec 2026: the driver (ride-hailing and traffic cars), Mama Chidi (the older hustler who
  // runs the provisions shop) and the young woman hustler (the female Hustler look).
  taxi_driver: meshyWalker('taxi_driver', 'Driver', 'Driver.glb', 93,
    'Driver, owner upload 15 Dec 2026. 54.7 MB -> 12.0 MB. Also ships Sit_and_Drink (unused: seated drivers are posed by the seat rig).'),
  mama_chidi: meshyWalker('mama_chidi', 'Mama Chidi', 'Mama Chidi.glb', 87,
    'Mama Chidi, owner upload 15 Dec 2026. 58.5 MB -> 13.6 MB.', undefined, { gender: 'female', walkSpeed: 1.7 }),
  woman_hustler: meshyWalker('woman_hustler', 'Young Hustler (woman)', 'women hustler.glb', 98,
    'Young woman hustler, owner upload 15 Dec 2026. 47.5 MB -> 10.7 MB.', undefined, { gender: 'female' }),
  // Owner uploads, 15 Dec 2026 (second batch).
  mask_man: meshyWalker('mask_man', 'Mask Man', 'Mask Man.glb', 119,
    'Mask Man, owner upload 15 Dec 2026. 36.5 MB -> 8.2 MB.'),
  shadow_figure: meshyWalker('shadow_figure', 'Shadow', 'Shadow.glb', 119,
    'Shadow, owner upload 15 Dec 2026 (34-joint Mixamo rig). 48.2 MB -> 10.9 MB.'),
  // Owner upload, 18 Dec 2026 (Meshy AI Pro), replacing the owner's first Gost the same day: a hooded, faceless
  // figure in a tattered cloak with a tactical belt, pouches, knee pads and combat boots. Leads the kidnap ambush
  // with Mask Man (world/ThreatScene.tsx).
  // Game file gost_figure.glb, not gost.glb: on Windows that name is the same file as the raw Gost.glb upload.
  gost: meshyWalker('gost', 'Gost', 'Gost.glb', 119,
    'Gost, owner upload 18 Dec 2026 (46-joint Mixamo rig; replaces the first Gost upload). 103.3 MB -> 11.0 MB.',
    '/models/characters/gost_figure.glb'),
  street_runner: meshyWalker('street_runner', 'Street Runner', 'Streen Runner.glb', 97,
    'Street Runner, owner upload 15 Dec 2026. 32.1 MB -> 6.4 MB.'),
  police_officer: meshyWalker('police_officer', 'Police officer', 'police.glb', 90,
    'Police character, owner upload 15 Dec 2026 (Blender export). 47.5 MB -> 9.3 MB.'),

  ankara_elegance: {
    id: 'ankara_elegance',
    displayName: 'Ankara Elegance',
    gender: 'female',
    glbUrl: '/models/characters/ankara-elegance-npc.glb',
    scale: [1, 1, 1],
    rotationOffset: [0, 0, 0],
    groundOffset: 0,
    clipBindings: {
      idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking_Woman' },
      walk: { clip: 'Walking_Woman', groundSpeed: 2.2, minTimeScale: 0.75, maxTimeScale: 1.35 },
      turn: { clip: 'Walking_Woman', timeScale: 0.7 },
      run: { clip: 'Running', groundSpeed: 4.6 },
    },
    stateFallbacks: { wave: ['idle'], run: ['walk', 'idle'] },
    fallbackClip: 'Walking_Woman',
    crossFadeSeconds: 0.2,
    locomotion: { walkSpeed: 2.2, sprintSpeed: 6 },
    clothingAudit: {
      topType: 'Ankara Elegance', bottomType: 'Integrated outfit',
      headwearType: 'Integrated model', footwearType: 'Integrated model',
      deformationNotes: '63-joint Mixamo rig. Standing pose derived from Walking_Woman.',
      clippingRiskNotes: 'No seated clip.',
    },
    metadata: {
      status: 'ready', expectedSkeleton: 'Mixamo', license: 'User supplied',
      referenceSource: '/models/characters/Meshy_AI_Ankara_Elegance_20261211_animate.glb',
      referenceCoverage: 'full_body',
      sourceNotes: 'Ankara two-piece for citizens and street pedestrians.',
    },
  },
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
      give_cash: { clip: 'GiveCash', clipMatch: ['give_cash', 'hand_over', 'handover'] },
      action: { clip: 'GiveCash', clipMatch: ['give_cash', 'hand_over', 'handover'] },
      sit_down: { clip: 'Sit', clipMatch: ['sit'] },
      seated_idle: { clip: 'Sit', clipMatch: ['sit'] },
      stand_up: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking_Woman' },
    },
    stateFallbacks: {
      wave: ['dance', 'idle'],
      dance: ['wave', 'idle'],
      give_cash: ['idle'],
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
      sourceNotes: 'Playable and NPC female citizen model (Regal Ankara Grace, 1.70m). Rebuilt 15 Dec 2026 at the owner\'s request with optimize-character.mjs --full (textures at original size, 2048 px): 15.8 MB to 7.9 MB, verify-character passes.',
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
      sourceNotes: 'Alias to emerald_grace.glb (optimised from Meshy_AI_Emerald_Grace_20261208_animate.glb).',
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
/** A Meshy character that ships only Walking and Running (standing pose derived from Walking). */
function meshyWalker(id: 'iron_sentinel' | 'sulex' | 'kareem' | 'police_officer' | 'politician_agbada' | 'young_hustler' | 'taxi_driver' | 'mama_chidi' | 'woman_hustler' | 'mask_man' | 'shadow_figure' | 'gost' | 'street_runner', displayName: string, source: string, kTris: number, note: string, glbUrl = '/models/characters/' + id + '.glb',
  opts: { gender?: 'male' | 'female'; walkSpeed?: number } = {}): CharacterAssetConfig {
  const walkSpeed = opts.walkSpeed ?? 2.3;
  return {
    id,
    displayName,
    gender: opts.gender ?? 'male',
    glbUrl,
    scale: [1, 1, 1],
    rotationOffset: [0, 0, 0],
    groundOffset: 0,
    clipBindings: {
      idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
      walk: { clip: 'Walking', groundSpeed: 2.3, minTimeScale: 0.7, maxTimeScale: 1.35 },
      turn: { clip: 'Walking', timeScale: 0.7 },
      run: { clip: 'Running', groundSpeed: 4.8, minTimeScale: 0.9, maxTimeScale: 1.45 },
      stand_up: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking' },
    },
    stateFallbacks: { wave: ['idle'], run: ['walk', 'idle'] },
    fallbackClip: 'Walking',
    crossFadeSeconds: 0.2,
    locomotion: { walkSpeed, sprintSpeed: 6 },
    clothingAudit: {
      topType: displayName, bottomType: 'Integrated outfit',
      headwearType: 'Integrated model', footwearType: 'Integrated model',
      deformationNotes: 'Mixamo rig. Standing pose derived from Walking.',
      clippingRiskNotes: 'No seated or driving clip. ' + kTris + 'k triangles: above the 10k-25k phone budget (roadmap §11 R2).',
    },
    metadata: {
      status: 'ready', expectedSkeleton: 'Mixamo', license: 'User supplied',
      referenceSource: '/models/characters/' + source,
      referenceCoverage: 'full_body',
      sourceNotes: note + ' WebP textures (up to 2048 px for colour and normal, 1024 px for roughness).',
    },
  };
}

function dressModel(id: 'amara' | 'zara', displayName: string, source: string): CharacterAssetConfig {
  return {
    id,
    displayName,
    gender: 'female',
    glbUrl: '/models/characters/' + id + '.glb',
    scale: [1, 1, 1],
    rotationOffset: [0, 0, 0],
    groundOffset: 0,
    clipBindings: {
      idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: 'Walking_Woman' },
      walk: { clip: 'Walking_Woman', groundSpeed: 2.2, minTimeScale: 0.75, maxTimeScale: 1.35 },
      turn: { clip: 'Walking_Woman', timeScale: 0.7 },
      run: { clip: 'Running', groundSpeed: 4.6 },
    },
    stateFallbacks: { wave: ['idle'], run: ['walk', 'idle'] },
    fallbackClip: 'Walking_Woman',
    crossFadeSeconds: 0.2,
    locomotion: { walkSpeed: 2.2, sprintSpeed: 6 },
    clothingAudit: {
      topType: displayName, bottomType: 'Integrated outfit',
      headwearType: 'Integrated model', footwearType: 'Integrated model',
      deformationNotes: '52-joint Mixamo rig. Standing pose derived from Walking_Woman.',
      clippingRiskNotes: 'No driving clip.',
    },
    metadata: {
      status: 'ready', expectedSkeleton: 'Mixamo', license: 'User supplied',
      referenceSource: '/models/characters/' + source,
      referenceCoverage: 'full_body',
      sourceNotes: 'Original dress and accessories with WebP textures.',
    },
  };
}

function residentModel(id: ChildId | 'rider' | 'street_guy', displayName: string, height: number, source: string): CharacterAssetConfig {
  const girl = id.startsWith('girl');
  const walk = girl ? 'Walking_Woman' : 'Walking';
  const scale = height / 1.9;
  const walkSpeed = (isChild(id) ? 2.15 : 1.85) * scale;
  const sprintSpeed = 5.5 * scale;
  return {
    id, displayName, gender: girl ? 'female' : 'male',
    glbUrl: '/models/characters/' + id + '.glb',
    scale: [scale, scale, scale], rotationOffset: [0, 0, 0], groundOffset: 0,
    clipBindings: {
      idle: { clip: DERIVED_STANDING_CLIP, derivedFrom: walk },
      walk: { clip: walk, groundSpeed: walkSpeed, minTimeScale: 0.75, maxTimeScale: 1.35 },
      turn: { clip: walk, timeScale: 0.7 },
      run: { clip: 'Running', groundSpeed: sprintSpeed },
    },
    stateFallbacks: { wave: ['idle'], run: ['walk', 'idle'] },
    fallbackClip: walk, crossFadeSeconds: 0.2, locomotion: { walkSpeed, sprintSpeed },
    clothingAudit: {
      topType: displayName, bottomType: 'Integrated outfit', headwearType: 'Integrated model',
      footwearType: 'Integrated model', deformationNotes: 'Standing pose derived from walk.',
      clippingRiskNotes: 'No seated animation.',
    },
    metadata: {
      status: 'ready', expectedSkeleton: isChild(id) ? 'Mixamo' : 'Custom humanoid',
      license: 'User supplied', referenceSource: '/models/characters/' + source,
      referenceCoverage: 'full_body', sourceNotes: 'Optimised mesh with original clothing and WebP textures.',
    },
  };
}

/** Assets with an NPC copy in /models/characters/npc/ (file name = value). Made from each asset's glbUrl. */
const NPC_COPIES: Partial<Record<CharacterAssetId, string>> = {
  amara: 'amara', zara: 'zara', ankara_elegance: 'ankara_elegance', woman_muslim: 'woman_muslim', citizen_female: 'woman_muslim',
  woman_ankara: 'woman_ankara', street_guy: 'street_guy', young_hustler: 'young_hustler', woman_hustler: 'woman_hustler',
  shadow_figure: 'shadow_figure', gost: 'gost', mask_man: 'mask_man', street_runner: 'street_runner', mama_chidi: 'mama_chidi', taxi_driver: 'taxi_driver', politician_agbada: 'politician_agbada',
  boy9: 'boy9', boy10: 'boy10', boy13: 'boy13', girl7: 'girl7', girl9: 'girl9', girl12: 'girl12', rider: 'rider', red_rider: 'red_rider',
};

const withNpcCopies = (assets: Record<CharacterAssetId, CharacterAssetConfig>) => Object.fromEntries(
  Object.entries(assets).map(([id, config]) => {
    const copy = NPC_COPIES[id as CharacterAssetId];
    return [id, copy ? { ...config, npcGlbUrl: '/models/characters/npc/' + copy + '.glb' } : config];
  }),
) as Record<CharacterAssetId, CharacterAssetConfig>;

export const CHARACTER_ASSETS: Record<CharacterAssetId, CharacterAssetConfig> = withNpcCopies({
  ...baseAssets,
  street_resident: {
    ...baseAssets.business_mogul, id: 'street_resident', displayName: 'Resident in patterned tunic',
  },
});

export function resolveCharacterAsset(
  assetId?: CharacterAssetId,
  gender?: 'male' | 'female',
  opts?: { outfitId?: string | null; pillar?: CareerPillar; allowNpcDriverMesh?: boolean }
): CharacterAssetConfig {
  // Older playable saves used the white-helmet NPC's ID.
  if (assetId === 'rider') return CHARACTER_ASSETS.red_rider;
  if (assetId === 'street_resident') return CHARACTER_ASSETS.street_resident;
  if (assetId === 'citizen_male' && opts?.allowNpcDriverMesh) {
    return CHARACTER_ASSETS.citizen_male;
  }
  const outfitId = opts?.outfitId ?? null;
  // A purchased garment is applied to this rig. It never selects a different character.
  if (assetId && assetId !== 'citizen_male' && assetId !== 'citizen_female' && Object.hasOwn(CHARACTER_ASSETS, assetId)) {
    return CHARACTER_ASSETS[assetId];
  }
  if (outfitId && Object.hasOwn(STARTER_MODELS, outfitId)) {
    return CHARACTER_ASSETS[STARTER_MODELS[outfitId]];
  }
  const pillar = opts?.pillar as string | undefined;
  const explicitlyAgbada = outfitId === 'agbada_white_gold' || outfitId === 'm_agbada_set';
  const explicitlyMusicianOutfit = outfitId === 'musician_star';
  const explicitlyMogulOutfit = outfitId === 'business_mogul';
  const explicitlyWomanMuslim = outfitId === 'woman_muslim';
  const explicitlyWomanAnkara = outfitId === 'woman_ankara';

  if (explicitlyWomanAnkara) return CHARACTER_ASSETS.woman_ankara;
  if (explicitlyWomanMuslim) return CHARACTER_ASSETS.woman_muslim;
  if (explicitlyMogulOutfit) return CHARACTER_ASSETS.business_mogul;
  if (explicitlyMusicianOutfit) return CHARACTER_ASSETS.musician_star;
  if (explicitlyAgbada) return CHARACTER_ASSETS.politician_agbada;

  if (isNewResident(assetId)) return CHARACTER_ASSETS[assetId];
  if (assetId === 'amara' || assetId === 'zara' || assetId === 'iron_sentinel' || assetId === 'sulex' || assetId === 'police_officer' || assetId === 'young_hustler' || assetId === 'taxi_driver' || assetId === 'mama_chidi' || assetId === 'woman_hustler' || assetId === 'mask_man' || assetId === 'shadow_figure' || assetId === 'gost' || assetId === 'street_runner') return CHARACTER_ASSETS[assetId];
  if (assetId === 'ankara_elegance') return CHARACTER_ASSETS.ankara_elegance;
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
    // wave, thumbs up and point are poses made in code (animation/bodyPoses.ts) for every character
    wave: true,
    sit: has('sit_down') && has('seated_idle') && has('stand_up'),
  };
}
