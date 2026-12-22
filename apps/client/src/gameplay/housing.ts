/**
 * Homes to rent or buy (owner, 22 Dec 2026). Pure rules: no React, no three.js, no storage.
 *
 * - Every new player starts in a rented room in New Dawn's slum, the cheapest and poorest place to rent.
 * - No. 12, the cream bungalow that used to be given away, is now the cheapest home to buy (or rent).
 * - Every home can be rented or bought, and a player may hold several at once; every player has their own copy.
 * - Rent is paid by the game week (7 game days; one game day is 48 minutes of play) from the wallet. When it cannot be
 *   paid: a warning, three game days' grace, then the player is moved out and what was stored there goes to the Bag.
 * Prices are the owner's "harder" set (22 Dec 2026).
 */
export type HomeId = 'slum_room' | 'no12';
export type Tenure = 'rent' | 'own';

export interface HomeListing {
  id: HomeId;
  name: string;
  address: string;
  blurb: string;
  /** Naira a game week. */
  weeklyRent: number;
  /** Naira, one payment. */
  price: number;
  storageCapacity: number;
}

export const HOMES: Record<HomeId, HomeListing> = {
  slum_room: {
    id: 'slum_room', name: 'Zinc room', address: 'Room 7, New Dawn West',
    blurb: 'One zinc room in the slum: a mattress, a stool and a stove. The cheapest place to rent.',
    weeklyRent: 3000, price: 250_000, storageCapacity: 20,
  },
  no12: {
    id: 'no12', name: 'Bungalow No. 12', address: 'No. 12, New Dawn Community',
    blurb: 'A cream bungalow: living room, kitchen, bedroom and bathroom. The cheapest home to buy.',
    weeklyRent: 12000, price: 750_000, storageCapacity: 60,
  },
};
export const HOME_IDS = Object.keys(HOMES) as HomeId[];

export const RENT_WEEK = 7;
export const GRACE_DAYS = 3;

export interface Tenancy {
  homeId: HomeId;
  tenure: Tenure;
  /** Game day it started. */
  since: number;
  /** Renting: the last game day already paid for. */
  paidThrough: number;
  /** Renting: the game day the unpaid rent fell due, or null when paid up. */
  overdueSince: number | null;
}

/** What happened to a rented home on a new game day. */
export type RentEvent =
  | { kind: 'paid'; homeId: HomeId; amount: number; through: number }
  | { kind: 'overdue'; homeId: HomeId; amount: number; daysLeft: number }
  | { kind: 'moved_out'; homeId: HomeId };

/**
 * One rented home on game day `day`: rent falls due the day after `paidThrough`. `pay(amount, dueDay)` tries to take
 * one week's rent (once per due day) and says whether it was paid. Returns the tenancy as it is now (null: moved out)
 * and what happened.
 */
export function stepRent(t: Tenancy, day: number, pay: (amount: number, dueDay: number) => boolean): { tenancy: Tenancy | null; events: RentEvent[] } {
  if (t.tenure !== 'rent') return { tenancy: t, events: [] };
  const amount = HOMES[t.homeId].weeklyRent, events: RentEvent[] = [];
  let cur = { ...t };
  // weeks fall due one at a time (a long absence never charges for days not played: the clock only runs in play)
  while (day > cur.paidThrough) {
    const due = cur.paidThrough + 1;
    if (pay(amount, due)) {
      cur = { ...cur, paidThrough: cur.paidThrough + RENT_WEEK, overdueSince: null };
      events.push({ kind: 'paid', homeId: t.homeId, amount, through: cur.paidThrough });
      continue;
    }
    const since = cur.overdueSince ?? due;
    if (day - since >= GRACE_DAYS) return { tenancy: null, events: [...events, { kind: 'moved_out', homeId: t.homeId }] };
    cur = { ...cur, overdueSince: since };
    events.push({ kind: 'overdue', homeId: t.homeId, amount, daysLeft: GRACE_DAYS - (day - since) });
    break;
  }
  return { tenancy: cur, events };
}

/** A new tenancy: renting pays the first week now (the caller charges it), buying is one payment. */
export const newTenancy = (homeId: HomeId, tenure: Tenure, day: number): Tenancy =>
  ({ homeId, tenure, since: day, paidThrough: day + RENT_WEEK - 1, overdueSince: null });

