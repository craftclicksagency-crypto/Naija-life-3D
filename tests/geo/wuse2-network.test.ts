/**
 * Wuse II Stage C.1: the complete road network of the 17 planned sections (the window, wuse2-e1, wuse2-s1 and the 14
 * road-only squares wuse2-sq<x>_<z>), as the game builds it (abujaNetwork.ts via tools/geo/wuse2-connectivity.ts), checked
 * against the raw OpenStreetMap downloads: no invented or missing junction, no artificial dead end, every separate piece
 * explained, routes from Abuja Estate to every section, from residential streets to the main commercial roads, onto and
 * off the expressways only where OSM joins them, and road surfaces that meet across every seam between two tiles.
 * Stage C.2 adds the five connector squares (road corridors only), the connections to Nnamdi Azikiwe Expressway, Sani Abacha
 * Way, Ahmadu Bello Way, Memorial Drive and Aguiyi Ironsi Street, and the grade-separation audit (no junction at a flyover).
 * Stage C.3 adds thirteen more connector squares (18 in all): one network, every road surfaced, Memorial Drive, Sani Abacha
 * Way North, Lamu Audu Drive, Ladi Kwali Street and Red Sea Close driven onto and off, and every one-way gap left at the
 * outer edge of the built area.
 * Run: npm run test:geo (needs the raw downloads in data/geo, as the other geo tests).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyse, CONNECTORS, PLANNED } from '../../tools/geo/wuse2-connectivity.ts';
import { estateToAbuja } from '../../apps/client/src/world/link/abujaLink.ts';
import { streetPoint } from '../../apps/client/src/world/streetlife/layout.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';

type XZ = [number, number];
const A = analyse();
const { g, main, compOf, built, sectionOf, net, deadEnds, compReport, fromHub, toHub } = A;
const read = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
const index = read('apps/client/public/geo/tiles/index.json').tiles as { id: string; offset: XZ; bounds: { min: XZ; max: XZ }; roadsOnly?: boolean; connector?: boolean; sides?: Record<string, string>; files: Record<string, string> }[];
/** main-network nodes that can be driven to and from the window's centre (one-way rules obeyed) */
const good = main.nodes.filter((v) => fromHub.has(v) && toHub.has(v));
const nodeNear = (pred: (v: number) => boolean, x: number, z: number) => good.filter(pred).sort((a, b) => Math.hypot(g.nodes[a].x - x, g.nodes[a].z - z) - Math.hypot(g.nodes[b].x - x, g.nodes[b].z - z))[0];

test('the 17 planned sections and the 21 connector squares are built; the new ones are road-only, their OSM buildings deferred, the older tiles unchanged', () => {
  assert.equal(built.length, 38); // 35 of Stage C.3, H02's [2,5] and [3,5], and [4,5] (Constitution Avenue)
  assert.equal(CONNECTORS.length, 21);
  for (const [ox, oz] of [...PLANNED, ...CONNECTORS]) assert.ok(built.some((s) => s.offset[0] === ox && s.offset[1] === oz), `[${ox},${oz}] built`);
  for (const t of index.filter((x) => x.id.startsWith('wuse2-sq'))) {
    const grey = read(`apps/client/public/geo/tiles/${t.id}/tile.json`);
    const conn = CONNECTORS.some(([ox, oz]) => t.offset[0] === ox && t.offset[1] === oz);
    assert.equal(!!t.connector, conn, `${t.id}: connector flag`);
    if (conn) {
      // connector squares: road corridors only
      assert.equal(t.roadsOnly, true);
      assert.equal(grey.buildings.length, 0, `${t.id}: no building drawn yet`);
      assert.ok(grey.deferredBuildings >= 0, `${t.id}: its OSM buildings are counted`);
      assert.equal(t.files.plan, undefined, `${t.id}: no district plan (decoration deferred)`);
    } else {
      // the 14 planned squares draw their OSM buildings and district plan since 21 Dec 2026 (owner: "finish with wuse 2");
      // their roads and junctions are unchanged (the road rule stays: build-benchmark.mjs SQUARE_ROADS)
      assert.ok(!t.roadsOnly, `${t.id}: buildings drawn`);
      assert.ok(grey.buildings.length > 0, `${t.id}: its OSM buildings are drawn`);
      assert.equal(grey.deferredBuildings, undefined, `${t.id}: none deferred`);
      assert.ok(t.files.plan, `${t.id}: district plan`);
    }
  }
  assert.equal(read('apps/client/public/geo/tiles/wuse2-s1/tile.json').buildings.length, 136);
  assert.equal(read('apps/client/public/geo/tiles/wuse2-e1/tile.json').buildings.length, 247);
});

