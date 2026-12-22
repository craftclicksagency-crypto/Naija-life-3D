import { useSyncExternalStore } from 'react';
import {
  CAREER_PILLARS,
  ORIGINS,
  isOriginId,
  roleTitleForPillar,
  type ActionResult,
  type BasketLine,
  type BodyTypeId,
  type CareerPillar,
  type OriginId,
  type DeliveryJobAttempt,
  type DeliveryJobDefinition,
  type DeliveryJobState,
  type DineInOrder,
  type HomeState,
  type InventoryEntry,
  type OrderReceipt,
  type OutfitReceipt,
  type SelectedOutfit,
  type ShopItem,
  type WalletTransaction,
  SATIETY,
  afterEating,
  afterSleeping,
  freshNeeds,
  isNeedsState,
  needsAt,
  type NeedsState,
} from '@naija-life/shared';
import { parcelDeskDistance, playerStreetPoint } from '../world/community/streetPoint';
import { MAMA_CHIDI, SHOP_STATIONS } from '../world/buildings/mamaChidi';
import { toStreet } from '../world/buildings/enterable';
import { findOutfit, ownedGarments, type ClothingSlot, type EquippedClothes } from '../wardrobe/catalogue';
import { BODY_TYPES } from '../character/bodyTypes';
import { RESTAURANT, RESTAURANT_MENU, RESTAURANT_STATIONS } from '../world/buildings/restaurant';
import { HOME_ADDRESS, HOME_STATIONS, HOME_STORAGE_CAPACITY, STARTER_HOME } from '../world/buildings/starterHome';
import { ROOM_STATIONS, roomToWorld } from '../world/community/slumRoomPlan';
import { HOMES, NEIGHBOUR_ROSTER, buyKey, newTenancy, rentKey, stepNeighbours, stepRent, type FriendAnswer, type HomeId, type Neighbour, type NeighbourState, type RentEvent, type Tenancy, type Tenure } from './housing';
import { withCurrentText } from './retiredText';

/**
 * Local demo economy: wallet, delivery job and shop.
 *
 * Gameplay state lives here, separate from UI components. Every action is
 * guarded by state and (for world actions) a real position check, so repeated
 * clicks/keys cannot duplicate jobs, payouts or purchases.
 *
 * DEMO ONLY: state is in memory on this device, resets on reload and is not
 * server-secured. A backend must re-validate each transition
 * (docs/backend-economy-interfaces.md).
 */

export const SELF_ID = 'self';
/** Development builds: what one test top-up adds (economy.testTopUp). */
export const TEST_TOP_UP = 100_000;

export const DELIVERY_JOB: DeliveryJobDefinition = {
  id: 'job_parcel_01',
  title: 'Parcel delivery: Mama Chidi → Plaza courier desk',
  employer: "Mama Chidi's Provisions",
  wage: 3500,
  // Collected at the service counter inside the shop.
  pickup: { ...toStreet(MAMA_CHIDI, SHOP_STATIONS.counter.x, SHOP_STATIONS.counter.z), label: "Mama Chidi's counter (inside the shop)" },
  // Arcade of the dark-clad commercial block, between its columns (walkable).
  dropoff: { s: 40, u: 16.0, label: 'Plaza courier desk (shop arcade, east side)' },
  interactRadius: 2.0,
  description: "Collect a sealed parcel from Mama Chidi's shop and carry it across the road to the courier desk in the plaza arcade.",
};

/**
 * The same job told for New Dawn Community, where a new player starts: its parcel desk takes the parcel too, so the first
 * job is done there on foot. One job and one wage, whichever desk gets it.
 */
export const COMMUNITY_DELIVERY = {
  title: 'Parcel delivery: Mama Chidi → Parcel desk',
  dropoffLabel: 'New Dawn parcel desk (south end of the main street)',
  description: "Collect a sealed parcel from Mama Chidi's shop and carry it down the main street to the parcel desk.",
};

export const SHOP_NAME = "Mama Chidi's Provisions";
export const CLOTHING_STORE_NAME = 'Wuse Threads';

export const SHOP_CATALOGUE: ShopItem[] = [
  { id: 'puff_puff', name: 'Puff-puff (5 pcs)', category: 'food', price: 300, emoji: '🍩', description: 'Sweet fried dough balls, fresh this morning.' },
  { id: 'meat_pie', name: 'Meat pie', category: 'food', price: 700, emoji: '🥧', description: 'Flaky pastry with minced beef, potato and carrot.' },
  { id: 'suya_wrap', name: 'Suya wrap', category: 'food', price: 1500, emoji: '🌯', description: 'Spiced grilled beef with onions and pepper in a wrap.' },
  { id: 'jollof_pack', name: 'Jollof rice pack', category: 'food', price: 2000, emoji: '🍛', description: 'Smoky party jollof with fried plantain.' },
  { id: 'water', name: 'Bottled water', category: 'drink', price: 200, emoji: '💧', description: '75 cl chilled table water.' },
  { id: 'zobo', name: 'Zobo drink', category: 'drink', price: 400, emoji: '🧃', description: 'Chilled hibiscus drink with ginger.' },
  { id: 'chapman', name: 'Chapman', category: 'drink', price: 900, emoji: '🍹', description: 'Fizzy fruit cocktail, non-alcoholic.' },
];
/** Maximum quantity of one item per order. */
export const MAX_QUANTITY = 10;
/** Maximum portions in one restaurant order. */
export const MAX_ORDER_PORTIONS = 20;
export const RESTAURANT_NAME = "Iya Bisi's Kitchen";
/** Order and pay at the restaurant counter (same rule a server would enforce). */
export const RESTAURANT_COUNTER = {
  ...toStreet(RESTAURANT, RESTAURANT_STATIONS.counter.x, RESTAURANT_STATIONS.counter.z),
  radius: RESTAURANT_STATIONS.counter.radius + 0.4,
};
/** Every food and drink item the player can hold (shop stock and restaurant menu). */
/**
 * What the shops and clinics on the Estate street's extension sell (gameplay/services.ts STOCK), on top
 * of the shop and restaurant items. Generic goods only: no brand names. Fictional prices in naira.
 */
export const ESTATE_GOODS: ShopItem[] = [
  { id: 'bread', name: 'Sliced bread', category: 'food', price: 1200, emoji: '🍞', description: 'A soft family loaf, baked this morning.' },
  { id: 'noodles', name: 'Instant noodles', category: 'food', price: 350, emoji: '🍜', description: 'One pack, ready in three minutes.' },
  { id: 'garri', name: 'Garri (1 kg)', category: 'food', price: 1500, emoji: '🥣', description: 'White garri for soaking or eba.' },
  { id: 'biscuits', name: 'Biscuits', category: 'food', price: 300, emoji: '🍪', description: 'A pack of crunchy cream biscuits.' },
  { id: 'plantain_chips', name: 'Plantain chips', category: 'food', price: 400, emoji: '🍌', description: 'Salted plantain chips in a sealed bag.' },
  { id: 'malt', name: 'Malt drink', category: 'drink', price: 600, emoji: '🥤', description: 'A chilled can of non-alcoholic malt.' },
  { id: 'yoghurt', name: 'Yoghurt', category: 'drink', price: 800, emoji: '🥛', description: 'Sweetened drinking yoghurt, kept cold.' },
  { id: 'paracetamol', name: 'Paracetamol (strip)', category: 'medicine', price: 500, emoji: '💊', description: 'For headaches and fever. Follow the dose on the pack.' },
  { id: 'ors', name: 'Oral rehydration salts', category: 'medicine', price: 300, emoji: '🧂', description: 'One sachet, mixed in clean water.' },
  { id: 'first_aid', name: 'First-aid kit', category: 'medicine', price: 4500, emoji: '🩹', description: 'Plasters, gauze, antiseptic and tape.' },
  { id: 'antimalarial', name: 'Antimalarial course', category: 'medicine', price: 3500, emoji: '💊', description: 'A full course, dispensed by the hospital pharmacy.' },
];
export const ALL_ITEMS: ShopItem[] = [...SHOP_CATALOGUE, ...RESTAURANT_MENU, ...ESTATE_GOODS];
export const findItem = (id: string) => ALL_ITEMS.find((i) => i.id === id);
export type Fulfilment = 'takeaway' | 'dine_in';
/** Checkout must happen at the counter (same rule a server would enforce). */
export const COUNTER = { ...toStreet(MAMA_CHIDI, SHOP_STATIONS.counter.x, SHOP_STATIONS.counter.z), radius: SHOP_STATIONS.counter.radius + 0.4 };

export type GistTag = 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP';

export interface GistPost {
  id: string;
  handle: string;
  headline: string;
  body: string;
  tag: GistTag;
  timestamp: string;
  cloutDelta?: number;
}

/** Who receives a cash tip. `phrase` is how gist and wallet text name them ("a street vendor"). */
export interface TipRecipient {
  id: string;
  name: string;
  phrase: string;
}
/** The HUD Tip button: a tip handed to a street vendor near the player. */
export const STREET_TIP_RECIPIENT: TipRecipient = { id: 'street_vendor', name: 'Street Vendor', phrase: 'a street vendor' };

