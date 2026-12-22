/**
 * Hunger and energy on the client (roadmap M1, interface I-05; NED-01, NED-02), 22 Dec 2026.
 *
 * The same rules as the server's `apps/server/game/needs.mjs`, which becomes the authority when the game runs on the
 * server (I-05). tests/geo/needs.test.ts fails if a number here stops matching the server's. Only hunger and energy are
 * kept on the client for now: they are the two the player is cued about (NED-10). The other six needs stay on the server.
 *
 * 0-100, 100 is best. Time passes on the real clock, as on the server:
 *  - catch-up is bounded (MAX_CATCH_UP_HOURS), however long the player was away;
 *  - decay alone never takes a need below FLOOR. Only the player's own actions can.
 * The rates, start values and effects are PROVISIONAL game-design numbers for the owner to set.
 */
export type CueNeed = 'hunger' | 'energy';
export interface NeedsState { hunger: number; energy: number; /** When the values were last brought up to date (ms). */ asOf: number }

export const NEEDS_START: Readonly<Record<CueNeed, number>> = Object.freeze({ hunger: 70, energy: 80 });
export const NEEDS_RATE_PER_HOUR: Readonly<Record<CueNeed, number>> = Object.freeze({ hunger: -6, energy: -4 });
export const NEEDS_MAX_CATCH_UP_HOURS = 8;
export const NEEDS_FLOOR = 25;
/** Below this the HUD says so (NED-10: only the most useful hints). */
export const NEEDS_CUE_BELOW: Readonly<Record<CueNeed, number>> = Object.freeze({ hunger: 40, energy: 35 });

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));

export const freshNeeds = (now: number): NeedsState => ({ ...NEEDS_START, asOf: now });

/** The values at `now`. A clock that went backwards changes nothing. */
export function needsAt(n: NeedsState, now: number): NeedsState {
  const hours = Math.min(Math.max(0, now - n.asOf) / 3_600_000, NEEDS_MAX_CATCH_UP_HOURS);
  const decay = (k: CueNeed) => clamp(Math.max(n[k] + NEEDS_RATE_PER_HOUR[k] * hours, Math.min(n[k], NEEDS_FLOOR)));
  return { hunger: decay('hunger'), energy: decay('energy'), asOf: Math.max(n.asOf, now) };
}

/** Eating one portion: brought up to date, then its satiety added. */
export const afterEating = (n: NeedsState, satiety: number, now: number): NeedsState => {
  const c = needsAt(n, now);
  return { ...c, hunger: clamp(c.hunger + satiety) };
};
/** Sleeping `hours` (1-10, as on the server): +12 energy an hour. */
export const afterSleeping = (n: NeedsState, hours: number, now: number): NeedsState => {
  const c = needsAt(n, now);
  const h = Math.max(1, Math.min(10, Math.round(hours)));
  return { ...c, energy: clamp(c.energy + 12 * h) };
};

/**
 * How much hunger a portion restores (PROVISIONAL). Mama Chidi's stock and the Estate street's goods are the server's
 * numbers (`catalogue.mjs` MEALS). Iya Bisi's Kitchen is not on the server yet: its numbers are new here, set by the same
 * scale (a full plate about 55-60, a side about 20, a drink 3-5).
 */
export const SATIETY: Readonly<Record<string, number>> = Object.freeze({
  puff_puff: 15, meat_pie: 25, suya_wrap: 35, jollof_pack: 50, water: 3, zobo: 5, chapman: 5,
  bread: 30, noodles: 25, garri: 40, biscuits: 10, plantain_chips: 12, malt: 6, yoghurt: 8,
  r_jollof_chicken: 60, r_pounded_yam_egusi: 60, r_fried_rice_turkey: 60, r_goat_pepper_soup: 40, r_moi_moi: 20, r_dodo: 20, r_zobo: 5, r_water: 3,
});

export function isNeedsState(v: unknown): v is NeedsState {
  const n = v as NeedsState;
  return !!n && typeof n === 'object' && [n.hunger, n.energy, n.asOf].every((x) => typeof x === 'number' && Number.isFinite(x));
}
