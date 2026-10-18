/**
 * Tests for the Overpass -> world converter. They run on SYNTHETIC test data (synthetic-overpass.mjs),
 * not on Wuse II.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld, clipPolyline } from './build-world.mjs';
import { SYNTHETIC_OVERPASS as overpass, SYNTHETIC_PARAMS as params } from './synthetic-overpass.mjs';
import { validateBuilt } from './validate-world.mjs';

test('roads are clipped to the window and widths are marked verified or estimated', () => {
  const { world, stats } = buildWorld(overpass, params, { retrievedUtc: '2026-01-02T00:00:00Z' });
  // Way 5 is wholly outside, so it yields no road.
  assert.ok(!world.roads.some((r) => r.osmId === 'way/5'));
  // Way 1 runs -250..0 but the window is +-150: clipped to -150..0.
  const w1 = world.roads.find((r) => r.osmId === 'way/1');
  assert.equal(w1.points[0][0], -150);
  assert.equal(w1.points.at(-1)[0], 0);
  // Width: tag verified, lanes estimated, class default estimated.
  assert.equal(world.roads.find((r) => r.osmId === 'way/3').widthConfidence, 'verified');
  assert.equal(world.roads.find((r) => r.osmId === 'way/3').width, 8);
  const lanes = world.roads.find((r) => r.osmId === 'way/1');
  assert.equal(lanes.widthConfidence, 'estimated');
  assert.ok(Math.abs(lanes.width - 13.2) < 1e-9);
  assert.equal(world.roads.find((r) => r.osmId === 'way/4').widthBasis, 'default for highway=tertiary');
  assert.equal(stats.widthTag, 1);
});

test('junctions are shared OSM nodes; a road split into two ways is not a junction', () => {
  const { world } = buildWorld(overpass, params);
  const names = world.junctions.map((j) => j.roads.slice().sort().join('+')).sort();
  assert.deepEqual(names, ['Alpha Street+Test Crescent', 'Beta Street+Test Crescent']);
  const alpha = world.junctions.find((j) => j.roads.includes('Alpha Street'));
  assert.ok(Math.abs(alpha.x - -80) < 0.01 && Math.abs(alpha.y) < 0.01);
});

test('building heights: tag verified, levels and default estimated; outside and relations are not guessed', () => {
  const { world, stats } = buildWorld(overpass, params);
  assert.equal(world.buildings.length, 3);
  const byId = Object.fromEntries(world.buildings.map((b) => [b.osmId, b]));
  assert.deepEqual([byId['way/10'].height, byId['way/10'].heightConfidence], [24, 'verified']);
  assert.deepEqual([byId['way/11'].height, byId['way/11'].heightConfidence], [5 * 3.2 + 1, 'estimated']);
  assert.equal(byId['way/12'].heightBasis, 'default (no height or levels in OSM)');
  assert.equal(stats.buildingRelationsSkipped, 1);
  assert.equal(stats.buildingsOutside, 1);
  assert.equal(byId['way/10'].footprint.length, 4, 'closing vertex dropped');
});

test('landmarks are named OSM places projected into the window', () => {
  const { world } = buildWorld(overpass, params);
  assert.equal(world.landmarks.length, 1);
  assert.equal(world.landmarks[0].name, 'Test Cafe');
  assert.ok(Math.abs(world.landmarks[0].x - 10) < 0.01 && Math.abs(world.landmarks[0].y - 30) < 0.01);
});

test('built world validates, reports junction order, and tampering is caught', () => {
  const { world } = buildWorld(overpass, params, { retrievedUtc: '2026-01-02T00:00:00Z' });
  const report = validateBuilt(world, params);
  assert.deepEqual(report.errors, []);
  const text = report.lines.join('\n');
  assert.match(text, /Junction order along Test Crescent/);
  assert.ok(text.indexOf('Alpha Street') < text.indexOf('Beta Street'), 'Alpha (x=-80) is met before Beta (x=60) travelling east');
  world.roads[0].points.push([999, 0]);
  assert.ok(validateBuilt(world, params).errors.some((e) => /outside the 150 m window/.test(e)));
});

test('clipPolyline splits a line that leaves and re-enters the window', () => {
  const parts = clipPolyline([[-200, 0], [200, 0], [200, 50], [-200, 50]], 100);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts[0], [[-100, 0], [100, 0]]);
  assert.deepEqual(parts[1], [[100, 50], [-100, 50]]);
});