export interface EconomyState {
  balance: number;
  clout: number;
  streetHeat: number;
  pillar: CareerPillar;
  transactions: WalletTransaction[];
  inventory: Record<string, number>;
  /** Current or most recent attempt of the delivery job (null = never accepted). */
  job: DeliveryJobAttempt | null;
  /** Unpaid in-store basket (item id → quantity). Cleared on payment or leaving the shop. */
  basket: Record<string, number>;
  receipts: OrderReceipt[];
  /** Clothing: body type, owned outfit ids (starters included) and the selected outfit. */
  wardrobe: WardrobeState;
  outfitReceipts: OutfitReceipt[];
  /** Restaurant dine-in orders (newest first). At most one is 'served' at a time. */
  dineIn: DineInOrder[];
  /** Restaurant idempotency keys already paid (key -> receipt id). */
  paidOrderKeys: Record<string, string>;
  /** Rotates the assigned table between orders. */
  nextTable: number;
  /** No. 12's record (ownership, lights and storage). Owned when the player rents or owns it (see housing). */
  home: HomeState;
  /** Homes the player rents or owns (22 Dec 2026). Missing in saves from before then: they own No. 12. */
  housing?: HousingState;
  /** Neighbours who have moved in next door, and whether the player is friends with them (22 Dec 2026). */
  neighbours?: NeighbourState;
  /** The origin chosen for this character (22 Dec 2026). Missing in older saves and for children. */
  origin?: OriginId;
  /** Hunger and energy (I-05, 22 Dec 2026; shared/needs.ts). Missing in older saves: they start fresh. */
  needs?: NeedsState;
  /** Viral Abuja scandal & clout feed. */
  gistFeed: GistPost[];
}

/** Light switch and storage cupboard positions (street frame) with their use radius. */
export const HOME_SWITCH = { ...toStreet(STARTER_HOME, HOME_STATIONS.lightSwitch.x, HOME_STATIONS.lightSwitch.z), radius: HOME_STATIONS.lightSwitch.radius + 0.4 };
export const HOME_STORAGE = { ...toStreet(STARTER_HOME, HOME_STATIONS.storage.x, HOME_STATIONS.storage.z), radius: HOME_STATIONS.storage.radius + 0.4 };

/** No. 12 as a new player finds it: nobody's yet (it is for sale or rent). */
const starterHome = (): HomeState => ({
  homeId: STARTER_HOME.id,
  ownerId: '',
  address: HOME_ADDRESS,
  acquiredBy: 'rent',
  acquiredAt: 0,
  lightsOn: false,
  storage: {},
  storageCapacity: HOME_STORAGE_CAPACITY,
});

export interface HousingState {
  tenancies: Tenancy[];
  /** The home the player calls home (where the map and the phone point). */
  livingIn: HomeId | null;
  /** What is kept in the slum room's trunk (No. 12 keeps its cupboard in `home.storage`). */
  roomStorage: Record<string, number>;
  /** The slum room's bulb. */
  roomLight?: boolean;
}

/** A new player rents the slum room, first week paid (since 0: the week starts on the first game day seen). */
const starterHousing = (): HousingState => ({
  tenancies: [{ ...newTenancy('slum_room', 'rent', 0), paidThrough: -1 }],
  livingIn: 'slum_room',
  roomStorage: {},
});

/** A save from before housing: the player was given No. 12 and keeps it, owned. */
const grandfatheredHousing = (): HousingState => ({
  tenancies: [newTenancy('no12', 'own', 1)],
  livingIn: 'no12',
  roomStorage: {},
});

export const housingOf = (s: EconomyState): HousingState => s.housing ?? grandfatheredHousing();

/** New housing, with No. 12's record kept in step (yours while you rent or own it). */
function withHousing(s: EconomyState, housing: HousingState): EconomyState {
  const t = housing.tenancies.find((x) => x.homeId === 'no12');
  const home: HomeState = t
    ? { ...s.home, ownerId: SELF_ID, acquiredBy: s.home.acquiredBy === 'starter_grant' && t.tenure === 'own' ? 'starter_grant' : t.tenure === 'own' ? 'purchase' : 'rent', acquiredAt: s.home.ownerId === SELF_ID ? s.home.acquiredAt : Date.now() }
    : { ...s.home, ownerId: '', lightsOn: false };
  const same = home.ownerId === s.home.ownerId && home.acquiredBy === s.home.acquiredBy && home.lightsOn === s.home.lightsOn;
  return { ...s, housing, home: same ? s.home : home };
}

/** Move out of a home: its storage goes into the Bag, and you live in another home you hold (or nowhere). */
function vacate(s: EconomyState, homeId: HomeId): EconomyState {
  const h = housingOf(s);
  const kept = homeId === 'no12' ? s.home.storage : h.roomStorage;
  const inventory = { ...s.inventory };
  for (const [id, n] of Object.entries(kept)) inventory[id] = (inventory[id] ?? 0) + n;
  const tenancies = h.tenancies.filter((t) => t.homeId !== homeId);
  const housing: HousingState = {
    tenancies,
    livingIn: h.livingIn === homeId ? tenancies[0]?.homeId ?? null : h.livingIn,
    roomStorage: homeId === 'no12' ? h.roomStorage : {},
    roomLight: homeId === 'no12' ? h.roomLight : false,
  };
  const next = withHousing({ ...s, inventory }, housing);
  return homeId === 'no12' ? { ...next, home: { ...next.home, storage: {} } } : next;
}
/** Housing from a save: checked field by field. A save from before housing existed owned No. 12 and keeps it. */
function savedHousing(raw: EconomyState): HousingState {
  const h = raw.housing as Partial<HousingState> | undefined;
  if (!h || typeof h !== 'object') return raw.home.ownerId === SELF_ID ? grandfatheredHousing() : starterHousing();
  const num = (v: unknown, d: number) => (Number.isInteger(v) ? (v as number) : d);
  const tenancies = (Array.isArray(h.tenancies) ? h.tenancies : [])
    .filter((t): t is Tenancy => !!t && Object.hasOwn(HOMES, t.homeId) && (t.tenure === 'rent' || t.tenure === 'own'))
    .map((t) => ({ homeId: t.homeId, tenure: t.tenure, since: num(t.since, 1), paidThrough: num(t.paidThrough, 0), overdueSince: Number.isInteger(t.overdueSince) ? t.overdueSince : null }))
    .filter((t, i, all) => all.findIndex((o) => o.homeId === t.homeId) === i);
  const store = h.roomStorage && typeof h.roomStorage === 'object' ? Object.fromEntries(Object.entries(h.roomStorage).filter(([, n]) => Number.isInteger(n) && n > 0)) : {};
  const livingIn = tenancies.some((t) => t.homeId === h.livingIn) ? (h.livingIn as HomeId) : tenancies[0]?.homeId ?? null;
  return { tenancies, livingIn, roomStorage: store, roomLight: h.roomLight === true };
}

/** Neighbours from a save, checked one by one (a save from before them has none yet). */
function savedNeighbours(raw: unknown): NeighbourState {
  const n = raw as Partial<NeighbourState> | undefined;
  if (!n || typeof n !== 'object') return { list: [], startedAt: null };
  const answers: FriendAnswer[] = ['pending', 'friend', 'declined'];
  const list = (Array.isArray(n.list) ? n.list : [])
    .filter((x): x is Neighbour => !!x && NEIGHBOUR_ROSTER.some((r) => r.id === x.id) && Number.isInteger(x.room) && answers.includes(x.answer))
    .map((x) => ({ id: x.id, room: x.room, arrivedAt: Number.isFinite(x.arrivedAt) ? x.arrivedAt : 0, answer: x.answer }))
    .filter((x, i, all) => all.findIndex((o) => o.id === x.id) === i);
  return { list, startedAt: Number.isFinite(n.startedAt) ? (n.startedAt as number) : null };
}
export const neighboursOf = (s: EconomyState): NeighbourState => s.neighbours ?? { list: [], startedAt: null };

export const tenancyOf = (s: EconomyState, id: HomeId): Tenancy | undefined => housingOf(s).tenancies.find((t) => t.homeId === id);

export interface WardrobeState {
  bodyTypeId: BodyTypeId;
  owned: string[];
  /** Purchased garments worn independently over the character's original look. */
  equipped: EquippedClothes;
  /** Optional custom melanin skin hex override (null = model's original baked skin). */
  skinTone: string | null;
  /** Optional custom cloth/fabric hex override (null = model's original baked cloth colors). */
  clothColor: string | null;
  filaEquipped: boolean;
  shadesEquipped: boolean;
  chainEquipped: boolean;
}

const starterWardrobe = (bodyTypeId: BodyTypeId): WardrobeState => {
  return {
    bodyTypeId,
    owned: [],
    equipped: {},
    skinTone: null,
    clothColor: null,
    filaEquipped: false,
    shadesEquipped: false,
    chainEquipped: false,
  };
};

