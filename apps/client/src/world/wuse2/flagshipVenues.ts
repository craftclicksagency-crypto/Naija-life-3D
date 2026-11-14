import type { DestCategory } from '@naija-life/shared';

export interface FlagshipVenue {
  id:
    | 'w2-nightclub'
    | 'w2-studio'
    | 'w2-showroom'
    | 'cbd-eagle-square'
    | 'cbd-skyscrapers'
    | 'cbd-vault';
  name: string;
  subtitle: string;
  icon: string;
  colour: string;
  category: DestCategory;
  districtId: 'wuse-2' | 'central-business-district';
  districtLabel: string;
  x: number;
  z: number;
  yaw: number;
  note: string;
}

export const FLAGSHIP_VENUES: readonly FlagshipVenue[] = [
  {
    id: 'w2-nightclub',
    name: 'Club Cubana / Wuse II VIP Lounge',
    subtitle: 'Nightlife · VIP Tables · Naira Spraying',
    icon: '🍸',
    colour: '#ec4899',
    category: 'food',
    districtId: 'wuse-2',
    districtLabel: 'Wuse II',
    x: -1670,
    z: -1100,
    yaw: 0.4,
    note: 'Open · VIP Lounge & Dancefloor',
  },
  {
    id: 'w2-studio',
    name: 'NaijaBeats Recording Studio',
    subtitle: 'AI Beat Lab · Artist Uploads · Royalties',
    icon: '🎙️',
    colour: '#a855f7',
    category: 'recreation',
    districtId: 'wuse-2',
    districtLabel: 'Wuse II',
    x: -1565,
    z: -1250,
    yaw: -0.5,
    note: 'Open · Recording & Streaming HQ',
  },
  {
    id: 'w2-showroom',
    name: 'Abuja Luxury Auto Showroom',
    subtitle: 'Exotic & Classic Fleet Dealership',
    icon: '🏎️',
    colour: '#f59e0b',
    category: 'shopping',
    districtId: 'wuse-2',
    districtLabel: 'Wuse II',
    x: -1400,
    z: -1310,
    yaw: -1.1,
    note: 'Open · Dealership Pavilion',
  },
  {
    id: 'cbd-eagle-square',
    name: 'Eagle Square (CBD)',
    subtitle: 'National Parade & Presidential Rally Grounds',
    icon: '🇳🇬',
    colour: '#10b981',
    category: 'landmark-major',
    districtId: 'central-business-district',
    districtLabel: 'Central Business District',
    x: -1648,
    z: -620,
    yaw: 0,
    note: 'Open · Presidential Rally & National Events',
  },
  {
    id: 'cbd-skyscrapers',
    name: 'Financial Towers (CBD)',
    subtitle: 'Abuja Glass Skyscrapers · Mogul HQ',
    icon: '🏙️',
    colour: '#38bdf8',
    category: 'work',
    districtId: 'central-business-district',
    districtLabel: 'Central Business District',
    x: -1495,
    z: -830,
    yaw: -1.57,
    note: 'Open · Corporate Mergers & Dividends',
  },
  {
    id: 'cbd-vault',
    name: 'Central Commercial Vault (CBD)',
    subtitle: 'Fortified Bullion Reserve · High-Stakes Ops',
    icon: '🏦',
    colour: '#ef4444',
    category: 'banks',
    districtId: 'central-business-district',
    districtLabel: 'Central Business District',
    x: -1810,
    z: -610,
    yaw: 1.57,
    note: 'Open · Vault Heist & Bullion Escort',
  },
];

export const flagshipVenueById = (id: string): FlagshipVenue | undefined =>
  FLAGSHIP_VENUES.find((v) => v.id === id);
