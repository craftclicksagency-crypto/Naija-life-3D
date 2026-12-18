/**
 * Wuse II Stages C.4-A and C.4-A.1: the pilot interchange (Ahmadu Bello Way over Nnamdi Azikiwe Expressway). Checks the
 * elevation contract (data/geo/interchange-pilot-ab-nae.json, from tools/geo/interchange-pilot.ts) against the approved
 * design values, the game's map data and ground model, and the bridge kit's geometry (apps/client/src/world/infrastructure).
 * Approved by the owner: 5.5 m clearance, 6 % maximum grade, OSM alignments kept, own structure for ramp 169622029. The
 * other values are design assumptions: these tests check the design is consistent, not that it matches the real structure.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildInterchange, drawnSections, triangles, DAY_PARTS, KIT_PARTS, type InterchangeContract, type Lod } from '../../apps/client/src/world/infrastructure/bridgeKit.ts';
import { at, sectionsOf, surfaceY, type Sec } from '../../apps/client/src/world/infrastructure/contract.ts';
import { groundAt } from '../../tools/geo/terrain-sample.ts';

type XZ = [number, number];
const read = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
const C = read('data/geo/interchange-pilot-ab-nae.json');
const K = C as InterchangeContract, D = C.design;
const DECKS = K.decks.map((d) => sectionsOf(K, d.sections)), RAMPS = K.ramps.map((r) => sectionsOf(K, r.sections));
const index = read('apps/client/public/geo/tiles/index.json').tiles as { id: string; offset: [number, number]; bounds: { min: XZ; max: XZ } }[];
const sq = index.find((t) => t.offset[0] === -1 && t.offset[1] === 0)!;
const grey = read(`apps/client/public/geo/tiles/${sq.id}/tile.json`);
const widths = new Map((read(`apps/client/public/geo/tiles/${sq.id}/roads.json`).roads as { osmId: number; widthM: number }[]).map((r) => [r.osmId, r.widthM]));
const roads = grey.roads as { osmId: number; highway: string; points: XZ[] }[];
const dist = (p: XZ, l: XZ[]) => { let b = Infinity; for (let i = 1; i < l.length; i++) { const a = l[i - 1], c = l[i], dx = c[0] - a[0], dz = c[1] - a[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)); b = Math.min(b, Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1])); } return b; };
const below = roads.filter((r) => C.belowRoads.some((b: { osmId: number }) => b.osmId === r.osmId)).map((r) => ({ id: r.osmId, pts: r.points, half: widths.get(r.osmId)! / 2 }));
const xz = (q: Sec, o: number): XZ => [q.x + q.ux * o, q.z + q.uz * o];
const name = (i: number) => C.ramps[i].osmIds.join('+');

test('the pilot is the audited site, on the OSM alignments, with the approved design values', () => {
  const audit = read('data/geo/grade-crossings-c4a.json');
  assert.equal(audit.summary.roadOverRoadCrossings, 39);
  assert.ok(audit.sites.some((x: { pilot?: boolean }) => x.pilot), 'the audit marks the pilot site');
  assert.equal(C.schema, 2); assert.equal(D.clearanceM, 5.5); assert.equal(D.maxGrade, 0.06);
  assert.deepEqual(C.decks.map((d: { bridgeWay: number }) => d.bridgeWay).sort(), [169545010, 169545041]);
  assert.equal(below.length, 4);
  const lines = roads.map((r) => r.points), on = (p: XZ) => Math.min(...lines.map((l) => dist(p, l)));
  for (const sec of DECKS) for (const q of sec) assert.ok(on([q.x, q.z]) < 0.02, `deck station ${q.s} lies on its OSM centre line`);
  RAMPS.forEach((sec, i) => { for (const q of sec.slice(1, K.ramps[i].endsOnRamp ? -1 : undefined)) assert.ok(on([q.x, q.z]) < 0.02, `ramp ${name(i)} ${q.s}`); });
});

test('both ends of each raised road meet the built ground, inside the section, with no step', () => {
  DECKS.forEach((sec, i) => {
    for (const q of sec) assert.ok(q.x >= sq.bounds.min[0] && q.x <= sq.bounds.max[0] && q.z >= sq.bounds.min[1] && q.z <= sq.bounds.max[1], `deck ${i} ${q.s} inside [-1,0]`);
    for (const [q, n] of [[sec[0], sec[1]], [sec.at(-1)!, sec.at(-2)!]]) {
      assert.ok(Math.abs(q.y - q.g) < 0.02, `deck ${i} ends on the ground at ${q.s}`);
      for (const [o, y] of [[q.a, q.ya], [0, q.y], [q.b, q.yb]]) assert.ok(Math.abs(y - groundAt(...xz(q, o))!) < 0.05, `deck ${i} edge at ${q.s}, offset ${o}`);
      assert.ok(Math.abs(n.y - q.y) / Math.abs(n.s - q.s) < 0.061, 'and leaves it at the design grade');
      const out: XZ = xz(q, 0), d = Math.sign(q.s - n.s), beyond = [out[0] + (d * q.uz) * 20, out[1] - d * q.ux * 20] as XZ;
      assert.ok(beyond[0] > sq.bounds.min[0], `deck ${i}: the road goes on at least 20 m over built ground beyond ${q.s}`);
    }
  });
});

test('clearance: at least 5.5 m over every point of the roads below, under the full width of decks, merges and walkways', () => {
  let n = 0, min = Infinity;
  DECKS.forEach((sec, i) => {
    const extra = K.decks[i].outerRightM - K.decks[i].roadHalfM;
    for (const q of sec) for (let o = -K.decks[i].outerLeftM; o <= q.b + extra; o += 0.5) {
      const p = xz(q, o); if (!below.some((b) => dist(p, b.pts) <= b.half)) continue;
      assert.equal(q.kind, 1, `deck ${i} ${q.s}: no fill on a road below`);
      const c = q.y - D.deckDepthM - groundAt(...p)!; n++; min = Math.min(min, c);
    }
  });
  assert.ok(n > 500, `${n} points over the roads`); assert.ok(min >= D.clearanceM - 0.01, `least clearance ${min.toFixed(3)} m`);
  assert.ok(Math.abs(min - C.audit.minClearanceM) < 0.1, "agrees with the tool's own audit");
  for (const sec of RAMPS) for (const q of sec) for (const o of [q.a - 0.4, 0, q.b + 0.4]) assert.ok(!below.some((b) => dist(xz(q, o), b.pts) <= b.half), 'no raised ramp over the expressway');
});

test('grades: nowhere steeper than 6 % on the decks, the ramps, or through a merge', () => {
  const steep = (sec: Sec[], what: string) => {
    for (let i = 0; i < sec.length; i++) { // over 2 m, so millimetre rounding of the contract does not count as grade
      const j = sec.findIndex((q) => q.s >= sec[i].s + 2); if (j < 0) break;
      const g = Math.abs(sec[j].y - sec[i].y) / (sec[j].s - sec[i].s); assert.ok(g <= D.maxGrade + 0.001, `${what} at ${sec[i].s}: ${(g * 100).toFixed(2)} %`);
    }
  };
  DECKS.forEach((s, i) => steep(s, `deck ${C.decks[i].bridgeWay}`)); RAMPS.forEach((s, i) => steep(s, `ramp ${name(i)}`));
  for (const v of [...Object.values(C.audit.maxGradeDecks), ...Object.values(C.audit.maxGradeRamps)] as number[]) assert.ok(v <= D.maxGrade + 0.0002, `${v}`);
});

test('merges: a ramp starts on the deck\'s own surface, and ramps that meet share one height', () => {
  K.ramps.forEach((r, i) => {
    const m = C.ramps[i].merge, dk = K.decks.findIndex((d) => d.bridgeWay === m.bridgeWay), sec = DECKS[dk], first = RAMPS[i][0];
    for (const [o, y] of [[first.a, first.ya], [0, first.y], [first.b, first.yb]] as const) {
      const p = xz(first, o); let best = Infinity, deckY = 0;
      for (let k = 1; k < sec.length; k++) for (const q of [sec[k - 1], sec[k]]) { // the deck's surface at that point: the nearest station's, carried along the grade
        const off = (p[0] - q.x) * q.ux + (p[1] - q.z) * q.uz, al = (p[0] - q.x) * q.uz - (p[1] - q.z) * q.ux, reach = q.b + (m.type === 'square' ? K.decks[dk].outerRightM - K.decks[dk].roadHalfM : 0);
        if (Math.abs(al) < best && off <= reach + 0.1) { best = Math.abs(al); deckY = surfaceY(q, off); }
      }
      assert.ok(best < 1.1, `ramp ${name(i)} starts at the deck`);
      assert.ok(Math.abs(deckY - y) < 0.08, `ramp ${name(i)} offset ${o.toFixed(1)}: step of ${(deckY - y).toFixed(3)} m`);
    }
    if (r.endsOnRamp) {
      const h = K.ramps.findIndex((x) => x.osmIds.join() === r.endsOnRamp!.join()), end = RAMPS[i].at(-1)!;
      const q = RAMPS[h].reduce((a, b) => (Math.hypot(b.x - end.x, b.z - end.z) < Math.hypot(a.x - end.x, a.z - end.z) ? b : a));
      assert.ok(Math.abs(q.y - end.y) < 0.08, `ramp ${name(i)} meets ${name(h)}: ${(q.y - end.y).toFixed(3)} m`);
    }
  });
  const own = C.ramps.find((r: { osmIds: number[] }) => r.osmIds.includes(169622029));
  assert.ok(own.ownStructure && own.supports.some((s: { kind: string }) => s.kind === 'pier'), 'ramp 169622029 stands on its own pier');
  assert.equal(own.access, 'no', 'and stays marked as closed in OSM');
});

test("supports: spans within the design span, and no column on or beside a road below (checked against the game's roads)", () => {
  for (const d of C.decks) {
    assert.ok(d.spansM.every((s: number) => s <= D.spanM + 0.01), `${d.bridgeWay} spans ${d.spansM}`);
    assert.equal(d.supports[0].kind, 'abutment'); assert.equal(d.supports.at(-1).kind, 'abutment');
  }
  for (const sp of [...C.decks, ...C.ramps].flatMap((d: { supports: never[] }) => d.supports) as { kind: string; columns: XZ[]; columnM: number; heightM: number; s: number }[]) {
    if (sp.kind !== 'pier') continue;
    assert.ok(sp.columns.length >= 1); assert.ok(sp.heightM > 1, `pier ${sp.s} stands above the ground`);
    for (const c of sp.columns) for (const b of below) assert.ok(dist(c, b.pts) - b.half - sp.columnM / 2 >= D.pierClearM - 0.01, `pier ${sp.s} is ${(dist(c, b.pts) - b.half - sp.columnM / 2).toFixed(2)} m from ${b.id}`);
  }
  assert.equal(C.audit.crossheadSamplesOverRoads, 0);
});

test("no building of the built area stands in the structure's footprint", () => {
  const buildings: XZ[][] = [];
  for (const t of index) buildings.push(...(read(`apps/client/public/geo/tiles/${t.id}/tile.json`).buildings as { footprint: XZ[] }[]).map((b) => b.footprint));
  buildings.push(...(read('apps/client/src/world/wuse2/geo/wuse2-benchmark.json').buildings as { footprint: XZ[] }[]).map((b) => b.footprint));
  for (const sec of [...DECKS, ...RAMPS]) for (const q of sec) for (const f of buildings) assert.ok(dist([q.x, q.z], [...f, f[0]]) > q.b + 2.5, `station ${q.s} meets a building`);
});

test('the ground roads: the raised stretches are gone, and the roads and pavements that stay are whole', () => {
  type L = { pos: number[]; idx: number[] };
  const now = read('apps/client/src/dev/bridgePilot/ground-roads.json').layers as Record<string, L>, was = read(`apps/client/public/geo/tiles/${sq.id}/roads.json`).layers as Record<string, L>;
  const covers = (l: L, p: XZ) => { for (let k = 0; k < l.idx.length; k += 3) { const [a, b, c] = [0, 1, 2].map((j) => [l.pos[l.idx[k + j] * 2], l.pos[l.idx[k + j] * 2 + 1]]), s = (u: number[], v: number[]) => (v[0] - u[0]) * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0]), x = s(a, b), y = s(b, c), z = s(c, a); if ((x >= -1e-6 && y >= -1e-6 && z >= -1e-6) || (x <= 1e-6 && y <= 1e-6 && z <= 1e-6)) return true; } return false; };
  for (const sec of DECKS) for (const q of sec) if (q.kind === 0 && q.s > sec[0].s + 1 && q.s < sec.at(-1)!.s - 1 && Math.round(q.s) % 10 === 0) assert.ok(!covers(now.asphalt, [q.x, q.z]), `no flat road inside the fill at ${q.s}`);
  // the expressway below keeps its whole surface
  for (const b of below) for (const p of b.pts) if (covers(was.asphalt, p)) assert.ok(covers(now.asphalt, p), `${b.id} whole at ${p}`);
  // every pavement the game draws here is still there, unless it belonged to a raised stretch (its pavement reaches 3.6 m past the road's edge)
  const raised = [...DECKS, ...RAMPS].flatMap((sec) => sec.map((q) => [q.x, q.z, q.b + 3.8])), near = (p: XZ) => raised.some(([x, z, r]) => Math.hypot(x - p[0], z - p[1]) < r);
  const cells = new Map<string, number[]>(), S = now.sidewalk, P = (k: number) => [S.pos[S.idx[k] * 2], S.pos[S.idx[k] * 2 + 1]];
  for (let k = 0; k < S.idx.length; k += 3) { const t = [P(k), P(k + 1), P(k + 2)], lo = [0, 1].map((a) => Math.floor(Math.min(...t.map((v) => v[a])) / 8)), hi = [0, 1].map((a) => Math.floor(Math.max(...t.map((v) => v[a])) / 8)); for (let x = lo[0]; x <= hi[0]; x++) for (let z = lo[1]; z <= hi[1]; z++) { const c = `${x},${z}`; if (!cells.has(c)) cells.set(c, []); cells.get(c)!.push(S.idx[k], S.idx[k + 1], S.idx[k + 2]); } }
  let kept = 0, close = 0, lostM2 = 0; const W = was.sidewalk;
  for (let k = 0; k < W.idx.length; k += 3) {
    const c = [0, 1].map((a) => (W.pos[W.idx[k] * 2 + a] + W.pos[W.idx[k + 1] * 2 + a] + W.pos[W.idx[k + 2] * 2 + a]) / 3) as XZ; if (near(c)) continue;
    kept++; if (raised.some(([x, z]) => Math.hypot(x - c[0], z - c[1]) < 20)) close++;
    if (!covers({ pos: S.pos, idx: cells.get(`${Math.floor(c[0] / 8)},${Math.floor(c[1] / 8)}`) ?? [] }, c)) { const [p, q, r] = [0, 1, 2].map((j) => [W.pos[W.idx[k + j] * 2], W.pos[W.idx[k + j] * 2 + 1]]); const a2 = Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])), long = Math.max(Math.hypot(q[0] - p[0], q[1] - p[1]), Math.hypot(r[0] - q[0], r[1] - q[1]), Math.hypot(p[0] - r[0], p[1] - r[1])); if (a2 / long > 0.05) lostM2 += a2 / 2; }
  }
  assert.ok(kept > 500 && close > 20, `${kept} pavement pieces compared, ${close} of them within 20 m of the structure`);
  assert.ok(lostM2 < 0.25, `${lostM2.toFixed(3)} m² of pavement lost`); // (the game's layer has 1 cm slivers along the expressway's edge; anything thinner than 5 cm is not a pavement)
});

/** valid arrays, and triangles that face the way their normals say */
function checkMeshes(c: InterchangeContract, lod: Lod) {
  const M = buildInterchange(c, lod);
  for (const p of KIT_PARTS) {
    const m = M[p], n = m.pos.length / 3; let wrong = 0;
    assert.equal(m.nor.length, m.pos.length); assert.equal(m.uv.length / 2, n); assert.equal(m.shade.length, n);
    for (const list of [m.pos, m.nor, m.uv, m.shade]) assert.ok(list.every(Number.isFinite), `${p} LOD${lod} finite`);
    assert.ok(m.idx.every((i) => i >= 0 && i < n), `${p} indices valid`);
    for (let k = 0; k < m.idx.length; k += 3) {
      const [a, b, q] = [0, 1, 2].map((j) => m.pos.slice(m.idx[k + j] * 3, m.idx[k + j] * 3 + 3)), e = b.map((v, i) => v - a[i]), f = q.map((v, i) => v - a[i]);
      const cr = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], L = Math.hypot(...cr), N = m.nor.slice(m.idx[k] * 3, m.idx[k] * 3 + 3);
      if (L > 1e-3 && (cr[0] * N[0] + cr[1] * N[1] + cr[2] * N[2]) / L < -0.05) wrong++;
    }
    assert.equal(wrong, 0, `${p} LOD${lod}: ${wrong} triangles face away from their normals`);
    if (p === 'asphalt' || p === 'paving') for (let i = 1; i < m.nor.length; i += 3) assert.ok(m.nor[i] > 0.9 || (p === 'paving' && m.nor[i] === 0 && Math.hypot(m.nor[i - 1], m.nor[i + 1]) > 0.99), `${p} LOD${lod}: a surface to stand on faces ${m.nor[i].toFixed(2)} up`); // (or it is the upright end of the walkway's slab)
  }
  return M;
}

