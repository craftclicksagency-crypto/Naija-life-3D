/**
 * Shared Character Definitions for Naija Life 3D
 */

export type CharacterId = string;
export type AccountId = string;

export interface CharacterAppearance {
  gender: 'male' | 'female';
  skinTone: string;
  clothingColorTop: string;
  clothingColorBottom: string;
  headwear?: string; // e.g. 'olive_hijab', 'fade_cut'
  outerwearColor?: string; // e.g. beige overshirt
  innerwearColor?: string; // e.g. black inner shirt
  footwearColor?: string; // e.g. white trainers
  trouserCut?: 'wide_leg' | 'straight' | 'slim';
  height: number;
  assetId?: string;
}

export interface CharacterProfile {
  id: CharacterId;
  accountId: AccountId;
  displayName: string;
  appearance: CharacterAppearance;
  isNpc: boolean;
  roleTitle?: string;
}

