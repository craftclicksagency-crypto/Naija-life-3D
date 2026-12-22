import { worldToStreet } from '../world/streetlife/layout';
import { toStreet } from '../world/buildings/enterable';
import { MAMA_CHIDI, SHOP_STATIONS } from '../world/buildings/mamaChidi';
import { RESTAURANT, RESTAURANT_STATIONS } from '../world/buildings/restaurant';
import { HOME_STATIONS, STARTER_HOME } from '../world/buildings/starterHome';
import { HOME_REST_SPOTS, ROOM_REST_SPOTS, homeRest } from './homeRest';
import { ROOM_STATIONS, roomToWorld, slumRoomFloor } from '../world/community/slumRoomPlan';
import type { HomeId } from './housing';
import { inputManager } from '../engine/input/InputManager';
import { sky } from '../engine/sky/sky';
import { romance } from './romance';
import { DELIVERY_JOB, EconomyState, SELF_ID, activeDineIn, basketCount, economy, housingOf, tenancyOf } from './demoEconomy';
import { ENTERABLE_VEHICLES, accessPointsWorld, vehicleOccupancy } from './vehicleOccupancy';
import { VEHICLE_MODELS_ACTIVE } from '../world/vehicles/vehicleAvailability';
import { placementById } from '../world/vehicles/vehiclePlacements';
import { activeLocationId } from '../world/activeLocation';
import { inCommunityBuilding, playerInCommunity, playerStreetPoint } from '../world/community/streetPoint';
import { PARCEL_DESK_POINT } from '../world/community/communityPlan';

/**
 * Reusable proximity interactions. Anything in the world (job points, shop
 * shelves, a counter, later a restaurant table or a front door) registers an
 * Interactable; the HUD shows the nearby, available ones with E/F keys and touch
 * buttons. Rules live in the gameplay stores, not here.
 */

export type OpenPanel =
  | { kind: 'shelf'; shelfId: string }
  | { kind: 'checkout' }
  | { kind: 'restaurant_order' }
  | { kind: 'restaurant_table' }
  | { kind: 'home_storage'; where?: HomeId }
  | { kind: 'home_bedroom' }
  /** A place's service menu (places and interaction framework, gameplay/services.ts). */
  | { kind: 'service'; placeId: string }
  /** Flagship Wuse II venue panel (LandmarkPanel.tsx). */
  | { kind: 'landmark'; venueId: string }
  /** A property's listing in the Estate app (its door, while it is for sale). */
  | { kind: 'estate'; listingId: string }
  /** Luxury Auto Showroom direct Dealership shortcut. */
  | { kind: 'dealership' }
  /** Talking to someone (ui/DialoguePanel.tsx). */
  | { kind: 'dialogue'; dialogueId: 'mama-chidi' }
  /** The full-screen map (e.g. the taxi rank: book a taxi there). */
  | { kind: 'map'; query?: string };
export interface InteractionOutcome {
  toast?: { ok: boolean; text: string };
  open?: OpenPanel;
}

export interface Interactable {
  id: string;
  label: (econ: EconomyState) => string;
  icon: string;
  s: number;
  u: number;
  radius: number;
  /** Higher first (E key), then nearer. */
  priority?: number;
  available?: (econ: EconomyState) => boolean;
  run: (x: number, z: number) => InteractionOutcome;
  /** Location the interactable belongs to (default: Abuja Estate, in its street frame s/u). */
  location?: string;
  /** World x/z position (geographic worlds); read on each query, so it may move (a driven car). */
  at?: () => [number, number];
}

const registry = new Map<string, Interactable>();

export function registerInteractable(i: Interactable) {
  registry.set(i.id, i);
  return () => {
    registry.delete(i.id);
  };
}

export function nearbyInteractables(x: number, z: number, econ: EconomyState): Interactable[] {
  const loc = activeLocationId();
  const { s, u } = playerStreetPoint(x, z);
  // New Dawn Community (H03): its home and shops are the estate's own buildings, so their stations answer there too
  const estateStations = inCommunityBuilding(x, z);
  return [...registry.values()]
    .filter((i) => (i.location ?? 'abuja-estate') === loc || (estateStations && !i.location && !i.at))
    .map((i) => {
      if (i.at) { const [ix, iz] = i.at(); return { i, d: Math.hypot(x - ix, z - iz) }; }
      return { i, d: Math.hypot(s - i.s, u - i.u) };
    })
    .filter(({ i, d }) => d <= i.radius && (i.available ? i.available(econ) : true))
    .sort((a, b) => (b.i.priority ?? 0) - (a.i.priority ?? 0) || a.d - b.d)
    .map(({ i }) => i);
}