test('every OSM junction between two network roads is a graph node, and the graph joins no roads OSM does not join', () => {
  assert.deepEqual(A.missingJunctions, []);
  assert.deepEqual(A.inventedJunctions, []);
});

test('no artificial dead end: each is a real OSM end, the edge of the built sections, a footpath continuation or a fictional estate road', () => {
  const kinds = new Set(deadEnds.map((d) => d.kind));
  for (const k of kinds) assert.ok(['osm-dead-end', 'section-edge', 'osm-continues-non-drivable', 'fictional-estate', 'fictional-lane-end', 'mapped-only-continuation', 'estate-wall'].includes(k), `dead-end kind ${k}`);
  // the unnamed service tracks that ran over Abuja Estate's plot end at its wall: those two ways only
  assert.deepEqual([...new Set(deadEnds.filter((d) => d.kind === 'estate-wall').map((d) => `${d.osmId} ${d.name} ${d.highway}`))].sort(), ['584702919 null service', '737514114 null service']);
  assert.equal(deadEnds.filter((d) => d.kind === 'fictional-estate').length, 3, 'the estate\'s three closed gate roads');
  assert.equal(deadEnds.filter((d) => d.kind === 'fictional-lane-end').length, 1, 'the access lane ends at New Dawn Community\'s plot (H02)');
});

test('one main network across every section; every separate piece joins it in OSM only beyond the built sections', () => {
  // (by the main network's roads through it: a connector square may hold no junction, only roads running across it, e.g.
  // Shehu Shagari Way's two carriageways through [3,-1])
  for (const s of built) assert.ok(main.edges.some((e) => g.edges[e].points.some((p) => sectionOf(p[0], p[1])?.id === s.id)), `${s.id} is in the main network`);
  // Stage C.3: one network but for at most one 52 m stub along the south edge of [2,3], whose OSM junction lies 0.14 m into
  // the unbuilt square [1,4] (C.3 report §3)
  assert.ok(A.report.components.mainShare >= 99.9, `main network ${A.report.components.mainShare} % of the length`);
  assert.ok(A.comps.length <= 2, `${A.comps.length} pieces`);
  for (const c of compReport.slice(1)) assert.ok(c.lengthM < 100, `piece ${c.id}: ${c.lengthM} m`);
  for (const c of compReport.slice(1)) assert.match(c.reason, /only (through roads outside|beyond) the built sections|only through mapped-only roads in a connector square|fictional estate roads/, `piece ${c.id} (${c.roads.join(', ')}): ${c.reason}`);
  // the Parakou Crescent cluster (Nairobi, Dakala and Misratah Streets) was a road island before section [-1,1]
  const parakou = g.edges.find((e) => e.name === 'Parakou Crescent')!;
  assert.equal(compOf[parakou.from], 0, 'Parakou Crescent joins the main network');
});

