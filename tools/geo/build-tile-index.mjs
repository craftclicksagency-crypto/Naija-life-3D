/**
 * Index of the built expansion tiles for the game (apps/client/public/geo/tiles/index.json): id, name,
 * district, data bounds (from each tile's terrain grid, NL-WUSE2-TM world metres) and file names. The
 * game streams a tile in when the player comes near it (world/wuse2/tiles). Run after building tiles:
 *   node tools/geo/build-tile-index.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, rel } from './lib.mjs';
import { TILES } from './tiles.mjs';

const dir = path.join(ROOT, 'apps/client/public/geo/tiles');
const tiles = [];
for (const t of Object.values(TILES)) {
  const grey = path.join(dir, t.id, 'tile.json');
  if (!fs.existsSync(grey)) { console.log(`${t.id}: not built (skipped)`); continue; }
  const T = JSON.parse(fs.readFileSync(grey, 'utf8')).terrain;
  const rows = T.heights.length / T.size;
  // a road-only section (Wuse II Stage C.1) has no district plan yet (furniture, trees and compounds are deferred)
  const files = t.roadsOnly ? { grey: 'tile.json', roads: 'roads.json', imagery: 'imagery.png' } : { grey: 'tile.json', roads: 'roads.json', plan: 'plan.json', imagery: 'imagery.png' };
  // each side: 'window' (its surfaces reach 5 m into the Wuse II window), 'tile' (another built section; the surfaces
  // meet on the shared edge) or 'edge' (the edge of the built area)
  const side = (dx, dz) => { const o = [t.offset[0] + dx, t.offset[1] + dz]; return o[0] === 0 && o[1] === 0 ? 'window' : Object.values(TILES).some((u) => u.offset[0] === o[0] && u.offset[1] === o[1] && fs.existsSync(path.join(dir, u.id, 'tile.json'))) ? 'tile' : 'edge'; };
  const sides = { w: side(-1, 0), e: side(1, 0), n: side(0, -1), s: side(0, 1) };
  for (const f of Object.values(files)) if (!fs.existsSync(path.join(dir, t.id, f))) throw new Error(`${t.id}: missing ${f}`);
  tiles.push({
    id: t.id, name: t.name, districtId: t.districtId, offset: t.offset,
    bounds: { min: [T.origin[0], T.origin[1]], max: [T.origin[0] + T.step * (T.size - 1), T.origin[1] + T.step * (rows - 1)] },
    base: `/geo/tiles/${t.id}/`, files, sides, ...(t.roadsOnly ? { roadsOnly: true } : {}), ...(t.connector ? { connector: true } : {}),
  });
}
const out = path.join(dir, 'index.json');
fs.writeFileSync(out, JSON.stringify({ note: 'Expansion tiles (tools/geo/tiles.mjs), built by the geo pipeline with GEO_TILE=<id>. © OpenStreetMap contributors (ODbL); see each tile.json datasets.', tiles }, null, 1));
console.log(`${tiles.length} tile(s) → ${rel(out)}`);
