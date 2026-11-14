/**
 * Generates the connected Central Business District (cbd) expansion tile south of Wuse II
 * (`offset: [0, 1]`, bounds x: [-1948.9882374501767, -1348.9882374501767], z: [-1005.1367577792844, -405.1367577792844]).
 * Connects directly to Wuse II's Ahmadu Bello Way and Monrovia Street vertices so routes,
 * AI traffic, taxis, and AutoDrive run seamlessly across the boundary.
 */
import fs from 'node:fs';
import path from 'node:path';

const wuseBench = JSON.parse(fs.readFileSync('apps/client/src/world/wuse2/geo/wuse2-benchmark.json', 'utf8'));
const T0 = wuseBench.terrain;
const minX = T0.origin[0];
const minZ = T0.origin[1] + T0.step * (T0.size - 1); // -1005.1367577792844 (south edge of Wuse II)
const maxX = minX + 600;
const maxZ = minZ + 600;

// Match north row (j = 0) of CBD terrain exactly to south row (j = 20) of Wuse II terrain
const northRow = T0.heights.slice((T0.size - 1) * T0.size, T0.size * T0.size);
const avgNorth = northRow.reduce((a, b) => a + b, 0) / northRow.length;
const targetFlat = Math.round(avgNorth * 100) / 100;
const heights = [];
for (let j = 0; j < 21; j++) {
  const alpha = Math.min(1, j / 4);
  for (let i = 0; i < 21; i++) {
    const h = northRow[i] * (1 - alpha) + targetFlat * alpha;
    heights.push(Math.round(h * 100) / 100);
  }
}

// Connected CBD boulevard network sharing exact OSM vertices with Ahmadu Bello Way & Monrovia Street
const roads = [
  {
    osmId: 9900001,
    name: 'Independence Avenue',
    highway: 'primary',
    lanes: 2,
    oneway: false,
    points: [
      [-1763.23, -902.45], // exact vertex on Ahmadu Bello Way (582886064)
      [-1763.23, -720],
      [-1763.23, -520],
      [-1763.23, -445],
    ],
  },
  {
    osmId: 9900002,
    name: 'Shehu Shagari Way',
    highway: 'primary',
    lanes: 2,
    oneway: false,
    points: [
      [-1905, -720],
      [-1763.23, -720],
      [-1534.11, -720],
      [-1395, -720],
    ],
  },
  {
    osmId: 9900003,
    name: 'Constitution Avenue',
    highway: 'secondary',
    lanes: 2,
    oneway: false,
    points: [
      [-1905, -520],
      [-1763.23, -520],
      [-1534.11, -520],
      [-1395, -520],
    ],
  },
  {
    osmId: 9900004,
    name: 'Muhammadu Buhari Way',
    highway: 'secondary',
    lanes: 2,
    oneway: false,
    points: [
      [-1421.69, -974.7], // exact vertex on Monrovia Street (169170298)
      [-1534.11, -764.47], // exact vertex on Ahmadu Bello Way (582886064)
      [-1534.11, -720],
      [-1534.11, -520],
      [-1534.11, -445],
    ],
  },
  {
    osmId: 9900005,
    name: 'Eagle Square Boulevard',
    highway: 'residential',
    lanes: 2,
    oneway: false,
    points: [
      [-1763.23, -720],
      [-1648, -660],
      [-1534.11, -720],
    ],
  },
];

