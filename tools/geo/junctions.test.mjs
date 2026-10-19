/** Junction detection and clustering on messy real-OSM shapes. SYNTHETIC ways only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { clusterJunctions, collectNodeUses, findJunctionNodes } from './junctions.mjs';

let wid = 1;
// pts: [[x, y, nodeId?]]; a node id is generated from the coordinates unless given, so ways sharing coordinates share nodes.
const nodeFor = (x, y) => `n${x}_${y}`;
const W = (pts, props = {}) => ({ id: props.id ?? wid++, name: props.name, highway: props.highway ?? 'residential', oneway: !!props.oneway, layer: props.layer ?? 0, nodes: pts.map(([x, y, id]) => id ?? nodeFor(x, y)), pts: pts.map(([x, y]) => [x, y]) });
const run = (ways, opts = {}) => {
  const raw = findJunctionNodes(collectNodeUses(ways));
  return { raw, clusters: clusterJunctions(raw, { roadWays: ways, ...opts }) };
};

test('a side street ending on a road makes a junction with both road labels', () => {
  const { raw } = run([W([[-50, 0], [0, 0], [50, 0]], { name: 'Main', highway: 'primary' }), W([[0, 0], [0, 80]], { name: 'Side' })]);
  assert.equal(raw.length, 1);
  assert.deepEqual(raw[0].roads.sort(), ['Main', 'Side']);
});

test('a road split into two ways, or changing class, is a continuation and not a junction', () => {
  assert.equal(run([W([[0, 0], [50, 0]], { name: 'Main', highway: 'primary' }), W([[50, 0], [100, 0]], { name: 'Main', highway: 'secondary' })]).raw.length, 0);
  assert.equal(run([W([[0, 0], [50, 0]], { highway: 'residential' }), W([[50, 0], [100, 0]], { highway: 'residential' })]).raw.length, 0);
});

test('footways, crossings, steps and tracks never create junctions', () => {
  const ways = [W([[-50, 0], [0, 0], [50, 0]], { name: 'Main', highway: 'primary' }), W([[0, 0], [0, 5]], { highway: 'footway' }), W([[0, 0], [5, 0]], { highway: 'steps' })];
  assert.equal(run(ways).raw.length, 0);
});

test('roads on different levels sharing a node are not connected, but a ramp end is', () => {
  const bridge = W([[-50, 0], [0, 0], [50, 0]], { name: 'Flyover', highway: 'primary', layer: 1 });
  const under = W([[0, -50], [0, 0], [0, 50]], { name: 'Underpass', highway: 'primary', layer: 0 });
  assert.equal(run([bridge, under]).raw.length, 0, 'both interior: grade separated');
  const ramp = W([[0, 0], [80, 0]], { name: 'Ramp', highway: 'primary_link', layer: 1 });
  assert.equal(run([under, ramp]).raw.length, 1, 'the ramp ends at the node: connected');
});

test('a chain of unnamed driveways every 10 m stays separate junctions (no runaway merging)', () => {
  const main = W(Array.from({ length: 13 }, (_, i) => [i * 10, 0]), { name: 'Main', highway: 'secondary' });
  const drives = Array.from({ length: 11 }, (_, i) => W([[(i + 1) * 10, 0], [(i + 1) * 10, 12]], { highway: 'service' }));
  const { raw, clusters } = run([main, ...drives]);
  assert.equal(raw.length, 11);
  assert.equal(clusters.length, 11);
});

const dual = (ys, extra = {}) => [
  W([[-100, ys[0]], [0, ys[0]], [100, ys[0]]], { name: 'Main', highway: 'secondary', oneway: true, ...(extra.first ?? {}) }),
  W([[100, ys[1]], [0, ys[1]], [-100, ys[1]]], { name: extra.secondName, highway: 'secondary', oneway: true }),
];

test('the two nodes where a side street crosses a dual carriageway are one junction', () => {
  const ways = [...dual([0, 10], { secondName: 'Main' }), W([[0, -80], [0, 0], [0, 10], [0, 90]], { name: 'Kade Street' })];
  const { raw, clusters } = run(ways);
  assert.equal(raw.length, 2);
  assert.equal(clusters.length, 1);
  assert.deepEqual(clusters[0].roads.sort(), ['Kade Street', 'Main']);
  assert.equal(clusters[0].nodes.length, 2);
});

test('it still merges when the second carriageway has no name tag, or the median is wide', () => {
  const unnamed = [...dual([0, 10], { secondName: undefined }), W([[0, -80], [0, 0], [0, 10], [0, 90]], { name: 'Kade Street' })];
  assert.equal(run(unnamed).clusters.length, 1, 'unnamed one-way second carriageway');
  const wide = [...dual([0, 24], { secondName: 'Main' }), W([[0, -80], [0, 0], [0, 24], [0, 90]], { name: 'Kade Street' })];
  assert.equal(run(wide).clusters.length, 1, '24 m median');
  const tooWide = [...dual([0, 40], { secondName: 'Main' }), W([[0, -80], [0, 0], [0, 40], [0, 90]], { name: 'Kade Street' })];
  assert.equal(run(tooWide).clusters.length, 2, '40 m apart is two junctions');
});

test('a side street that crosses the SAME road twice within 25 m (a zigzag) is not merged', () => {
  const main = W([[-100, 0], [0, 0], [10, 0], [100, 0]], { name: 'Main', highway: 'secondary' });
  const zig = W([[0, -50], [0, 0], [3, 8], [10, 0], [10, 50]], { name: 'Zig Street' });
  assert.equal(run([main, zig]).clusters.length, 2);
});

test('two different side streets close together stay separate', () => {
  const main = W([[-100, 0], [0, 0], [15, 0], [100, 0]], { name: 'Main', highway: 'secondary' });
  const a = W([[0, 0], [0, 80]], { name: 'Mofoti Street' });
  const b = W([[15, 0], [15, -80]], { name: 'Kumasi Crescent' });
  assert.equal(run([main, a, b]).clusters.length, 2);
});

test('same-named crossings 18 m apart merge, but a third 36 m away never joins (30 m diameter cap)', () => {
  const main = W([[-100, 0], [0, 0], [18, 0], [36, 0], [100, 0]], { name: 'Main', highway: 'secondary' });
  const s = (x) => W([[x, 0], [x, 60]], { name: 'Side' });
  const { clusters } = run([main, s(0), s(18), s(36)]);
  assert.equal(clusters.length, 2);
  assert.ok(Math.max(...clusters.map((c) => c.nodes.length)) <= 2);
});

test('decided by road ends, not names: unnamed or same-named roads that cross ARE a junction', () => {
  const a = W([[-50, 0], [0, 0], [50, 0]], { highway: 'service' });
  const b = W([[0, -50], [0, 0]], { highway: 'service' });
  assert.equal(run([a, b]).raw.length, 1, 'unnamed road ending on an unnamed road');
  const m1 = W([[-50, 0], [0, 0], [50, 0]], { name: 'Same Street' });
  const m2 = W([[0, 0], [0, 60]], { name: 'Same Street' });
  assert.equal(run([m1, m2]).raw.length, 1, 'a road ending on the interior of another road of the same name');
});

test('two ways joined end to end are a continuation even if the name or class changes', () => {
  assert.equal(run([W([[0, 0], [50, 0]], { name: 'Old Name', highway: 'primary' }), W([[50, 0], [100, 0]], { name: 'New Name', highway: 'secondary' })]).raw.length, 0, 'renamed road');
  assert.equal(run([W([[0, 0], [50, 0]], { name: 'Main', highway: 'primary' }), W([[50, 0], [100, 0]], { highway: 'primary', layer: 1 })]).raw.length, 0, 'unnamed bridge deck');
});

test('names differing only by case or odd spaces are one road for merging purposes', () => {
  const east = W([[-100, 0], [0, 0], [100, 0]], { name: 'Main  Road ', highway: 'secondary', oneway: true });
  const west = W([[100, 10], [0, 10], [-100, 10]], { name: 'main road', highway: 'secondary', oneway: true });
  const side = W([[0, -80], [0, 0], [0, 10], [0, 90]], { name: 'Kade Street' });
  const { raw, clusters } = run([east, west, side]);
  assert.equal(raw.length, 2);
  assert.equal(clusters.length, 1);
  assert.ok(clusters[0].roads.includes('Kade Street'), 'the NBSP is cleaned in the label');
});

test('a road that widens into a dual carriageway (or narrows back) is not a junction', () => {
  const single = W([[-100, 0], [0, 0]], { name: 'Main Road', highway: 'secondary' });
  const east = W([[0, 0], [100, 0]], { name: 'Main Road', highway: 'secondary', oneway: true });
  const west = W([[100, 10], [0, 0]], { name: 'Main Road', highway: 'secondary', oneway: true });
  assert.equal(run([single, east, west]).raw.length, 0);
  const fork = [W([[-100, 0], [0, 0]], { name: 'Fork Road' }), W([[0, 0], [100, 30]], { name: 'Fork Road' }), W([[0, 0], [100, -30]], { name: 'Fork Road' })];
  assert.equal(run(fork).raw.length, 1, 'a genuine fork of two-way roads still is');
});

test('junction.roads lists one road once, whatever the case, spacing or abbreviation of its name', () => {
  const east = W([[-100, 0], [0, 0], [100, 0]], { name: 'Aminu Kano Crescent', highway: 'secondary', oneway: true });
  const west = W([[100, 10], [0, 10], [-100, 10]], { name: 'aminu kano  Cres.', highway: 'secondary', oneway: true });
  const side = W([[0, -80], [0, 0], [0, 10], [0, 90]], { name: 'Kade Street' });
  const { clusters } = run([east, west, side]);
  assert.equal(clusters.length, 1);
  assert.deepEqual(clusters[0].roads, ['Aminu Kano Crescent', 'Kade Street']);
});

test('two different one-way side streets within 25 m are two junctions, not one', () => {
  const main = W([[-100, 0], [0, 0], [20, 0], [100, 0]], { name: 'Main', highway: 'secondary' });
  const aso = W([[0, 0], [0, 80]], { name: 'Aso Street', oneway: true });
  const kano = W([[20, 0], [20, 80]], { name: 'Kano Street', oneway: true });
  assert.equal(run([main, aso, kano]).clusters.length, 2);
});

test('ways laid over the same stretch are not a junction at every shared node, only where they part', () => {
  const nodes = Array.from({ length: 10 }, (_, i) => [i * 12 - 54, 0]);
  const main = W(nodes, { name: 'Main Road', highway: 'secondary' });
  const dup = W(nodes.slice(2, 8), { name: 'Main Road', highway: 'secondary' });
  assert.equal(run([main, dup]).raw.length, 0, 'identical stretch, ends join the road on both sides');
  const link = W([...nodes.slice(2, 6), [40, 30]], { highway: 'service' });
  assert.equal(run([main, link]).raw.length, 1, 'a service way snapped along four nodes then leaving: one junction where it leaves');
});

test('a single way that doubles back on itself (a cul-de-sac with a turning loop) has its fork', () => {
  const stem = [[0, -60], [0, -30], [0, 0]];
  const loop = [[0, 0], [20, 20], [0, 40], [-20, 20], [0, 0]];
  const nodes = [...stem, ...loop.slice(1)];
  const way = W(nodes, { name: 'Some Close', highway: 'residential' });
  const { raw } = run([way]);
  assert.equal(raw.length, 1);
  assert.deepEqual([raw[0].x, raw[0].y], [0, 0]);
});

test('every entry of a large roundabout is one junction, whatever the ring size', () => {
  const R = 45; // a 90 m ring, far beyond the 30 m cap for ordinary merging
  const ring = Array.from({ length: 16 }, (_, i) => [Math.round(R * Math.cos((i * Math.PI) / 8)), Math.round(R * Math.sin((i * Math.PI) / 8))]);
  const ringWay = { ...W([...ring, ring[0]], { name: 'Wuse Roundabout', highway: 'primary' }), roundabout: true };
  const arm = (i, name) => W([[Math.round(1.6 * ring[i][0]), Math.round(1.6 * ring[i][1])], ring[i]], { name });
  const { clusters } = run([ringWay, arm(0, 'North Road'), arm(4, 'East Road'), arm(8, 'South Road'), arm(12, 'West Road')]);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].nodes.length, 4);
  assert.ok(clusters[0].roads.includes('North Road') && clusters[0].roads.includes('West Road'));
});
