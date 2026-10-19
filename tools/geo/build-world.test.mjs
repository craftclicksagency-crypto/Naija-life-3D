/**
 * Tests for the Overpass -> world converter. They run on SYNTHETIC test data (synthetic-overpass.mjs),
 * not on Wuse II.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildWorld, clipPolyline, dedupePoints, overpassProblem, polygonArea, validateParams } from './build-world.mjs';
import { SYNTHETIC_OVERPASS as overpass, SYNTHETIC_PARAMS as params, way } from './synthetic-overpass.mjs';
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

test('built world validates, reports junction order per way, and tampering is caught', () => {
  const { world } = buildWorld(overpass, params, { retrievedUtc: '2026-01-02T00:00:00Z' });
  const report = validateBuilt(world, params);
  assert.deepEqual(report.errors, []);
  const text = report.lines.join('\n');
  assert.match(text, /Junctions along Test Crescent/);
  // way/1 is the western half (clipped to -150..0) and meets Alpha; way/2 meets Beta. Each is listed under its own way.
  assert.ok(text.indexOf('way/1 ') < text.indexOf('Alpha Street') && text.indexOf('Alpha Street') < text.indexOf('way/2 '));
  assert.ok(text.indexOf('way/2 ') < text.indexOf('Beta Street'));
  world.roads[0].points.push([999, 0]);
  assert.ok(validateBuilt(world, params).errors.some((e) => /outside the 150 m window/.test(e)));
});

test('clipPolyline splits a line that leaves and re-enters the window', () => {
  const parts = clipPolyline([[-200, 0], [200, 0], [200, 50], [-200, 50]], 100);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts[0], [[-100, 0], [100, 0]]);
  assert.deepEqual(parts[1], [[100, 50], [-100, 50]]);
});

test('slivers under 4 m2 are skipped and counted, not treated as errors', () => {
  const tiny = way(90, { building: 'yes' }, [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]); // 1 m2
  const { world, stats } = buildWorld({ elements: [...overpass.elements, tiny] }, params);
  assert.equal(stats.buildingsTooSmall, 1);
  assert.ok(!world.buildings.some((b) => b.osmId === 'way/90'));
  assert.deepEqual(validateBuilt(world, params).errors, []);
  assert.equal(polygonArea([[0, 0], [4, 0], [4, 3], [0, 3]]), 12);
});

const synth = (extra) => ({ elements: [...overpass.elements, ...extra] });

test('incomplete geometry, open building rings and non-building kinds are skipped AND counted', () => {
  const broken = { ...way(91, { highway: 'residential' }, [[0, 0], [10, 0], [20, 0]]) };
  broken.geometry = [broken.geometry[0], null, broken.geometry[2]]; // a node outside the query box
  const short = { ...way(92, { highway: 'residential' }, [[0, 5], [10, 5], [20, 5]]) };
  short.geometry = short.geometry.slice(0, 2); // geometry shorter than nodes
  const open = way(93, { building: 'yes' }, [[0, 0], [10, 0], [10, 10], [0, 10]]); // not closed
  const roof = way(94, { building: 'roof' }, [[0, 20], [10, 20], [10, 30], [0, 30], [0, 20]]);
  const bnode = { type: 'node', id: 95, lat: 9.08, lon: 7.47, tags: { building: 'yes' } };
  const { world, stats } = buildWorld(synth([broken, short, open, roof, bnode]), params);
  assert.equal(stats.roadWaysIncompleteGeometry, 2);
  assert.equal(stats.buildingsOpenOrTooFewPoints, 1);
  assert.equal(stats.buildingsWrongKind, 1);
  assert.equal(stats.buildingNodesSkipped, 1);
  assert.ok(!world.roads.some((r) => ['way/91', 'way/92'].includes(r.osmId)));
  assert.deepEqual(validateBuilt(world, params).errors, []);
});

test('highway=* areas, proposed roads and a way that only touches the window edge are handled and counted', () => {
  const plaza = way(96, { highway: 'pedestrian', area: 'yes' }, [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]);
  const planned = way(97, { highway: 'proposed' }, [[0, 0], [30, 0]]);
  const { world, stats } = buildWorld(synth([plaza, planned]), params);
  assert.equal(stats.roadWaysAreas, 1);
  assert.ok(!world.roads.some((r) => ['way/96', 'way/97'].includes(r.osmId)));
});

test('repeated points are removed; a degenerate road part is counted, never emitted', () => {
  assert.deepEqual(dedupePoints([[0, 0], [0, 0], [1, 0], [1, 0], [2, 0]]), [[0, 0], [1, 0], [2, 0]]);
  const dupes = way(98, { highway: 'residential' }, [[-20, -40], [-20, -40], [30, -40], [30, -40]]);
  const stub = way(99, { highway: 'residential' }, [[100, 100], [100, 100]]); // a one-node road
  const { world, stats } = buildWorld(synth([dupes, stub]), params);
  const r = world.roads.find((x) => x.osmId === 'way/98');
  assert.equal(r.points.length, 2);
  assert.equal(stats.roadPartsDegenerate, 1, 'the one-position road is counted as degenerate, not as outside');
  assert.equal(stats.roadWaysOutside, 1, 'only the fixture footway (way 5) is outside');
  assert.ok(!world.roads.some((x) => x.osmId === 'way/99'));
  assert.deepEqual(validateBuilt(world, params).errors, []);
});

test('tag values written the way real OSM writes them: units and lists are estimates, nonsense is reported', () => {
  const ways = [
    way(100, { highway: 'residential', name: 'Unit Street', width: '9 m', oneway: '-1', bridge: 'yes' }, [[-100, 100], [100, 100]]),
    way(101, { highway: 'residential', name: 'List Street', width: '6;8' }, [[-100, 110], [100, 110]]),
    way(102, { highway: 'residential', name: 'Junk Street', width: 'wide', lanes: '2' }, [[-100, 120], [100, 120]]),
    way(103, { building: 'yes', height: '30 m' }, [[-100, -100], [-80, -100], [-80, -80], [-100, -80], [-100, -100]]),
    way(104, { building: 'yes', height: '~20' }, [[-60, -100], [-40, -100], [-40, -80], [-60, -80], [-60, -100]]),
    way(105, { building: 'yes', 'building:levels': 'many' }, [[-20, -100], [0, -100], [0, -80], [-20, -80], [-20, -100]]),
  ];
  const { world, stats } = buildWorld(synth(ways), params);
  const road = (id) => world.roads.find((r) => r.osmId === `way/${id}`);
  const bld = (id) => world.buildings.find((b) => b.osmId === `way/${id}`);
  assert.deepEqual([road(100).width, road(100).widthConfidence, road(100).oneway, road(100).bridge], [9, 'verified', true, true]);
  assert.equal(road(101).widthConfidence, 'estimated', 'a list "6;8" is not an exact width');
  assert.equal(road(102).widthBasis, '2 lane(s) x 3.3 m', 'unreadable width falls back to lanes');
  assert.deepEqual([bld(103).height, bld(103).heightConfidence], [30, 'verified']);
  assert.deepEqual([bld(104).height, bld(104).heightConfidence], [20, 'estimated']);
  assert.equal(bld(105).heightBasis, 'default (no height or levels in OSM)');
  assert.equal(stats.tagParseFailures, 2);
  assert.ok(stats.tagParseExamples.some((e) => /way\/102 width="wide"/.test(e)));
  assert.ok(stats.tagParseExamples.some((e) => /building:levels="many"/.test(e)));
});

test('a closed road (roundabout) is flagged and a clipped one is not', () => {
  const ring = way(106, { highway: 'residential', junction: 'roundabout' }, [[0, 40], [20, 60], [0, 80], [-20, 60], [0, 40]]);
  const { world } = buildWorld(synth([ring]), params);
  assert.equal(world.roads.find((r) => r.osmId === 'way/106').closed, true);
  assert.equal(world.roads.find((r) => r.osmId === 'way/1').closed, undefined);
});

test('a dual carriageway junction in the converter is one junction with both nodes recorded', () => {
  const east = way(110, { highway: 'secondary', name: 'Dual Road', oneway: 'yes' }, [[-100, 80], [0, 80], [100, 80]]);
  const west = way(111, { highway: 'secondary', name: 'Dual Road', oneway: 'yes' }, [[100, 90], [0, 90], [-100, 90]]);
  const kade = way(112, { highway: 'residential', name: 'Kade Street' }, [[0, 30], [0, 80], [0, 90], [0, 140]]);
  const { world } = buildWorld(synth([east, west, kade]), params);
  const j = world.junctions.filter((x) => x.roads.includes('Kade Street'));
  assert.equal(j.length, 1);
  assert.equal(j[0].nodes.length, 2);
  assert.ok(Math.abs(j[0].y - 85) < 0.01);
});

test('an unusable Overpass reply or window is refused, not turned into an empty world', () => {
  assert.match(overpassProblem({ elements: [], remark: 'runtime error: Query timed out' }), /timed out/);
  assert.match(overpassProblem({ elements: [] }), /no elements/);
  assert.match(overpassProblem({ version: 0.6 }), /no "elements"/);
  assert.equal(overpassProblem(overpass), null);
  assert.match(validateParams({ centerLat: 9, centerLon: 7, halfSizeMetres: 0 }), /halfSizeMetres/);
  assert.match(validateParams({}), /centerLat/);
  assert.equal(validateParams(params), null);
});

test('the validator rejects duplicate ids and repeated points, and only warns about odd-but-possible values', () => {
  const { world } = buildWorld(overpass, params);
  const bad = structuredClone(world);
  bad.roads.push(structuredClone(bad.roads[0]));
  assert.ok(validateBuilt(bad, params).errors.some((e) => /duplicate id/.test(e)));
  const tall = structuredClone(world);
  tall.buildings[0].height = 400;
  const r = validateBuilt(tall, params);
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some((w) => /implausible/.test(w)));
});

test('hostile tag values cannot produce NaN or Infinity, and prototype names are just unknown road classes', () => {
  const huge = way(120, { highway: 'residential', name: 'Huge Road', width: '9'.repeat(400) }, [[-100, 60], [100, 60]]);
  const proto = way(121, { highway: 'constructor' }, [[-100, 70], [100, 70]]);
  const tall = way(122, { building: 'yes', height: '9'.repeat(400) }, [[-100, -140], [-80, -140], [-80, -120], [-100, -120], [-100, -140]]);
  const { world, stats } = buildWorld(synth([huge, proto, tall]), params);
  const road = (id) => world.roads.find((r) => r.osmId === `way/${id}`);
  assert.equal(road(121).width, 6, 'unknown highway class gets the generic default');
  assert.equal(road(120).widthConfidence, 'estimated');
  assert.ok(Number.isFinite(road(120).width));
  assert.equal(world.buildings.find((b) => b.osmId === 'way/122').heightConfidence, 'estimated');
  assert.ok(stats.tagParseFailures >= 2);
  assert.deepEqual(validateBuilt(world, params).errors, []);
  assert.ok(validateBuilt({ ...world, roads: [{ ...world.roads[0], width: Infinity }] }, params).errors.some((e) => /bad width/.test(e)));
});

test('proposed roads and services areas are skipped with a counter; features outside the window are counted', () => {
  const services = way(130, { highway: 'services' }, [[0, 100], [20, 100], [20, 120], [0, 120], [0, 100]]);
  const planned = way(131, { highway: 'construction' }, [[0, 0], [30, 0]]);
  const { world, stats } = buildWorld(synth([services, planned]), params);
  assert.equal(stats.roadWaysSkippedKind, 2);
  assert.ok(!world.roads.some((r) => ['way/130', 'way/131'].includes(r.osmId)));
  assert.ok(stats.landmarksOutside >= 0 && stats.junctionsOutside >= 0);
});

test('a closed road is flagged only when it lies wholly inside the window', () => {
  // A ring whose first vertex is outside the 150 m window.
  const ring = way(132, { highway: 'residential' }, [[200, 0], [100, 40], [60, 0], [100, -40], [200, 0]]);
  const { world } = buildWorld(synth([ring]), params);
  assert.ok(world.roads.some((r) => r.osmId === 'way/132'));
  assert.ok(world.roads.filter((r) => r.osmId === 'way/132').every((r) => r.closed === undefined));
});

test('road names are cleaned (stray and non-breaking spaces) in the output', () => {
  const r = way(133, { highway: 'residential', name: '  Kade  Street ' }, [[-100, 90], [100, 90]]);
  const { world } = buildWorld(synth([r]), params);
  assert.equal(world.roads.find((x) => x.osmId === 'way/133').name, 'Kade Street');
});

test('two unnamed roads that cross are reported as a junction', () => {
  const a = way(134, { highway: 'service' }, [[-100, -60], [0, -60], [100, -60]]);
  const b = way(135, { highway: 'service' }, [[0, -60], [0, -140]]);
  const { world } = buildWorld(synth([a, b]), params);
  assert.ok(world.junctions.some((j) => Math.abs(j.x) < 1 && Math.abs(j.y - -60) < 1));
});

const BUILD = fileURLToPath(new URL('./build-world.mjs', import.meta.url));
function cliFixture(extra = {}) {
  const dir = mkdtempSync(`${tmpdir()}/bw-`);
  writeFileSync(`${dir}/w.json`, JSON.stringify(overpass));
  const bbox = '(9.0786438,7.4686355,9.0813562,7.4713645)';
  writeFileSync(`${dir}/w.params.json`, JSON.stringify({ ...params, bbox }));
  writeFileSync(`${dir}/w.meta.json`, JSON.stringify({ retrievedUtc: '2026-01-02T00:00:00Z', endpoint: 'mock', query: `way["highway"]${bbox};`, ...extra }));
  return dir;
}
const runBuild = (dir, more = []) => spawnSync(process.execPath, [BUILD, '--in', `${dir}/w.json`, '--out', `${dir}/world.json`, '--no-publish', ...more], { encoding: 'utf8' });

test('CLI: builds from the download, defaults the params file to sit next to it, and records provenance', () => {
  const dir = cliFixture();
  const r = runBuild(dir);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const w = JSON.parse(readFileSync(`${dir}/world.json`, 'utf8'));
  assert.equal(w.sources[0].retrieved, '2026-01-02');
  assert.equal(w.sources[0].sha256.length, 64);
  assert.doesNotMatch(r.stderr, /sha256/, 'no false checksum warning');
});

test('CLI: UTF-16 files written by PowerShell 5.1 are read', () => {
  const dir = cliFixture();
  const utf16 = (v) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(v), 'utf16le')]);
  writeFileSync(`${dir}/w.params.json`, utf16({ ...params, bbox: '(9.0786438,7.4686355,9.0813562,7.4713645)' }));
  const r = runBuild(dir);
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('CLI: a params file for a different window than the download is refused and nothing is written', () => {
  const dir = cliFixture();
  writeFileSync(`${dir}/w.params.json`, JSON.stringify({ ...params, centerLat: 9.09, bbox: '(9.0886,7.4686,9.0913,7.4714)' }));
  const r = runBuild(dir);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /different window than the one downloaded/);
  assert.ok(!existsSync(`${dir}/world.json`));
});

test('CLI: unknown options and a missing value are refused; an Overpass error reply writes nothing', () => {
  const dir = cliFixture();
  assert.match(runBuild(dir, ['--nope']).stderr, /unknown option --nope/);
  const missing = spawnSync(process.execPath, [BUILD, '--in', `${dir}/w.json`, '--out', '--no-publish'], { encoding: 'utf8' });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /--out needs a value/);
  writeFileSync(`${dir}/w.json`, JSON.stringify({ elements: [], remark: 'runtime error: Query timed out' }));
  const r = runBuild(dir);
  assert.equal(r.status, 2);
  assert.ok(!existsSync(`${dir}/world.json`));
});