test('connector squares: only arterials, connection ways, roads of the built sections and Wuse II roads; nothing routable without a surface', () => {
  const listed = new Set(read('data/geo/connector-ways.json').ways.map((w: { osmId: number }) => w.osmId));
  for (const t of index.filter((x) => x.connector)) {
    const grey = read(`apps/client/public/geo/tiles/${t.id}/tile.json`);
    const k = grey.connector.kept;
    assert.equal(k.arterial + k.connection + k['section-road'] + k['inside-wuse2'], grey.roads.length, `${t.id}: every road kept for a reason`);
    assert.ok(grey.connector.mappedOnly.length > 0, `${t.id}: the rest stays mapped-only`);
    for (const m of grey.connector.mappedOnly) assert.ok(!listed.has(m.osmId), `${t.id}: listed connection way ${m.osmId} kept`);
    // every network edge inside the square runs on a road the square surfaces (roads.json)
    const surfaced = new Set(read(`apps/client/public/geo/tiles/${t.id}/roads.json`).roads.map((r: { osmId: number }) => r.osmId));
    // the fictional access lane's surface is in its own file (H02; its coverage is checked in new-dawn-lane.test.ts)
    const lane = read('apps/client/public/geo/fictional/new-dawn-lane.json');
    if (lane.tile === t.id) surfaced.add(lane.id);
    for (const e of g.edges) for (let i = 1; i < e.points.length; i++) {
      const m: XZ = [(e.points[i - 1][0] + e.points[i][0]) / 2, (e.points[i - 1][1] + e.points[i][1]) / 2];
      if (sectionOf(m[0], m[1])?.id === t.id) assert.ok(surfaced.has(e.osmId), `${t.id}: network road ${e.name ?? e.highway} (${e.osmId}) has a surface`);
    }
  }
});

test('the connections to Nnamdi Azikiwe Expressway, Sani Abacha Way, Ahmadu Bello Way, Memorial Drive and Aguiyi Ironsi Street', () => {
  const p = streetPoint(3.5, -7.6), [ex, ez] = estateToAbuja(p.x, p.z);
  for (const name of ['Nnamdi Azikiwe Expressway', 'Sani Abacha Way', 'Ahmadu Bello Way', 'Memorial Drive', 'Aguiyi Ironsi Street']) {
    const on = main.nodes.filter((v) => g.nodes[v].edges.some((e) => g.edges[e].name === name));
    assert.ok(on.length > 0, `${name} is on the main network`);
    // leave it: drive from the road into Wuse II and on to Abuja Estate
    const out = on.find((v) => toHub.has(v));
    assert.ok(out !== undefined, `${name} can be left into the network`);
    const r1 = net.route(g.nodes[out!].x, g.nodes[out!].z, ex, ez, 'drive', undefined, { a: 'wuse-2', b: 'abuja-estate' });
    assert.ok(r1 && r1.streets.includes('Abuja Estate Road'), `${name} → Abuja Estate`);
    // (Stage C.2: Memorial Drive was entered only beyond the built squares; Stage C.3's square [3,4] holds its entry)
    // drive onto it: from Abuja Estate to a point of the road, by a route that runs along the road itself
    const along = on.filter((v) => fromHub.has(v)).some((v) => net.route(ex, ez, g.nodes[v].x, g.nodes[v].z, 'drive', undefined, { a: 'abuja-estate', b: 'wuse-2' })?.streets.includes(name));
    assert.ok(along, `Abuja Estate → along ${name}`);
  }
});

test('grade separation: every road-over-road crossing in the audit is tagged in OSM, and the network never joins the two roads there', () => {
  const gs = read('data/geo/grade-separation.json');
  assert.equal(gs.summary.roadRoadUntaggedBothInGame, 0, 'no untagged road crossing treated either way');
  const rr = gs.crossings.filter((c: { a: { drivable: boolean }; b: { drivable: boolean } }) => c.a.drivable && c.b.drivable);
  assert.ok(rr.length >= 16, `${rr.length} audited road-over-road crossings`);
  for (const c of rr) {
    assert.equal(c.status, 'grade-separated (tagged)');
    for (const n of g.nodes) {
      if (Math.hypot(n.x - c.at[0], n.z - c.at[1]) > 6) continue;
      const ids = new Set(n.edges.map((e) => g.edges[e].osmId));
      assert.ok(!(ids.has(c.a.osmId) && ids.has(c.b.osmId)), `no junction between ${c.a.osmId} and ${c.b.osmId} at the crossing ${c.at}`);
    }
  }
});

