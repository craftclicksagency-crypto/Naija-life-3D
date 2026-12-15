import React from 'react';
import { CHARACTER_ASSETS, type CharacterAssetId } from '../character/config/characterAssets';

/** Who the streets are populated around: family mode, and the model the player is wearing (App.tsx). */
export const StreetCast = React.createContext<{ family: boolean; player: CharacterAssetId } | null>(null);

/**
 * Same-gender models an NPC borrows when the player is wearing its own. The resident's patterned tunic is not the
 * Business Mogul's plain suit, so `street_resident` is a different look from `business_mogul`.
 */
const STAND_INS = { male: ['street_resident', 'street_guy'], female: ['ankara_elegance', 'amara'] } as const;
export type StandInId = (typeof STAND_INS)[keyof typeof STAND_INS][number];

/**
 * The model an NPC wears beside the player: its own, unless the player chose the same one, so the player never meets
 * a copy of themself (Kayode and the Young Hustler look, the ride-hailing driver and the Driver look, Mama Chidi
 * and the Market Trader look). Appearance only: the NPC keeps its name, route and lines.
 */
export function besidePlayer<T extends CharacterAssetId>(assetId: T, player: CharacterAssetId | null | undefined): T | StandInId {
  if (!player || assetId !== player) return assetId;
  const options: readonly StandInId[] = STAND_INS[CHARACTER_ASSETS[assetId].gender];
  return options.find((id) => id !== player) ?? assetId;
}
