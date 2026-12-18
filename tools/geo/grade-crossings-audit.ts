/**
 * Wuse II Stage C.4-A: classification of the road-over-road crossings found by the Stage C.2/C.3 audit
 * (data/geo/grade-separation.json, tools/geo/grade-separation.ts), grouped into structure sites, with the elevation
 * information each one has in OpenStreetMap and what it lacks. OSM only (© OpenStreetMap contributors, ODbL), plus the
 * 30 m surface model's ground height at each crossing (approximate). Nothing here is a measured deck height.
 *
 * Writes data/geo/grade-crossings-c4a.json and docs/abuja/wuse2-stage-c4a/crossings.md.
 * Run: node tools/geo/grade-crossings-audit.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { analyse, ROOT } from './wuse2-connectivity.ts';
import { groundAt } from './terrain-sample.ts';

type XZ = [number, number];
type Tags = Record<string, string>;
const J = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const GS = J('data/geo/grade-separation.json');
const A = analyse();
const tagsOf = new Map<number, Tags>(A.rawWays.map((w: { id: number; tags: Tags }) => [w.id, w.tags]));
const ptsOf = new Map<number, XZ[]>(A.rawWays.map((w: { id: number; pts: XZ[] }) => [w.id, w.pts]));

// ground (30 m surface model, approximate)
const ground = groundAt;

interface Side { osmId: number; name: string | null; kind: string; layer: number; bridge: string | null; tunnel: string | null; drivable: boolean; inGameNetwork: boolean }
interface Crossing { at: XZ; section: string | null; a: Side; b: Side; status: string; over: number | null }
const rr: Crossing[] = GS.crossings.filter((c: Crossing) => c.status !== 'untagged crossing' && c.a.drivable && c.b.drivable && c.a.inGameNetwork && c.b.inGameNetwork);
if (rr.length !== GS.summary.roadOverRoadSeparatedBothInGame) throw new Error(`expected ${GS.summary.roadOverRoadSeparatedBothInGame} road-over-road crossings, found ${rr.length}`);

const ARTERIAL = /^(motorway|trunk|primary|secondary)$/;
const roadName = (s: Side) => s.name ?? `(${s.kind})`;
/** what OSM says about elevation and size on a way, and what it does not */
function evidence(id: number) {
  const t = tagsOf.get(id) ?? {};
  const has = (k: string) => t[k] != null;
  return {
    layer: t.layer ?? null, bridge: t.bridge ?? null, tunnel: t.tunnel ?? null, structure: t['bridge:structure'] ?? null,
    lanes: t.lanes ?? null, width: t.width ?? t['est_width'] ?? null, maxheight: t.maxheight ?? null, embankment: t.embankment ?? null,
    cutting: t.cutting ?? null, incline: t.incline ?? null, ele: t.ele ?? null, surface: t.surface ?? null,
    missing: ['ele', 'maxheight', 'bridge:structure', 'width', 'lanes', 'embankment', 'incline'].filter((k) => !has(k) && !(k === 'width' && has('est_width'))),
  };
}
/** link ways (ramps) touching either road within 250 m of the crossing: the sign of an interchange */
const links = A.rawWays.filter((w: { tags: Tags }) => /_link$/.test(w.tags.highway ?? '')) as { id: number; tags: Tags; pts: XZ[] }[];
const nearLinks = (at: XZ) => links.filter((w) => w.pts.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < 250)).map((w) => w.id);

function classify(c: Crossing) {
  const over = c.over === c.a.osmId ? c.a : c.b, under = over === c.a ? c.b : c.a;
  const ramps = nearLinks(c.at);
  let type: string;
  if (under.layer < 0 && !over.bridge) type = 'underpass (the road below is layer −1)';
  else if (over.name && over.name === under.name) type = 'carriageway over carriageway of the same road';
  else if (/_link$/.test(under.kind) || /_link$/.test(over.kind)) type = 'bridge over or carrying a ramp (link road)';
  else if (ARTERIAL.test(over.kind) && /^(motorway|trunk)$/.test(under.kind) && ramps.length) type = 'interchange flyover (arterial over expressway, with ramps)';
  else if (ARTERIAL.test(over.kind) && ARTERIAL.test(under.kind) && ramps.length) type = 'interchange flyover (arterial over arterial, with ramps)';
  else if (ARTERIAL.test(over.kind) && ARTERIAL.test(under.kind)) type = 'flyover without ramps (arterial over arterial)';
  else type = 'minor overpass';
  return { over, under, ramps, type };
}