test('routes from Abuja Estate to every built section', () => {
  const p = streetPoint(3.5, -7.6), [ex, ez] = estateToAbuja(p.x, p.z); // the estate spawn's sidewalk
  for (const s of built) {
    const cx = (s.box.min[0] + s.box.max[0]) / 2, cz = (s.box.min[1] + s.box.max[1]) / 2;
    // a junction of through roads (not a service lane) near the section's centre
    const v0 = nodeNear((n) => sectionOf(g.nodes[n].x, g.nodes[n].z)?.id === s.id && g.nodes[n].edges.every((e) => g.edges[e].highway !== 'service'), cx, cz);
    // a connector square with no junction (Stage C.3: [3,-1], crossed by Shehu Shagari Way's two carriageways): a vertex of
    // a through road inside it, on an edge between two nodes driven to and from
    const thru = v0 !== undefined ? null : g.edges.filter((e) => e.highway !== 'service' && fromHub.has(e.from) && toHub.has(e.to)).flatMap((e) => e.points.slice(1, -1).filter((p) => sectionOf(p[0], p[1])?.id === s.id).map((p) => ({ p, e })))[0];
    assert.ok(v0 !== undefined || thru, `${s.id}: a reachable junction or through road`);
    const target: XZ = v0 !== undefined ? [g.nodes[v0].x, g.nodes[v0].z] : thru!.p;
    const names = v0 !== undefined ? g.nodes[v0].edges.map((e) => g.edges[e].name) : [thru!.e.name];
    const r = net.route(ex, ez, target[0], target[1], 'drive', undefined, { a: 'abuja-estate', b: 'wuse-2' });
    assert.ok(r, `estate → ${s.id}`);
    assert.ok(r!.streets.includes('Abuja Estate Road'), `estate → ${s.id} leaves by its entrance road`);
    // it ends at the junction, or (routing.ts END_CLOSE: a drive may end on the nearer side of a dual carriageway when
    // that is shorter) on the other carriageway of the same street, in the same section
    const end = r!.points[r!.points.length - 1], endEdge = g.edges[r!.edgeAt[r!.edgeAt.length - 1]];
    assert.ok(r!.endOffset < 1 || (r!.endOffset < 40 && sectionOf(end[0], end[1])?.id === s.id && names.some((n) => n !== null && n === endEdge?.name)), `estate → ${s.id} ends at its junction (${r!.endOffset.toFixed(1)} m off, on ${endEdge?.name})`);
    const back = net.route(target[0], target[1], ex, ez, 'drive', undefined, { a: 'wuse-2', b: 'abuja-estate' });
    assert.ok(back && back.streets.includes('Abuja Estate Road'), `${s.id} → estate`);
  }
});

test('routes from residential streets in every section to the main commercial roads', () => {
  const targets = ['Aminu Kano Crescent', 'Adetokunbo Ademola Crescent', 'Ahmadu Bello Way'].map((name) => {
    const v = nodeNear((n) => g.nodes[n].edges.some((e) => g.edges[e].name === name), A.WIN.max[0], A.WIN.max[1]);
    return { name, v };
  });
  for (const s of built) {
    const cx = (s.box.min[0] + s.box.max[0]) / 2, cz = (s.box.min[1] + s.box.max[1]) / 2;
    const v = nodeNear((n) => sectionOf(g.nodes[n].x, g.nodes[n].z)?.id === s.id && g.nodes[n].edges.some((e) => g.edges[e].highway === 'residential'), cx, cz);
    if (v === undefined) continue; // a section with no residential street on the main network
    for (const t of targets) {
      const r = net.route(g.nodes[v].x, g.nodes[v].z, g.nodes[t.v].x, g.nodes[t.v].z, 'drive', undefined, { a: 'wuse-2', b: 'wuse-2' });
      assert.ok(r && r.streets.includes(t.name), `${s.id} residential → ${t.name}`);
    }
  }
});