// ---------------------------------------------------------------------------
// Delivery job points
// ---------------------------------------------------------------------------
registerInteractable({
  id: 'job_collect',
  label: () => 'Collect parcel',
  icon: '📦',
  s: DELIVERY_JOB.pickup.s,
  u: DELIVERY_JOB.pickup.u,
  radius: DELIVERY_JOB.interactRadius,
  priority: 10,
  available: (e) => e.job?.state === 'accepted',
  run: (x, z) => {
    const r = economy.collectParcel(x, z);
    return { toast: { ok: r.ok, text: r.ok ? `📦 Parcel collected. Deliver it to the ${playerInCommunity() ? 'parcel desk down the street' : 'plaza courier desk'}.` : r.message } };
  },
});
const deliverParcel: Interactable = {
  id: 'job_deliver',
  label: () => 'Deliver parcel',
  icon: '📦',
  s: DELIVERY_JOB.dropoff.s,
  u: DELIVERY_JOB.dropoff.u,
  radius: DELIVERY_JOB.interactRadius,
  priority: 10,
  available: (e) => e.job?.state === 'collected',
  run: (x, z) => {
    const r = economy.deliverParcel(x, z);
    return { toast: { ok: r.ok, text: r.ok ? `✓ Delivered! ₦${r.value.amount.toLocaleString()} wage paid (receipt in Wallet).` : r.message } };
  },
};
registerInteractable(deliverParcel);
// New Dawn Community's parcel desk: the same job and the same single payment
registerInteractable({ ...deliverParcel, id: 'job_deliver_new_dawn', location: 'wuse-2', at: () => [PARCEL_DESK_POINT.x, PARCEL_DESK_POINT.z] });

// ---------------------------------------------------------------------------
// Mama Chidi's shop stations (shelves and counter)
// ---------------------------------------------------------------------------
for (const shelf of SHOP_STATIONS.shelves) {
  registerInteractable({
    id: `shelf_${shelf.id}`,
    label: () => `Browse ${shelf.name.toLowerCase()}`,
    icon: '🛍️',
    ...toStreet(MAMA_CHIDI, shelf.x, shelf.z),
    radius: shelf.radius,
    priority: 5,
    run: () => ({ open: { kind: 'shelf', shelfId: shelf.id } }),
  });
}
// Mama Chidi at her counter: the first-day conversation and the first job (CAR-02, CAR-16). Hidden while the job's own
// "Collect parcel" step is the thing to do there, so the two buttons never crowd the counter.
registerInteractable({
  id: 'talk_mama_chidi',
  label: () => 'Talk to Mama Chidi',
  icon: '💬',
  ...toStreet(MAMA_CHIDI, SHOP_STATIONS.counter.x, SHOP_STATIONS.counter.z),
  radius: SHOP_STATIONS.counter.radius,
  priority: 8,
  available: (e) => e.job?.state !== 'accepted',
  run: () => ({ open: { kind: 'dialogue', dialogueId: 'mama-chidi' } }),
});
registerInteractable({
  id: 'shop_counter',
  label: (e) => (basketCount(e) > 0 ? `Pay at counter (${basketCount(e)})` : 'Counter'),
  icon: '🧾',
  ...toStreet(MAMA_CHIDI, SHOP_STATIONS.counter.x, SHOP_STATIONS.counter.z),
  radius: SHOP_STATIONS.counter.radius,
  priority: 4,
  run: () => ({ open: { kind: 'checkout' } }),
});

// ---------------------------------------------------------------------------
// Iya Bisi's Kitchen: order at the counter, eat at the assigned table
// ---------------------------------------------------------------------------
registerInteractable({
  id: 'restaurant_counter',
  label: () => 'Order food',
  icon: '🍽️',
  ...toStreet(RESTAURANT, RESTAURANT_STATIONS.counter.x, RESTAURANT_STATIONS.counter.z),
  radius: RESTAURANT_STATIONS.counter.radius,
  priority: 4,
  run: () => ({ open: { kind: 'restaurant_order' } }),
});
for (const table of RESTAURANT_STATIONS.tables) {
  registerInteractable({
    id: `restaurant_${table.id}`,
    label: (e) => {
      const left = Object.values(activeDineIn(e)?.remaining ?? {}).reduce((n, q) => n + q, 0);
      return `Eat at ${table.name} (${left} left)`;
    },
    icon: '🍛',
    ...toStreet(RESTAURANT, table.standX, table.standZ),
    radius: table.radius,
    priority: 6,
    // Only the table your dine-in order was served at.
    available: (e) => activeDineIn(e)?.tableId === table.id,
    run: () => ({ open: { kind: 'restaurant_table' } }),
  });
}

