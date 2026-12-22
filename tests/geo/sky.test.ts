import assert from 'node:assert/strict';
import test from 'node:test';
import { GAME_MINUTES_PER_SECOND, WEATHER, altitude, clockText, lookOf, moonTowards, newSky, readSky, setWeather, stepSky, sunTowards, type WeatherId } from '../../apps/client/src/engine/sky/skyCore.ts';

const at = (hour: number, weather: WeatherId = 'clear') => { const s = newSky(); s.minute = hour * 60; setWeather(s, weather); return lookOf(s); };
const bright = (c: number[]) => (c[0] + c[1] + c[2]) / 3;

test('the sun rises in the east, stands south at noon and sets in the west, at Abuja\'s times', () => {
  assert.ok(altitude(sunTowards(6 * 60)) < 0 && altitude(sunTowards(7 * 60)) > 0, 'sunrise between 6 and 7');
  assert.ok(altitude(sunTowards(18 * 60)) > 0 && altitude(sunTowards(19 * 60)) < 0, 'sunset between 18 and 19');
  assert.ok(sunTowards(8 * 60)[0] > 0 && sunTowards(16 * 60)[0] < 0, 'east, then west');
  const noon = sunTowards(745);
  assert.ok(noon[2] > 0 && Math.abs(altitude(noon) - (90 - 9.07 - 21.4)) < 0.1, 'south of overhead in December');
  for (const m of [0, 400, 900, 1300]) assert.ok(Math.abs(Math.hypot(...sunTowards(m)) - 1) < 1e-9 && Math.abs(Math.hypot(...moonTowards(m)) - 1) < 1e-9);
  assert.ok(altitude(moonTowards(0)) > 40, 'the moon is up at midnight');
});

test('a day takes 48 minutes of play and carries over midnight', () => {
  const s = newSky(); s.minute = 1439;
  stepSky(s, 2 / GAME_MINUTES_PER_SECOND);
  assert.equal(s.day, 2); assert.equal(clockText(s.minute), '00:01');
  assert.equal(1440 / GAME_MINUTES_PER_SECOND / 60, 48);
});

test('nights are darker than days, but never black, and the lamps follow', () => {
  const noon = at(12), night = at(0);
  assert.ok(bright(night.zenith) < 0.25 * bright(noon.zenith));
  assert.ok(night.moonlit && night.lightPower > 0.3 && night.fillPower > 0.4, 'the player can still see');
  assert.equal(noon.lamps, 0); assert.equal(night.lamps, 1); assert.equal(noon.stars, 0); assert.ok(night.stars > 0.9);
});

test('nothing jumps: every value changes a little at a time through the whole day', () => {
  const numbers = (o: object): number[] => Object.values(o).flatMap((v) => (typeof v === 'number' ? [v] : Array.isArray(v) ? v : []));
  for (const w of Object.keys(WEATHER) as WeatherId[]) {
    let last = at(0, w);
    for (let m = 1; m <= 1440; m++) {
      const now = at((m % 1440) / 60, w), a = numbers(last), b = numbers(now);
      // the light turns from sun to moon only while it gives none
      if (now.moonlit !== last.moonlit) assert.ok(now.lightPower < 0.02 && last.lightPower < 0.02, `${w} ${m}`);
      else a.forEach((v, i) => assert.ok(Number.isFinite(b[i]) && Math.abs(b[i] - v) < 0.12, `${w} at ${clockText(m)}: value ${i} went ${v} -> ${b[i]}`));
      last = now;
    }
  }
});

test('rain needs cloud first, comes in gradually, and leaves the road wet for a while', () => {
  for (const [id, w] of Object.entries(WEATHER)) {
    assert.ok(Math.abs(w.next.reduce((t, [, p]) => t + p, 0) - 1) < 1e-9, id);
    if (w.next.some(([n]) => WEATHER[n].air.rain > 0)) assert.ok(w.air.cloud > 0.6, `${id} goes to rain without clouds`);
  }
  const s = newSky(); setWeather(s, 'cloudy'); s.weather = 'rain'; s.left = 100;
  stepSky(s, 1); assert.ok(s.air.rain > 0 && s.air.rain < 0.1, 'no sudden downpour');
  for (let i = 0; i < 60; i++) stepSky(s, 1);
  assert.ok(s.air.rain > 0.55 && s.wet > 0.6);
  s.weather = 'clear'; s.left = 300; for (let i = 0; i < 60; i++) stepSky(s, 1);
  assert.ok(s.air.rain < 0.02 && s.wet > 0.2, 'dry sky, wet road');
});

test('the weather visits every kind over some weeks, the same way for the same seed', () => {
  const run = () => { const s = newSky(7), seen: string[] = []; for (let i = 0; i < 30 * 1440; i++) { const w = s.weather; stepSky(s, 2); if (s.weather !== w) seen.push(s.weather); } return seen; };
  const a = run();
  assert.deepEqual(a, run()); assert.deepEqual(new Set(a), new Set(Object.keys(WEATHER)));
});

test('a saved sky comes back; an old or broken save starts on the first morning', () => {
  const s = newSky(3); setWeather(s, 'rain'); stepSky(s, 500);
  const back = readSky(JSON.parse(JSON.stringify(s)));
  assert.equal(back.minute, s.minute); assert.equal(back.weather, s.weather); assert.equal(back.seed, s.seed); assert.equal(back.left, s.left);
  for (const bad of [undefined, null, 5, {}, { day: 1, minute: NaN, weather: 'clear' }, { day: 1, minute: 99999, weather: 'clear' }, { day: 1, minute: 5, weather: 'toString' }]) assert.deepEqual(readSky(bad), newSky());
});