const defaultGistFeed = (): GistPost[] => [
  {
    id: 'gist_seed_01',
    handle: '@NaijaGistLive',
    headline: 'Rooftop Owambe Lights Up Wuse II! 🎉',
    body: 'Wuse II rooftop high-rollers spotted shutting down the boulevard in fresh aso-ebi and Cuban gold.',
    tag: 'CLOUT',
    timestamp: 'Just now',
    cloutDelta: 15,
  },
  {
    id: 'gist_seed_02',
    handle: '@NaijaGistLive',
    headline: 'Heavy Escort Convoy Clears Ahmadu Bello Way 🚨',
    body: 'Blacked-out SUVs and siren outriders moving from Three Arms Zone toward Maitama — who is inside?',
    tag: 'POLITICS',
    timestamp: '12m ago',
  },
  {
    id: 'gist_seed_03',
    handle: '@NaijaGistLive',
    headline: 'Clean W201 & E36 Lineup Turns Heads on Aminu Kano 🏎️',
    body: 'Abuja car collectors flexing showroom-fresh plates outside Banex Plaza. Street clout is at an all-time high.',
    tag: 'WHIP',
    timestamp: '28m ago',
    cloutDelta: 50,
  },
];

const initialState = (): EconomyState => ({
  needs: freshNeeds(Date.now()),
  balance: 25000,
  clout: 100,
  streetHeat: 0,
  pillar: 'celebrity',
  transactions: [
    {
      id: 'tx_init_01',
      senderId: 'fct_grant',
      senderName: 'Starter allowance',
      recipientId: SELF_ID,
      recipientName: 'You',
      amount: 25000,
      timestamp: Date.now() - 3600000,
      description: 'Starter allowance',
      status: 'completed',
    },
  ],
  inventory: {},
  job: null,
  basket: {},
  receipts: [],
  wardrobe: starterWardrobe('male'),
  outfitReceipts: [],
  dineIn: [],
  paidOrderKeys: {},
  nextTable: 0,
  home: starterHome(),
  housing: starterHousing(),
  neighbours: { list: [], startedAt: null },
  gistFeed: defaultGistFeed(),
});

let state: EconomyState = initialState();

