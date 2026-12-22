/**
 * The game's clock, sun and weather as plain numbers: no three.js, no React, so it is the same for both worlds, can be saved
 * with the game and is tested on its own (tests/geo/sky.test.ts).
 *
 * Nothing here adds or removes a light. Day, night and weather only change the values the worlds' existing lights, fog and
 * sky read, because a different number of lights makes three.js rebuild every lit shader (seconds on a Galaxy S7).
 */
export type WeatherId = 'clear' | 'cloudy' | 'rain' | 'storm' | 'harmattan';
export type RGB = [number, number, number];

/** What the air is doing, each 0 to 1. `sun`: how much of the sunlight gets through. */
export interface Air { cloud: number; rain: number; haze: number; dust: number; sun: number; storm: number }

/** ARTISTIC strengths; the kinds of weather are Abuja's: dry season with harmattan dust, rains with thunderstorms. */
export const WEATHER: Record<WeatherId, { name: string; air: Air; /** game minutes it lasts */ lasts: [number, number]; next: [WeatherId, number][] }> = {
  clear: { name: 'Clear', air: { cloud: 0.42, rain: 0, haze: 0, dust: 0, sun: 1, storm: 0 }, lasts: [240, 480], next: [['cloudy', 0.7], ['harmattan', 0.3]] },
  cloudy: { name: 'Cloudy', air: { cloud: 0.74, rain: 0, haze: 0.1, dust: 0, sun: 0.55, storm: 0 }, lasts: [120, 240], next: [['clear', 0.4], ['rain', 0.45], ['storm', 0.15]] },
  rain: { name: 'Rain', air: { cloud: 0.96, rain: 0.6, haze: 0.5, dust: 0, sun: 0.2, storm: 0 }, lasts: [90, 180], next: [['cloudy', 0.75], ['storm', 0.25]] },
  storm: { name: 'Thunderstorm', air: { cloud: 1, rain: 1, haze: 0.8, dust: 0, sun: 0.1, storm: 1 }, lasts: [60, 120], next: [['rain', 0.6], ['cloudy', 0.4]] },
  harmattan: { name: 'Harmattan', air: { cloud: 0.12, rain: 0, haze: 0.6, dust: 1, sun: 0.7, storm: 0 }, lasts: [180, 360], next: [['clear', 0.85], ['cloudy', 0.15]] },
};

/** One game minute is two seconds of play: a day and a night take 48 minutes. */
export const GAME_MINUTES_PER_SECOND = 0.5;
const DAY = 1440;

export interface SkyState {
  day: number;
  /** Minutes since midnight, with a fraction. */
  minute: number;
  weather: WeatherId;
  /** Game minutes until the weather changes. */
  left: number;
  air: Air;
  /** How wet the roads are, 0 to 1: they get wet in minutes and dry slowly. */
  wet: number;
  seed: number;
}

/** A new game starts on a clear morning, with the sun where Wuse II's approved morning light had it. */
export const newSky = (seed = 1): SkyState => ({ day: 1, minute: 640, weather: 'clear', left: 300, air: { ...WEATHER.clear.air }, wet: 0, seed: seed >>> 0 });

/** Small repeatable random number (mulberry32): the next seed and a value in [0, 1). */
function roll(seed: number): [number, number] {
  const s = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

const towards = (from: number, to: number, share: number) => from + (to - from) * share;

/** Moves time and weather on by `seconds` of play (changes `s` in place: it runs every frame). */
export function stepSky(s: SkyState, seconds: number) {
  const m = Math.max(0, seconds) * GAME_MINUTES_PER_SECOND;
  s.minute += m;
  while (s.minute >= DAY) { s.minute -= DAY; s.day++; }
  s.left -= m;
  if (s.left <= 0) {
    const [a, pick] = roll(s.seed), [b, length] = roll(a);
    s.seed = b;
    const options = WEATHER[s.weather].next;
    let sum = 0;
    s.weather = (options.find(([, p]) => (sum += p) > pick) ?? options[options.length - 1])[0];
    const [min, max] = WEATHER[s.weather].lasts;
    s.left = min + (max - min) * length;
  }
  // the air follows over about 20 game minutes (40 seconds of play), never in a jump
  const share = 1 - Math.exp(-m / 7), to = WEATHER[s.weather].air;
  for (const k of Object.keys(to) as (keyof Air)[]) s.air[k] = towards(s.air[k], to[k], share);
  s.wet = s.air.rain > 0.05 ? towards(s.wet, Math.min(1, s.air.rain * 1.6), 1 - Math.exp(-m / 8)) : s.wet * Math.exp(-m / 45);
}

/** Puts the weather in place at once (tests, pictures). */
export function setWeather(s: SkyState, weather: WeatherId) {
  s.weather = weather; s.left = WEATHER[weather].lasts[1]; s.air = { ...WEATHER[weather].air }; s.wet = Math.min(1, s.air.rain * 1.6);
}

/** A saved sky; anything missing or unreadable gives the new-game morning. */
export function readSky(raw: unknown): SkyState {
  const r = raw as Partial<SkyState> | null | undefined, fresh = newSky();
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!r || typeof r !== 'object' || !ok(r.day) || !ok(r.minute) || r.minute < 0 || r.minute >= DAY || !r.weather || !Object.hasOwn(WEATHER, r.weather)) return fresh;
  const longest = WEATHER[r.weather].lasts[1];
  return {
    day: Math.max(1, Math.floor(r.day)), minute: r.minute, weather: r.weather,
    left: ok(r.left) ? Math.min(longest, Math.max(0, r.left)) : longest,
    air: { ...WEATHER[r.weather].air }, wet: ok(r.wet) ? Math.min(1, Math.max(0, r.wet)) : 0, seed: ok(r.seed) ? r.seed >>> 0 : fresh.seed,
  };
}

