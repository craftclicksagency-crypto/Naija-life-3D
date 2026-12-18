/**
 * Wuse II Stage C.4-A.2: the pilot as an engine will use it. Walks, drives and looks up heights through the reference
 * reader of the contract (apps/client/src/world/infrastructure/levels.ts), and checks the level-of-detail rule and the
 * closed ramp. No physics: the bridge is not in play.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildInterchange, LOD_SPEC, type InterchangeContract, type Lod } from '../../apps/client/src/world/infrastructure/bridgeKit.ts';
import { at, sectionAt, sectionsOf, surfaceY, type Sec } from '../../apps/client/src/world/infrastructure/contract.ts';
import { levelMap, standOn } from '../../apps/client/src/world/infrastructure/levels.ts';
import { distanceTo, footprint, LOD_BAND, lodFor } from '../../apps/client/src/world/infrastructure/lod.ts';
import { groundAt } from '../../tools/geo/terrain-sample.ts';
import { analyse } from '../../tools/geo/wuse2-connectivity.ts';
import { closedWays, effectOfClosing } from '../../tools/geo/closed-roads.ts';

const read = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
const K = read('data/geo/interchange-pilot-ab-nae.json') as InterchangeContract, D = K.design, map = levelMap(K);
const DECKS = K.decks.map((d) => sectionsOf(K, d.sections)), RAMPS = K.ramps.map((r) => sectionsOf(K, r.sections));
const xz = (q: Sec, o: number) => { const p = at(q, o, 0); return [p[0], p[2]] as const; };

/** follow points a few centimetres apart, staying on whatever surface is underfoot; the largest change of height per step */
function travel(points: (readonly [number, number])[], y0: number, what: string, kinds?: string[]) {
  let y = y0, worst = 0;
  for (const [x, z] of points) {
    const s = standOn(map.at(x, z), groundAt(x, z), y);
    assert.ok(s, `${what}: nothing underfoot at ${x.toFixed(2)}, ${z.toFixed(2)}`);
    if (kinds) assert.ok(s.on && kinds.includes(s.on.kind), `${what}: off the surface at ${x.toFixed(2)}, ${z.toFixed(2)} (${s.on?.kind ?? 'ground'})`);
    worst = Math.max(worst, Math.abs(s.y - y)); y = s.y;
  }
  return { y, worst };
}
const between = (a: readonly [number, number], b: readonly [number, number], step = 0.1) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * (i + 1)) / n, a[1] + ((b[1] - a[1]) * (i + 1)) / n] as const); };

/** across its whole first section, a ramp's surface lies in its deck's: the largest difference, at 33 points */
function mouthStep(map: ReturnType<typeof levelMap>, first: Sec, deckWay: number) {
  let worst = 0, n = 0;
  for (let i = 1; i < 32; i++) { const o = first.a + ((first.b - first.a) * i) / 32, p = at(first, o, 0), s = [-0.02, 0.02].flatMap((d) => map.at(p[0] + first.uz * d, p[2] - first.ux * d)).find((q) => q.road === deckWay); if (s) { n++; worst = Math.max(worst, Math.abs(s.y - surfaceY(first, o))); } }
  return { worst, n };
}

test('a pedestrian walks each deck from tie-in to tie-in, over every crossing, with no kerb to climb', () => {
  K.decks.forEach((d, i) => {
    const sec = DECKS[i], w = D.barrierM + D.walkwayM / 2, stops: (readonly [number, number])[] = [], noses = d.noses.filter((n) => (n.side ?? 1) > 0);
    const s0 = Math.max(d.tieInM.start, ...d.openings.filter((o) => o.from <= d.tieInM.start).map((o) => o.to)) + 0.05; // a ramp's mouth at the very start is crossed on the ground
    for (let s = s0; s < d.tieInM.end - 0.05; s += 0.25) {
      const n = noses.find((x) => Math.abs(s - (x.s - x.dir * 1.6)) < 0.125);
      const near = noses.some((x) => (x.s - s) * x.dir > -0.3 && (x.s - s) * x.dir < 1.6); // between the middle of a crossing and its nose: on the inner line
      const q = sectionAt(sec, s);
      if (n) { const a = xz(q, q.b + w), b = xz(q, d.roadHalfM + w); stops.push(...(n.dir > 0 ? [a, b] : [b, a])); } else stops.push(xz(q, near ? d.roadHalfM + w : q.b + w));
    }
    const path = stops.flatMap((p, k) => (k ? between(stops[k - 1], p) : [p]));
    const r = travel(path, map.at(...path[0]).find((x) => x.kind === 'walkway')!.y, `walkway of ${d.bridgeWay}`, ['road', 'walkway']);
    assert.ok(path.length > 3000, `${path.length} steps`);
    assert.ok(r.worst <= 0.025, `${d.bridgeWay}: largest step ${(r.worst * 100).toFixed(1)} cm`);
  });
});

