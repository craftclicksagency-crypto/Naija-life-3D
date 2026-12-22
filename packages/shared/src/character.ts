/**
 * Shared Character Definitions for NAIJA Life
 */
import type { CharacterLikeness } from './wardrobe';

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
  /** Face/likeness choice. Kept separate from clothing so outfit changes never alter identity. */
  likeness?: CharacterLikeness;
  /** Starter outfit picked at creation (see wardrobe catalogue). */
  starterOutfitId?: string;
}

export interface CharacterProfile {
  id: CharacterId;
  accountId: AccountId;
  displayName: string;
  appearance: CharacterAppearance;
  isNpc: boolean;
  roleTitle?: string;
  /** Chosen once for a new character (origins.ts); absent for characters made before 22 Dec 2026 and for children. */
  originId?: import('./origins').OriginId;
}

export type CareerPillar = 'celebrity' | 'politician' | 'mogul' | 'cartel' | 'security';

export interface CareerPillarTier {
  minClout: number;
  title: string;
}

export interface CareerPillarSpec {
  id: CareerPillar;
  label: string;
  badge: string;
  tagline: string;
  defaultRoleTitle: string;
  topRoleTitle: string;
  tiers: CareerPillarTier[];
}

export const CAREER_PILLARS: Record<CareerPillar, CareerPillarSpec> = {
  celebrity: {
    id: 'celebrity',
    label: 'Celebrity',
    badge: '🎤',
    tagline: 'Afrobeats starpower, VIP red carpets & viral Owambe flex.',
    defaultRoleTitle: 'Rising Star',
    topRoleTitle: 'Afrobeats Megastar',
    tiers: [
      { minClout: 0, title: 'Rising Star' },
      { minClout: 200, title: 'Chart-Topping Act' },
      { minClout: 400, title: 'Wuse II Headliner' },
      { minClout: 750, title: 'Afrobeats Megastar' },
    ],
  },
  politician: {
    id: 'politician',
    label: 'Politician',
    badge: '🏛️',
    tagline: 'Three Arms Zone influence, diplomatic convoys & state power.',
    defaultRoleTitle: 'Ward Councillor',
    topRoleTitle: 'Federal Minister',
    tiers: [
      { minClout: 0, title: 'Ward Councillor' },
      { minClout: 200, title: 'Special Adviser' },
      { minClout: 400, title: 'Distinguished Senator' },
      { minClout: 750, title: 'Federal Minister' },
    ],
  },
  mogul: {
    id: 'mogul',
    label: 'Business Mogul',
    badge: '💎',
    tagline: 'Real estate empires, trade contracts & executive boardrooms.',
    defaultRoleTitle: 'Street Trader',
    topRoleTitle: 'Abuja Conglomerate Mogul',
    tiers: [
      { minClout: 0, title: 'Street Trader' },
      { minClout: 200, title: 'Plaza Proprietor' },
      { minClout: 400, title: 'Oil & Gas Magnate' },
      { minClout: 750, title: 'Abuja Conglomerate Mogul' },
    ],
  },
  cartel: {
    id: 'cartel',
    label: 'Underworld',
    badge: '🕶️',
    tagline: 'Fictional night-city drama: hard choices, old debts & a road to redemption.',
    defaultRoleTitle: 'Drifter',
    topRoleTitle: 'Reformed Mentor',
    tiers: [
      { minClout: 0, title: 'Drifter' },
      { minClout: 200, title: 'Fixer' },
      { minClout: 400, title: 'Turned Witness' },
      { minClout: 750, title: 'Reformed Mentor' },
    ],
  },
  security: {
    id: 'security',
    label: 'Tactical Security',
    badge: '🛡️',
    tagline: 'VIP escort details, rapid response & high-alert patrol.',
    defaultRoleTitle: 'Estate Guard',
    topRoleTitle: 'Tactical Commander',
    tiers: [
      { minClout: 0, title: 'Estate Guard' },
      { minClout: 200, title: 'Convoy Escort Lead' },
      { minClout: 400, title: 'FCT Operations Chief' },
      { minClout: 750, title: 'Tactical Commander' },
    ],
  },
};

export function roleTitleForPillar(pillar: CareerPillar, clout: number): string {
  const spec = CAREER_PILLARS[pillar] ?? CAREER_PILLARS.celebrity;
  let chosen = spec.defaultRoleTitle;
  for (const tier of spec.tiers) {
    if (clout >= tier.minClout) {
      chosen = tier.title;
    }
  }
  return chosen;
}