/** Shape check of a saved economy (versioned saves are migrated before this). */
export function isEconomyState(x: unknown): x is EconomyState {
  const s = x as EconomyState;
  const isObj = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
  const counts = (v: unknown) => isObj(v) && Object.values(v as object).every((n) => Number.isInteger(n) && (n as number) >= 0);
  return isObj(s) && Number.isFinite(s.balance) && s.balance >= 0 && Array.isArray(s.transactions) && counts(s.inventory) && counts(s.basket)
    && Array.isArray(s.receipts) && isObj(s.wardrobe) && Array.isArray(s.wardrobe.owned) && Array.isArray(s.outfitReceipts) && Array.isArray(s.dineIn)
    && isObj(s.paidOrderKeys) && Number.isInteger(s.nextTable) && isObj(s.home) && counts(s.home.storage) && (s.job === null || isObj(s.job));
}
/** DEV ONLY switch (see setCatalogueTesting). Always false in production. */
let catalogueTesting = false;
const listeners = new Set<() => void>();
let seq = 0;
const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${(++seq).toString(36)}`;

function commit(next: EconomyState) {
  state = next;
  listeners.forEach((l) => l());
}

const fail = <T>(error: Extract<ActionResult<T>, { ok: false }>['error'], message: string): ActionResult<T> => ({ ok: false, error, message });

function distanceTo(x: number, z: number, p: { s: number; u: number }): number {
  const st = playerStreetPoint(x, z);
  return Math.hypot(st.s - p.s, st.u - p.u);
}

/** Job state as the player sees it (no attempt or a cancelled one → available again). */
export function jobState(s: EconomyState = state): DeliveryJobState {
  if (!s.job) return 'available';
  return s.job.state;
}

/** Shared checks for storage transfers (rented or owned home, item, whole quantity, position). */
function storageGuard(x: number, z: number, itemId: string, quantity: number, where: HomeId): ActionResult<ShopItem> {
  if (!tenancyOf(state, where)) return fail('not_owner', "This isn't your home.");
  const item = findItem(itemId);
  if (!item) return fail('unknown_item', "That can't be stored.");
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_STORAGE_MOVE) {
    return fail('invalid_quantity', `Move a whole number from 1 to ${MAX_STORAGE_MOVE}.`);
  }
  if (where === 'slum_room') {
    const t = roomToWorld(ROOM_STATIONS.trunk.x, ROOM_STATIONS.trunk.z);
    if (Math.hypot(x - t.x, z - t.z) > 1.6) return fail('too_far', 'Use the trunk in your room.');
  } else if (distanceTo(x, z, HOME_STORAGE) > HOME_STORAGE.radius) return fail('too_far', 'Use the storage cupboard in the bedroom.');
  return { ok: true, value: item };
}

/** A home's storage: what is in it, how much it holds, and the state with new contents. */
function storeOf(s: EconomyState, where: HomeId) {
  if (where === 'slum_room') {
    const h = housingOf(s);
    return { items: h.roomStorage, capacity: HOMES.slum_room.storageCapacity, name: 'trunk', with: (inv: Record<string, number>, items: Record<string, number>): EconomyState => ({ ...s, inventory: inv, housing: { ...h, roomStorage: items } }) };
  }
  return { items: s.home.storage, capacity: s.home.storageCapacity, name: 'cupboard', with: (inv: Record<string, number>, items: Record<string, number>): EconomyState => ({ ...s, inventory: inv, home: { ...s.home, storage: items } }) };
}

/** Largest single storage transfer. */
export const MAX_STORAGE_MOVE = 20;

export const storageCount = (s: EconomyState, where: HomeId = 'no12') => Object.values(storeOf(s, where).items).reduce((n, q) => n + q, 0);
export const storedItems = (s: EconomyState, where: HomeId = 'no12') => storeOf(s, where).items;
export const storageCapacity = (s: EconomyState, where: HomeId = 'no12') => storeOf(s, where).capacity;

/** The dine-in order currently waiting at a table, if any. */
export function activeDineIn(s: EconomyState = state): DineInOrder | undefined {
  return s.dineIn.find((o) => o.status === 'served');
}

export const tableName = (tableId: string) => RESTAURANT_STATIONS.tables.find((t) => t.id === tableId)?.name ?? 'your table';

/** Hunger and energy now: the saved values brought up to date on the real clock (shared/needs.ts). */
export const needsNow = (s: EconomyState = state, now = Date.now()): NeedsState => needsAt(s.needs ?? freshNeeds(now), now);
/** One portion of `itemId` eaten now. */
const ate = (itemId: string) => afterEating(state.needs ?? freshNeeds(Date.now()), SATIETY[itemId] ?? 0, Date.now());

export function isJobActive(s: EconomyState = state): boolean {
  return s.job?.state === 'accepted' || s.job?.state === 'collected';
}

export const economy = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  /** Test/reset hook (dev tools and Leave World keep state; reload resets). */
  reset() {
    commit(initialState());
  },

  /**
   * A new character's origin (shared/origins.ts): sets the starting wallet, clout and street heat, and names the
   * starting money in the wallet history. Only for a brand-new game, before anything has been earned or spent.
   */
  startOrigin(id: OriginId): ActionResult<EconomyState> {
    const o = ORIGINS[id];
    if (!o) return fail('invalid_state', 'Unknown origin.');
    if (state.origin || state.transactions.length !== 1 || state.transactions[0].id !== 'tx_init_01') return fail('invalid_state', 'The origin is chosen once, for a new game.');
    const start = state.transactions[0];
    commit({ ...state, origin: id, balance: o.balance, clout: o.clout, streetHeat: o.streetHeat,
      transactions: [{ ...start, amount: o.balance, senderName: 'Starting money', description: `Starting money · ${o.name}` }] });
    return { ok: true, value: state };
  },

  acceptJob(): ActionResult<DeliveryJobAttempt> {
    if (isJobActive()) return fail('job_already_active', 'You already have an active delivery. Finish or cancel it first.');
    if (state.job?.state === 'delivered') return fail('job_already_completed', 'This delivery is complete and has been paid.');
    const attempt: DeliveryJobAttempt = { attemptId: newId('attempt'), jobId: DELIVERY_JOB.id, state: 'accepted', acceptedAt: Date.now() };
    commit({ ...state, job: attempt });
    return { ok: true, value: attempt };
  },

  collectParcel(x: number, z: number): ActionResult<DeliveryJobAttempt> {
    const job = state.job;
    if (!job || job.state !== 'accepted') return fail('invalid_state', job?.state === 'collected' ? 'You already have the parcel.' : 'Accept the delivery job first.');
    if (distanceTo(x, z, DELIVERY_JOB.pickup) > DELIVERY_JOB.interactRadius) return fail('too_far', "Walk up to Mama Chidi's counter to collect the parcel.");
    const next: DeliveryJobAttempt = { ...job, state: 'collected', collectedAt: Date.now() };
    commit({ ...state, job: next });
    return { ok: true, value: next };
  },

  deliverParcel(x: number, z: number): ActionResult<WalletTransaction> {
    const job = state.job;
    if (!job) return fail('invalid_state', 'No delivery in progress.');
    if (job.state === 'delivered' || job.payoutTransactionId) return fail('already_paid', 'This delivery was already completed and paid.');
    if (job.state !== 'collected') return fail('invalid_state', job.state === 'accepted' ? 'Collect the parcel first.' : 'No delivery in progress.');
    if (Math.min(distanceTo(x, z, DELIVERY_JOB.dropoff), parcelDeskDistance(x, z)) > DELIVERY_JOB.interactRadius) return fail('too_far', 'Walk to the parcel desk to deliver.');
    const tx: WalletTransaction = {
      id: newId('tx_wage'),
      senderId: 'abuja_express',
      senderName: DELIVERY_JOB.employer,
      recipientId: SELF_ID,
      recipientName: 'You',
      amount: DELIVERY_JOB.wage,
      timestamp: Date.now(),
      description: `Wage: ${DELIVERY_JOB.title} (ref ${job.attemptId})`,
      status: 'completed',
    };
    commit({
      ...state,
      balance: state.balance + DELIVERY_JOB.wage,
      transactions: [tx, ...state.transactions],
      job: { ...job, state: 'delivered', deliveredAt: Date.now(), payoutTransactionId: tx.id },
    });
    return { ok: true, value: tx };
  },

  /** Cancelling never charges you; after collection the wage is forfeited and the parcel is returned. */
  cancelJob(): ActionResult<DeliveryJobAttempt> {
    const job = state.job;
    if (!job || !isJobActive()) return fail('invalid_state', 'There is no active delivery to cancel.');
    const next: DeliveryJobAttempt = { ...job, state: 'cancelled', cancelledAt: Date.now() };
    commit({ ...state, job: next });
    return { ok: true, value: next };
  },

  /** Adds to the unpaid basket (validated; per-item total capped at MAX_QUANTITY). */
  addToBasket(itemId: string, quantity: number): ActionResult<BasketLine> {
    const item = SHOP_CATALOGUE.find((i) => i.id === itemId);
    if (!item) return fail('unknown_item', 'That item is not sold here.');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      return fail('invalid_quantity', `Choose a quantity from 1 to ${MAX_QUANTITY}.`);
    }
    const next = (state.basket[itemId] ?? 0) + quantity;
    if (next > MAX_QUANTITY) return fail('invalid_quantity', `You can buy at most ${MAX_QUANTITY} of one item per order.`);
    commit({ ...state, basket: { ...state.basket, [itemId]: next } });
    return { ok: true, value: { itemId, quantity: next } };
  },

  /** Sets a basket line (0 removes it). */
  setBasketQuantity(itemId: string, quantity: number): ActionResult<BasketLine> {
    if (!SHOP_CATALOGUE.some((i) => i.id === itemId)) return fail('unknown_item', 'That item is not sold here.');
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QUANTITY) {
      return fail('invalid_quantity', `Choose a quantity from 0 to ${MAX_QUANTITY}.`);
    }
    const basket = { ...state.basket };
    if (quantity === 0) delete basket[itemId];
    else basket[itemId] = quantity;
    commit({ ...state, basket });
    return { ok: true, value: { itemId, quantity } };
  },

  /** Empties the basket without paying (browsing and cancelling never cost money). */
  clearBasket() {
    if (Object.keys(state.basket).length) commit({ ...state, basket: {} });
  },

  /**
   * Pays for the whole basket at the counter: validates every line, the total and
   * the player's position, then debits once and moves items to the inventory.
   * A second submission finds an empty basket, so double-taps cannot pay twice.
   */
  checkout(x: number, z: number): ActionResult<OrderReceipt> {
    const lines = Object.entries(state.basket).filter(([, q]) => q > 0);
    if (lines.length === 0) return fail('empty_basket', 'Your basket is empty.');
    if (distanceTo(x, z, COUNTER) > COUNTER.radius) return fail('too_far', 'Pay at the counter.');
    const priced: OrderReceipt['lines'] = [];
    for (const [itemId, quantity] of lines) {
      const item = SHOP_CATALOGUE.find((i) => i.id === itemId);
      if (!item) return fail('unknown_item', 'An item in your basket is not sold here.');
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
        return fail('invalid_quantity', `Quantities must be 1 to ${MAX_QUANTITY}.`);
      }
      priced.push({ itemId, itemName: item.name, quantity, unitPrice: item.price, lineTotal: item.price * quantity });
    }
    const total = priced.reduce((sum, l) => sum + l.lineTotal, 0);
    if (total > state.balance) {
      return fail('insufficient_funds', `Not enough money: ₦${total.toLocaleString()} needed, ₦${state.balance.toLocaleString()} available.`);
    }
    const txId = newId('tx_shop');
    const receipt: OrderReceipt = {
      receiptId: newId('rcpt'),
      shopId: MAMA_CHIDI.id,
      lines: priced,
      total,
      balanceAfter: state.balance - total,
      timestamp: Date.now(),
      transactionId: txId,
    };
    const tx: WalletTransaction = {
      id: txId,
      senderId: SELF_ID,
      senderName: 'You',
      recipientId: MAMA_CHIDI.id,
      recipientName: SHOP_NAME,
      amount: total,
      timestamp: receipt.timestamp,
      description: `Purchase: ${priced.map((l) => `${l.quantity} × ${l.itemName}`).join(', ')}`,
      status: 'completed',
    };
    const inventory = { ...state.inventory };
    for (const l of priced) inventory[l.itemId] = (inventory[l.itemId] ?? 0) + l.quantity;
    commit({
      ...state,
      balance: receipt.balanceAfter,
      transactions: [tx, ...state.transactions],
      inventory,
      basket: {},
      receipts: [receipt, ...state.receipts],
    });
    return { ok: true, value: receipt };
  },

  /**
   * Purchase at a place's service counter (places framework, gameplay/services.ts). Items come from
   * the existing catalogue; the caller has already checked the player is at the counter. Same
   * validation and records as checkout(): one transaction and one receipt.
   */
  servicePurchase(vendorId: string, vendorName: string, lines: Record<string, number>, allowed: string[]): ActionResult<OrderReceipt> {
    const entries = Object.entries(lines).filter(([, q]) => q > 0);
    if (entries.length === 0) return fail('empty_basket', 'Choose something first.');
    const priced: OrderReceipt['lines'] = [];
    for (const [itemId, quantity] of entries) {
      const item = findItem(itemId);
      if (!item || !allowed.includes(itemId)) return fail('unknown_item', 'That is not sold here.');
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return fail('invalid_quantity', `Quantities must be 1 to ${MAX_QUANTITY}.`);
      priced.push({ itemId, itemName: item.name, quantity, unitPrice: item.price, lineTotal: item.price * quantity });
    }
    const total = priced.reduce((sum, l) => sum + l.lineTotal, 0);
    if (total > state.balance) return fail('insufficient_funds', `Not enough money: ₦${total.toLocaleString()} needed, ₦${state.balance.toLocaleString()} available.`);
    const txId = newId('tx_svc');
    const receipt: OrderReceipt = { receiptId: newId('rcpt'), shopId: vendorId, lines: priced, total, balanceAfter: state.balance - total, timestamp: Date.now(), transactionId: txId };
    const tx: WalletTransaction = { id: txId, senderId: SELF_ID, senderName: 'You', recipientId: vendorId, recipientName: vendorName, amount: total, timestamp: receipt.timestamp, description: `Purchase: ${priced.map((l) => `${l.quantity} × ${l.itemName}`).join(', ')}`, status: 'completed' };
    const inventory = { ...state.inventory };
    for (const l of priced) inventory[l.itemId] = (inventory[l.itemId] ?? 0) + l.quantity;
    commit({ ...state, balance: receipt.balanceAfter, transactions: [tx, ...state.transactions], inventory, receipts: [receipt, ...state.receipts] });
    return { ok: true, value: receipt };
  },

  /** A paid service without goods (e.g. a ride); one wallet transaction. */
  payForService(vendorId: string, vendorName: string, description: string, amount: number): ActionResult<WalletTransaction> {
    if (!Number.isInteger(amount) || amount < 0 || amount > 1_000_000) return fail('invalid_amount', 'Invalid amount.');
    if (amount > state.balance) return fail('insufficient_funds', `Not enough money: ₦${amount.toLocaleString()} needed, ₦${state.balance.toLocaleString()} available.`);
    const tx: WalletTransaction = { id: newId('tx_svc'), senderId: SELF_ID, senderName: 'You', recipientId: vendorId, recipientName: vendorName, amount, timestamp: Date.now(), description, status: 'completed' };
    if (amount > 0) commit({ ...state, balance: state.balance - amount, transactions: [tx, ...state.transactions] });
    return { ok: true, value: tx };
  },

  /** Credits royalties or payouts into the player's wallet with a ledger transaction. */
  creditEarnings(sourceId: string, sourceName: string, description: string, amount: number): ActionResult<WalletTransaction> {
    if (!Number.isInteger(amount) || amount <= 0 || amount > 10_000_000) return fail('invalid_amount', 'Invalid amount.');
    const tx: WalletTransaction = {
      id: newId('tx_earn'),
      senderId: sourceId,
      senderName: sourceName,
      recipientId: SELF_ID,
      recipientName: 'You',
      amount,
      timestamp: Date.now(),
      description,
      status: 'completed',
    };
    commit({ ...state, balance: state.balance + amount, transactions: [tx, ...state.transactions] });
    return { ok: true, value: tx };
  },

  /**
   * A charge that happens at most once per key (e.g. one taxi trip): the transaction id is the key,
   * so repeating the call — a double tap, a retried request — never charges twice.
   */
  chargeOnce(key: string, vendorId: string, vendorName: string, description: string, amount: number): ActionResult<WalletTransaction> {
    const done = state.transactions.find((t) => t.id === key);
    if (done) return { ok: true, value: done };
    if (!Number.isInteger(amount) || amount < 0 || amount > 1_000_000) return fail('invalid_amount', 'Invalid amount.');
    if (amount > state.balance) return fail('insufficient_funds', `You need ₦${amount.toLocaleString()}. Your balance is ₦${state.balance.toLocaleString()}.`);
    const tx: WalletTransaction = { id: key, senderId: SELF_ID, senderName: 'You', recipientId: vendorId, recipientName: vendorName, amount, timestamp: Date.now(), description, status: 'completed' };
    commit({ ...state, balance: state.balance - amount, transactions: [tx, ...state.transactions] });
    return { ok: true, value: tx };
  },
  /** Refund at most once per key (credited back to the wallet as its own transaction). */
  refundOnce(key: string, vendorId: string, vendorName: string, description: string, amount: number): ActionResult<WalletTransaction> {
    const done = state.transactions.find((t) => t.id === key);
    if (done) return { ok: true, value: done };
    if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) return fail('invalid_amount', 'Invalid amount.');
    const tx: WalletTransaction = { id: key, senderId: vendorId, senderName: vendorName, recipientId: SELF_ID, recipientName: 'You', amount, timestamp: Date.now(), description, status: 'completed' };
    commit({ ...state, balance: state.balance + amount, transactions: [tx, ...state.transactions] });
    return { ok: true, value: tx };
  },

  /** Rent a home (the first week is paid now) or buy it outright. Buying a home you rent ends the rent. */
  takeHome(homeId: HomeId, tenure: Tenure, day: number): ActionResult<Tenancy> {
    const listing = HOMES[homeId];
    if (!listing) return fail('unknown_item', 'That home is not on the market.');
    const housing = housingOf(state), held = tenancyOf(state, homeId);
    if (held?.tenure === 'own') return fail('already_owned', `You already own ${listing.name}.`);
    if (held && tenure === 'rent') return fail('already_owned', `You already rent ${listing.name}.`);
    const amount = tenure === 'own' ? listing.price : listing.weeklyRent;
    const paid = this.chargeOnce(tenure === 'own' ? buyKey(homeId, day) : rentKey(homeId, day), 'landlord_' + homeId,
      tenure === 'own' ? 'Seller' : 'Landlord', `${tenure === 'own' ? 'Bought' : 'First week, rent'} · ${listing.name}`, amount);
    if (!paid.ok) return paid as ActionResult<Tenancy>;
    const tenancy = newTenancy(homeId, tenure, day);
    const tenancies = [...housing.tenancies.filter((t) => t.homeId !== homeId), tenancy];
    commit(withHousing(state, { ...housing, tenancies, livingIn: housing.livingIn ?? homeId }));
    return { ok: true, value: tenancy };
  },
  /** Pay the rent that is due now (also clears a warning). */
  payRent(homeId: HomeId, day: number): ActionResult<RentEvent[]> {
    const t = tenancyOf(state, homeId);
    if (!t || t.tenure !== 'rent') return fail('not_owner', "You don't rent that home.");
    if (day <= t.paidThrough) return fail('already_paid', `Rent is paid until day ${t.paidThrough}.`);
    return this.housingTick(day);
  },
  /** Leave a home: what was stored there goes into your Bag. */
  moveOut(homeId: HomeId): ActionResult<HousingState> {
    if (!tenancyOf(state, homeId)) return fail('not_owner', "You don't live there.");
    commit(vacate(state, homeId));
    return { ok: true, value: housingOf(state) };
  },
  /** Choose which of your homes you live in. */
  liveIn(homeId: HomeId): ActionResult<HousingState> {
    if (!tenancyOf(state, homeId)) return fail('not_owner', "You don't rent or own that home.");
    const housing = { ...housingOf(state), livingIn: homeId };
    commit(withHousing(state, housing));
    return { ok: true, value: housing };
  },
  /**
   * The game day has changed (or the game has loaded): start a new player's free first week, collect rent that is
   * due, warn when it cannot be paid and move the player out after the grace days. Safe to call often.
   */
  housingTick(day: number): ActionResult<RentEvent[]> {
    if (!Number.isInteger(day) || day < 1) return fail('invalid_amount', 'Invalid day.');
    let housing = housingOf(state);
    const events: RentEvent[] = [], gone: HomeId[] = [];
    let tenancies = housing.tenancies.map((t) => (t.since === 0 ? { ...t, since: day, paidThrough: day + 6 } : t));
    tenancies = tenancies.flatMap((t) => {
      const r = stepRent(t, day, (amount, due) => this.chargeOnce(rentKey(t.homeId, due), 'landlord_' + t.homeId, 'Landlord',
        `Weekly rent · ${HOMES[t.homeId].name}`, amount).ok);
      events.push(...r.events);
      if (!r.tenancy) gone.push(t.homeId);
      return r.tenancy ? [r.tenancy] : [];
    });
    housing = { ...housingOf(state), tenancies: [...tenancies, ...gone.map((id) => tenancyOf(state, id)!)] };
    let next = withHousing(state, housing);
    for (const id of gone) next = vacate(next, id);
    const changed = JSON.stringify(housingOf(next)) !== JSON.stringify(housingOf(state)) || next.home !== state.home;
    if (changed) commit(next);
    return { ok: true, value: events };
  },

  /** The game clock has moved on (game minutes from day 1): neighbours who have moved in since. */
  neighboursTick(now: number): ActionResult<Neighbour[]> {
    if (!Number.isFinite(now) || now < 0) return fail('invalid_amount', 'Invalid time.');
    const cur = neighboursOf(state), r = stepNeighbours(cur, now);
    if (r.arrived.length || cur.startedAt !== r.state.startedAt) commit({ ...state, neighbours: r.state });
    return { ok: true, value: r.arrived };
  },
  /** Answer a new neighbour's "Be friends?" (you can still make friends later after "Not now"). */
  answerNeighbour(id: string, answer: Exclude<FriendAnswer, 'pending'>): ActionResult<Neighbour> {
    const cur = neighboursOf(state), n = cur.list.find((x) => x.id === id);
    if (!n) return fail('unknown_item', 'That neighbour has not moved in.');
    if (n.answer === 'friend') return fail('already_owned', 'You are already friends.');
    const next = { ...n, answer };
    commit({ ...state, neighbours: { ...cur, list: cur.list.map((x) => (x.id === id ? next : x)) } });
    return { ok: true, value: next };
  },

  /** Copy of the whole state, for saving (gameplay/saveGame.ts). */
  snapshot(): EconomyState {
    return JSON.parse(JSON.stringify(state)) as EconomyState;
  },
  /** Restore a saved state after validating its shape; an invalid save leaves the state unchanged. */
  hydrate(saved: unknown): ActionResult<EconomyState> {
    if (!isEconomyState(saved)) return fail('invalid_state', 'The saved game could not be read.');
    const raw = JSON.parse(JSON.stringify(saved)) as Partial<EconomyState> & EconomyState;
    const bodyTypeId = raw.wardrobe?.bodyTypeId ?? 'male';
    const pillar = raw.pillar && Object.hasOwn(CAREER_PILLARS, raw.pillar) ? raw.pillar : 'celebrity';
    const baseW = starterWardrobe(bodyTypeId);
    const owned = ownedGarments(raw.outfitReceipts.map(receipt => receipt.outfitId), bodyTypeId);
    const equipped: EquippedClothes = {};
    for (const slot of ['top', 'bottom'] as const) {
      const id = raw.wardrobe.equipped?.[slot];
      if (id && owned.includes(id) && findOutfit(id)?.slot === slot) equipped[slot] = id;
    }
    const next: EconomyState = {
      ...raw,
      clout: Number.isFinite(raw.clout) ? Math.max(0, Math.round(raw.clout)) : 100,
      streetHeat: Number.isFinite(raw.streetHeat) ? Math.max(0, Math.min(100, Math.round(raw.streetHeat))) : 0,
      pillar,
      housing: savedHousing(raw),
      neighbours: savedNeighbours(raw.neighbours),
      origin: isOriginId(raw.origin) ? raw.origin : undefined,
      needs: isNeedsState(raw.needs) ? raw.needs : freshNeeds(Date.now()),
      gistFeed: Array.isArray(raw.gistFeed) && raw.gistFeed.length > 0
        ? raw.gistFeed.map((g) => (g && typeof g.headline === 'string' && typeof g.body === 'string'
          ? { ...g, headline: withCurrentText(g.headline), body: withCurrentText(g.body) }
          : g))
        : defaultGistFeed(),
      transactions: raw.transactions.map((t) => (t && typeof t === 'object'
        ? {
            ...t,
            senderName: typeof t.senderName === 'string' ? withCurrentText(t.senderName) : t.senderName,
            recipientName: typeof t.recipientName === 'string' ? withCurrentText(t.recipientName) : t.recipientName,
            description: typeof t.description === 'string' ? withCurrentText(t.description) : t.description,
          }
        : t)),
      wardrobe: {
        ...baseW,
        owned, equipped,
        skinTone: typeof raw.wardrobe?.skinTone === 'string' ? raw.wardrobe.skinTone : null,
        clothColor: null,
        filaEquipped: Boolean(raw.wardrobe?.filaEquipped),
        shadesEquipped: Boolean(raw.wardrobe?.shadesEquipped),
        chainEquipped: Boolean(raw.wardrobe?.chainEquipped),
      },
    };
    commit(withHousing(next, next.housing!));
    return { ok: true, value: state };
  },

  /**
   * Character creation: grants exactly the body type's three free starter outfits
   * (replacing any previous starters) and optionally selects one. Bought outfits are kept.
   * A body type without a supplied model is rejected, never swapped for another.
   */
  setupCharacter(bodyTypeId: BodyTypeId): ActionResult<WardrobeState> {
    const body = BODY_TYPES[bodyTypeId];
    if (!body || body.status !== 'ready') {
      return fail('body_unavailable', `${body?.label ?? 'That'} body type is not available yet: no rigged model has been supplied.`);
    }
    const starters = starterWardrobe(bodyTypeId);
    const bought = ownedGarments(state.outfitReceipts.map(r => r.outfitId), bodyTypeId);
    const wardrobe: WardrobeState = { ...starters, owned: bought };
    commit({ ...state, wardrobe });
    return { ok: true, value: wardrobe };
  },

  /**
   * DEV ONLY: lets developers test catalogue transactions for outfits whose garment
   * asset is still missing. Has no effect in production builds.
   */
  setCatalogueTesting(enabled: boolean) {
    if (!import.meta.env.DEV) return;
    catalogueTesting = enabled;
    commit({ ...state });
  },
  isCatalogueTesting: () => catalogueTesting,

  /**
   * DEV ONLY: adds test money to the wallet, for trying purchases (Wallet app, development builds). Recorded
   * as its own "Test top-up" transaction. Does nothing in production builds.
   */
  testTopUp(amount = TEST_TOP_UP): ActionResult<WalletTransaction> {
    if (!import.meta.env.DEV) return fail('invalid_amount', 'Test top-ups are only available in development builds.');
    if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) return fail('invalid_amount', 'Invalid amount.');
    const tx: WalletTransaction = { id: newId('tx_test'), senderId: 'test-funds', senderName: 'Test funds (development build)', recipientId: SELF_ID, recipientName: 'You', amount, timestamp: Date.now(), description: 'Test top-up (development build only)', status: 'completed' };
    commit({ ...state, balance: state.balance + amount, transactions: [tx, ...state.transactions] });
    return { ok: true, value: tx };
  },

  /** Buys an outfit once: validates catalogue, sale status, body fit, ownership and funds; one transaction + +25 Clout. */
  buyOutfit(outfitId: string): ActionResult<OutfitReceipt> {
    const outfit = findOutfit(outfitId);
    if (!outfit) return fail('unknown_item', 'That outfit is not in the catalogue.');
    if (state.wardrobe.owned.includes(outfitId)) return fail('already_owned', `You already own the ${outfit.name}.`);
    if (!outfit.forSale) return fail('not_for_sale', 'That outfit is not for sale.');
    if (outfit.asset.status !== 'ready' && !catalogueTesting) {
      return fail('coming_soon', `Coming soon: the ${outfit.name} can't be bought until its garment model is ready.`);
    }
    if (outfit.bodyTypeId !== state.wardrobe.bodyTypeId) return fail('incompatible_body', 'That outfit is made for a different body type.');
    if (outfit.price > state.balance) {
      return fail('insufficient_funds', `Not enough money: ₦${outfit.price.toLocaleString()} needed, ₦${state.balance.toLocaleString()} available.`);
    }
    const txId = newId('tx_outfit');
    const receipt: OutfitReceipt = {
      receiptId: newId('rcpt'),
      outfitId,
      outfitName: outfit.name,
      price: outfit.price,
      balanceAfter: state.balance - outfit.price,
      timestamp: Date.now(),
      transactionId: txId,
    };
    const tx: WalletTransaction = {
      id: txId,
      senderId: SELF_ID,
      senderName: 'You',
      recipientId: 'wardrobe_store',
      recipientName: CLOTHING_STORE_NAME,
      amount: outfit.price,
      timestamp: receipt.timestamp,
      description: `Clothing: ${outfit.name}`,
      status: 'completed',
    };
    const gist: GistPost = {
      id: newId('gist'),
      handle: '@NaijaGistLive',
      headline: `Fresh ${outfit.name} Drip Unlocked! ✨`,
      body: `Spotted stepping out of Wuse Threads in a crisp ${outfit.name}. Street clout +25 ⭐!`,
      tag: 'CLOUT',
      timestamp: 'Just now',
      cloutDelta: 25,
    };
    commit({
      ...state,
      balance: receipt.balanceAfter,
      clout: state.clout + 25,
      transactions: [tx, ...state.transactions],
      wardrobe: {
        ...state.wardrobe,
        owned: [...state.wardrobe.owned, outfitId],
      },
      outfitReceipts: [receipt, ...state.outfitReceipts],
      gistFeed: [gist, ...state.gistFeed].slice(0, 30),
    });
    return { ok: true, value: receipt };
  },

  /** Wearing a purchased garment changes its slot only. */
  selectOutfit(outfitId: string): ActionResult<SelectedOutfit> {
    const outfit = findOutfit(outfitId);
    if (!outfit || outfit.bodyTypeId !== state.wardrobe.bodyTypeId || !state.wardrobe.owned.includes(outfitId)) {
      return fail('not_owned', 'Buy this garment in the shop before wearing it.');
    }
    if (outfit.asset.status !== 'ready') return fail('coming_soon', 'This garment is unavailable.');
    const wardrobe = state.wardrobe;
    commit({ ...state, wardrobe: { ...wardrobe, equipped: { ...wardrobe.equipped, [outfit.slot]: outfit.id } } });
    return { ok: true, value: { outfitId, options: {} } };
  },

  removeGarment(slot: ClothingSlot) {
    const wardrobe = state.wardrobe;
    if (!wardrobe.equipped[slot]) return;
    const equipped = { ...wardrobe.equipped };
    delete equipped[slot];
    commit({ ...state, wardrobe: { ...wardrobe, equipped } });
  },

  /** Updates the live melanin skin tone override across all rigged GLB characters (null = baked original). */
  setSkinTone(skinTone: string | null) {
    commit({ ...state, wardrobe: { ...state.wardrobe, skinTone } });
  },

  /** Updates the live cloth/fabric color override across all rigged GLB characters (null = baked original). */
  setClothColor(clothColor: string | null) {
    commit({ ...state, wardrobe: { ...state.wardrobe, clothColor } });
  },

  /** Awards or deducts Clout (⭐), clamped >= 0. */
  addClout(amount: number, _reason?: string): number {
    if (!Number.isFinite(amount)) return state.clout;
    const nextClout = Math.max(0, Math.round(state.clout + amount));
    commit({ ...state, clout: nextClout });
    return nextClout;
  },

  /** Adjusts Street Heat (🔥), clamped to 0..100. */
  addHeat(amount: number, _reason?: string): number {
    if (!Number.isFinite(amount)) return state.streetHeat;
    const nextHeat = Math.max(0, Math.min(100, Math.round(state.streetHeat + amount)));
    commit({ ...state, streetHeat: nextHeat });
    return nextHeat;
  },

  /** Switches the player's active Power Pillar and returns the corresponding dynamic role title. */
  setPillar(pillar: CareerPillar): string {
    if (!(pillar in CAREER_PILLARS)) return roleTitleForPillar(state.pillar, state.clout);
    const spec = CAREER_PILLARS[pillar];
    const title = roleTitleForPillar(pillar, state.clout);
    const tagMap: Record<CareerPillar, GistTag> = {
      celebrity: 'CLOUT',
      politician: 'POLITICS',
      mogul: 'WHIP',
      cartel: 'CRIME',
      security: 'SCANDAL',
    };
    const gist: GistPost = {
      id: newId('gist'),
      handle: '@NaijaGistLive',
      headline: `${spec.badge} Power Shift: ${spec.label} Move in Abuja!`,
      body: `Word on the street: a rising ${title} just aligned with the ${spec.label} faction.`,
      tag: tagMap[pillar],
      timestamp: 'Just now',
    };
    commit({
      ...state,
      pillar,
      gistFeed: [gist, ...state.gistFeed].slice(0, 30),
    });
    return title;
  },

  /** Toggles 3D bone accessories (Fila cap, Celebrity shades, Cuban gold chain). */
  toggleAccessory(kind: 'fila' | 'shades' | 'chain'): boolean {
    const w = state.wardrobe;
    if (kind === 'fila') {
      const next = !w.filaEquipped;
      commit({ ...state, wardrobe: { ...w, filaEquipped: next } });
      return next;
    }
    if (kind === 'shades') {
      const next = !w.shadesEquipped;
      commit({ ...state, wardrobe: { ...w, shadesEquipped: next } });
      return next;
    }
    const next = !w.chainEquipped;
    commit({ ...state, wardrobe: { ...w, chainEquipped: next } });
    return next;
  },

  /** Publishes a new viral story to the AbujaOS NaijaGist feed. */
  postGist(input: { handle?: string; headline: string; body: string; tag: GistTag; cloutDelta?: number }): GistPost {
    const post: GistPost = {
      id: newId('gist'),
      handle: input.handle ?? '@NaijaGistLive',
      headline: input.headline,
      body: input.body,
      tag: input.tag,
      timestamp: 'Just now',
      ...(input.cloutDelta !== undefined ? { cloutDelta: input.cloutDelta } : {}),
    };
    commit({
      ...state,
      gistFeed: [post, ...state.gistFeed].slice(0, 30),
    });
    return post;
  },

  /**
   * A cash tip, handed over to one person (never thrown: scattering naira notes is an offence under the CBN Act s.21).
   * Deducts `amount` from the wallet, adds +15 Clout per ₦1,000 tipped, and posts to NaijaGist.
   */
  tipCash(amount = 1000, recipient: TipRecipient = STREET_TIP_RECIPIENT): ActionResult<{ transaction: WalletTransaction; cloutAdded: number; balanceAfter: number; cloutAfter: number }> {
    if (!Number.isInteger(amount) || amount <= 0) return fail('invalid_amount', 'Enter a valid tip amount.');
    if (amount > state.balance) {
      return fail('insufficient_funds', `Not enough Naira to tip: ₦${amount.toLocaleString()} needed, ₦${state.balance.toLocaleString()} available.`);
    }
    const cloutAdded = Math.max(1, Math.round((amount / 1000) * 15));
    const balanceAfter = state.balance - amount;
    const cloutAfter = state.clout + cloutAdded;
    const tx: WalletTransaction = {
      id: newId('tx_tip'),
      senderId: SELF_ID,
      senderName: 'You',
      recipientId: recipient.id,
      recipientName: recipient.name,
      amount,
      timestamp: Date.now(),
      description: `Cash tip for ${recipient.phrase}`,
      status: 'completed',
    };
    const gist: GistPost = {
      id: newId('gist'),
      handle: '@NaijaGistLive',
      headline: `🤝 Big Heart! ₦${amount.toLocaleString()} Tip for ${recipient.phrase}!`,
      body: `A ${roleTitleForPillar(state.pillar, cloutAfter)} tipped ${recipient.phrase}, hand to hand (+${cloutAdded} ⭐ Clout)!`,
      tag: 'CLOUT',
      timestamp: 'Just now',
      cloutDelta: cloutAdded,
    };
    commit({
      ...state,
      balance: balanceAfter,
      clout: cloutAfter,
      transactions: [tx, ...state.transactions],
      gistFeed: [gist, ...state.gistFeed].slice(0, 30),
    });
    return {
      ok: true,
      value: { transaction: tx, cloutAdded, balanceAfter, cloutAfter },
    };
  },

  /**
   * Restaurant order at the counter: validates every line (menu item, whole quantity
   * 1-10, at most 20 portions), the player's position and funds, then pays once.
   * Takeaway goes into the Bag; dine-in is served at an assigned table.
   * `orderKey` makes payment idempotent: a repeated submission of the same order is
   * refused and never charged twice (like a server Idempotency-Key).
   */
  placeRestaurantOrder(x: number, z: number, fulfilment: Fulfilment, lines: Record<string, number>, orderKey: string): ActionResult<OrderReceipt> {
    if (!orderKey) return fail('invalid_state', 'Missing order reference. Close the menu and try again.');
    const paid = state.paidOrderKeys[orderKey];
    if (paid) return fail('already_paid', `This order is already paid (receipt ${paid}).`);
    const entries = Object.entries(lines).filter(([, q]) => q !== 0);
    if (entries.length === 0) return fail('empty_basket', 'Choose at least one item.');
    if (fulfilment !== 'takeaway' && fulfilment !== 'dine_in') return fail('invalid_state', 'Choose takeaway or dine-in.');
    const priced: OrderReceipt['lines'] = [];
    for (const [itemId, quantity] of entries) {
      const item = RESTAURANT_MENU.find((i) => i.id === itemId);
      if (!item) return fail('unknown_item', 'An item in your order is not on the menu.');
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
        return fail('invalid_quantity', `Quantities must be whole numbers from 1 to ${MAX_QUANTITY}.`);
      }
      priced.push({ itemId, itemName: item.name, quantity, unitPrice: item.price, lineTotal: item.price * quantity });
    }
    const portions = priced.reduce((n, l) => n + l.quantity, 0);
    if (portions > MAX_ORDER_PORTIONS) return fail('invalid_quantity', `One order can have at most ${MAX_ORDER_PORTIONS} portions.`);
    if (distanceTo(x, z, RESTAURANT_COUNTER) > RESTAURANT_COUNTER.radius) return fail('too_far', 'Order at the counter.');
    if (fulfilment === 'dine_in' && activeDineIn()) {
      return fail('invalid_state', `Finish your meal at ${tableName(activeDineIn()!.tableId)} first, or order takeaway.`);
    }
    const total = priced.reduce((sum, l) => sum + l.lineTotal, 0);
    if (total > state.balance) {
      return fail('insufficient_funds', `Not enough money: ₦${total.toLocaleString()} needed, ₦${state.balance.toLocaleString()} available.`);
    }
    const tables = RESTAURANT_STATIONS.tables;
    const table = fulfilment === 'dine_in' ? tables[state.nextTable % tables.length] : undefined;
    const txId = newId('tx_food');
    const receipt: OrderReceipt = {
      receiptId: newId('rcpt'),
      shopId: RESTAURANT.id,
      lines: priced,
      total,
      balanceAfter: state.balance - total,
      timestamp: Date.now(),
      transactionId: txId,
      fulfilment,
      tableId: table?.id,
    };
    const tx: WalletTransaction = {
      id: txId,
      senderId: SELF_ID,
      senderName: 'You',
      recipientId: RESTAURANT.id,
      recipientName: RESTAURANT_NAME,
      amount: total,
      timestamp: receipt.timestamp,
      description: `${fulfilment === 'takeaway' ? 'Takeaway' : `Dine-in (${table!.name})`}: ${priced.map((l) => `${l.quantity} × ${l.itemName}`).join(', ')}`,
      status: 'completed',
    };
    const inventory = { ...state.inventory };
    let dineIn = state.dineIn;
    if (fulfilment === 'takeaway') {
      for (const l of priced) inventory[l.itemId] = (inventory[l.itemId] ?? 0) + l.quantity;
    } else {
      const order: DineInOrder = {
        orderId: newId('dine'),
        receiptId: receipt.receiptId,
        tableId: table!.id,
        remaining: Object.fromEntries(priced.map((l) => [l.itemId, l.quantity])),
        status: 'served',
        createdAt: receipt.timestamp,
      };
      dineIn = [order, ...state.dineIn];
    }
    commit({
      ...state,
      balance: receipt.balanceAfter,
      transactions: [tx, ...state.transactions],
      inventory,
      receipts: [receipt, ...state.receipts],
      dineIn,
      paidOrderKeys: { ...state.paidOrderKeys, [orderKey]: receipt.receiptId },
      nextTable: table ? state.nextTable + 1 : state.nextTable,
    });
    return { ok: true, value: receipt };
  },

  /** A night's sleep at home (I-05 `needs.sleep`): energy back by the hours slept. Free. */
  sleep(hours: number): ActionResult<NeedsState> {
    if (!Number.isFinite(hours) || hours <= 0) return fail('invalid_state', 'No time passed.');
    const needs = afterSleeping(state.needs ?? freshNeeds(Date.now()), hours, Date.now());
    commit({ ...state, needs });
    return { ok: true, value: needs };
  },

  /** Eats one portion of a dine-in item at its table. Each call removes exactly one portion. */
  eatAtTable(x: number, z: number, itemId: string): ActionResult<{ itemName: string; left: number; finished: boolean }> {
    const order = activeDineIn();
    if (!order) return fail('invalid_state', 'You have no food waiting at a table.');
    const table = RESTAURANT_STATIONS.tables.find((t) => t.id === order.tableId)!;
    const stand = toStreet(RESTAURANT, table.standX, table.standZ);
    if (distanceTo(x, z, stand) > table.radius + 0.4) return fail('too_far', `Your food is at ${table.name}.`);
    const left = order.remaining[itemId] ?? 0;
    const item = findItem(itemId);
    if (!item || left < 1) return fail('invalid_state', 'That has already been finished.');
    const remaining = { ...order.remaining, [itemId]: left - 1 };
    const finished = Object.values(remaining).every((n) => n === 0);
    const next: DineInOrder = { ...order, remaining, status: finished ? 'finished' : 'served' };
    commit({ ...state, needs: ate(itemId), dineIn: state.dineIn.map((o) => (o.orderId === order.orderId ? next : o)) });
    return { ok: true, value: { itemName: item.name, left: left - 1, finished } };
  },

  /** Eats or drinks one item from the Bag. Each call removes exactly one. */
  consumeItem(itemId: string): ActionResult<{ itemName: string; left: number }> {
    const item = findItem(itemId);
    if (!item) return fail('unknown_item', "That can't be used.");
    const have = state.inventory[itemId] ?? 0;
    if (have < 1) return fail('invalid_state', `You have no ${item.name} left.`);
    const inventory = { ...state.inventory };
    if (have === 1) delete inventory[itemId];
    else inventory[itemId] = have - 1;
    commit({ ...state, inventory, needs: ate(itemId) });
    return { ok: true, value: { itemName: item.name, left: have - 1 } };
  },

  /** Leaving the restaurant mid-meal: uneaten dine-in portions are packed into the Bag (nothing lost). */
  packLeftovers(): ActionResult<number> {
    const order = activeDineIn();
    if (!order) return fail('invalid_state', 'No meal in progress.');
    const inventory = { ...state.inventory };
    let packed = 0;
    for (const [itemId, n] of Object.entries(order.remaining)) {
      if (n > 0) {
        inventory[itemId] = (inventory[itemId] ?? 0) + n;
        packed += n;
      }
    }
    const next: DineInOrder = { ...order, remaining: Object.fromEntries(Object.keys(order.remaining).map((k) => [k, 0])), status: 'packed' };
    commit({ ...state, inventory, dineIn: state.dineIn.map((o) => (o.orderId === order.orderId ? next : o)) });
    return { ok: true, value: packed };
  },

  /** Flips the home lights (at the switch, owner only). */
  toggleLights(x: number, z: number): ActionResult<boolean> {
    if (state.home.ownerId !== SELF_ID) return fail('not_owner', "This isn't your home.");
    if (distanceTo(x, z, HOME_SWITCH) > HOME_SWITCH.radius) return fail('too_far', 'Use the light switch by the front door.');
    const lightsOn = !state.home.lightsOn;
    commit({ ...state, home: { ...state.home, lightsOn } });
    return { ok: true, value: lightsOn };
  },

  /**
   * Moves items from the Bag into home storage. Validates the item, a whole quantity
   * (1 or more), what you carry, the cupboard's capacity and your position, then moves
   * both sides in one update, so nothing is duplicated or lost.
   */
  depositToStorage(x: number, z: number, itemId: string, quantity: number, where: HomeId = 'no12'): ActionResult<{ itemName: string; stored: number; carried: number }> {
    const check = storageGuard(x, z, itemId, quantity, where);
    if (!check.ok) return check;
    const carried = state.inventory[itemId] ?? 0;
    if (quantity > carried) return fail('not_enough_items', `You only have ${carried} ${check.value.name} in your Bag.`);
    const store = storeOf(state, where);
    const used = Object.values(store.items).reduce((n, q) => n + q, 0);
    if (used + quantity > store.capacity) {
      return fail('storage_full', `The ${store.name} has room for ${store.capacity - used} more item${store.capacity - used === 1 ? '' : 's'}.`);
    }
    const inventory = { ...state.inventory, [itemId]: carried - quantity };
    if (inventory[itemId] === 0) delete inventory[itemId];
    const items = { ...store.items, [itemId]: (store.items[itemId] ?? 0) + quantity };
    commit(store.with(inventory, items));
    return { ok: true, value: { itemName: check.value.name, stored: items[itemId], carried: inventory[itemId] ?? 0 } };
  },

  /** Moves items from home storage back into the Bag (same checks, one update). */
  withdrawFromStorage(x: number, z: number, itemId: string, quantity: number, where: HomeId = 'no12'): ActionResult<{ itemName: string; stored: number; carried: number }> {
    const check = storageGuard(x, z, itemId, quantity, where);
    if (!check.ok) return check;
    const store = storeOf(state, where);
    const stored = store.items[itemId] ?? 0;
    if (quantity > stored) return fail('not_enough_items', `Only ${stored} ${check.value.name} in storage.`);
    const items = { ...store.items, [itemId]: stored - quantity };
    if (items[itemId] === 0) delete items[itemId];
    const inventory = { ...state.inventory, [itemId]: (state.inventory[itemId] ?? 0) + quantity };
    commit(store.with(inventory, items));
    return { ok: true, value: { itemName: check.value.name, stored: items[itemId] ?? 0, carried: inventory[itemId] } };
  },

  /** The slum room's bulb (at its switch by the door, while you rent or own the room). */
  toggleRoomLight(x: number, z: number): ActionResult<boolean> {
    if (!tenancyOf(state, 'slum_room')) return fail('not_owner', "This isn't your room.");
    const sw = roomToWorld(ROOM_STATIONS.lightSwitch.x, ROOM_STATIONS.lightSwitch.z);
    if (Math.hypot(x - sw.x, z - sw.z) > 1.4) return fail('too_far', 'Use the switch by the door.');
    const h = housingOf(state), roomLight = !h.roomLight;
    commit({ ...state, housing: { ...h, roomLight } });
    return { ok: true, value: roomLight };
  },

  /** Existing demo P2P transfer, now validated here. */
  sendMoney(recipient: string, amount: number): ActionResult<WalletTransaction> {
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount)) return fail('invalid_amount', 'Enter a whole amount above ₦0.');
    if (amount > state.balance) return fail('insufficient_funds', 'Not enough money.');
    const tx: WalletTransaction = {
      id: newId('tx_p2p'),
      senderId: SELF_ID,
      senderName: 'You',
      recipientId: 'rec_' + recipient,
      recipientName: recipient,
      amount,
      timestamp: Date.now(),
      description: 'Transfer to ' + recipient,
      status: 'completed',
    };
    commit({ ...state, balance: state.balance - amount, transactions: [tx, ...state.transactions] });
    return { ok: true, value: tx };
  },
};

