import type { AssetStatus, BodyTypeId } from '@naija-life/shared';

/**
 * Playable body types. A body type is selectable only when its rigged model exists
 * (status 'ready'); missing ones are shown as unavailable, never substituted.
 * See docs/character-and-clothing.md §1 and §5.
 */
export interface BodyTypeDef {
  id: BodyTypeId;
  label: string;
  status: AssetStatus;
  /** Character asset id used by the renderer (characterAssets.ts). */
  assetId: 'citizen_male' | 'citizen_female';
  /** Skeleton garments must be skinned to. */
  skeleton: string;
  /** False while the model is one baked mesh with no separate body to dress. */
  supportsGarmentSwap: boolean;
  unavailableReason?: string;
  modelNote: string;
  /** What the 3D model visibly wears when no garment can be shown. */
  builtInClothing: string;
}

export const BODY_TYPES: Record<BodyTypeId, BodyTypeDef> = {
  male: {
    id: 'male',
    label: 'Male',
    status: 'ready',
    assetId: 'citizen_male',
    skeleton: 'mixamorig6_65',
    supportsGarmentSwap: false,
    modelNote: 'Current rigged model (single baked mesh: clothing is part of the model).',
    builtInClothing: "the model's built-in red suit",
  },
  female: {
    id: 'female',
    label: 'Female',
    status: 'missing',
    assetId: 'citizen_female',
    skeleton: 'mixamorig6_65',
    supportsGarmentSwap: false,
    unavailableReason: 'Unavailable: a rigged female model has not been supplied yet.',
    modelNote: 'No model yet.',
    builtInClothing: 'n/a (no model)',
  },
};

/** The playable fallback when a requested body type is not ready. */
export const FALLBACK_BODY_TYPE: BodyTypeId = 'male';

export function playableBodyType(id: BodyTypeId | undefined): BodyTypeDef {
  const def = id ? BODY_TYPES[id] : undefined;
  return def && def.status === 'ready' ? def : BODY_TYPES[FALLBACK_BODY_TYPE];
}