// Tall reflective glass skyscrapers & civic buildings placed cleanly on city blocks away from roads
const baseY = targetFlat;
const mkRect = (cx, cz, w, d) => [
  [cx - w / 2, cz - d / 2],
  [cx + w / 2, cz - d / 2],
  [cx + w / 2, cz + d / 2],
  [cx - w / 2, cz + d / 2],
];
const buildings = [
  // Financial Towers cluster (NE / East block)
  { osmId: 9910001, footprint: mkRect(-1455, -830, 42, 36), footprintSource: 'game-design', footprintStatus: 'approximate', height: 68, heightSource: 'game-design', heightStatus: 'approximate', kind: 'commercial', base: baseY },
  { osmId: 9910002, footprint: mkRect(-1445, -620, 46, 42), footprintSource: 'game-design', footprintStatus: 'approximate', height: 74, heightSource: 'game-design', heightStatus: 'approximate', kind: 'office', base: baseY },
  { osmId: 9910003, footprint: mkRect(-1625, -850, 38, 32), footprintSource: 'game-design', footprintStatus: 'approximate', height: 52, heightSource: 'game-design', heightStatus: 'approximate', kind: 'commercial', base: baseY },
  // Central Vault / Banking Complex (SW block)
  { osmId: 9910004, footprint: mkRect(-1840, -610, 48, 40), footprintSource: 'game-design', footprintStatus: 'approximate', height: 26, heightSource: 'game-design', heightStatus: 'approximate', kind: 'bank', base: baseY },
  { osmId: 9910005, footprint: mkRect(-1845, -835, 36, 36), footprintSource: 'game-design', footprintStatus: 'approximate', height: 58, heightSource: 'game-design', heightStatus: 'approximate', kind: 'office', base: baseY },
  // South Civic & Corporate Towers
  { osmId: 9910006, footprint: mkRect(-1650, -460, 44, 30), footprintSource: 'game-design', footprintStatus: 'approximate', height: 48, heightSource: 'game-design', heightStatus: 'approximate', kind: 'commercial', base: baseY },
  { osmId: 9910007, footprint: mkRect(-1450, -460, 38, 32), footprintSource: 'game-design', footprintStatus: 'approximate', height: 62, heightSource: 'game-design', heightStatus: 'approximate', kind: 'office', base: baseY },
];

// Build road surface triangles matching GeoRoads / tileData layer schema
function buildStrip(pts, halfW) {
  const pos = [];
  const idx = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * halfW;
    const nz = (dx / len) * halfW;
    const base = pos.length / 2;
    pos.push(ax + nx, az + nz, ax - nx, az - nz, bx + nx, bz + nz, bx - nx, bz - nz);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  return { pos, idx };
}

