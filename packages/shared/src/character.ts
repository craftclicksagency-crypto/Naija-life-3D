/**
 * Shared Character Definitions for Naija Life 3D
 */

export type CharacterId = string;
export type AccountId = string;

export interface CharacterAppearance {
  skinTone: string;
  clothingColorTop: string;
  clothingColorBottom: string;
  headwear?: string;
  height: number;
}

export interface CharacterProfile {
  id: CharacterId;
  accountId: AccountId;
  displayName: string;
  appearance: CharacterAppearance;
  isNpc: boolean;
  roleTitle?: string;
}
