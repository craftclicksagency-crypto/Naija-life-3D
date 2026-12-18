/**
 * H01 planning evidence: before / after aerial maps, the starter-community concept plan, the satellite check of the
 * site, and the measured site facts. Reads H01 outputs and the game's own data; changes nothing in the game.
 *
 * Usage: node tools/geo/h01-maps.mjs   (after h01-site-plan.mjs and h01-relocation.mjs)
 * Output: docs/abuja/h01/{before,after,community-plan,site-satellite}.png, docs/abuja/h01/site-facts.json
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import proj4 from 'proj4';
import { ROOT } from './lib.mjs';
import { loadH01Osm } from './h01-data.mjs';
import { wuse2Ring, inRing } from './wuse2-boundary.mjs';
import { geoToGrid, gridToGeo } from '../../packages/shared/src/geo.ts';
import { estateToAbuja, D0, T, G } from '../../apps/client/src/world/link/abujaLink.ts';
import { streetPoint, PLAYABLE } from '../../apps/client/src/world/streetlife/layout.ts';

const OUT = path.join(ROOT, 'docs/abuja/h01'), read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const r1 = (v) => +v.toFixed(1), xy = (lat, lon) => { const g = geoToGrid({ lat, lon }); return [g.e, -g.n]; };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const CREDIT = '© OpenStreetMap contributors (ODbL 1.0). Buildings also from Microsoft ML footprints (ODbL 1.0).';
const ring = wuse2Ring(), inv = read('docs/abuja/h01/relocation-inventory.json'), sp = read('docs/abuja/h01/site-plan.json');
const P = sp.placements.find((p) => p.candidateRank === 14), HALF = sp.siteM / 2, [cx, cz] = P.centre;
const plot = [[cx - HALF, cz - HALF], [cx + HALF, cz - HALF], [cx + HALF, cz + HALF], [cx - HALF, cz + HALF]];
const index = read('apps/client/public/geo/tiles/index.json').tiles;
const sets = [['0,0', read('apps/client/src/world/wuse2/geo/wuse2-benchmark.json')], ...index.map((t) => [t.offset.join(','), read('apps/client/public' + t.base + t.files.grey)])];
const roads = new Map(), builds = new Map();
for (const [, d] of sets) { for (const r of d.roads ?? []) roads.set(r.osmId, r); for (const b of d.buildings ?? []) builds.set(b.osmId, b); }
const { els } = loadH01Osm();
const lines = els.filter((e) => e.type === 'way' && e.geometry).map((e) => ({ id: e.id, t: e.tags ?? {}, pts: e.geometry.map((g) => xy(g.lat, g.lon)) }));
const ms = read('data/geo/raw/ms-footprints-h01.json').footprints.map((f) => f.ring.map(([lon, lat]) => xy(lat, lon)));

// the estate's playable strip in the Abuja frame (from the game's own street and link code)
const strip = []; for (let s = PLAYABLE.sMin; s <= PLAYABLE.sMax; s += 4) strip.push(s);
const side = (u) => strip.map((s) => { const p = streetPoint(s, u); return estateToAbuja(p.x, p.z); });
const estate = [...side(PLAYABLE.uMin), ...side(PLAYABLE.uMax).reverse()];

// ---- measured facts
const seg = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz); };
const edge = []; for (let i = 0; i < 4; i++) for (let k = 0; k < 30; k++) { const a = plot[i], b = plot[(i + 1) % 4]; edge.push([a[0] + (b[0] - a[0]) * k / 30, a[1] + (b[1] - a[1]) * k / 30]); }
const gap = (pts) => Math.min(...edge.map((p) => { let d = Infinity; for (let i = 1; i < pts.length; i++) d = Math.min(d, seg(p, pts[i - 1], pts[i])); return d; }));
const nearest = (f) => lines.filter(f).map((l) => ({ way: l.id, name: l.t.name ?? null, m: r1(gap(l.pts)) })).sort((a, b) => a.m - b.m)[0];
const metresInside = (pts, poly) => { let m = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L)); for (let k = 0; k < n; k++) if (inRing(a[0] + (b[0] - a[0]) * (k + .5) / n, a[1] + (b[1] - a[1]) * (k + .5) / n, poly)) m += L / n; } return m; };
const under = {}; for (const r of roads.values()) { const m = metresInside(r.points, estate); if (m > 1) under[r.name ?? `(${r.highway} ${r.osmId})`] = r1((under[r.name ?? `(${r.highway} ${r.osmId})`] ?? 0) + m); }
const hits = (poly) => [...builds.values()].filter((b) => b.footprint.some((p) => inRing(p[0], p[1], poly)) || poly.some((p) => inRing(p[0], p[1], b.footprint))).map((b) => b.osmId);
const heights = []; for (const [key, d] of sets) { const t = d.terrain; if (!t?.heights) continue; const [ox, oz] = t.origin, w = t.size, h = t.size, flat = t.heights.flat(); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = ox + i * t.step, z = oz + j * t.step; if (inRing(x, z, plot)) heights.push([flat[j * w + i], key]); } }
const facts = {
  note: 'Measured from the H01 downloads and the game data. ' + CREDIT,
  site: { centre: P.centre, centreLatLon: P.centreLatLon, cornersLatLon: plot.map(([x, z]) => { const g = gridToGeo(x, -z); return [+g.lat.toFixed(6), +g.lon.toFixed(6)]; }), sizeM: sp.siteM, areaHa: r1(sp.siteM ** 2 / 1e4 * 10) / 10, sections: P.spansSections,
    insideWuse2: plot.some((p) => inRing(p[0], p[1], ring)), osmBuildingsInside: lines.filter((l) => l.t.building && l.pts.some((p) => inRing(p[0], p[1], plot))).length, microsoftBuildingsInside: ms.filter((r) => r.some((p) => inRing(p[0], p[1], plot))).length, taggedLandInside: lines.filter((l) => (l.t.landuse || l.t.leisure || l.t.natural) && (l.pts.some((p) => inRing(p[0], p[1], plot)) || inRing(cx, cz, l.pts))).map((l) => ({ way: l.id, tag: l.t.landuse ?? l.t.leisure ?? l.t.natural })),
    nearestBuildingM: r1(Math.min(...[...lines.filter((l) => l.t.building).map((l) => l.pts), ...ms].filter((r) => Math.hypot(r[0][0] - cx, r[0][1] - cz) < 400).map(gap))), nearestWaterway: nearest((l) => l.t.waterway), nearestMotorwayOrTrunk: nearest((l) => /^(motorway|trunk)/.test(l.t.highway ?? '')), wuse2BoundaryM: r1(gap([...ring, ring[0]])) },
  terrain: heights.length ? { samplesInLoadedSections: heights.length, minM: r1(Math.min(...heights.map((h) => h[0]))), maxM: r1(Math.max(...heights.map((h) => h[0]))), note: 'loaded sections only; the part in section 2,5 has no game terrain yet' } : null,
  access: P.access, estateToday: { stripAreaHa: r1(Math.abs(estate.reduce((a, [x, z], i) => { const [p, q] = estate[(i + 1) % estate.length]; return a + x * q - p * z; }, 0)) / 2e4), insideWuse2: estate.every((p) => inRing(p[0], p[1], ring)), realBuildingsUnderIt: hits(estate).length, realStreetMetresUnderIt: under },
};
fs.writeFileSync(path.join(OUT, 'site-facts.json'), JSON.stringify(facts, null, 1)); console.log(JSON.stringify(facts, null, 1));

// ---- drawing
const poly = (pts, px) => pts.map((p) => px(p).map((v) => v.toFixed(1)).join(',')).join(' ');
const CLASS = { motorway: 7, trunk: 6, primary: 5, secondary: 4, tertiary: 3 };
function base(X0, Z0, X1, Z1, K, title, sub, legend) {
  const TOP = 92, BOT = 40, W = Math.round((X1 - X0) * K), H = Math.round((Z1 - Z0) * K) + TOP + BOT, px = ([x, z]) => [(x - X0) * K, (z - Z0) * K + TOP], s = [];
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="Segoe UI, Arial, sans-serif"><rect width="100%" height="100%" fill="#eef0ea"/>`);
  s.push(`<polygon points="${poly(ring, px)}" fill="#dfe8f4" stroke="#1d4ed8" stroke-width="3"/>`);
  const see = (pts) => pts.some(([x, z]) => x > X0 - 100 && x < X1 + 100 && z > Z0 - 100 && z < Z1 + 100);
  for (const r of ms) if (see(r)) s.push(`<polygon points="${poly(r, px)}" fill="#d3d5d2"/>`);
  for (const b of builds.values()) if (see(b.footprint)) s.push(`<polygon points="${poly(b.footprint, px)}" fill="#aab0b8"/>`);
  for (const l of lines) if (l.t.waterway && see(l.pts)) s.push(`<polyline points="${poly(l.pts, px)}" fill="none" stroke="#60a5fa" stroke-width="${Math.max(3, 8 * K)}"/>`);
  for (const l of lines) if (l.t.highway && !roads.has(l.id) && see(l.pts) && !['footway', 'path', 'steps', 'proposed'].includes(l.t.highway)) s.push(`<polyline points="${poly(l.pts, px)}" fill="none" stroke="#c2c4bf" stroke-width="${Math.max(1, 5 * K)}"/>`);
  for (const r of roads.values()) if (see(r.points)) s.push(`<polyline points="${poly(r.points, px)}" fill="none" stroke="#6b7280" stroke-width="${Math.max(1.2, (CLASS[r.highway?.replace('_link', '')] ?? 2) * 1.8 * K)}"/>`);
  const done = () => {
    s.push(`<rect width="${W}" height="${TOP}" fill="#0f172a"/><text x="20" y="38" font-size="28" font-weight="700" fill="#fff">${esc(title)}</text><text x="20" y="62" font-size="16" fill="#cbd5e1">${esc(sub)}</text>`);
    let lx = 20; for (const [col, txt] of legend) { s.push(`<rect x="${lx}" y="72" width="14" height="14" fill="${col}"/><text x="${lx + 19}" y="84" font-size="14" fill="#e2e8f0">${esc(txt)}</text>`); lx += 36 + txt.length * 7.2; }
    const bar = X1 - X0 > 1000 ? 500 : 50; s.push(`<rect y="${H - BOT}" width="${W}" height="${BOT}" fill="#0f172a"/><rect x="20" y="${H - 18}" width="${bar * K}" height="5" fill="#fff"/><text x="${28 + bar * K}" y="${H - 12}" font-size="14" fill="#fff">${bar} m</text><text x="${W - 20}" y="${H - 14}" font-size="13" text-anchor="end" fill="#cbd5e1">North is up. ${esc(CREDIT)}</text></svg>`);
    return Buffer.from(s.join('\n'));
  };
  const label = (p, txt, size = 16, col = '#0f172a', dx = 0, dy = 0, anchor = 'middle') => { const [x, y] = px(p); s.push(`<text x="${x + dx}" y="${y + dy}" font-size="${size}" font-weight="700" text-anchor="${anchor}" fill="${col}" stroke="#fff" stroke-width="4" paint-order="stroke">${esc(txt)}</text>`); };
  return { s, px, label, done };
}
const EXT = [-2950, -2050, 1500, 1800, 0.42], WAY = (ids) => ids.map((id) => roads.get(id)?.points ?? lines.find((l) => l.id === id)?.pts).filter(Boolean);
const R = '#dc2626', GREEN = '#16a34a', OR = '#ea580c', PUR = '#7c3aed', AMB = '#ca8a04';
{
  const m = base(...EXT, 'Before: where the estate sits today', 'Abuja Estate and its link road are fictional, but they are placed on top of real Wuse II streets', [['#dfe8f4', 'Wuse II (OSM boundary)'], [R, 'Abuja Estate strip and link road (fictional)'], ['#6b7280', 'roads in the game'], ['#c2c4bf', 'roads on the map only']]);
  m.s.push(`<polygon points="${poly(estate, m.px)}" fill="${R}" fill-opacity="0.45" stroke="${R}" stroke-width="3"/><polyline points="${poly([D0, T, G], m.px)}" fill="none" stroke="${R}" stroke-width="4"/>`);
  m.label(estate[Math.floor(estate.length / 4)], 'Abuja Estate (today)', 20, R, 30, 60, 'start'); m.label([-850, -700], 'WUSE II', 34, '#1d4ed8');
  await sharp(m.done()).png().toFile(path.join(OUT, 'before.png'));
}
{
  const m = base(...EXT, 'After (proposal): estate buildings on Wuse II plots, starter community to the south', 'Nothing has been moved. Plots are real OSM footprints; the community and its access lane are fictional', [[GREEN, 'homes'], [OR, 'shops and health'], [PUR, 'shop blocks'], [AMB, 'owner decision'], [R, 'starter community'], ['#fca5a5', 'new map sections']]);
  for (const [i, j] of [[2, 5], [3, 5]]) { const a = [-1948.988 + i * 600, -1605.137 + j * 600]; m.s.push(`<polygon points="${poly([a, [a[0] + 600, a[1]], [a[0] + 600, a[1] + 600], [a[0], a[1] + 600]], m.px)}" fill="#fca5a5" fill-opacity="0.25" stroke="#f87171" stroke-dasharray="10 6" stroke-width="2"/>`); m.label([a[0] + 300, a[1] + 330], `new section [${i},${j}]`, 15, '#b91c1c'); }
  for (const pts of WAY([177112944, 177112947, 28933603])) m.s.push(`<polyline points="${poly(pts.filter(([x]) => x > -1000), m.px)}" fill="none" stroke="#f59e0b" stroke-width="5" stroke-opacity="0.8"/>`);
  for (const it of inv.items) { if (!it.proposed?.centre) continue; const [x, y] = m.px(it.proposed.centre); m.s.push(`<circle cx="${x}" cy="${y}" r="8" fill="${it.proposed.needsDecision ? AMB : it.use === 'home' ? GREEN : it.use === 'commercial' ? PUR : OR}" stroke="#fff" stroke-width="2"/>`); }
  m.s.push(`<polygon points="${poly(plot, m.px)}" fill="${R}" fill-opacity="0.75" stroke="#7f1d1d" stroke-width="3"/>`);
  m.label([cx - HALF, cz], 'Starter community (fictional)', 20, R, -10, 6, 'end'); m.label([-850, -700], 'WUSE II', 34, '#1d4ed8');
  await sharp(m.done()).png().toFile(path.join(OUT, 'after.png'));
}
{
  // concept plan: 150 m plot. Slum model 103 x 102 m at its file scale; a frontage strip on the Herbert Macaulay Way side
  const x0 = cx - HALF, z0 = cz - HALF, K = 5.2;
  const m = base(x0 - 35, z0 - 45, x0 + 235, z0 + 185, K, 'Starter community concept plan', 'Fictional settlement on an unbuilt plot. Sizes are to scale; names and layout are proposals', [[R, 'uploaded shanty model'], [GREEN, 'homes'], [OR, 'shop and food'], ['#0ea5e9', 'shared services'], ['#a8a29e', 'reserved for your next uploads'], ['#e7d8b5', 'lanes']]);
  const box = (x, z, w, d, fill, txt, size = 15, op = 0.85) => { const a = m.px([x0 + x, z0 + z]); m.s.push(`<rect x="${a[0]}" y="${a[1]}" width="${w * K}" height="${d * K}" fill="${fill}" fill-opacity="${op}" stroke="#1f2937" stroke-width="1.5"/>`); txt.split('|').forEach((t, i, l) => m.label([x0 + x + w / 2, z0 + z + d / 2], t, size, '#0f172a', 0, 5 + (i - (l.length - 1) / 2) * (size + 3))); };
  m.s.push(`<polygon points="${poly(plot, m.px)}" fill="#efe9d8" stroke="${R}" stroke-width="4"/>`);
  const lane = (pts, w, c = '#e7d8b5') => m.s.push(`<polyline points="${poly(pts, m.px)}" fill="none" stroke="${c}" stroke-width="${w * K}"/>`);
  lane([[x0 + 112, z0 + 3], [x0 + 112, z0 + 147]], 7); lane([[x0, z0 + 20], [x0 + 112, z0 + 20]], 5); lane([[x0, z0 + 129], [x0 + 112, z0 + 129]], 5);
  lane([P.access.junction, [cx + HALF, cz - HALF + 8], [x0 + 112, z0 + 8]], 7);
  box(3, 23.5, 103, 102, R, 'Uploaded shanty model|103 × 102 m|to be split into blocks with walkable lanes', 20, 0.4);
  box(3, 2, 98, 14, '#a8a29e', 'Reserved: assets to come'); box(3, 133, 98, 14, '#a8a29e', 'Reserved: assets to come');
  box(119, 16, 27, 14, '#0ea5e9', 'Bus and ride stop', 14); box(119, 33, 10, 8.2, OR, 'Mama|Chidi', 12); box(133, 33, 10, 10, OR, 'Iya Bisi', 12);
  box(119, 48, 24, 20, GREEN, 'Starter home|No. 12 compound', 14); box(119, 73, 24, 26, GREEN, 'Shared compound A|(face-me-I-face-you)', 13); box(119, 104, 24, 26, GREEN, 'Shared compound B', 13); box(119, 134, 24, 13, '#0ea5e9', 'Water point', 14);
  m.label([cx + HALF + 28, cz + 20], 'Herbert Macaulay Way', 18, '#374151', 40, 0, 'start'); m.label(P.access.junction, 'Access lane: right in, right out', 15, '#7f1d1d', -50, -22, 'end');
  await sharp(m.done()).png().toFile(path.join(OUT, 'community-plan.png'));
}
{
  // satellite, resampled to the game frame, with the plot and access drawn on it
  const s2 = read('data/geo/raw/h01-s2.json'), { data, info } = await sharp(path.join(ROOT, 'data/geo/raw/h01-s2.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const UTM = '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs', N = 1000, half = 400, buf = Buffer.alloc(N * N * 3);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const g = gridToGeo(cx - half + i * 2 * half / N, -(cz - half + j * 2 * half / N)), [E, No] = proj4('WGS84', UTM, [g.lon, g.lat]), c = Math.floor((E - s2.originE) / s2.res), r = Math.floor((s2.originN - No) / s2.res); if (c >= 0 && r >= 0 && c < info.width && r < info.height) for (let k = 0; k < 3; k++) buf[(j * N + i) * 3 + k] = Math.min(255, data[(r * info.width + c) * 3 + k] * 1.4); }
  const px = ([x, z]) => [(x - cx + half) * N / (2 * half), (z - cz + half) * N / (2 * half)];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}" font-family="Segoe UI, Arial"><polygon points="${poly(plot, px)}" fill="none" stroke="#ef4444" stroke-width="5"/><polyline points="${poly([P.access.plotEdge, P.access.junction], px)}" stroke="#facc15" stroke-width="6" fill="none"/>${lines.filter((l) => l.t.waterway).map((l) => `<polyline points="${poly(l.pts, px)}" fill="none" stroke="#38bdf8" stroke-width="3"/>`).join('')}<rect y="${N - 34}" width="${N}" height="34" fill="#0f172a"/><text x="12" y="${N - 12}" font-size="15" fill="#fff">Sentinel-2, ${s2.datetime.slice(0, 10)}, 10 m pixels. ${esc(s2.attribution)}. Water lines © OpenStreetMap contributors. Red: 150 m plot</text></svg>`;
  await sharp(buf, { raw: { width: N, height: N, channels: 3 } }).composite([{ input: Buffer.from(svg) }]).png().toFile(path.join(OUT, 'site-satellite.png'));
}