// ---------------------------------------------------------------------------
// Starter home: light switch and storage cupboard (owner only)
// ---------------------------------------------------------------------------
registerInteractable({
  id: 'home_lights',
  label: (e) => (e.home.lightsOn ? 'Turn lights off' : 'Turn lights on'),
  icon: '💡',
  ...toStreet(STARTER_HOME, HOME_STATIONS.lightSwitch.x, HOME_STATIONS.lightSwitch.z),
  radius: HOME_STATIONS.lightSwitch.radius,
  priority: 3,
  available: (e) => e.home.ownerId === SELF_ID,
  run: (x, z) => {
    const r = economy.toggleLights(x, z);
    return { toast: { ok: r.ok, text: r.ok ? (r.value ? '💡 Lights on.' : 'Lights off.') : r.message } };
  },
});
registerInteractable({
  id: 'home_storage',
  label: () => 'Open storage',
  icon: '🗄️',
  ...toStreet(STARTER_HOME, HOME_STATIONS.storage.x, HOME_STATIONS.storage.z),
  radius: HOME_STATIONS.storage.radius,
  priority: 5,
  available: (e) => e.home.ownerId === SELF_ID,
  run: () => ({ open: { kind: 'home_storage' } }),
});
registerInteractable({
  id: 'home_bed',
  label: () => 'Bedroom & Intimacy',
  icon: '🛏️',
  ...toStreet(STARTER_HOME, HOME_STATIONS.bed.x, HOME_STATIONS.bed.z),
  radius: HOME_STATIONS.bed.radius,
  priority: 5,
  available: (e) => e.home.ownerId === SELF_ID,
  run: () => ({ open: { kind: 'home_bedroom' } }),
});

// Starter home furniture: sit on the sofa or at the table, lie on the bed (poses made in code: gameplay/homeRest.ts)
for (const spot of HOME_REST_SPOTS) {
  registerInteractable({
    id: 'home_rest_' + spot.id,
    label: () => spot.label,
    icon: spot.icon,
    ...toStreet(STARTER_HOME, spot.stand.x, spot.stand.z),
    radius: 1.0,
    priority: 6,
    available: (e) => e.home.ownerId === SELF_ID && homeRest.resting() === null,
    run: () => { homeRest.request(spot); return {}; },
  });
  registerInteractable({
    id: 'home_getup_' + spot.id,
    label: () => (spot.pose === 'lie' ? 'Get up' : 'Stand up'),
    icon: '🧍',
    ...toStreet(STARTER_HOME, spot.seat.x, spot.seat.z),
    radius: 2.0,
    priority: 9,
    available: () => homeRest.resting() === spot,
    run: () => { inputManager.triggerAction('stand'); return {}; },
  });
}

