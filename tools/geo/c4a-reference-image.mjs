// Wuse II Stage C.4-A: the pilot site's reference image, docs/abuja/wuse2-stage-c4a/reference-sentinel2-osm.png.
// Sentinel-2 true colour of section [-1,0] (10 m per pixel; Contains modified Copernicus Sentinel data 2025), 440 m
// around the interchange, scaled x4, with the OSM ways drawn over it (© OpenStreetMap contributors, ODbL): bridges red,
// the expressway green, ramps yellow, Ahmadu Bello Way blue. Context only: 10 m imagery cannot show a deck's height.
// Run: node tools/geo/c4a-reference-image.mjs
import sharp from 'sharp';
import fs from 'node:fs';
const tile = JSON.parse(fs.readFileSync('apps/client/public/geo/tiles/wuse2-sq-1_0/tile.json', 'utf8'));
const img = sharp('apps/client/public/geo/tiles/wuse2-sq-1_0/imagery.png');
const meta = await img.metadata();
console.log('imagery', meta.width, meta.height, 'tile keys', Object.keys(tile));
const B = { min: [-2548.99, -1605.14], max: [-1948.99, -1005.14] };
const sx = meta.width / 600, sz = meta.height / 600;
const C = [-2310, -1245], H = 220;
const left = Math.round((C[0] - H - B.min[0]) * sx), top = Math.round((C[1] - H - B.min[1]) * sz), w = Math.round(2 * H * sx), h = Math.round(2 * H * sz);
// OSM overlay
const BR = new Set([169545010, 169545041]);
const roads = tile.roads.filter((r) => /motorway|trunk|primary|link/.test(r.highway));
const S = 4, W = 2 * H * S;
const tx = (p) => `${((p[0] - (C[0] - H)) * S).toFixed(1)},${((p[1] - (C[1] - H)) * S).toFixed(1)}`;
const col = (r) => BR.has(r.osmId) ? '#ff3b30' : /link/.test(r.highway) ? '#ffcc00' : /motorway|trunk/.test(r.highway) ? '#34c759' : '#0a84ff';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}">${roads.map((r) => `<polyline fill="none" stroke="${col(r)}" stroke-width="${BR.has(r.osmId) ? 5 : 3}" stroke-opacity="0.9" points="${r.points.map(tx).join(' ')}"/>`).join('')}
<rect x="8" y="8" width="430" height="120" fill="#000" fill-opacity="0.6"/><text x="18" y="34" fill="#fff" font-size="20" font-family="sans-serif">Sentinel-2 L2A (10 m), OSM ways overlaid</text>
<text x="18" y="60" fill="#ff3b30" font-size="18" font-family="sans-serif">red: bridge=yes (Ahmadu Bello Way, layer 1)</text><text x="18" y="84" fill="#34c759" font-size="18" font-family="sans-serif">green: Nnamdi Azikiwe Expressway</text><text x="18" y="108" fill="#ffcc00" font-size="18" font-family="sans-serif">yellow: trunk_link ramps; blue: Ahmadu Bello Way</text></svg>`;
await img.extract({ left, top, width: w, height: h }).resize(W, W, { kernel: 'nearest' }).composite([{ input: Buffer.from(svg) }]).png().toFile('docs/abuja/wuse2-stage-c4a/reference-sentinel2-osm.png');
console.log('roads drawn', roads.length, roads.filter((r) => BR.has(r.osmId)).map((r) => r.osmId));