test('the bridge kit: valid geometry, one mesh per material, levels of detail within budget and true to the design', () => {
  const M = ([0, 1, 2] as Lod[]).map((l) => checkMeshes(K, l)), tris = M.map((m) => triangles(m));
  // budgets for both structures and their ramps together (the same as Stage C.4-A's; docs/abuja/wuse2-stage-c4a1.md)
  assert.ok(tris[0] <= 20_000, `LOD0 ${tris[0]}`);
  assert.ok(tris[1] <= 6_000, `LOD1 ${tris[1]}`);
  assert.ok(tris[2] <= 1_500, `LOD2 ${tris[2]}`);
  assert.ok(tris[0] > tris[1] && tris[1] > tris[2]);
  // (C.4-A had 6 materials; the paving, the sign faces and the lamps are C.4-A.1's)
  assert.ok(DAY_PARTS.length <= 8, 'at most eight draw calls by day');
  assert.ok(DAY_PARTS.filter((p) => M[2][p].idx.length).length <= 5, 'fewer at a distance');
  for (const lod of [0, 1, 2] as Lod[]) {
    const [d, r] = drawnSections(K, lod), tol = [0.03, 0.09, 0.36][lod];
    [...DECKS, ...RAMPS].forEach((full, i) => { const s = [...d, ...r][i]; assert.ok(full.filter((q) => q.key === 1 || (q.key && lod < 2)).every((q) => s.includes(q) || s.some((x) => x.s === q.s && x.y === q.y)), 'every marked section is drawn'); for (const q of full) { const n = s.findIndex((x) => x.s >= q.s), b = s[Math.max(1, n)], a = s[Math.max(1, n) - 1], f = (q.s - a.s) / (b.s - a.s || 1), y = a.y + (b.y - a.y) * f; assert.ok(Math.abs(y - q.y) <= tol + 0.02, `LOD${lod} at ${q.s}: ${(y - q.y).toFixed(3)}`); } });
  }
});

