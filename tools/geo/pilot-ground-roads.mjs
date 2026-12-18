/**
 * Wuse II Stage C.4-A.1 (dev preview only): section [-1,0]'s road surfaces with the pilot's raised stretches left out.
 * Runs the game's own road builder (build-roads.mjs, same centrelines, widths and kerb profile) with the cut list from
 * interchange-pilot.ts, so a road ends square at its tie-in, the pavements beside it are complete, and the roads below
 * are whole. Writes apps/client/src/dev/bridgePilot/ground-roads.json; the game's roads.json is never touched.
 * Run: node tools/geo/interchange-pilot.ts, then node tools/geo/pilot-ground-roads.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import ClipperLib from 'clipper-lib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/geo/build-roads.mjs')], {
  cwd: ROOT, stdio: 'inherit',
  env: { ...process.env, GEO_TILE: 'wuse2-sq-1_0', GEO_CUT: path.join(ROOT, 'data/geo/interchange-pilot-ab-nae-cut.json'), GEO_CUT_OUT: path.join(ROOT, 'apps/client/src/dev/bridgePilot/ground-roads.json') },
});
if (r.status) process.exit(r.status);

// Where a road is cut square, the kerb bands' ends differ by a centimetre (the builder rounds to 1 cm), which leaves hairline
// kerbs across the road. An opening by 3 cm takes out whatever is thinner than 6 cm; the real bands (0.2 m and wider) keep their shape.
const OUT = path.join(ROOT, 'apps/client/src/dev/bridgePilot/ground-roads.json'), data = JSON.parse(fs.readFileSync(OUT, 'utf8')), S = 1000;
const { Clipper, ClipperOffset, JoinType, EndType } = ClipperLib;
const offset = (paths, d) => { const o = new ClipperOffset(4, 1), out = new ClipperLib.Paths(); o.AddPaths(paths, JoinType.jtMiter, EndType.etClosedPolygon); o.Execute(out, d * S); return out; };
let hair = 0;
for (const l of Object.values(data.layers)) {
  if (!l.rings) continue;
  const before = l.rings.map((q) => q.map(([x, z]) => ({ X: Math.round(x * S), Y: Math.round(z * S) }))), opened = offset(offset(before, -0.03), 0.03);
  l.rings = opened.filter((q) => Math.abs(Clipper.Area(q)) > 0.02 * S * S).map((q) => q.flatMap((p, i) => { // points at most 3 m apart, as the builder's
    const n = q[(i + 1) % q.length], k = Math.max(1, Math.ceil(Math.hypot(n.X - p.X, n.Y - p.Y) / (3 * S))); return Array.from({ length: k }, (_, j) => [Math.round((p.X + ((n.X - p.X) * j) / k) / 10) / 100, Math.round((p.Y + ((n.Y - p.Y) * j) / k) / 10) / 100]);
  }));
  const idx = [];
  for (let k = 0; k < l.idx.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => [l.pos[l.idx[k + j] * 2], l.pos[l.idx[k + j] * 2 + 1]]), a2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    const m = { X: Math.round(((a[0] + b[0] + c[0]) / 3) * S), Y: Math.round(((a[1] + b[1] + c[1]) / 3) * S) }, long = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1]));
    if (a2 / long < 0.03 && opened.reduce((w, q) => w + (Clipper.PointInPolygon(m, q) !== 0 ? (Clipper.Orientation(q) ? 1 : -1) : 0), 0) === 0) { hair++; continue; }
    idx.push(l.idx[k], l.idx[k + 1], l.idx[k + 2]);
  }
  l.idx = idx;
}
fs.writeFileSync(OUT, JSON.stringify(data));
console.log(`hairline kerb pieces removed: ${hair}`);
