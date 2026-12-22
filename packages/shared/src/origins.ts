/**
 * Player origins (Phase 02, journey step 01; owner's choice of starting money, 22 Dec 2026: "Spread").
 *
 * Chosen once, on the last step of a new character. Every origin starts in the same rented room in New Dawn
 * Community. What an origin changes is only what the game already tracks: the starting wallet, clout and street
 * heat. The advantage and challenge lines describe exactly those numbers, nothing the game does not do.
 *
 * Contract: `originId` on the character profile. The client applies the start locally today (the in-game wallet is
 * local); the account server can set the same balance from this table when it takes over the wallet.
 */
export type OriginId = 'hustler' | 'graduate' | 'family_provider' | 'returning_citizen' | 'connected_citizen';

export interface OriginSpec {
  id: OriginId;
  name: string;
  badge: string;
  /** Two short sentences: who this person is (story only). */
  story: string;
  advantage: string;
  challenge: string;
  /** Starting wallet in naira. */
  balance: number;
  /** Starting clout (the default start is 100). */
  clout: number;
  /** Starting street heat, 0 to 100. */
  streetHeat: number;
}

export const ORIGINS: Record<OriginId, OriginSpec> = {
  hustler: {
    id: 'hustler', name: 'Hustler', badge: '🛵',
    story: 'You grew up running errands and selling on the street. Abuja is just a bigger market.',
    advantage: 'Known on the street: you start with 150 clout.',
    challenge: 'The least money of anyone: ₦15,000.',
    balance: 15_000, clout: 150, streetHeat: 0,
  },
  graduate: {
    id: 'graduate', name: 'Graduate', badge: '🎓',
    story: 'Fresh from school and service year, with a certificate and a little saved.',
    advantage: 'Some savings: ₦25,000.',
    challenge: 'Nobody knows you yet: you start with 60 clout.',
    balance: 25_000, clout: 60, streetHeat: 0,
  },
  family_provider: {
    id: 'family_provider', name: 'Family Provider', badge: '👨‍👩‍👧',
    story: 'You came to the city to earn for the people back home. Every naira has a job.',
    advantage: 'Respected for it: you start with 120 clout.',
    challenge: 'A tight budget: ₦20,000.',
    balance: 20_000, clout: 120, streetHeat: 0,
  },
  returning_citizen: {
    id: 'returning_citizen', name: 'Returning Citizen', badge: '✈️',
    story: 'Years abroad, now back home with savings and a lot to relearn.',
    advantage: 'Savings from abroad: ₦60,000.',
    challenge: 'Out of touch: you start with 40 clout.',
    balance: 60_000, clout: 40, streetHeat: 0,
  },
  connected_citizen: {
    id: 'connected_citizen', name: 'Connected Citizen', badge: '🤝',
    story: 'Your family knows people. Doors open, and people watch who walks through them.',
    advantage: 'The most money: ₦100,000.',
    challenge: 'Eyes on you: you start with 15 street heat.',
    balance: 100_000, clout: 100, streetHeat: 15,
  },
};

export const ORIGIN_ORDER: OriginId[] = ['hustler', 'graduate', 'family_provider', 'returning_citizen', 'connected_citizen'];
/** Chosen when the player does not pick another (the Hustler chapter is the first story). */
export const DEFAULT_ORIGIN: OriginId = 'hustler';
export const isOriginId = (v: unknown): v is OriginId => typeof v === 'string' && v in ORIGINS;
