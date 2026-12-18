/**
 * Wuse II Stage C.4-A.2: turns a finished design (interchange-design.ts) into the outputs every site needs: the elevation
 * contract the bridge kit and the engine read (schema 2), the audit of clearance and gradients, the signs, and the list of
 * road stretches that leave the ground. Split out of the pilot's own file so that another site needs only its `Site`.
 */
import { DESIGN, designInterchange, distTo, Line, type Section, type Site, type Way, type XZ } from './interchange-design.ts';

export interface SiteInfo extends Site {
  /** the direction sign before an exit: a road name from OpenStreetMap, by line */
  exitText: string[];
  /** replace the notes on sources where a site is not built from map data (test fixtures) */
  sourceNote?: string; groundNote?: string;
}

export function buildContract(site: SiteInfo, ways: Way[], width: (id: number) => number, ground?: (x: number, z: number) => number | null) {
  const byId = new Map(ways.map((w) => [w.id, w])), D = DESIGN, R = designInterchange(site, ways, width, D, ground);
  const hyp = Math.hypot, r2 = (v: number) => Math.round(v * 100) / 100, r3 = (v: number) => Math.round(v * 1000) / 1000, r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  const right = (d: XZ): XZ => [-d[1], d[0]], off = (p: XZ, u: XZ, o: number): XZ => [p[0] + u[0] * o, p[1] + u[1] * o];
  const gnd = R.gnd;

  // ------------------------------------------------------------------ signs (road names from OSM; no brands, no distances)
  interface Sign { kind: 'guide' | 'height' | 'merge' | 'noentry'; text: string[]; arrow?: 'ahead-right' | 'ahead-left' | 'from-left'; x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; mount: 'fascia' | 'post'; baseM?: number }
  const signs: Sign[] = [];
  for (const b of R.below) { // on the first deck each expressway carriageway meets: the road overhead and the clearance
    const met = R.decks.map((d) => { for (let s = d.vA; s <= d.vB; s += 0.5) if (distTo(d.L.at(s), b.pts) < 0.4) return { d, s }; return null; }).filter((x) => x != null);
    const line = new Line(b.pts), sOn = (p: XZ) => { let bs = 0, bd = Infinity; for (let s = 0; s <= line.length; s += 1) { const q = line.at(s), dd = hyp(q[0] - p[0], q[1] - p[1]); if (dd < bd) { bd = dd; bs = s; } } return bs; };
    const first = met.map((m) => ({ ...m, at: sOn(m.d.L.at(m.s)) })).sort((x, y) => x.at - y.at)[0], t = line.dir(first.at), dir = first.d.L.dir(first.s), u = right(dir);
    const side = u[0] * t[0] + u[1] * t[1] < 0 ? 1 : -1; // the face this traffic sees
    const y = first.d.yAt(first.s) + 0.25, q = off(first.d.L.at(first.s), u, side > 0 ? R.outerR + 0.08 : -R.outerL - 0.08), q2 = off(q, dir, 3.4), face = { nx: u[0] * side, nz: u[1] * side, mount: 'fascia' as const };
    signs.push({ kind: 'guide', text: [first.d.name], x: q[0], z: q[1], y, w: 4.6, h: 0.9, ...face });
    signs.push({ kind: 'height', text: [`${D.clearanceM.toFixed(1)} m`], x: q2[0], z: q2[1], y, w: 0.95, h: 0.95, ...face });
  }
  for (const d of R.decks) for (const n of d.noses) {
    const exit = n.dir > 0, L = n.side < 0, s = exit ? d.tieA + 8 : n.s - 22, t = d.L.dir(s), q = off(d.L.at(s), right(t), L ? -(exit ? R.outerL + 2.2 : R.outerL - 0.15) : exit ? R.outerR + 1.5 : R.outerR - 0.15), deck = d.yAt(s), at = { x: q[0], z: q[1], nx: -t[0], nz: -t[1], mount: 'post' as const, baseM: exit ? gnd(q) - 0.3 : deck }; // the wide sign's posts stand in the ground beside the walkway
    if (exit) signs.push({ kind: 'guide', text: site.exitText, arrow: L ? 'ahead-left' : 'ahead-right', y: deck + 3.3, w: 3.4, h: 1.5, ...at });
    else signs.push({ kind: 'merge', text: [], ...(L ? { arrow: 'from-left' as const } : {}), y: deck + 3, w: 1, h: 1, ...at });
  }
  R.roadways.forEach((r, i) => { // a ramp OSM tags access=no is closed to traffic: a no-entry sign where it is entered
    if (byId.get(r.osmIds[0])!.tags.access !== 'no') return;
    const q = R.rampSections[i].at(-3)!, n: XZ = [q.uz, -q.ux], e = off([q.x, q.z], [q.ux, q.uz], q.b + D.barrierM / 2), out = r.line.dir(r.line.length);
    const s = n[0] * out[0] + n[1] * out[1] < 0 ? -1 : 1; // traffic enters from the far end, so the face looks outwards
    signs.push({ kind: 'noentry', text: [], x: e[0], z: e[1], y: q.y + 2.6, nx: n[0] * s, nz: n[1] * s, w: 0.9, h: 0.9, mount: 'post', baseM: q.y });
  });

  // ------------------------------------------------------------------ audit of the finished design
  /** the least clearance over the roads below anywhere under the structure (0.25 m grid over every deck and raised ramp) */
  const clear = { minM: Infinity, deckMinM: {} as Record<string, number>, samples: 0, rampsOverRoads: 0, crossheadOverRoad: 0 };
  const overRoad = (p: XZ) => R.below.some((b) => distTo(p, b.pts) <= b.half);
  R.deckSections.forEach((sec, i) => {
    let m = Infinity;
    for (const q of sec) for (let o = q.a - D.barrierM; o <= q.b + R.outerR - R.halfRoad; o += 0.25) {
      const p = off([q.x, q.z], [q.ux, q.uz], o);
      if (!overRoad(p)) continue;
      if (q.kind !== 'viaduct') throw new Error('a filled approach stands on a road below');
      clear.samples++; m = Math.min(m, q.y - D.deckDepthM - gnd(p));
    }
    clear.deckMinM[R.decks[i].bridge] = r2(m); clear.minM = Math.min(clear.minM, m);
  });
  for (const sec of R.rampSections) for (const q of sec) for (let o = q.a - D.barrierM; o <= q.b + D.barrierM; o += 0.25) if (overRoad(off([q.x, q.z], [q.ux, q.uz], o))) clear.rampsOverRoads++;
  for (const sp of R.deckSupports.flat()) if (sp.kind === 'pier') for (let t = -1; t <= 1; t += 0.05) for (const w of [-0.8, 0.8]) if (overRoad(off(off([sp.x, sp.z], sp.lineDir, sp.lineHalfM * t), right(sp.lineDir), w))) clear.crossheadOverRoad++;
  const steepest = (y: (s: number) => number, a: number, b: number) => { let g = 0; for (let s = a; s + 1 <= b; s += 1) g = Math.max(g, Math.abs(y(s + 1) - y(s))); return r4(g); };
  const grade = {
    decks: Object.fromEntries(R.decks.map((d) => [d.bridge, steepest(d.yAt, d.tieA, d.tieB)])),
    // a ramp's whole raised path: from where it leaves the deck's centre line, through the merge, to the ground
    ramps: Object.fromEntries(R.roadways.map((r, i) => [r.osmIds.join('+'), steepest((s) => R.heightOn(r, s), 0, Math.min(R.rampSections[i].at(-1)!.s, r.line.length))])),
  };

  // ------------------------------------------------------------------ the contract
  const COLUMNS = ['s', 'x', 'z', 'ux', 'uz', 'a', 'b', 'y', 'ya', 'yb', 'yo', 'g', 'ga', 'gb', 'kind', 'walk', 'lo', 'ro', 'key', 'wk', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'] as const;
  const pack = (q: Section) => [r2(q.s), r3(q.x), r3(q.z), r4(q.ux), r4(q.uz), r3(q.a), r3(q.b), r3(q.y), r3(q.ya), r3(q.yb), r3(q.yo), r2(q.g), r2(q.ga), r2(q.gb), q.kind === 'viaduct' ? 1 : 0, q.walk, q.lo, q.ro, q.key ?? 0, r3(q.wk), r3(q.d1), r3(q.d2), r3(q.d3), r3(q.d4), r3(q.d5), r3(q.d6), r3(q.d7)];
  /** stretches of fill standing at least 0.4 m above the ground */
  function walls(sec: Section[]) {
    const runs: Section[][] = []; let run: Section[] = [];
    for (const q of sec) { if (q.kind === 'fill' && q.y - q.g >= 0.4) run.push(q); else { if (run.length > 1) runs.push(run); run = []; } }
    if (run.length > 1) runs.push(run);
    return runs.map((e) => ({ from: r2(e[0].s), to: r2(e.at(-1)!.s), maxHeightM: r2(Math.max(...e.map((x) => x.y - x.g))) }));
  }
  const supports = (list: (typeof R.deckSupports)[number]) => list.map((p) => ({ ...p, s: r2(p.s), x: r3(p.x), z: r3(p.z), lineDir: p.lineDir.map(r4), lineHalfM: r2(p.lineHalfM), columns: p.columns.map((c) => c.map(r3)), groundM: r2(p.groundM), deckM: r2(p.deckM), heightM: r2(p.heightM), faceClearM: p.faceClearM == null ? null : r2(p.faceClearM) }));
  const spans = (list: { s: number }[]) => list.slice(1).map((p, i) => r2(p.s - list[i].s));
  const top = (sec: Section[]) => r2(Math.max(...sec.map((q) => q.y - q.g)));
  const out = {
    schema: 2, generated: new Date().toISOString(), site: site.name,
    sources: {
      verified: site.sourceNote ?? 'road alignments, names, bridge/layer/access tags, the roads below, ramps and where they join: OpenStreetMap (© OpenStreetMap contributors, ODbL)',
      approximate: site.groundNote ?? "ground heights: the tiles' 30 m surface model (3×3 minimum filter)",
      design: 'heights, clearance, grades, spans, cross-sections, supports, lighting, drainage and sign positions follow from DESIGN: game design values, not survey data',
    },
    design: D, sectionColumns: COLUMNS,
    decks: R.decks.map((d, i) => ({
      carriageway: d.name, bridgeWay: d.bridge, ways: d.ways, lanes: d.lanes, widthM: r2(R.outerL + R.outerR), roadHalfM: R.halfRoad, outerLeftM: R.outerL, outerRightM: R.outerR,
      tieInM: { start: d.tieA, end: d.tieB, lengthM: d.tieB - d.tieA }, viaductM: { start: d.vA, end: d.vB, lengthM: d.vB - d.vA },
      maxHeightAboveGroundM: top(R.deckSections[i]), maxGrade: grade.decks[d.bridge], minClearanceM: clear.deckMinM[d.bridge],
      sections: R.deckSections[i].map(pack), supports: supports(R.deckSupports[i]), spansM: spans(R.deckSupports[i]), retainingWalls: walls(R.deckSections[i]),
      openings: d.openings.map((o) => ({ from: r2(o.s0), to: r2(o.s1), ramp: o.ramp, side: o.side })), noses: d.noses.map((n) => ({ s: n.s, joinS: r2(n.joinS), ramp: n.ramp, innerM: r2(n.inner), outerM: r2(n.outer), dir: n.dir, side: n.side })),
      crossingsM: R.crossings[i].map((z) => z.map(r2)),
      furniture: R.furniture[i],
      underLights: R.underLights[i].map((l) => ({ ...l, x: r3(l.x), y: r3(l.y), z: r3(l.z), ux: r4(l.ux), uz: r4(l.uz), ground: l.ground.map(r2) })),
    })),
    ramps: R.roadways.map((r, i) => ({
      osmIds: r.osmIds, merge: { type: r.merge.type, side: r.merge.side, bridgeWay: r.merge.deck.bridge, atS: r2(r.merge.s) }, access: byId.get(r.osmIds[0])!.tags.access ?? null, ownStructure: r.osmIds.some((id) => site.ownStructure.includes(id)),
      widthM: width(r.osmIds[0]), endsOnRamp: r.endsOn ? R.roadways[r.endsOn.roadway].osmIds : null, maxHeightAboveGroundM: top(R.rampSections[i]), maxGrade: grade.ramps[r.osmIds.join('+')],
      sections: R.rampSections[i].map(pack), supports: supports(R.rampSupports[i]), retainingWalls: walls(R.rampSections[i]),
    })),
    belowRoads: site.below.map((id) => ({ osmId: id, name: byId.get(id)!.tags.name, highway: byId.get(id)!.tags.highway, widthM: width(id), level: 'at grade (unchanged)' })),
    signs: signs.map((s) => ({ ...s, x: r3(s.x), y: r3(s.y), z: r3(s.z), nx: r4(s.nx), nz: r4(s.nz), ...(s.baseM != null ? { baseM: r3(s.baseM) } : {}) })),
    audit: { minClearanceM: r2(clear.minM), clearanceSamples: clear.samples, rampSamplesOverRoads: clear.rampsOverRoads, crossheadSamplesOverRoads: clear.crossheadOverRoad, maxGradeDecks: grade.decks, maxGradeRamps: grade.ramps },
  };

  // ------------------------------------------------------------------ what leaves the ground
  const cuts: Record<number, { paths: XZ[][]; caps: XZ[][] }> = {};
  /** take [from, to] (metres along the way) off the ground: the parts that stay, and at each cut a box over the removed side */
  function cut(id: number, from: number, to: number) {
    const l = new Line(byId.get(id)!.pts), paths: XZ[][] = [], caps: XZ[][] = [];
    const part = (a: number, b: number) => [l.at(a), ...l.pts.filter((_, i) => l.cum[i] > a + 0.01 && l.cum[i] < b - 0.01), l.at(b)];
    const cap = (s: number, way: 1 | -1) => { const p = l.at(s), t = l.dir(s), u = right(t), e = off(p, t, 14 * way); caps.push([off(p, u, -14), off(p, u, 14), off(e, u, 14), off(e, u, -14)]); };
    if (from > 0.01) { paths.push(part(0, from)); cap(from, 1); }
    if (to < l.length - 0.01) { paths.push(part(to, l.length)); cap(to, -1); }
    cuts[id] = { paths, caps };
  }
  for (const d of R.decks) {
    let s = 0;
    for (const id of d.ways) { const L = new Line(byId.get(id)!.pts).length, a = Math.max(0, d.tieA - s), b = Math.min(L, d.tieB - s); if (b > a) cut(id, a, b); s += L; }
  }
  R.roadways.forEach((r, i) => {
    let s = 0, at = r.line.pts[0]; const end = r.endsOn ? r.line.length : R.rampSections[i].at(-1)!.s;
    for (const id of r.osmIds) {
      const w = byId.get(id)!, L = new Line(w.pts).length, fwd = hyp(w.pts[0][0] - at[0], w.pts[0][1] - at[1]) < 0.5, b = Math.min(L, end - s);
      if (b > 0.01) { if (fwd) cut(id, 0, b); else cut(id, L - b, L); }
      at = fwd ? w.pts.at(-1)! : w.pts[0]; s += L;
    }
  });
  // the ground under walls and fill: pavements and roads beside it end at the wall
  const footprints: XZ[][] = [];
  function strip(sec: Section[], l: number, rr: number) {
    for (let k = 1; k < sec.length; k++) {
      const a = sec[k - 1], b = sec[k]; if (a.kind !== 'fill' || b.kind !== 'fill' || b.s - a.s < 0.005) continue;
      const e = (q: Section, o: number) => off([q.x, q.z], [q.ux, q.uz], o);
      footprints.push([e(a, a.a - l), e(a, a.b + rr), e(b, b.b + rr), e(b, b.a - l)]);
    }
  }
  for (const sec of R.deckSections) strip(sec, D.barrierM, R.outerR - R.halfRoad);
  for (const sec of R.rampSections) strip(sec, D.barrierM, D.barrierM);
  return { contract: out, cut: { roads: cuts, footprints: footprints.map((f) => f.map((p) => p.map(r3))) }, design: R };
}
export type Contract = ReturnType<typeof buildContract>['contract'];

export function report(out: Contract, cuts: object) {
  for (const d of out.decks) console.log(`${d.carriageway} ${d.bridgeWay}: ${d.widthM} m wide, raised ${d.tieInM.lengthM} m (${d.tieInM.start}–${d.tieInM.end}), on supports ${d.viaductM.lengthM} m, max height ${d.maxHeightAboveGroundM} m, max grade ${(d.maxGrade * 100).toFixed(2)} %, min clearance ${d.minClearanceM} m\n  spans ${d.spansM.join(', ')}; pier face clearances ${d.supports.filter((s) => s.kind === 'pier').map((s) => s.faceClearM).join(', ')}; walls ${d.retainingWalls.map((w) => `${w.from}–${w.to} (${w.maxHeightM} m)`).join(', ')}`);
  for (const r of out.ramps) console.log(`ramp ${r.osmIds.join('+')} ${r.merge.type} at s=${r.merge.atS}: raised to s=${r.sections.at(-1)![0]}, max height ${r.maxHeightAboveGroundM} m, max grade ${(r.maxGrade * 100).toFixed(2)} %, piers ${r.supports.filter((s) => s.kind === 'pier').length}${r.endsOnRamp ? `, ends on ${r.endsOnRamp.join('+')}` : ''}`);
  console.log('audit', JSON.stringify(out.audit), 'signs', out.signs.length, 'cut ways', Object.keys(cuts).join(','));
}