test('no drawn part hangs into the clearance over the roads below', () => {
  const M = buildInterchange(K, 0);
  for (const p of DAY_PARTS) for (let i = 0; i < M[p].pos.length; i += 3) {
    const [x, y, z] = M[p].pos.slice(i, i + 3); if (!below.some((b) => dist([x, z], b.pts) <= b.half)) continue;
    const h = y - groundAt(x, z)!; assert.ok(h >= D.clearanceM - 0.03, `${p} at ${x.toFixed(1)}, ${z.toFixed(1)}: ${h.toFixed(2)} m above the road`);
  }
});

test('the signs: approved content only, readable, clear of the traffic', () => {
  const names = new Set(roads.map((r) => (r as { name?: string }).name).filter(Boolean)), ok = ['Ahmadu Bello Way', 'Nnamdi Azikiwe', 'Expressway', '5.5 m'];
  for (const s of K.signs) for (const t of s.text) assert.ok(ok.includes(t), `"${t}" is not an approved sign text`);
  assert.ok(names.has('Ahmadu Bello Way') && names.has('Nnamdi Azikiwe Expressway'), 'both names come from OpenStreetMap');
  assert.equal(K.signs.filter((s) => s.kind === 'height').length, 4, 'a clearance plate for every carriageway below');
  for (const s of K.signs) assert.ok(Math.abs(Math.hypot(s.nx, s.nz) - 1) < 0.001);
});