test('dropped kerbs: level with the road at every crossing, 1 in 12 or gentler, full height elsewhere', () => {
  K.decks.forEach((d, i) => {
    assert.ok(d.crossingsM!.length >= 1);
    for (const q of DECKS[i]) {
      const away = Math.min(...d.crossingsM!.map(([p, r]) => Math.max(p - q.s, q.s - r)));
      if (away <= 0.01) assert.equal(q.wk, 0, `${d.bridgeWay} at ${q.s}`); else if (away >= D.kerbRampM - 0.01) assert.equal(q.wk, D.walkwayKerbM); else assert.ok(q.wk! > 0 && q.wk! < D.walkwayKerbM);
    }
  });
  assert.ok(D.walkwayKerbM / D.kerbRampM <= 1 / 12);
});

test('a car keeps its level: over the deck, under it, and from a ramp onto the deck and back', () => {
  const run = (sec: Sec[], o = 0) => { const l: (readonly [number, number])[] = []; for (let s = sec[0].s + 0.02; s < sec.at(-1)!.s - 0.02; s += 0.5) l.push(xz(sectionAt(sec, s), o)); return l; };
  DECKS.forEach((sec, i) => {
    // (in the first and last 4 m the deck lies in the ground road's own surface, and either may be on top by a few centimetres)
    const all = run(sec), mid = all.filter((_, n) => n * 0.5 > 4 && (all.length - n) * 0.5 > 4), y0 = map.at(...mid[0]).find((x) => x.kind === 'road')!.y;
    for (const p of all) { const g = groundAt(...p)!, s = map.at(...p).find((x) => x.kind === 'road')!; if (!mid.includes(p)) assert.ok(g - s.y < 0.08, `the ground stands ${(g - s.y).toFixed(3)} m above the deck at the tie-in`); }
    const r = travel(mid, y0, `deck ${K.decks[i].bridgeWay}`, ['road']);
    assert.ok(r.worst <= 0.5 * D.maxGrade + 0.01); assert.ok(r.worst > 0);
    travel([...mid].reverse(), r.y, 'and the other way', ['road']);
  });
  K.ramps.forEach((r, i) => {
    // from its far end up to the deck, on over the join; then back down
    const path = run(RAMPS[i]).reverse(), up = travel(path, RAMPS[i].at(-1)!.y, `ramp ${r.osmIds}`, ['road']);
    assert.ok(Math.abs(up.y - RAMPS[i][0].y) < 0.05 && up.worst < 0.05, `ramp ${r.osmIds}: ${up.worst.toFixed(3)}`);
    travel(path.reverse(), up.y, `down ramp ${r.osmIds}`, ['road']);
  });
  // under the decks, along every road below: the ground stays underfoot, and the underside is clear overhead
  const grey = read('apps/client/public/geo/tiles/index.json').tiles.find((t: { offset: number[] }) => t.offset[0] === -1 && t.offset[1] === 0), ids = new Set((K as unknown as { belowRoads: { osmId: number }[] }).belowRoads.map((b) => b.osmId));
  let under = 0;
  for (const r of read(`apps/client/public/${grey.base}tile.json`).roads as { osmId: number; points: [number, number][] }[]) if (ids.has(r.osmId)) for (const p of r.points.slice(1).flatMap((q, k) => between(r.points[k], q, 1))) {
    const g = groundAt(...p), s = map.at(...p); if (g == null || !s.length) continue;
    under++; assert.equal(standOn(s, g, g)!.on, null, 'a car below stays below');
    for (const x of s) assert.ok(x.soffitY != null && x.soffitY - g >= D.clearanceM - 0.02, `${(x.soffitY! - g).toFixed(2)} m overhead`);
    const top = s.at(-1)!; assert.equal(standOn(s, g, top.y)!.on, top, 'and one above stays above');
  }
  assert.ok(under > 60, `${under} points under the decks`);
});

test('the check points handed to the engine agree with the contract', () => {
  const c = read('data/geo/interchange-pilot-ab-nae-checks.json'); let two = 0;
  assert.ok(c.points.length > 100);
  for (const p of c.points) {
    const s = map.at(p.x, p.z); assert.equal(s.length, p.surfaces.length, `${p.x}, ${p.z}`);
    s.forEach((q, i) => { assert.ok(Math.abs(q.y - p.surfaces[i].y) <= c.toleranceM); assert.equal(q.kind, p.surfaces[i].kind); assert.equal(q.road, p.surfaces[i].road); });
    if (s.length && s[0].y - p.groundY > D.clearanceM) two++;
  }
  assert.ok(two >= 12, `${two} points where a road passes below`);
});