// ---------------------------------------------------------------------------
// The rented room in New Dawn's slum (world/community/slumRoomPlan.ts): bulb, trunk, chair and mattress.
// Usable while the player rents or owns it, and only where it is drawn (its floor is known).
// ---------------------------------------------------------------------------
const roomPoint = (p: { x: number; z: number }) => (): [number, number] => { const w = roomToWorld(p.x, p.z); return [w.x, w.z]; };
const roomHeld = (e: EconomyState) => slumRoomFloor.y !== null && !!tenancyOf(e, 'slum_room');
registerInteractable({
  id: 'room_light', label: () => (housingOf(economy.get()).roomLight ? 'Turn the bulb off' : 'Turn the bulb on'), icon: '💡',
  s: 0, u: 0, radius: 1.2, priority: 3, location: 'wuse-2', at: roomPoint(ROOM_STATIONS.lightSwitch),
  available: roomHeld,
  run: (x, z) => { const r = economy.toggleRoomLight(x, z); return { toast: { ok: r.ok, text: r.ok ? (r.value ? '💡 Bulb on.' : 'Bulb off.') : r.message } }; },
});
registerInteractable({
  id: 'room_trunk', label: () => 'Open the trunk', icon: '🧳',
  s: 0, u: 0, radius: 1.3, priority: 5, location: 'wuse-2', at: roomPoint(ROOM_STATIONS.trunk),
  available: roomHeld,
  run: () => ({ open: { kind: 'home_storage', where: 'slum_room' } }),
});
for (const spot of ROOM_REST_SPOTS) {
  registerInteractable({
    id: 'home_rest_' + spot.id, label: () => spot.label, icon: spot.icon,
    s: 0, u: 0, radius: 1.0, priority: 6, location: 'wuse-2', at: roomPoint(spot.stand),
    available: (e) => roomHeld(e) && homeRest.resting() === null,
    run: () => { homeRest.request(spot); return {}; },
  });
  registerInteractable({
    id: 'home_getup_' + spot.id, label: () => (spot.pose === 'lie' ? 'Get up' : 'Stand up'), icon: '🧍',
    s: 0, u: 0, radius: 2.2, priority: 9, location: 'wuse-2', at: roomPoint(spot.seat),
    available: () => homeRest.resting() === spot,
    run: () => { inputManager.triggerAction('stand'); return {}; },
  });
}

// ---------------------------------------------------------------------------
// Sleep (Phase 02, 22 Dec 2026): lying on your own mattress or bed at night, sleep till 06:30. The game clock moves
// on (rent falls due as it would), and you wake rested.
// ---------------------------------------------------------------------------
export const WAKE_MINUTE = 6 * 60 + 30;
const night = () => { const h = sky.now().hour; return h >= 19 || h < 5; };
function sleepRun(): InteractionOutcome {
  const minutes = sky.passTo(WAKE_MINUTE);
  romance.restAndSleep();
  economy.sleep(minutes / 60);
  return { toast: { ok: true, text: `😴 You slept till ${sky.now().time} on day ${sky.now().day}. Rested.` } };
}
for (const spot of [...HOME_REST_SPOTS, ...ROOM_REST_SPOTS].filter((s) => s.pose === 'lie')) {
  const room = spot.home === 'slum_room';
  registerInteractable({
    id: 'home_sleep_' + spot.id, label: () => 'Sleep till morning', icon: '😴',
    ...(room ? { s: 0, u: 0, location: 'wuse-2', at: roomPoint(spot.seat) } : toStreet(STARTER_HOME, spot.seat.x, spot.seat.z)),
    radius: 2.2, priority: 8,
    available: (e) => homeRest.resting() === spot && night() && (room ? !!tenancyOf(e, 'slum_room') : e.home.ownerId === SELF_ID),
    run: sleepRun,
  });
}

// ---------------------------------------------------------------------------
// Vehicles: enter at the driver's door, exit while seated (configured instances only)
// ---------------------------------------------------------------------------
for (const instanceId of VEHICLE_MODELS_ACTIVE ? ENTERABLE_VEHICLES : []) {
  const p = placementById(instanceId);
  if (!p) continue;
  for (const a of accessPointsWorld(instanceId)) {
    const st = worldToStreet(a.world.x, a.world.z);
    registerInteractable({
      id: `vehicle_enter_${instanceId}_${a.id}`,
      label: () => 'Enter car',
      icon: '🚗',
      s: st.s,
      u: st.u,
      radius: a.reach,
      priority: 7,
      available: () => !vehicleOccupancy.get().occupied,
      run: (x, z) => {
        const r = vehicleOccupancy.enter(instanceId, x, z);
        if (r.ok) return { toast: { ok: true, text: `${r.message} Driving isn't available yet.` } };
        return r.reason === 'busy' ? {} : { toast: { ok: false, text: r.message } };
      },
    });
  }
  registerInteractable({
    id: `vehicle_exit_${instanceId}`,
    label: () => 'Exit car',
    icon: '🚪',
    s: p.s,
    u: p.u,
    radius: 5,
    priority: 20,
    available: () => vehicleOccupancy.get().occupied?.instanceId === instanceId,
    run: () => {
      const r = vehicleOccupancy.exit();
      if (r.ok) return r.message === 'You got out of the car.' ? {} : { toast: { ok: true, text: r.message } };
      return r.reason === 'busy' ? {} : { toast: { ok: false, text: r.message } };
    },
  });
}