export const clockText = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(Math.floor(minute % 60)).padStart(2, '0')}`;

// ------------------------------------------------------------------------------------------------ sun and moon
const RAD = Math.PI / 180;
/** Abuja's latitude, the sun's declination in late December, and solar noon by Nigerian clocks (about 12:25). */
const LATITUDE = 9.07 * RAD, DECLINATION = -21.4 * RAD, SOLAR_NOON = 745;

/** Direction towards a body with this declination and hour angle: x east, y up, z south. */
function bodyAt(hour: number, dec: number): RGB {
  const up = Math.sin(LATITUDE) * Math.sin(dec) + Math.cos(LATITUDE) * Math.cos(dec) * Math.cos(hour);
  const east = -Math.cos(dec) * Math.sin(hour);
  const north = Math.cos(LATITUDE) * Math.sin(dec) - Math.sin(LATITUDE) * Math.cos(dec) * Math.cos(hour);
  return [east, up, -north];
}
export const sunTowards = (minute: number): RGB => bodyAt(((minute - SOLAR_NOON) / DAY) * 2 * Math.PI, DECLINATION);
/** A full moon stands opposite the sun, so it is up all night. */
export const moonTowards = (minute: number): RGB => bodyAt(((minute - SOLAR_NOON) / DAY) * 2 * Math.PI + Math.PI, -DECLINATION);
export const altitude = (d: RGB) => Math.asin(Math.max(-1, Math.min(1, d[1]))) / RAD;

// ------------------------------------------------------------------------------------------------ what it looks like
export interface SkyLook {
  /** Sky colours as shown on screen (sRGB 0 to 1), from overhead down to the ground. */
  zenith: RGB; mid: RGB; horizon: RGB; ground: RGB;
  glow: RGB; cloudLit: RGB; cloudDark: RGB; cloud: number; stars: number;
  /** The one directional light: the sun, or the moon once the sun is well down. */
  moonlit: boolean; light: RGB; lightPower: number;
  /** Light from the whole sky. */
  fillSky: RGB; fillGround: RGB; fillPower: number; skyLight: number; exposure: number;
  /** Haze over distance, times the clear-day amount. */
  haze: number;
  /** Colour of things that are drawn without lighting (tree pictures). */
  unlit: RGB;
  /** 0 by day, 1 at night: street lamps, windows, headlights. */
  lamps: number;
}

const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
interface Key { alt: number; zenith: RGB; mid: RGB; horizon: RGB; light: RGB; power: number; sky: RGB; ground: RGB; fill: number; env: number; exposure: number; unlit: RGB; glow: RGB; lit: RGB; dark: RGB }
const key = (alt: number, [zenith, mid, horizon]: string[], light: string, power: number, [sky, ground]: string[], [fill, env, exposure]: number[], unlit: RGB, glow: string, [lit, dark]: string[]): Key =>
  ({ alt, zenith: hex(zenith), mid: hex(mid), horizon: hex(horizon), light: hex(light), power, sky: hex(sky), ground: hex(ground), fill, env, exposure, unlit, glow: hex(glow), lit: hex(lit), dark: hex(dark) });
/** By the sun's height in degrees. 50 is Wuse II's approved morning, 30 to 12 the estate's approved afternoon. */
const KEYS: Key[] = [
  key(-14, ['#070c1c', '#0e1730', '#18233d'], '#ff7a3c', 0, ['#4a62a0', '#20263a'], [1.15, 0.24, 1.3], [0.24, 0.29, 0.42], '#000000', ['#27314d', '#10182c']),
  key(-6, ['#16244a', '#34406c', '#5a5474'], '#ff7a3c', 0, ['#6a78ac', '#3a3644'], [0.95, 0.28, 1.25], [0.34, 0.36, 0.5], '#5a2c14', ['#665f80', '#2c3252']),
  key(-1, ['#3c5688', '#8c83a0', '#e8a06c'], '#ff7a3c', 0.15, ['#b4a8ba', '#6b5850'], [0.68, 0.45, 1.16], [0.64, 0.55, 0.56], '#8a4418', ['#eda985', '#6f6380']),
  key(4, ['#5f87b8', '#b3b5c4', '#f3c490'], '#ffa05c', 1.8, ['#d6cdc8', '#8c6c52'], [0.55, 0.62, 1.1], [0.86, 0.77, 0.67], '#7a5226', ['#ffdcb4', '#a5939a']),
  key(12, ['#7a9fc6', '#c3cbd2', '#f0dcbe'], '#ffc286', 3.3, ['#d6dde2', '#a07c58'], [0.55, 0.78, 1.08], [1, 0.94, 0.85], '#5c4a2c', ['#fff2de', '#b9b4b4']),
  key(30, ['#7aa0c8', '#bccbd8', '#e6e2d8'], '#ffe0b6', 3.5, ['#dfe7ee', '#ab8a64'], [0.54, 0.85, 1.08], [1, 0.98, 0.94], '#3a3626', ['#fffaf2', '#bcc2c8']),
  key(50, ['#6f9fcf', '#b5cde0', '#d8e3ea'], '#fff4e2', 2.8, ['#e8f1fa', '#b59a72'], [0.52, 0.85, 1.08], [1, 1, 1], '#2c2a22', ['#fcfdff', '#bcc7d1']),
];
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [towards(a[0], b[0], t), towards(a[1], b[1], t), towards(a[2], b[2], t)];
const scale = (c: RGB, k: number): RGB => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
const brightness = (c: RGB) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const GREY: RGB = [0.6, 0.64, 0.69], DUST: RGB = [0.88, 0.78, 0.62], MOON: RGB = [0.66, 0.76, 1];

export function lookOf(s: Pick<SkyState, 'minute' | 'air'>): SkyLook {
  const alt = altitude(sunTowards(s.minute)), { air } = s;
  let i = 1;
  while (i < KEYS.length - 1 && alt > KEYS[i].alt) i++;
  const a = KEYS[i - 1], b = KEYS[i], t = Math.max(0, Math.min(1, (alt - a.alt) / (b.alt - a.alt)));
  const c = (k: 'zenith' | 'mid' | 'horizon' | 'light' | 'sky' | 'ground' | 'unlit' | 'glow' | 'lit' | 'dark') => mixRGB(a[k], b[k], t);
  const n = (k: 'power' | 'fill' | 'env' | 'exposure') => towards(a[k], b[k], t);
  const horizon0 = c('horizon'), day = brightness(horizon0);
  // an overcast sky is one flat grey, darker the harder it rains; dust turns it pale brown. Both keep the hour's brightness
  const overcast = smooth(0.5, 1, air.cloud), dim = 1 - 0.3 * air.rain;
  const weather = (col: RGB) => mixRGB(mixRGB(col, scale(GREY, Math.max(0.2, day * 1.1) * dim), overcast * 0.88), scale(DUST, day * 1.05), air.dust * 0.75);
  const horizon = weather(horizon0), moonlit = alt < -6, night = 1 - smooth(-9, 4, alt);
  const through = moonlit ? Math.max(0.12, air.sun) : air.sun;
  return {
    zenith: weather(c('zenith')), mid: weather(c('mid')), horizon, ground: scale(horizon, 0.92),
    glow: scale(c('glow'), air.sun), cloudLit: mixRGB(c('lit'), scale(GREY, Math.max(0.26, day * 1.25) * dim), overcast * 0.85), cloudDark: mixRGB(c('dark'), scale(GREY, Math.max(0.15, day * 0.78) * dim), overcast * 0.85),
    cloud: air.cloud, stars: smooth(-5, -12, alt) * (1 - overcast) * (1 - 0.85 * air.dust),
    moonlit, light: moonlit ? MOON : mixRGB(c('light'), [1, 0.86, 0.66], air.dust * 0.5), lightPower: (moonlit ? 0.7 * smooth(-6, -12, alt) : n('power')) * through,
    fillSky: mixRGB(c('sky'), scale(GREY, Math.max(0.5, day) * 1.35), overcast * 0.5), fillGround: c('ground'), fillPower: n('fill') * (1 + 0.35 * overcast * (1 - night)),
    skyLight: n('env') * (1 - 0.3 * air.rain), exposure: n('exposure'),
    haze: 1 + 2.4 * air.haze + 3.2 * air.dust, unlit: scale(c('unlit'), 1 - 0.38 * overcast * dim),
    // lamps also come on under a black storm sky
    lamps: Math.max(night, 0.45 * smooth(0.5, 1, air.storm)),
  };
}
