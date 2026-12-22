import { worldToStreet } from '../world/streetlife/layout';
import { toStreet } from '../world/buildings/enterable';
import { MAMA_CHIDI, SHOP_STATIONS } from '../world/buildings/mamaChidi';
import { RESTAURANT, RESTAURANT_STATIONS } from '../world/buildings/restaurant';
import { HOME_STATIONS, STARTER_HOME } from '../world/buildings/starterHome';
import { DELIVERY_JOB, EconomyState, SELF_ID, activeDineIn, basketCount, economy } from './demoEconomy';
import { ENTERABLE_VEHICLES, accessPointsWorld, vehicleOccupancy } from './vehicleOccupancy';
import { VEHICLE_MODELS_ACTIVE } from '../world/vehicles/vehicleAvailability';
import { placementById } from '../world/vehicles/vehiclePlacements';
import { activeLocationId } from '../world/activeLocation';
import { authoritativeGameClient } from './authoritativeGameClient';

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
  | { kind: 'home_storage' }
  | { kind: 'home_bedroom' }
  /** A place's service menu (places and interaction framework, gameplay/services.ts). */
  | { kind: 'service'; placeId: string }
  /** Flagship Wuse II & CBD venue panel (LandmarkPanel.tsx). */
  | { kind: 'landmark'; venueId: string }
  /** Luxury Auto Showroom direct Dealership shortcut. */
  | { kind: 'dealership' }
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
  run: (x: number, z: number) => InteractionOutcome | Promise<InteractionOutcome>;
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
  const { s, u } = worldToStreet(x, z);
  return [...registry.values()]
    .filter((i) => (i.location ?? 'abuja-estate') === loc)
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
  run: async (x, z) => {
    const job = economy.get().job;
    if (authoritativeGameClient.authenticated && job) {
      const positionResult = await authoritativeGameClient.updatePosition(x, z);
      if (!positionResult.ok) {
        return {
          toast: {
            ok: false,
            text: positionResult.message || 'Position synchronization failed.'
          }
        };
      }
      const r = await authoritativeGameClient.jobAction(job.attemptId, 'collect');
      if (r.ok) economy.applyServerJob(r.job);
      return { toast: { ok: r.ok, text: r.ok ? '📦 Parcel collected. Deliver it to the plaza courier desk.' : r.message } };
    }
    return { toast: { ok: false, text: 'Sign in to collect server jobs.' } };
  },
});
registerInteractable({
  id: 'job_deliver',
  label: () => 'Deliver parcel',
  icon: '📦',
  s: DELIVERY_JOB.dropoff.s,
  u: DELIVERY_JOB.dropoff.u,
  radius: DELIVERY_JOB.interactRadius,
  priority: 10,
  available: (e) => e.job?.state === 'collected',
  run: async (x, z) => {
    const job = economy.get().job;
    if (authoritativeGameClient.authenticated && job) {
      const positionResult = await authoritativeGameClient.updatePosition(x, z);
      if (!positionResult.ok) {
        return {
          toast: {
            ok: false,
            text: positionResult.message || 'Position synchronization failed.'
          }
        };
      }
      const r = await authoritativeGameClient.jobAction(job.attemptId, 'deliver');
      if (r.ok) economy.applyServerJob(r.job);
      return { toast: { ok: r.ok, text: r.ok ? `✓ Delivered! Wage paid (receipt in Wallet).` : r.message } };
    }
    return { toast: { ok: false, text: 'Sign in to deliver server jobs.' } };
  },
});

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
    if (authoritativeGameClient.authenticated) return (async () => {
      const next = !economy.get().home.lightsOn;
      const positionResult = await authoritativeGameClient.updatePosition(x, z);
      if (!positionResult.ok) {
        return {
          toast: {
            ok: false,
            text: positionResult.message || 'Position synchronization failed.'
          }
        };
      }
      const r = await authoritativeGameClient.setHomeLights(next);
      if (r.ok) economy.applyServerLights(r.lightsOn);
      return { toast: { ok: r.ok, text: r.ok ? (r.lightsOn ? '💡 Lights on.' : 'Lights off.') : r.message } };
    })();
    return { toast: { ok: false, text: 'Sign in to control server-owned home lights.' } };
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
      run: async (x, z) => {
        if (authoritativeGameClient.authenticated) {
          const authorization = await authoritativeGameClient.authorizeVehicle('enter', instanceId, x, z);
          if (!authorization.ok) return { toast: { ok: false, text: authorization.message } };
        }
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
    run: async () => {
      if (authoritativeGameClient.authenticated) {
        const authorization = await authoritativeGameClient.authorizeVehicle('exit', instanceId);
        if (!authorization.ok) return { toast: { ok: false, text: authorization.message } };
      }
      const r = vehicleOccupancy.exit();
      if (r.ok) return r.message === 'You got out of the car.' ? {} : { toast: { ok: true, text: r.message } };
      return r.reason === 'busy' ? {} : { toast: { ok: false, text: r.message } };
    },
  });
}