test('the kit is reusable: a made-up site with other dimensions builds without any change to it', () => {
  // a straight 160 m deck, 8 m up, with one square ramp mouth and none of the pilot's numbers (test data, not a place)
  const cols = K.sectionColumns, row = (o: Partial<Sec>) => cols.map((k) => (o as Record<string, number>)[k] ?? 0);
  const sec = (s: number, o: Partial<Sec> = {}) => { const y = Math.min(8, s * 0.05, (160 - s) * 0.05 + 0); return row({ s, x: s, z: 0, ux: 0, uz: 1, a: -5, b: 5, y, ya: y, yb: y, yo: y, kind: s > 60 && s < 110 ? 1 : 0, walk: 1, ...o }); };
  const rows: number[][] = []; for (let s = 0; s <= 160; s++) { if (s === 30 || s === 36) { rows.push(sec(s, { key: 1, walk: s === 30 ? 1 : 0, ro: s === 30 ? 0 : 1 }), sec(s, { key: 1, walk: s === 30 ? 0 : 1, ro: s === 30 ? 1 : 0 })); } else rows.push(sec(s, s > 30 && s < 36 ? { walk: 0, ro: 1 } : {})); }
  const pier = { kind: 'pier' as const, s: 85, x: 85, z: 1, lineDir: [0, 1], lineHalfM: 5, columns: [[85, -2], [85, 4]], columnM: 1.4, groundM: 0, deckM: 3.75, heightM: 2.75, depthM: 1 };
  const site: InterchangeContract = { schema: 2, design: D, sectionColumns: cols, ramps: [], signs: [{ kind: 'noentry', text: [], x: 0, y: 3, z: 6, nx: -1, nz: 0, w: 0.9, h: 0.9, mount: 'post', baseM: 0 }], decks: [{ bridgeWay: 0, roadHalfM: 5, outerLeftM: 5.4, outerRightM: 7.5, widthM: 12.9, tieInM: { start: 0, end: 160 }, viaductM: { start: 60, end: 110 }, sections: rows, supports: [pier], noses: [], openings: [{ from: 30, to: 36, ramp: 0 }], furniture: { lamps: [20, 80], inlets: [50], joints: [60, 110] } }] };
  for (const l of [0, 1, 2] as Lod[]) assert.ok(triangles(checkMeshes(site, l)) > 100);
  assert.throws(() => buildInterchange({ ...site, schema: 1 }, 0), /schema 1/);
  assert.equal(at(sectionsOf(site, rows)[0], 2, 1)[2], 2);
});

