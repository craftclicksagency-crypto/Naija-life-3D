/**
 * Wuse II Stage C.4-A.2: ramps that merge on either side of a deck. Two sites with left-side merges go through the same
 * design library and kit as the pilot: the made-up fixture (tools/geo/interchange-fixture.ts), which has a twin of every
 * ramp on the other side, and the pilot itself seen in a mirror, which turns all its merges into left-side ones on real
 * alignments and ground. Neither is a place in the game. The approved limits apply to both.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildInterchange, DAY_PARTS, KIT_PARTS, triangles, type InterchangeContract, type Lod } from '../../apps/client/src/world/infrastructure/bridgeKit.ts';
import { at, sectionsOf, surfaceY, type Sec } from '../../apps/client/src/world/infrastructure/contract.ts';
import { levelMap, standOn } from '../../apps/client/src/world/infrastructure/levels.ts';
import { buildContract } from '../../tools/geo/interchange-contract.ts';
import { distTo, type Way, type XZ } from '../../tools/geo/interchange-design.ts';
import { FIXTURE, FIXTURE_WAYS, fixtureWidth, flat } from '../../tools/geo/interchange-fixture.ts';
import { PILOT, pilotData } from '../../tools/geo/interchange-pilot.ts';
import { groundAt } from '../../tools/geo/terrain-sample.ts';

type Ground = (x: number, z: number) => number | null;
/** across its whole first section, a ramp's surface lies in its deck's: the largest difference, at 33 points */
function mouthStep(map: ReturnType<typeof levelMap>, first: Sec, deckWay: number) {
  let worst = 0, n = 0;
  for (let i = 1; i < 32; i++) { const o = first.a + ((first.b - first.a) * i) / 32, p = at(first, o, 0), s = [-0.02, 0.02].flatMap((d) => map.at(p[0] + first.uz * d, p[2] - first.ux * d)).find((q) => q.road === deckWay); if (s) { n++; worst = Math.max(worst, Math.abs(s.y - surfaceY(first, o))); } }
  return { worst, n };
}
function check(name: string, K: InterchangeContract, ways: Way[], width: (id: number) => number, ground: Ground) {
  const D = K.design, C = K as unknown as { audit: { minClearanceM: number; clearanceSamples: number; rampSamplesOverRoads: number; crossheadSamplesOverRoads: number }; belowRoads: { osmId: number }[]; ramps: { merge: { side: number; type: string; bridgeWay: number } }[] };
  const decks = K.decks.map((d) => sectionsOf(K, d.sections)), ramps = K.ramps.map((r) => sectionsOf(K, r.sections)), map = levelMap(K);
  const below = C.belowRoads.map((b) => ({ pts: ways.find((w) => w.id === b.osmId)!.pts, half: width(b.osmId) / 2 })), xz = (q: Sec, o: number): XZ => [q.x + q.ux * o, q.z + q.uz * o];
  // clearance, over the deck's real width on both sides
  let least = Infinity, n = 0;
  decks.forEach((sec, i) => { for (const q of sec) for (let o = q.a - D.barrierM; o <= q.b + K.decks[i].outerRightM - K.decks[i].roadHalfM; o += 0.5) { const p = xz(q, o); if (!below.some((b) => distTo(p, b.pts) <= b.half)) continue; n++; assert.equal(q.kind, 1); least = Math.min(least, q.y - D.deckDepthM - ground(...p)!); } });
  assert.ok(n > 300 && least >= 5.49, `${name}: ${least.toFixed(3)} m over ${n} points`);
  assert.equal(C.audit.rampSamplesOverRoads, 0); assert.equal(C.audit.crossheadSamplesOverRoads, 0);
  // gradients and steps
  for (const sec of [...decks, ...ramps]) for (let i = 0; i < sec.length; i++) {
    const j = sec.findIndex((q) => q.s >= sec[i].s + 2); if (j > 0) assert.ok(Math.abs(sec[j].y - sec[i].y) / (sec[j].s - sec[i].s) <= 0.061, `${name}: ${((sec[j].y - sec[i].y) / (sec[j].s - sec[i].s)).toFixed(4)} at ${sec[i].s}`);
    if (i) assert.ok(Math.abs(sec[i].y - sec[i - 1].y) <= 0.06 * (sec[i].s - sec[i - 1].s) + 0.004, `${name}: a step at ${sec[i].s}`);
  }
  // each ramp starts on its deck's own edge, on the side it belongs to, and then stays outside it
  K.ramps.forEach((r, i) => {
    const m = C.ramps[i].merge, k = K.decks.findIndex((d) => d.bridgeWay === m.bridgeWay), first = ramps[i][0];
    for (const [o, y] of [[first.a, first.ya], [0, first.y], [first.b, first.yb]]) {
      const p = xz(first, o); let best = Infinity, deckY = 0, off = 0;
      for (const q of decks[k]) { const al = Math.abs((p[0] - q.x) * q.uz - (p[1] - q.z) * q.ux), of = (p[0] - q.x) * q.ux + (p[1] - q.z) * q.uz; if (al < best) { best = al; off = of; deckY = surfaceY(q, of); } }
      assert.equal(Math.sign(off), m.side, `${name}: ramp ${r.osmIds} on its own side`); assert.ok(Math.abs(deckY - y) < 0.08, `${name}: ramp ${r.osmIds}: ${(deckY - y).toFixed(3)} m`);
    }
    const step = mouthStep(map, first, m.bridgeWay); assert.ok(step.n >= 25 && step.worst <= 0.03, `${name}: ramp ${r.osmIds}: a step of ${(step.worst * 100).toFixed(1)} cm at its mouth (${step.n} points)`);
    for (const q of ramps[i].slice(2, r.endsOnRamp ? -1 : undefined)) for (const o of [q.a + 0.15, 0, q.b - 0.15]) assert.ok(!map.at(...xz(q, o)).some((s) => s.road === m.bridgeWay), `${name}: ramp ${r.osmIds} at ${q.s} lies on the deck`);
    // and a car can drive it onto the deck: no gap in the surface
    let y = ramps[i].at(-1)!.y; const path: XZ[] = [...ramps[i]].reverse().map((q) => [q.x, q.z]); const dk = decks[k].reduce((a, q) => (Math.hypot(q.x - first.x, q.z - first.z) < Math.hypot(a.x - first.x, a.z - first.z) ? q : a)); path.push([dk.x, dk.z]);
    for (let p = 1; p < path.length; p++) for (let t = 0.1; t < 1; t += 0.1) { const s = standOn(map.at(path[p - 1][0] + (path[p][0] - path[p - 1][0]) * t, path[p - 1][1] + (path[p][1] - path[p - 1][1]) * t), null, y); assert.ok(s, `${name}: ramp ${r.osmIds} has a gap before ${path[p].map((v) => v.toFixed(1))}`); assert.ok(Math.abs(s.y - y) < 0.1); y = s.y; }
  });
  // the barrier opens only where a ramp joins; nothing crosses the walkway on the left
  K.decks.forEach((d, i) => { for (const q of decks[i]) if (q.lo) assert.ok(d.openings.some((o) => o.side === -1 && q.s >= o.from - 0.01 && q.s <= o.to + 0.01), `${name}: open on the left at ${q.s}`); });
  // the drawn kit
  for (const lod of [0, 1, 2] as Lod[]) {
    const M = buildInterchange(K, lod); assert.ok(triangles(M) < [20_000, 6_000, 1_500][lod], `${name} LOD${lod}: ${triangles(M)}`);
    for (const p of KIT_PARTS) { const m = M[p]; assert.ok(m.pos.every(Number.isFinite)); for (let k = 0; k < m.idx.length; k += 3) { const [a, b, c] = [0, 1, 2].map((j) => m.pos.slice(m.idx[k + j] * 3, m.idx[k + j] * 3 + 3)), e = b.map((v, j) => v - a[j]), f = c.map((v, j) => v - a[j]), x = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], L = Math.hypot(...x), N = m.nor.slice(m.idx[k] * 3, m.idx[k] * 3 + 3); assert.ok(L <= 1e-3 || (x[0] * N[0] + x[1] * N[1] + x[2] * N[2]) / L > -0.05, `${name} ${p} LOD${lod}: a triangle faces away`); } }
    if (lod === 0) for (const p of DAY_PARTS) for (let i = 0; i < M[p].pos.length; i += 3) { const [x, y, z] = M[p].pos.slice(i, i + 3); if (below.some((b) => distTo([x, z], b.pts) <= b.half)) assert.ok(y - ground(x, z)! >= 5.47, `${name}: ${p} hangs to ${(y - ground(x, z)!).toFixed(2)} m over the road`); }
  }
  return { decks, ramps };
}

