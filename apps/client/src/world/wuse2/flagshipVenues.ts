import type { DestCategory } from '@naija-life/shared';

export interface FlagshipVenue {
  id:
    | 'w2-nightclub'
    | 'w2-studio'
    | 'w2-showroom'
    | 'w2-towers'
    | 'w2-vault';
  name: string;
  subtitle: string;
  icon: string;
  colour: string;
  category: DestCategory;
  districtId: 'wuse-2';
  districtLabel: string;
  x: number;
  z: number;
  yaw: number;
  note: string;
  /**
   * The real OpenStreetMap building the venue occupies (a fictional business on a real footprint): its way id and
   * footprint centre (NL-WUSE2-TM metres). x/z above is the venue's door: on open ground in front of it, reachable; yaw faces out of the building.
   */
  osmBuilding?: { wayId: number; centre: [number, number] };
}

export const FLAGSHIP_VENUES: readonly FlagshipVenue[] = [
  {
    id: 'w2-nightclub',
    name: 'Wuse II VIP Lounge',
    subtitle: 'Nightlife · VIP Tables · Live DJ',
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
  // Two FICTIONAL venues (invented names, no real business) on real OSM buildings in Wuse II, south of the
  // benchmark window in the expansion tile wuse2-s1. They replace the "Financial Towers (CBD)" and "Central
  // Commercial Vault (CBD)" that stood on invented ground: the real Central Business District is elsewhere and is
  // map-only in this game. Eagle Square is not a 3D venue (places registry: wanted, no position collected).
  {
    id: 'w2-towers',
    name: 'Harmattan Towers',
    subtitle: 'Office Block · Boardroom Deals · Mogul HQ',
    icon: '🏙️',
    colour: '#38bdf8',
    category: 'work',
    districtId: 'wuse-2',
    districtLabel: 'Wuse II',
    // OSM way 891293871 (building=yes, ~1,350 m², 15 m): door 4.5 m from its north-west wall, by the service road
    x: -1459.79,
    z: -869,
    yaw: -0.703,
    note: 'Open · Corporate Mergers & Dividends',
    osmBuilding: { wayId: 891293871, centre: [-1446.86, -884.26] },
  },
  {
    id: 'w2-vault',
    name: 'Irongate Bullion Vault',
    subtitle: 'Fortified Bullion Reserve · Security Contracts',
    icon: '🏦',
    colour: '#ef4444',
    category: 'banks',
    districtId: 'wuse-2',
    districtLabel: 'Wuse II',
    // OSM way 1274879768 (building=yes, Microsoft footprint import, ~1,550 m², 11 m): door 4.5 m from its south-west wall, by the service road
    x: -1639.3,
    z: -902.56,
    yaw: -2.392,
    note: 'Open · Bullion Escort',
    osmBuilding: { wayId: 1274879768, centre: [-1628.24, -890.66] },
  },
];

export const flagshipVenueById = (id: string): FlagshipVenue | undefined =>
  FLAGSHIP_VENUES.find((v) => v.id === id);