// (Sani Abacha Way in section [-1,2]: each motorway carriageway runs between two edges of the built sections, so a car can
// drive onto it by an OSM slip road and off it by another, but not round and back within the sections)
test('expressways: entered and left only by OSM slip roads or OSM junctions, never against a one-way carriageway', () => {
  const fast = (h: string) => /^(motorway|trunk)$/.test(h);
  const onFast = (v: number) => g.nodes[v].edges.some((e) => fast(g.edges[e].highway));
  const entries = main.nodes.filter((v) => onFast(v) && fromHub.has(v)), exits = main.nodes.filter((v) => onFast(v) && toHub.has(v));
  assert.ok(entries.length > 0 && exits.length > 0, 'an expressway on the main network can be entered and left');
  const raw = A.rawAt;
  const keyOf = (x: number, z: number) => `${x.toFixed(2)},${z.toFixed(2)}`;
  // every node where an expressway meets another class of road is an OSM node shared by those ways
  for (const n of g.nodes) {
    const hw = n.edges.map((e) => g.edges[e].highway);
    if (!hw.some(fast) || hw.every((h) => fast(h))) continue;
    const ids = new Set(n.edges.map((e) => g.edges[e].osmId));
    const at = (raw.get(keyOf(n.x, n.z)) ?? []).filter((w) => ids.has(w.id));
    assert.ok(new Set(at.map((w) => w.id)).size >= 2 || A.inventedJunctions.length === 0, `expressway junction at ${n.x},${n.z} is in OSM`);
  }
  // a residential street onto an expressway and back off it, by the network's own routes
  const on = entries[0], off = exits[0];
  const from = nodeNear((n) => g.nodes[n].edges.some((e) => g.edges[e].highway === 'residential'), g.nodes[on].x, g.nodes[on].z);
  for (const [a, b] of [[from, on], [off, from]]) {
    const r = net.route(g.nodes[a].x, g.nodes[a].z, g.nodes[b].x, g.nodes[b].z, 'drive', undefined, { a: 'wuse-2', b: 'wuse-2' });
    assert.ok(r, 'onto / off the expressway');
    assert.ok(r!.edgeAt.some((i) => /_link$/.test(g.edges[i].highway)), 'by a slip road');
    // never against a one-way edge: consecutive points of the same edge run in its direction
    for (let i = 1; i < r!.points.length; i++) {
      const e = g.edges[r!.edgeAt[i - 1]];
      if (!e?.oneway) continue;
      const s0 = stationAlong(e.points, r!.points[i - 1]), s1 = stationAlong(e.points, r!.points[i]);
      assert.ok(s1 >= s0 - 0.5, `one-way ${e.name ?? e.highway} driven forwards`);
    }
  }
});
function stationAlong(pts: XZ[], p: XZ) {
  let acc = 0, best = { s: 0, d: Infinity };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    const u = Math.max(0, Math.min(L, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L));
    const d = Math.hypot(p[0] - a[0] - (dx / L) * u, p[1] - a[1] - (dz / L) * u);
    if (d < best.d) best = { s: acc + u, d };
    acc += L;
  }
  return best.s;
}