test('ramp mouths: no step across the whole width where a ramp leaves its deck', () => {
  K.ramps.forEach((r, i) => { const way = (r as unknown as { merge: { bridgeWay: number } }).merge.bridgeWay, { worst, n } = mouthStep(map, RAMPS[i][0], way); assert.ok(n >= 25 && worst <= 0.03, `ramp ${r.osmIds}: ${(worst * 100).toFixed(1)} cm (${n} points)`); });
  // and the height stated for a section's centre is the height of its surface there
  for (const sec of [...DECKS, ...RAMPS]) for (const q of sec) assert.ok(Math.abs(surfaceY(q, 0) - q.y) <= 0.03, `${q.s}: ${(surfaceY(q, 0) - q.y).toFixed(3)}`);
});

test('the junction of two ramps: the corners of both surfaces meet, so nothing shows outside the barriers', () => {
  K.ramps.forEach((r, i) => {
    if (!r.endsOnRamp) return;
    const host = RAMPS[K.ramps.findIndex((x) => x.osmIds.join() === r.endsOnRamp!.join())], end = RAMPS[i].at(-1)!;
    const open = host.filter((q) => q.lo || q.ro), right = Boolean(open[0].ro);
    const corners = [open[0], open.at(-1)!].map((q) => at(q, right ? q.b + D.barrierM : q.a - D.barrierM, right ? q.yb : q.ya));
    for (const p of [at(end, end.a, end.ya), at(end, end.b, end.yb)]) {
      const near = Math.min(...corners.map((c) => Math.hypot(c[0] - p[0], c[2] - p[2]))), dy = Math.min(...corners.map((c) => Math.abs(c[1] - p[1])));
      assert.ok(near <= 0.05, `ramp ${r.osmIds}: corners ${near.toFixed(3)} m apart (they lap by 3 cm)`); assert.ok(dy <= 0.03, `${dy.toFixed(3)} m`);
    }
  });
});

test('light at night: every road below is lit under both decks, on its surface', () => {
  const M = buildInterchange({ ...K, decks: K.decks.map((d) => ({ ...d, furniture: { ...d.furniture, lamps: [] } })) }, 0).glow; // without the lamps on the deck, which light the deck
  for (const d of K.decks) {
    assert.equal(new Set(d.underLights!.map((l) => l.road)).size, 4, `deck ${d.bridgeWay} lights all four carriageways`);
    for (const l of d.underLights!) { assert.equal(l.ground.length, l.n ** 2); assert.ok(l.y - groundAt(l.x, l.z)! >= D.clearanceM - 0.01, 'flush with the underside'); }
  }
  let low = 0; for (let i = 0; i < M.pos.length; i += 3) { const h = M.pos[i + 1] - groundAt(M.pos[i], M.pos[i + 2])!; low++; assert.ok(h > 0.05 && h < 0.09, `${h.toFixed(3)} m above the ground`); }
  assert.ok(low > 500);
});

test('level of detail: by distance to the nearest part, without flicker', () => {
  const F = footprint(K), mid = F[Math.floor(F.length / 2)];
  assert.ok(F.length > 40 && F.length < 150); assert.equal(distanceTo(F, ...mid), 0);
  const [a, b] = [LOD_SPEC[1].fromM, LOD_SPEC[2].fromM];
  for (const cur of [0, 1, 2] as Lod[]) { assert.equal(lodFor(0, cur), 0); assert.equal(lodFor(a * 1.5, cur), 1); assert.equal(lodFor(b * 2, cur), 2); }
  assert.equal(lodFor(a * (1 + LOD_BAND / 2), 0), 0); assert.equal(lodFor(a * (1 - LOD_BAND / 2), 1), 1);
  assert.equal(lodFor(b * (1 + LOD_BAND / 2), 1), 1); assert.equal(lodFor(b * (1 - LOD_BAND / 2), 2), 2);
  for (let m = 0, l: Lod = 0, changes = 0; m < 600; m++) { const n = lodFor(m, l); if (n !== l) changes++; l = n; if (m === 599) assert.equal(changes, 2, 'two changes on the way out'); }
  assert.equal(lodFor(100, 0, 0.5), 1, 'a small screen switches sooner');
});

test('ramp 169622029: closed in OpenStreetMap, and leaving it out of driving cuts nothing off', () => {
  const a = analyse(), closed = closedWays(a), file = read('data/geo/closed-roads.json');
  assert.ok(closed.includes(169622029)); assert.deepEqual(file.ways.map((w: { osmId: number }) => w.osmId), closed, 'data/geo/closed-roads.json is current');
  const e = effectOfClosing(a, 169622029);
  assert.deepEqual(e.junctionsNoLongerReachable, [], 'every junction that could be reached still can'); assert.deepEqual(e.junctionsWithNoWayBack, [], 'and every one that led back still does');
  assert.equal(K.signs.filter((s) => s.kind === 'noentry').length, 1, 'and its no-entry sign stands');
});