test('ramps on both sides of one deck, leaving and joining, taper and square', () => {
  const { contract } = buildContract(FIXTURE, FIXTURE_WAYS, fixtureWidth, flat), K = contract as unknown as InterchangeContract;
  assert.deepEqual(contract.ramps.map((r) => `${r.merge.type} ${r.merge.side}`).sort(), ['square -1', 'square 1', 'taper -1', 'taper 1']);
  const { decks } = check('fixture', K, FIXTURE_WAYS, fixtureWidth, flat);
  assert.deepEqual(JSON.parse(JSON.stringify({ ...contract, generated: '' })), { ...JSON.parse(fs.readFileSync('apps/client/src/dev/bridgePilot/both-sides-fixture.json', 'utf8')), generated: '' }, 'the preview shows this contract');
  // the left side keeps a whole barrier, and the walkway on the right is untouched by left-side merges
  const left = K.decks[0].noses.find((n) => n.side === -1)!; assert.ok(decks[0].every((q) => Math.abs(q.s - left.s) > 1 || q.walk === 1));
  assert.ok(at(decks[0][0], 0, 0)[0] < 0);
});

test('the pilot in a mirror: every merge on the left, within the same limits', () => {
  const { ways, width } = pilotData(), mirrored = ways.map((w) => ({ ...w, pts: w.pts.map(([x, z]) => [-x, z] as XZ) })), ground: Ground = (x, z) => groundAt(-x, z);
  const { contract } = buildContract({ ...PILOT, name: 'TEST: the pilot in a mirror' }, mirrored, width, ground);
  assert.equal(contract.ramps.length, 4); assert.ok(contract.ramps.every((r) => r.merge.side === -1));
  assert.ok(contract.ramps.some((r) => r.endsOnRamp), 'including a ramp that ends on another');
  check('mirror', contract as unknown as InterchangeContract, mirrored, width, ground);
  assert.equal(contract.decks.flatMap((d) => d.crossingsM).length, 0, 'the walkways are not crossed');
});