test('road surfaces meet across every seam between two built tiles (no gap where a network road crosses)', () => {
  const layersOf = new Map(index.map((t) => [t.id, makeLayerTest(read(`apps/client/public/geo/tiles/${t.id}/roads.json`).layers)]));
  const paved = (id: string, x: number, z: number) => ['asphalt', 'markings'].some((l) => layersOf.get(id)!(l, x, z));
  let crossings = 0;
  for (const a of index) for (const b of index) {
    if (b.offset[0] - a.offset[0] + (b.offset[1] - a.offset[1]) !== 1 || Math.abs(b.offset[0] - a.offset[0]) + Math.abs(b.offset[1] - a.offset[1]) !== 1) continue;
    const vertical = b.offset[0] === a.offset[0] + 1; // b east of a: the seam is x = a.max[0]
    const line = vertical ? a.bounds.max[0] : a.bounds.max[1];
    for (const e of g.edges) {
      if (e.highway === 'service' || e.osmId < 1000) continue;
      for (let i = 1; i < e.points.length; i++) {
        const p = e.points[i - 1], q = e.points[i], c0 = vertical ? p[0] : p[1], c1 = vertical ? q[0] : q[1];
        if ((c0 - line) * (c1 - line) >= 0) continue;
        const t = (line - c0) / (c1 - c0), x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
        const o = vertical ? [x, z] : [x, z];
        const within = vertical ? z > a.bounds.min[1] + 1 && z < a.bounds.max[1] - 1 : x > a.bounds.min[0] + 1 && x < a.bounds.max[0] - 1;
        if (!within) continue;
        crossings++;
        const [ax, az] = vertical ? [o[0] - 1, o[1]] : [o[0], o[1] - 1], [bx, bz] = vertical ? [o[0] + 1, o[1]] : [o[0], o[1] + 1];
        assert.ok(paved(a.id, ax, az), `${e.name ?? e.highway} paved on ${a.id}'s side of its seam with ${b.id} at ${x.toFixed(1)},${z.toFixed(1)}`);
        assert.ok(paved(b.id, bx, bz), `${e.name ?? e.highway} paved on ${b.id}'s side of its seam with ${a.id} at ${x.toFixed(1)},${z.toFixed(1)}`);
      }
    }
  }
  assert.ok(crossings > 40, `${crossings} road crossings of tile seams checked`);
  // the window's seams with the tiles beside it (Stage C.2: the connector square [-1,0] lies west of the window): the
  // window's own surfaces stop short of its edge and the tile paves across it, so both sides are paved by one of the two
  const win = makeLayerTest(read('apps/client/src/world/wuse2/geo/wuse2-roads.json').layers);
  const pavedAny = (id: string, x: number, z: number) => paved(id, x, z) || ['asphalt', 'markings'].some((l) => win(l, x, z));
  let winCrossings = 0;
  for (const t of index.filter((x) => Math.abs(x.offset[0]) + Math.abs(x.offset[1]) === 1)) {
    const vertical = t.offset[1] === 0, line = vertical ? (t.offset[0] > 0 ? t.bounds.min[0] : t.bounds.max[0]) : (t.offset[1] > 0 ? t.bounds.min[1] : t.bounds.max[1]);
    for (const e of g.edges) {
      if (e.highway === 'service' || e.osmId < 1000) continue;
      for (let i = 1; i < e.points.length; i++) {
        const p = e.points[i - 1], q = e.points[i], c0 = vertical ? p[0] : p[1], c1 = vertical ? q[0] : q[1];
        if ((c0 - line) * (c1 - line) >= 0) continue;
        const u = (line - c0) / (c1 - c0), x = p[0] + (q[0] - p[0]) * u, z = p[1] + (q[1] - p[1]) * u;
        if (vertical ? z < t.bounds.min[1] + 1 || z > t.bounds.max[1] - 1 : x < t.bounds.min[0] + 1 || x > t.bounds.max[0] - 1) continue;
        winCrossings++;
        for (const d of [-1, 1]) assert.ok(pavedAny(t.id, vertical ? x + d : x, vertical ? z : z + d), `${e.name ?? e.highway} paved at the window seam with ${t.id} (${x.toFixed(1)},${z.toFixed(1)} ${d})`);
      }
    }
  }
  assert.ok(winCrossings > 10, `${winCrossings} road crossings of the window's seams checked`);
});

