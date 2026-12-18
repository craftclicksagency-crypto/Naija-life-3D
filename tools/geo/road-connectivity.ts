/**
 * Wuse II road connectivity report (Stage C.1): the analysis of tools/geo/wuse2-connectivity.ts written as JSON and an
 * aerial map (roads by component, dead ends by class, the 17 planned sections).
 *
 * Usage: node tools/geo/road-connectivity.ts <label> [outDir]   (default outDir docs/abuja/wuse2-stage-c1)
 * Sections: the Wuse II window and every tile in apps/client/public/geo/tiles/index.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { CONNECTORS, DRIVE, PLANNED, ROOT, analyse } from './wuse2-connectivity.ts';
import { T as GATE } from '../../apps/client/src/world/link/abujaLink.ts';

type XZ = [number, number];
const label = process.argv[2] ?? 'now';
const outDir = path.resolve(ROOT, process.argv[3] ?? 'docs/abuja/wuse2-stage-c1');
fs.mkdirSync(outDir, { recursive: true });
const { SIZE, boxAt, built, g, rawWays, comps, compOf, deadEnds, report: rep, total, byKind } = analyse();
const report = { label, ...rep };
fs.writeFileSync(path.join(outDir, `connectivity-${label}.json`), JSON.stringify(report, null, 1) + '\n');

// ------------------------------------------------------------------ aerial map
const SQUARES = [...PLANNED, ...CONNECTORS];
const all = SQUARES.map(([ox, oz]) => boxAt(ox, oz));
const X0 = Math.min(...all.map((b) => b.min[0])) - 60, Z0 = Math.min(...all.map((b) => b.min[1])) - 60;
const X1 = Math.max(...all.map((b) => b.max[0])) + 60, Z1 = Math.max(...all.map((b) => b.max[1])) + 60;
const K = 0.42, Wpx = Math.round((X1 - X0) * K), Hpx = Math.round((Z1 - Z0) * K) + 70;
const px = ([x, z]: XZ) => `${((x - X0) * K).toFixed(1)},${((z - Z0) * K + 70).toFixed(1)}`;
const PAL = ['#e11d48', '#f97316', '#a855f7', '#0ea5e9', '#eab308', '#14b8a6', '#ec4899', '#84cc16'];
const svg: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${Wpx}" height="${Hpx}" font-family="Segoe UI, Arial, sans-serif"><rect width="100%" height="100%" fill="#eef1ea"/>`];
// raw OSM drivable roads (context, light)
for (const w of rawWays) if (DRIVE.test(w.tags.highway)) svg.push(`<polyline points="${w.pts.map(px).join(' ')}" fill="none" stroke="#d3d8cf" stroke-width="${w.tags.highway === 'service' ? 1 : 2}"/>`);
for (const [i, [ox, oz]] of SQUARES.entries()) {
  const b = all[i], isBuilt = built.some((s) => s.offset[0] === ox && s.offset[1] === oz), conn = i >= PLANNED.length;
  const stroke = !isBuilt ? '#94a3b8' : conn ? '#d97706' : '#16a34a';
  svg.push(`<rect x="${((b.min[0] - X0) * K).toFixed(1)}" y="${((b.min[1] - Z0) * K + 70).toFixed(1)}" width="${(SIZE * K).toFixed(1)}" height="${(SIZE * K).toFixed(1)}" fill="${!isBuilt ? 'none' : conn ? 'rgba(217,119,6,0.06)' : 'rgba(22,163,74,0.07)'}" stroke="${stroke}" stroke-width="1.5" stroke-dasharray="${isBuilt ? '' : '6 5'}"/>`);
  svg.push(`<text x="${((b.min[0] - X0) * K + 5).toFixed(1)}" y="${((b.min[1] - Z0) * K + 84).toFixed(1)}" font-size="11" fill="${!isBuilt ? '#64748b' : conn ? '#92400e' : '#166534'}">[${ox},${oz}]${conn ? ' connector' : ''}</text>`);
}
const colour = (c: number) => (c === 0 ? '#334155' : PAL[(c - 1) % PAL.length]);
for (const e of g.edges) svg.push(`<polyline points="${e.points.map(px).join(' ')}" fill="none" stroke="${colour(compOf[e.from])}" stroke-width="${e.highway === 'service' ? 1.4 : /motorway|trunk|primary/.test(e.highway) ? 3.4 : 2.4}" stroke-linecap="round"/>`);
const DE: Record<string, string> = { artificial: '#dc2626', 'link-corridor-wall': '#dc2626', 'section-edge': '#2563eb', 'osm-dead-end': '#6b7280', 'osm-continues-non-drivable': '#a16207', 'fictional-estate': '#d97706' };
for (const d of deadEnds) {
  const [cx, cy] = px([d.x, d.z]).split(',').map(Number);
  svg.push(d.kind === 'artificial' || d.kind === 'link-corridor-wall' ? `<path d="M${cx - 5},${cy - 5}L${cx + 5},${cy + 5}M${cx - 5},${cy + 5}L${cx + 5},${cy - 5}" stroke="${DE[d.kind]}" stroke-width="2.4"/>` : `<circle cx="${cx}" cy="${cy}" r="2.6" fill="${DE[d.kind] ?? '#000'}"/>`);
}
// grade-separated crossings from the audit (tools/geo/grade-separation.ts), road over road: a black diamond
const gsFile = path.join(ROOT, 'data/geo/grade-separation.json');
const gs = fs.existsSync(gsFile) ? (JSON.parse(fs.readFileSync(gsFile, 'utf8')).crossings as { at: XZ; status: string; a: { drivable: boolean }; b: { drivable: boolean } }[]).filter((c) => c.a.drivable && c.b.drivable && c.status !== 'untagged crossing') : [];
for (const c of gs) { const [cx, cy] = px(c.at).split(',').map(Number); svg.push(`<path d="M${cx},${cy - 6}L${cx + 6},${cy}L${cx},${cy + 6}L${cx - 6},${cy}Z" fill="#0b1118" stroke="#fff" stroke-width="1"/>`); }
const [gx, gy] = px(GATE).split(',').map(Number);
svg.push(`<rect x="${gx - 7}" y="${gy - 7}" width="14" height="14" rx="3" fill="#f5a623" stroke="#0b1118"/><text x="${gx}" y="${gy + 4}" font-size="9" font-weight="800" text-anchor="middle">AE</text>`);
svg.push(`<rect width="100%" height="64" fill="#0b1118"/><text x="14" y="24" font-size="17" font-weight="700" fill="#f8fafc">Wuse II route network: ${label} (${built.filter((s) => !s.connector).length} of ${PLANNED.length} sections + ${built.filter((s) => s.connector).length} connector squares)</text>`);
svg.push(`<text x="14" y="48" font-size="12.5" fill="#cbd5e1">${(total / 1000).toFixed(1)} km of route network · ${comps.length} components (main ${report.components.mainShare} % of length) · dead ends: ${Object.entries(byKind).map(([k, v]) => `${k} ${v}`).join(', ')} · grey: OSM roads not in the network · ◆ grade-separated crossing (${gs.length}, flat in game) · © OpenStreetMap contributors</text>`);
svg.push('</svg>');
const svgText = svg.join('\n');
fs.writeFileSync(path.join(outDir, `aerial-${label}.svg`), svgText);
await sharp(Buffer.from(svgText)).png().toFile(path.join(outDir, `aerial-${label}.png`));
console.log(JSON.stringify({ ...report, deadEnds: { count: deadEnds.length, byKind }, components: { ...report.components, others: report.components.others.map((c) => `${c.id}: ${c.lengthM} m ${c.sections.join('+')} ${c.roads.slice(0, 4).join(', ')} — ${c.reason}`) } }, null, 1));