export const rentKey = (homeId: HomeId, dueDay: number) => `rent_${homeId}_d${dueDay}`;
export const buyKey = (homeId: HomeId, day: number) => `home_buy_${homeId}_d${day}`;

/**
 * New neighbours (owner, 22 Dec 2026: "if I get a new neighbour I will get a notification, whether I want to be
 * friends, but it has to indicate whether he buys or rents"). Non-player characters, fictional people in looks the game
 * already has. They move into the rooms next to the player's, one at a time: the first a few game hours after the
 * player starts, then one a game day. Each arrival asks the player "Be friends?"; the answer is saved.
 */
export interface NeighbourDef { id: string; name: string; assetId: string; gender: 'male' | 'female'; tenure: Tenure; line: string }
export const NEIGHBOUR_ROSTER: NeighbourDef[] = [
  { id: 'nb_chinedu', name: 'Chinedu Okafor', assetId: 'street_guy', gender: 'male', tenure: 'rent', line: 'Chinedu: Neighbour! If you need anything, knock.' },
  { id: 'nb_aisha', name: 'Aisha Bello', assetId: 'woman_muslim', gender: 'female', tenure: 'rent', line: 'Aisha: Salaam. The water point is busy in the morning, go early.' },
  { id: 'nb_tunde', name: 'Tunde Adeyemi', assetId: 'young_hustler', gender: 'male', tenure: 'own', line: 'Tunde: I bought my room cash. No more landlord wahala!' },
  { id: 'nb_ngozi', name: 'Ngozi Eze', assetId: 'woman_ankara', gender: 'female', tenure: 'rent', line: 'Ngozi: Welcome o. I sell akara in the morning, come buy.' },
  { id: 'nb_ibrahim', name: 'Ibrahim Musa', assetId: 'street_resident', gender: 'male', tenure: 'rent', line: 'Ibrahim: Good evening. This lane is quiet, thank God.' },
  { id: 'nb_funke', name: 'Funke Alabi', assetId: 'woman_hustler', gender: 'female', tenure: 'own', line: 'Funke: I own my place now. Hard work pays.' },
  { id: 'nb_emmanuel', name: 'Emmanuel Okon', assetId: 'street_resident', gender: 'male', tenure: 'rent', line: 'Emmanuel: How far? I just moved in from Calabar.' },
  { id: 'nb_zainab', name: 'Zainab Yusuf', assetId: 'woman_muslim', gender: 'female', tenure: 'rent', line: 'Zainab: Sannu! We are neighbours now.' },
];

export type FriendAnswer = 'pending' | 'friend' | 'declined';
export interface Neighbour { id: string; /** Index into the rooms next to the player's (slumRoomPlan.ts NEIGHBOUR_ROOMS). */ room: number; arrivedAt: number; answer: FriendAnswer }
export interface NeighbourState { list: Neighbour[]; /** Game minute the first arrival is counted from (null: not yet). */ startedAt: number | null }

/** Game minutes from the start of day 1 (the clock shows ten-minute steps). */
export const gameMinute = (day: number, hour: number) => (day - 1) * 1440 + Math.round(hour * 60);
export const FIRST_NEIGHBOUR_AFTER = 240;
export const NEIGHBOUR_EVERY = 1440;

/** Who has moved in by game minute `now` (the start is set on the first call). */
export function stepNeighbours(s: NeighbourState, now: number): { state: NeighbourState; arrived: Neighbour[] } {
  const startedAt = s.startedAt ?? now, list = [...s.list], arrived: Neighbour[] = [];
  while (list.length < NEIGHBOUR_ROSTER.length && now >= startedAt + FIRST_NEIGHBOUR_AFTER + list.length * NEIGHBOUR_EVERY) {
    const n: Neighbour = { id: NEIGHBOUR_ROSTER[list.length].id, room: list.length, arrivedAt: now, answer: 'pending' };
    list.push(n); arrived.push(n);
  }
  return { state: { list, startedAt }, arrived };
}
export const neighbourDef = (id: string) => NEIGHBOUR_ROSTER.find((n) => n.id === id);