test('Stage C.3: Memorial Drive, Sani Abacha Way North, Lamu Audu Drive, Ladi Kwali Street and Red Sea Close are driven onto and off, one-way rules obeyed', () => {
  const p = streetPoint(3.5, -7.6), [ex, ez] = estateToAbuja(p.x, p.z);
  for (const name of ['Memorial Drive', 'Sani Abacha Way North', 'Lamu Audu Drive', 'Ladi Kwali Street', 'Red Sea Close']) {
    const on = main.nodes.filter((v) => g.nodes[v].edges.some((e) => g.edges[e].name === name));
    assert.ok(on.length > 0, `${name} is on the main network`);
    const onto = on.filter((v) => fromHub.has(v)).some((v) => net.route(ex, ez, g.nodes[v].x, g.nodes[v].z, 'drive', undefined, { a: 'abuja-estate', b: 'wuse-2' })?.streets.includes(name));
    assert.ok(onto, `Abuja Estate → along ${name}`);
    const off = on.filter((v) => toHub.has(v)).some((v) => net.route(g.nodes[v].x, g.nodes[v].z, ex, ez, 'drive', undefined, { a: 'wuse-2', b: 'abuja-estate' })?.streets.includes('Abuja Estate Road'));
    assert.ok(off, `${name} → Abuja Estate`);
  }
  // Ladi Kwali Street runs whole (both carriageways, 177112944 and 177112947, through [2,4]): more than 1.3 km in game
  const ladi = g.edges.filter((e) => e.name === 'Ladi Kwali Street').reduce((a, e) => a + e.length, 0);
  assert.ok(ladi > 1300, `Ladi Kwali Street ${Math.round(ladi)} m`);
});

test('Stage C.3: every one-way gap lies at the outer edge of the built area (no carriageway that traps a car inside)', () => {
  // a node within 10 m of a built box's side with no built box beyond it
  const builtAt = (x: number, z: number) => built.some((s) => x >= s.box.min[0] && x <= s.box.max[0] && z >= s.box.min[1] && z <= s.box.max[1]);
  const atOuterEdge = (v: number) => { const n = g.nodes[v]; return [[12, 0], [-12, 0], [0, 12], [0, -12]].some(([dx, dz]) => !builtAt(n.x + dx, n.z + dz)); };
  for (const [label, bad] of [['entered only from outside', (v: number) => !fromHub.has(v)], ['left only to outside', (v: number) => !toHub.has(v)]] as const) {
    const badSet = new Set(main.nodes.filter(bad)), seen = new Set<number>();
    for (const s of badSet) {
      if (seen.has(s)) continue;
      const grp = [s]; seen.add(s);
      for (let i = 0; i < grp.length; i++) for (const eid of g.nodes[grp[i]].edges) { const e = g.edges[eid], u = e.from === grp[i] ? e.to : e.from; if (badSet.has(u) && !seen.has(u)) { seen.add(u); grp.push(u); } }
      const roads = [...new Set(grp.flatMap((v) => g.nodes[v].edges.map((e) => g.edges[e].name ?? g.edges[e].highway)))].join(', ');
      assert.ok(grp.some(atOuterEdge), `${label}: ${roads} at ${g.nodes[s].x.toFixed(0)},${g.nodes[s].z.toFixed(0)} reaches no outer edge`);
    }
  }
});

test('Stage C.3: every network road in every tile and in the window has a road surface (no routable phantom)', () => {
  const winWays = new Set(read('apps/client/src/world/wuse2/geo/wuse2-roads.json').roads.map((r: { osmId: number }) => r.osmId));
  const surfaced = new Map(index.map((t) => [t.id, new Set(read(`apps/client/public/geo/tiles/${t.id}/roads.json`).roads.map((r: { osmId: number }) => r.osmId))]));
  let checked = 0;
  for (const e of g.edges) {
    if (e.osmId < 1000) continue; // the estate's own roads (their own surfaces)
    for (let i = 1; i < e.points.length; i++) {
      const p = e.points[i - 1], q = e.points[i], m: XZ = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const s = sectionOf(m[0], m[1]);
      if (!s) continue;
      // the window: away from its edges (where a tile's surface may carry the road across the seam)
      if (s.id === 'window') { if (m[0] > A.WIN.min[0] + 6 && m[0] < A.WIN.max[0] - 6 && m[1] > A.WIN.min[1] + 6 && m[1] < A.WIN.max[1] - 6) { checked++; assert.ok(winWays.has(e.osmId), `window: ${e.name ?? e.highway} (${e.osmId}) has a surface`); } continue; }
      checked++;
      assert.ok(surfaced.get(s.id)!.has(e.osmId), `${s.id}: ${e.name ?? e.highway} (${e.osmId}) has a surface`);
    }
  }
  assert.ok(checked > 5000, `${checked} network segments checked`);
});