function buildDashes(pts, halfW = 0.14, dashLen = 3.5, gapLen = 3.5) {
  const pos = [];
  const idx = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz * halfW;
    const nz = ux * halfW;
    for (let s = 1; s + dashLen < len - 1; s += dashLen + gapLen) {
      const sx = ax + ux * s;
      const sz = az + uz * s;
      const ex = ax + ux * (s + dashLen);
      const ez = az + uz * (s + dashLen);
      const base = pos.length / 2;
      pos.push(sx + nx, sz + nz, sx - nx, sz - nz, ex + nx, ez + nz, ex - nx, ez - nz);
      idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  return { pos, idx };
}

const asphalt = { pos: [], idx: [], height: 0.02 };
const markings = { pos: [], idx: [], height: 0.03 };
const sidewalk = { pos: [], idx: [], height: 0.15 };
const emptyLayer = (height) => ({ pos: [], idx: [], height });

for (const r of roads) {
  const w = r.highway === 'primary' ? 10 : r.highway === 'secondary' ? 8.5 : 7;
  const a = buildStrip(r.points, w / 2);
  const aOff = asphalt.pos.length / 2;
  asphalt.pos.push(...a.pos);
  asphalt.idx.push(...a.idx.map((v) => v + aOff));

  const m = buildDashes(r.points);
  const mOff = markings.pos.length / 2;
  markings.pos.push(...m.pos);
  markings.idx.push(...m.idx.map((v) => v + mOff));

  const sw = buildStrip(r.points, w / 2 + 2.5);
  const swOff = sidewalk.pos.length / 2;
  sidewalk.pos.push(...sw.pos);
  sidewalk.idx.push(...sw.idx.map((v) => v + swOff));
}

const outDir = 'apps/client/public/geo/tiles/cbd';
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(
  path.join(outDir, 'tile.json'),
  JSON.stringify({
    benchmark: {
      id: 'cbd',
      name: 'Central Business District',
      centre: { lat: 9.0672, lon: 7.469 },
      halfSize: 300,
    },
    grid: wuseBench.grid,
    generated: new Date().toISOString(),
    note: 'Connected Central Business District tile south of Wuse II.',
    datasets: [
      {
        id: 'osm-benchmark',
        name: 'OpenStreetMap: Abuja road network (ODbL 1.0)',
        licence: 'ODbL 1.0',
        attribution: '© OpenStreetMap contributors',
      },
    ],
    terrain: {
      step: 30,
      origin: [minX, minZ],
      size: 21,
      heights,
      status: 'approximate (blended from Wuse II south edge)',
    },
    roads,
    junctions: [],
    buildings,
  }),
);

fs.writeFileSync(
  path.join(outDir, 'roads.json'),
  JSON.stringify({
    generated: new Date().toISOString(),
    source: '© OpenStreetMap contributors (ODbL); CBD boulevard extension',
    roads: roads.map((r) => ({
      osmId: r.osmId,
      name: r.name,
      highway: r.highway,
      widthM: r.highway === 'primary' ? 10 : r.highway === 'secondary' ? 8.5 : 7,
      kerbed: false,
    })),
    layers: {
      asphalt,
      markings,
      sidewalk,
      edgeKerb: emptyLayer(0.12),
      gutter: emptyLayer(0.03),
      drain: emptyLayer(0.05),
      stoneKerb: emptyLayer(0.18),
    },
  }),
);

fs.writeFileSync(
  path.join(outDir, 'plan.json'),
  JSON.stringify({
    ajesa: {
      furniture: { road: { name: 'Ajesa Street', osmId: 0 }, lights: [], poles: [], wires: [], signs: [], grates: [], slabs: [], skipped: [], truth: 'ARTISTIC' },
      veg: { road: { name: 'Ajesa Street', osmId: 0 }, trees: [], shrubs: [], hedges: [], patches: [], skipped: [], truth: 'ARTISTIC' },
    },
    streets: [],
    compounds: [],
    frontages: [],
    vehicles: [],
    skipped: 0,
    ms: 0,
  }),
);

// Copy 1x1 or existing imagery placeholder if needed
if (fs.existsSync('apps/client/public/geo/tiles/wuse2-e1/imagery.png') && !fs.existsSync(path.join(outDir, 'imagery.png'))) {
  fs.copyFileSync('apps/client/public/geo/tiles/wuse2-e1/imagery.png', path.join(outDir, 'imagery.png'));
}

fs.writeFileSync(
  'apps/client/public/geo/features/cbd.json',
  JSON.stringify({
    area: 'cbd',
    source: 'Central Business District Abuja',
    licence: 'ODbL 1.0',
    attribution: '© OpenStreetMap contributors',
    features: [],
  }),
);

// Register in tiles/index.json
const idxPath = 'apps/client/public/geo/tiles/index.json';
const idxJson = JSON.parse(fs.readFileSync(idxPath, 'utf8'));
const entry = {
  id: 'cbd',
  name: 'Central Business District (Eagle Square, Financial Towers, Central Vault)',
  districtId: 'central-business-district',
  offset: [0, 1],
  bounds: { min: [minX, minZ], max: [maxX, maxZ] },
  base: '/geo/tiles/cbd/',
  files: { grey: 'tile.json', roads: 'roads.json', plan: 'plan.json', imagery: 'imagery.png' },
};
idxJson.tiles = [...idxJson.tiles.filter((t) => t.id !== 'cbd'), entry];
fs.writeFileSync(idxPath, JSON.stringify(idxJson, null, 1));
console.log('Built CBD tile:', entry.bounds, 'buildings:', buildings.length, 'roads:', roads.length);
