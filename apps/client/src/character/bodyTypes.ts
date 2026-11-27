import type { AssetStatus, BodyTypeId } from '@naija-life/shared';
import type { CharacterAssetId } from './config/characterAssets';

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
  assetId: CharacterAssetId;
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
    assetId: 'politician_agbada',
    skeleton: 'SmartRigArmature',
    supportsGarmentSwap: false,
    modelNote: 'Rigged Politician Agbada citizen model (SmartRigArmature).',
    builtInClothing: 'White & Gold Agbada',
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