test('continuous: no step anywhere along a deck or a ramp, across its width or where the section changes', () => {
  [...DECKS, ...RAMPS].forEach((sec, i) => {
    for (let k = 1; k < sec.length; k++) {
      const a = sec[k - 1], b = sec[k], ds = b.s - a.s, lim = D.maxGrade * ds + 0.004; // 4 mm: the contract's rounding
      // (the last piece before another ramp is up to 4 m: it fans onto a skewed edge)
      assert.ok(ds >= 0 && ds < 4, `road ${i}: stations in order, ${ds} m apart at ${a.s}`);
      assert.ok(Math.abs(b.y - a.y) <= lim, `road ${i} at ${a.s}: ${(b.y - a.y).toFixed(3)} m over ${ds.toFixed(2)} m`);
      // the edges too, by where they really are: a bend or a flare moves an edge further than the centre line
      for (const o of ['a', 'b'] as const) { if (a[o] !== b[o] && ds < 0.005) continue; const p = xz(a, a[o]), q = xz(b, b[o]), ya = o === 'a' ? a.ya : a.yb, yb = o === 'a' ? b.ya : b.yb; assert.ok(Math.abs(yb - ya) <= 0.1 * Math.max(ds, Math.hypot(p[0] - q[0], p[1] - q[1])) + 0.01, `road ${i} edge ${o} at ${a.s}: ${(yb - ya).toFixed(3)} m`); }
    }
  });
});

