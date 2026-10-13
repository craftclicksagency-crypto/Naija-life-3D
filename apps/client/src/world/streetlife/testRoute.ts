import { useSyncExternalStore } from 'react';
import { HEIGHTS, SPAWN, worldToStreet } from './layout';
import { PARKING_AISLES, SHOP } from './StreetContent';

/**
 * Optional exploration test route: walk to Mama Chidi's shop → cross the road →
 * explore the parking area → return to the starting point.
 *
 * Every step is a reachable marker on a walkable surface; completion is a real
 * position check in the street frame (distance from the marker in metres).
 */

export interface RouteStep {
  id: string;
  title: string;
  hint: string;
  /** Marker position in the street frame. */
  s: number;
  u: number;
  y: number;
  radius: number;
}

export const ROUTE_STEPS: RouteStep[] = [
  {
    id: 'shop',
    title: "Walk to Mama Chidi's shop",
    hint: 'Follow the left sidewalk back past the start to the green shop sign.',
    s: SHOP.s,
    u: SHOP.frontU + 1.3,
    y: HEIGHTS.sidewalkLeft,
    radius: 1.8,
  },
  {
    id: 'cross',
    title: 'Cross the road',
    hint: 'Cross both lanes to the far sidewalk (black-and-white kerb side).',
    s: SHOP.s + 4,
    u: 4.6,
    y: HEIGHTS.sidewalkRight,
    radius: 2.0,
  },
  {
    id: 'parking',
    title: 'Explore the parking area',
    hint: 'Walk up the right side and into the parking aisle by the shops.',
    s: PARKING_AISLES[0],
    u: 11.4,
    y: HEIGHTS.apron,
    radius: 1.8,
  },
  {
    id: 'return',
    title: 'Return to the starting point',
    hint: 'Cross back and return to where you started on the left sidewalk.',
    s: SPAWN.s,
    u: SPAWN.u,
    y: HEIGHTS.sidewalkLeft,
    radius: 1.8,
  },
];

export interface RouteState {
  active: boolean;
  step: number; // index into ROUTE_STEPS; === length when complete
  startedAt: number | null;
  completedAt: number | null;
  /** Distance (m) to the current marker, updated a few times per second. */
  distance: number | null;
}

let state: RouteState = { active: false, step: 0, startedAt: null, completedAt: null, distance: null };
const listeners = new Set<() => void>();
const set = (next: Partial<RouteState>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

export const testRoute = {
  get: () => state,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  start: () => set({ active: true, step: 0, startedAt: performance.now(), completedAt: null, distance: null }),
  stop: () => set({ active: false, step: 0, startedAt: null, completedAt: null, distance: null }),
  /** Advances when the player is within the current marker's radius. */
  update(x: number, z: number) {
    if (!state.active || state.step >= ROUTE_STEPS.length) return;
    const step = ROUTE_STEPS[state.step];
    const { s, u } = worldToStreet(x, z);
    const d = Math.hypot(s - step.s, u - step.u);
    if (d <= step.radius) {
      const next = state.step + 1;
      set({ step: next, distance: null, completedAt: next >= ROUTE_STEPS.length ? performance.now() : null });
    } else if (state.distance === null || Math.abs(state.distance - d) > 0.5) {
      set({ distance: d });
    }
  },
};

export function useTestRoute(): RouteState {
  return useSyncExternalStore(testRoute.subscribe, testRoute.get, testRoute.get);
}

export function currentRouteStep(s: RouteState): RouteStep | null {
  return s.active && s.step < ROUTE_STEPS.length ? ROUTE_STEPS[s.step] : null;
}
