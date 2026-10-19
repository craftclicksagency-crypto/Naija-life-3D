import test from 'node:test';
import assert from 'node:assert/strict';
import { isOneway, layerOf, parseCount, parseMetres } from './osm-tags.mjs';

const close = (a, b) => Math.abs(a - b) < 1e-9;

test('plain metre values are exact, including a unit and a decimal comma', () => {
  for (const [raw, v] of [['12', 12], ['12 m', 12], ['12.5', 12.5], ['12,5', 12.5], ['7.5 metres', 7.5], ['9 meters', 9]]) {
    const r = parseMetres(raw);
    assert.ok(close(r.value, v) && r.exact === true, `${raw} -> ${JSON.stringify(r)}`);
  }
});

test('feet and inches are converted and still exact', () => {
  assert.ok(close(parseMetres('10 ft').value, 3.048));
  assert.ok(close(parseMetres("10'").value, 3.048));
  assert.ok(close(parseMetres('10\'6"').value, 10 * 0.3048 + 6 * 0.0254));
  assert.equal(parseMetres('10 ft').exact, true);
});

test('approximations and lists are readable but not exact (so they become estimates, not verified values)', () => {
  assert.deepEqual(parseMetres('~10'), { value: 10, exact: false });
  assert.deepEqual(parseMetres('>10'), { value: 10, exact: false });
  assert.deepEqual(parseMetres('12;14'), { value: 12, exact: false });
});

test('absent tags are null; unreadable tags are reported, not silently ignored', () => {
  assert.equal(parseMetres(undefined), null);
  assert.equal(parseMetres(''), null);
  for (const bad of ['abc', '1e1', '0', '-3', 'tall']) assert.equal(parseMetres(bad).unparseable, true, bad);
  assert.equal(parseMetres('abc').raw, 'abc');
});

test('counts: lists and ranges give the first number as an estimate; zero and text are unparseable', () => {
  assert.deepEqual(parseCount('3'), { value: 3, exact: true });
  assert.deepEqual(parseCount('3;4'), { value: 3, exact: false });
  assert.deepEqual(parseCount('2-3'), { value: 2, exact: false });
  assert.equal(parseCount('0').unparseable, true);
  assert.equal(parseCount('many').unparseable, true);
  assert.equal(parseCount(undefined), null);
});

test('every OSM spelling of one-way is recognised; layers default sensibly', () => {
  for (const v of ['yes', '1', 'true', '-1', 'reverse']) assert.equal(isOneway({ oneway: v }), true, v);
  for (const v of [undefined, 'no', '0']) assert.equal(isOneway({ oneway: v }), false, String(v));
  assert.equal(layerOf({ layer: '2' }), 2);
  assert.equal(layerOf({ bridge: 'yes' }), 1);
  assert.equal(layerOf({ tunnel: 'yes' }), -1);
  assert.equal(layerOf({}), 0);
});