// structure sites: crossings within 150 m of each other that share an over or under road name
const items = rr.map((c) => ({ c, ...classify(c) }));
const sites: (typeof items)[] = [];
for (const it of items) {
  const s = sites.find((g) => g.some((o) => Math.hypot(o.c.at[0] - it.c.at[0], o.c.at[1] - it.c.at[1]) < 150 && (roadName(o.over) === roadName(it.over) || roadName(o.under) === roadName(it.under) || roadName(o.over) === roadName(it.under))));
  if (s) s.push(it); else sites.push([it]);
}
const out = sites.map((g, i) => {
  const cx = g.reduce((s, o) => s + o.c.at[0], 0) / g.length, cz = g.reduce((s, o) => s + o.c.at[1], 0) / g.length;
  const overIds = [...new Set(g.map((o) => o.over.osmId))], underIds = [...new Set(g.map((o) => o.under.osmId))];
  const types = [...new Set(g.map((o) => o.type))];
  const gr = g.map((o) => ground(o.c.at[0], o.c.at[1])).filter((v): v is number => v != null);
  return {
    site: i + 1,
    centre: [Math.round(cx * 10) / 10, Math.round(cz * 10) / 10] as XZ,
    sections: [...new Set(g.map((o) => o.c.section))],
    over: [...new Set(g.map((o) => roadName(o.over)))], under: [...new Set(g.map((o) => roadName(o.under)))],
    crossings: g.length, type: types.length === 1 ? types[0] : types.join(' + '),
    overWays: overIds.map((id) => ({ osmId: id, highway: tagsOf.get(id)?.highway ?? null, ...evidence(id) })),
    underWays: underIds.map((id) => ({ osmId: id, highway: tagsOf.get(id)?.highway ?? null, ...evidence(id) })),
    ramps: [...new Set(g.flatMap((o) => o.ramps))],
    groundAtCrossingsM: gr.length ? { min: Math.round(Math.min(...gr) * 10) / 10, max: Math.round(Math.max(...gr) * 10) / 10, source: '30 m surface model, approximate; same value for both roads (the model cannot separate levels)' } : null,
    elevation: { deckHeight: 'unknown (not in OSM)', clearance: 'unknown (no maxheight tag)', relativeOrder: 'OSM layer / bridge / tunnel only' },
    pilot: g.some((o) => roadName(o.over) === 'Ahmadu Bello Way' && roadName(o.under) === 'Nnamdi Azikiwe Expressway'),
  };
});

const summary = {
  roadOverRoadCrossings: rr.length,
  sites: out.length,
  byType: Object.fromEntries([...new Set(out.map((s) => s.type))].map((t) => [t, { sites: out.filter((s) => s.type === t).length, crossings: out.filter((s) => s.type === t).reduce((n, s) => n + s.crossings, 0) }])),
};
const allOver = out.flatMap((s) => s.overWays), allUnder = out.flatMap((s) => s.underWays);
const count = (arr: { [k: string]: unknown }[], k: string) => arr.filter((w) => w[k] != null).length;
const tagStats = Object.fromEntries(['layer', 'bridge', 'structure', 'lanes', 'width', 'maxheight', 'embankment', 'incline', 'ele'].map((k) => [k, { overWays: `${count(allOver, k)}/${allOver.length}`, underWays: `${count(allUnder, k)}/${allUnder.length}` }]));
const result = {
  generated: new Date().toISOString(),
  source: 'data/geo/grade-separation.json (OpenStreetMap, © OpenStreetMap contributors, ODbL) and the tiles\' 30 m surface model',
  note: 'Classification and evidence only. No deck height, clearance or gradient in OSM for any of these; nothing here is measured.',
  summary: { roadOverRoadCrossings: summary.roadOverRoadCrossings, sites: summary.sites, byType: summary.byType, tagsPresent: tagStats },
  sites: out,
};
fs.writeFileSync(path.join(ROOT, 'data/geo/grade-crossings-c4a.json'), JSON.stringify(result, null, 1) + '\n');

// report
const L: string[] = [];
L.push('# Road-over-road crossings: classification (Stage C.4-A)', '');
L.push(`Generated by \`node tools/geo/grade-crossings-audit.ts\` from \`data/geo/grade-separation.json\`. OpenStreetMap data, © OpenStreetMap contributors (ODbL). Data: \`data/geo/grade-crossings-c4a.json\`.`, '');
L.push(`**${rr.length} crossings** where two drivable roads of the game's network cross at different levels, without a shared node, at **${out.length} structure sites**.`, '');
L.push('| Type | Sites | Crossings |', '|---|---:|---:|');
for (const [t, v] of Object.entries(summary.byType)) L.push(`| ${t} | ${v.sites} | ${v.crossings} |`);
L.push('', '## Elevation information in OSM', '', 'How many of the ways involved carry each tag (over / under):', '', '| Tag | Ways above | Ways below |', '|---|---:|---:|');
for (const [k, v] of Object.entries(tagStats)) L.push(`| \`${k === 'structure' ? 'bridge:structure' : k}\` | ${v.overWays} | ${v.underWays} |`);
L.push('', '**Missing everywhere:** deck height, clearance (`maxheight`), structure type, embankment and incline. OSM gives the order of levels only (`layer`, `bridge`, `tunnel`). The 30 m surface model gives one ground height per point and cannot separate a deck from the road below. Every height used later in this stage is a design value, not a measurement.', '');
L.push('## Sites', '', '| # | Square | Above | Below | Crossings | Type | Ramps within 250 m | Ground (m, approx.) |', '|---:|---|---|---|---:|---|---:|---|');
for (const s of out) L.push(`| ${s.site}${s.pilot ? ' (pilot)' : ''} | ${s.sections.map((x) => (x ?? '').replace('wuse2-sq', '[').replace('_', ',') + (x ? ']' : '')).join(' ')} | ${s.over.join(', ')} (${s.overWays.map((w) => w.osmId).join(', ')}) | ${s.under.join(', ')} (${s.underWays.map((w) => w.osmId).join(', ')}) | ${s.crossings} | ${s.type} | ${s.ramps.length} | ${s.groundAtCrossingsM ? `${s.groundAtCrossingsM.min} to ${s.groundAtCrossingsM.max}` : '—'} |`);
fs.mkdirSync(path.join(ROOT, 'docs/abuja/wuse2-stage-c4a'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs/abuja/wuse2-stage-c4a/crossings.md'), L.join('\n') + '\n');
console.log(JSON.stringify(result.summary, null, 1));
for (const s of out) console.log(s.site, s.pilot ? 'PILOT' : '', s.sections.join(' '), s.over.join(','), '>', s.under.join(','), s.crossings, s.type, 'ramps', s.ramps.length);