export function useEconomy(): EconomyState {
  return useSyncExternalStore(economy.subscribe, economy.get, economy.get);
}

/** Inventory for display, including the job parcel while carried. */
export function inventoryList(s: EconomyState): InventoryEntry[] {
  const items: InventoryEntry[] = ALL_ITEMS.filter((i) => (s.inventory[i.id] ?? 0) > 0).map((i) => ({
    itemId: i.id,
    name: i.name,
    emoji: i.emoji,
    quantity: s.inventory[i.id],
  }));
  if (s.job?.state === 'collected') items.unshift({ itemId: 'parcel', name: "Sealed parcel (Mama Chidi's)", emoji: '📦', quantity: 1 });
  return items;
}

/** Next step and its world target for the active job (HUD, minimap, beacon). */
export function jobObjective(s: EconomyState, inNewDawn = false): { text: string; target: { s: number; u: number } | null } | null {
  switch (s.job?.state) {
    case 'accepted':
      return { text: "Collect the parcel at Mama Chidi's shop", target: DELIVERY_JOB.pickup };
    case 'collected':
      return { text: inNewDawn ? 'Deliver the parcel to the parcel desk' : 'Deliver the parcel to the plaza courier desk', target: DELIVERY_JOB.dropoff };
    default:
      return null;
  }
}

if (import.meta.env.DEV) {
  (window as unknown as { __economy: typeof economy }).__economy = economy;
}

/** Basket lines with prices for display. */
export function basketLines(s: EconomyState) {
  return Object.entries(s.basket)
    .map(([itemId, quantity]) => {
      const item = SHOP_CATALOGUE.find((i) => i.id === itemId);
      return item ? { item, quantity, lineTotal: item.price * quantity } : null;
    })
    .filter((l): l is { item: ShopItem; quantity: number; lineTotal: number } => !!l && l.quantity > 0);
}
export const basketTotal = (s: EconomyState) => basketLines(s).reduce((sum, l) => sum + l.lineTotal, 0);
export const basketCount = (s: EconomyState) => basketLines(s).reduce((sum, l) => sum + l.quantity, 0);
