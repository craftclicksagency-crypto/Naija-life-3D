import { useSyncExternalStore } from 'react';
import { WEATHER, clockText, newSky, readSky, setWeather, stepSky, type SkyState, type WeatherId } from './skyCore';

/**
 * The running game's clock and weather: one for the whole game, so it carries on when the player travels between worlds.
 * The world steps it while it is drawn (WorldSky.tsx), so it stands still while the game is paused or closed.
 */
let state: SkyState = newSky();
/** What screens show: changes every ten game minutes or with the weather, so they seldom redraw. */
export interface SkyNow { day: number; time: string; hour: number; weather: WeatherId; name: string }
const shown = (): SkyNow => {
  const m = Math.floor(state.minute / 10) * 10;
  // the name follows what is falling, not what is on its way
  const weather: WeatherId = state.air.rain > 0.12 ? (state.air.storm > 0.5 ? 'storm' : 'rain') : state.weather === 'rain' || state.weather === 'storm' ? 'cloudy' : state.weather;
  return { day: state.day, time: clockText(m), hour: m / 60, weather, name: WEATHER[weather].name };
};
let now = shown();
const listeners = new Set<() => void>();
const tell = () => {
  const next = shown();
  if (next.day === now.day && next.time === now.time && next.weather === now.weather) return;
  now = next; listeners.forEach((l) => l());
};

export const sky = {
  state: () => state,
  now: () => now,
  /** Moves on by real seconds of play. */
  step(seconds: number) { stepSky(state, seconds); tell(); },
  snapshot: (): SkyState => ({ ...state, air: { ...state.air } }),
  hydrate(raw: unknown) { state = readSky(raw); tell(); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useSky = () => useSyncExternalStore(sky.subscribe, sky.now, sky.now);

/** Development and device-test builds only: put the clock or the weather where a test or a picture needs it. */
export const SKY_TOOLS = !!import.meta.env?.DEV || import.meta.env?.MODE === 'android-perf';
export const skyTools = {
  set(hour?: number, weather?: WeatherId) { if (hour !== undefined) state.minute = ((hour % 24) + 24) % 24 * 60; if (weather) setWeather(state, weather); tell(); },
};
if (SKY_TOOLS && typeof window !== 'undefined') (window as unknown as { __naijaSky: unknown }).__naijaSky = { ...skyTools, state: sky.snapshot };
