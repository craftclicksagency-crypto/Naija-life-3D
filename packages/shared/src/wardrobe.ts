/**
 * Character body types, likeness and wardrobe contracts (shared by client and a future backend).
 * See docs/character-and-clothing.md.
 */

export type BodyTypeId = 'male' | 'female';

/** Availability of a model, garment or service. Never 'ready' unless the asset really exists. */
export type AssetStatus = 'ready' | 'missing';

export type GarmentSlot = 'full' | 'top' | 'bottom' | 'footwear' | 'headwear';

export interface GarmentAssetRef {
  status: AssetStatus;
  /** glTF binary skinned to the body type's skeleton (only when status is 'ready'). */
  url?: string;
  /** Skeleton id the garment must match (e.g. 'mixamorig6_65'). */
  skeleton: string;
}

export interface OutfitOptionalPiece {
  id: string;
  name: string;
  slot: GarmentSlot;
  asset: GarmentAssetRef;
}

export interface OutfitDefinition {
  id: string;
  name: string;
  description: string;
  bodyTypeId: BodyTypeId;
  /** Free starter outfit granted at character creation. */
  starter: boolean;
  /** Price in fictional naira; 0 for starters. */
  price: number;
  forSale: boolean;
  slots: GarmentSlot[];
  /** Flat colours for the swatch shown when no 3D preview is available. */
  swatch: string[];
  asset: GarmentAssetRef;
  optionalPieces?: OutfitOptionalPiece[];
}

/**
 * The outfit the player has chosen. This is NOT necessarily what the 3D character shows:
 * it is only visible once the garment asset exists and the body model supports garments.
 */
export interface SelectedOutfit {
  outfitId: string;
  /** Optional piece id → worn. */
  options: Record<string, boolean>;
}

export interface OutfitReceipt {
  receiptId: string;
  outfitId: string;
  outfitName: string;
  price: number;
  balanceAfter: number;
  timestamp: number;
  transactionId: string;
}

export type LikenessMode = 'preset' | 'photo';

/** Likeness state saved on the profile. Never 'generated' without a real provider result. */
export interface CharacterLikeness {
  mode: LikenessMode;
  status: 'none' | 'photo_only' | 'generated';
  generatedAvatarId?: string;
  features?: { width: number; jaw: number; eyes: number; nose: number; mouth: number; chin: number };
}