test('walkways: protected from traffic, at least 1.5 m wide, and connected from one tie-in to the other', () => {
  assert.ok(D.walkwayM >= 1.5 && D.barrierHeightM >= 0.8);
  K.decks.forEach((d, i) => {
    const sec = DECKS[i], cross = [...d.openings.map((o) => [o.from, o.to]), ...d.noses.map((n) => [n.s - (n.dir > 0 ? 3.2 : 0), n.s + (n.dir > 0 ? 0 : 3.2)])];
    const inCross = (s: number) => cross.some(([p, q]) => s >= p - 0.01 && s <= q + 0.01);
    for (const q of sec) if (!q.walk || q.ro) assert.ok(inCross(q.s), `deck ${d.bridgeWay} at ${q.s}: the walkway or its barrier stops away from a crossing`);
    for (const [p, q] of cross) assert.ok(q - p < 12, `a crossing of ${(q - p).toFixed(1)} m`);
    // sideways, the walkway only jumps at a nose, where the marked crossing joins its two lines
    for (let k = 1; k < sec.length; k++) if (Math.abs(sec[k].b - sec[k - 1].b) > 0.6) assert.ok(d.noses.some((n) => Math.abs(n.s - sec[k].s) < 0.02), `deck ${d.bridgeWay}: the walkway jumps at ${sec[k].s}`);
    // at both ends it lines up with the pavement of the road on the ground
    const now = read('apps/client/src/dev/bridgePilot/ground-roads.json').layers.sidewalk as { pos: number[] };
    for (const [q, dir] of [[sec[0], -1], [sec.at(-1)!, 1]] as const) {
      const mid = q.b + D.barrierM + D.walkwayM / 2, p = xz(q, mid), c: XZ = [p[0] + q.uz * dir, p[1] - q.ux * dir]; let near = Infinity;
      for (let j = 0; j < now.pos.length; j += 2) near = Math.min(near, Math.hypot(now.pos[j] - c[0], now.pos[j + 1] - c[1]));
      assert.ok(near < 4.5, `deck ${d.bridgeWay} end ${q.s}: the ground pavement is ${near.toFixed(1)} m away`);
    }
  });
});

