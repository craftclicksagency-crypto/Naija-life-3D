/**
 * Needs and time (roadmap M1, interface I-05). Pure rules; actions.mjs stores the values in player_needs.
 *
 * Every value is 0-100. 100 is fully satisfied, except stress, where 100 is the worst.
 * Decay runs on the server's clock while time passes, with two limits (the pilot has no unattended offline penalties):
 *  - catch-up is bounded: at most MAX_CATCH_UP_HOURS are applied, however long the player was away;
 *  - decay alone never takes a need past the floor (stress past the ceiling). Only the player's own actions can.
 * A sleep is the player's own time skip: it changes only that player's needs, never a shared clock.
 *
 * The rates, start values and effects are PROVISIONAL game-design numbers, for the owner to set.
 */
export const NEEDS = Object.freeze(['energy', 'hunger', 'hygiene', 'comfort', 'health', 'social', 'stress', 'motivation']);
export const START = Object.freeze({ energy: 80, hunger: 70, hygiene: 80, comfort: 70, health: 90, social: 60, stress: 20, motivation: 70 });
/** Change per hour while time passes. Health does not decay by itself. */
export const RATE_PER_HOUR = Object.freeze({ energy: -4, hunger: -6, hygiene: -3, comfort: -1, health: 0, social: -1, stress: 1, motivation: -1 });
export const MAX_CATCH_UP_HOURS = 8;
export const FLOOR = 25;
export const STRESS_CEILING = 75;

const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));

/** The values at `nowMs`, from values last brought up to date at `asOfMs`. */
export function catchUp(values, asOfMs, nowMs) {
  const hours = Math.min(Math.max(0, nowMs - asOfMs) / 3_600_000, MAX_CATCH_UP_HOURS);
  const next = {};
  for (const need of NEEDS) {
    const v = values[need];
    const decayed = v + RATE_PER_HOUR[need] * hours;
    // decay stops at the floor (or ceiling), and never moves a value that is already past it
    next[need] = clamp(RATE_PER_HOUR[need] < 0 ? Math.max(decayed, Math.min(v, FLOOR))
      : RATE_PER_HOUR[need] > 0 ? Math.min(decayed, Math.max(v, STRESS_CEILING)) : v);
  }
  return next;
}

/** Adds each change in `effect` ({ need: delta }) and keeps every value within 0-100. */
export function apply(values, effect) {
  const next = { ...values };
  for (const [need, delta] of Object.entries(effect)) {
    if (!NEEDS.includes(need)) throw new TypeError('unknown need ' + need);
    next[need] = clamp(next[need] + delta);
  }
  return next;
}

/** What each self-care action does (provisional numbers). */
export const EFFECTS = Object.freeze({
  eat: (satiety) => ({ hunger: satiety, comfort: 2 }),
  sleep: (hours) => ({ energy: 12 * hours, stress: -3 * hours, motivation: 2 * hours }),
  wash: () => ({ hygiene: 100, comfort: 5 }),
});