test("merges do not overlap: past its first section a ramp's surface lies outside the deck's, and outside other ramps'", () => {
  const within = (p: XZ, sec: Sec[], l: number, r: (q: Sec) => number) => { // the deepest a point lies inside a swept road
    let depth = -Infinity;
    for (let k = 1; k < sec.length; k++) {
      const a = sec[k - 1], b = sec[k]; if (b.s - a.s < 0.005) continue;
      const m = { ...a, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, al = (p[0] - m.x) * a.uz - (p[1] - m.z) * a.ux, of = (p[0] - m.x) * a.ux + (p[1] - m.z) * a.uz;
      if (Math.abs(al) <= (b.s - a.s) / 2) depth = Math.max(depth, Math.min(of - (a.a - l), Math.min(a.b, b.b) + r(a) - of));
    }
    return depth;
  };
  K.ramps.forEach((r, i) => {
    const m = C.ramps[i].merge, dk = K.decks.findIndex((d) => d.bridgeWay === m.bridgeWay), d = K.decks[dk];
    const last = r.endsOnRamp ? -1 : undefined;
    for (const q of RAMPS[i].slice(1, last)) for (const o of [q.a, (q.a + q.b) / 2, q.b]) {
      const v = within(xz(q, o), DECKS[dk], d.outerLeftM, () => d.outerRightM - d.roadHalfM); assert.ok(v < 0.12, `ramp ${name(i)} at ${q.s}, offset ${o.toFixed(1)} is ${v.toFixed(2)} m inside deck ${d.bridgeWay}`);
    }
    if (r.endsOnRamp) { const h = K.ramps.findIndex((x) => x.osmIds.join() === r.endsOnRamp!.join()); for (const q of RAMPS[i].slice(1, -1)) for (const o of [q.a, 0, q.b]) { const v = within(xz(q, o), RAMPS[h], 0, () => 0); assert.ok(v < 0.12, `ramp ${name(i)} at ${q.s} is ${v.toFixed(2)} m inside ${name(h)}`); } }
  });
});

test('the OSM connections are kept: every ramp still meets its deck road at the same OpenStreetMap node', () => {
  const ids = new Map(roads.map((r) => [r.osmId, r.points])), same = (p: XZ, q: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02;
  K.ramps.forEach((r, i) => {
    const ends = [ids.get(r.osmIds[0])![0], ids.get(r.osmIds[0])!.at(-1)!], d = C.decks.find((x: { bridgeWay: number }) => x.bridgeWay === C.ramps[i].merge.bridgeWay);
    assert.ok(d.ways.some((w: number) => ids.get(w)?.some((p) => ends.some((e) => same(p, e)))), `ramp ${name(i)} joins Ahmadu Bello Way at a shared node`);
    for (let k = 1; k < r.osmIds.length; k++) { const a = ids.get(r.osmIds[k - 1])!, b = ids.get(r.osmIds[k])!; assert.ok([a[0], a.at(-1)!].some((p) => [b[0], b.at(-1)!].some((q) => same(p, q))), `${r.osmIds[k - 1]} and ${r.osmIds[k]} share a node`); }
  });
});
