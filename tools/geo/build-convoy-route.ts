/**
 * The Presidential Candidate convoy's way from Abuja Estate to Aminu Kano Crescent (apps/client/src/gameplay/convoy.ts, CITY_LEG):
 * the right-hand lane of the route network's own drive route, from the estate's entrance on, thinned to 25 cm.
 * Run it again when the entrance or the built roads change: node tools/geo/build-convoy-route.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { districtById } from '../../packages/shared/src/worldRegistry.ts';
import { buildAbujaNetwork, estateSUToAbuja } from '../../apps/client/src/world/link/abujaNetwork.ts';
import { T, dE } from '../../apps/client/src/world/link/abujaLink.ts';
import { MISSION_DESTINATIONS } from '../../apps/client/src/gameplay/missionsCore.ts';

type XZ = [number, number];
const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
export function convoyRoute() {
  const w = districtById('wuse-2')!.bounds!, boxes = [{ min: w.min, max: w.max }, ...read('apps/client/public/geo/tiles/index.json').tiles.map((t: { bounds: { min: XZ; max: XZ } }) => t.bounds)];
  const net = buildAbujaNetwork(read('apps/client/public/geo/streets/wuse-2.json').roads, boxes);
  const from = estateSUToAbuja([18, -1.19]), to = MISSION_DESTINATIONS['aminu-kano'];
  const r = net.route(from[0], from[1], to.x, to.z, 'drive', undefined, { a: 'abuja-estate', b: 'wuse-2' })!;
  return { net, route: r, lane: net.lanePath(r) as XZ[], to: [to.x, to.z] as XZ };
}
const thin = (p: XZ[], e: number): XZ[] => {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]], L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
  let m = 0, k = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const t = Math.max(0, Math.min(1, ((p[i][0] - a[0]) * (b[0] - a[0]) + (p[i][1] - a[1]) * (b[1] - a[1])) / L2)), d = Math.hypot(p[i][0] - a[0] - (b[0] - a[0]) * t, p[i][1] - a[1] - (b[1] - a[1]) * t);
    if (d > m) { m = d; k = i; }
  }
  return m > e ? [...thin(p.slice(0, k + 1), e).slice(0, -1), ...thin(p.slice(k), e)] : [a, b];
};
export function cityLeg(): XZ[] {
  const { lane, to } = convoyRoute();
  const out = lane.filter((_, i) => i >= lane.findIndex((q) => (q[0] - T[0]) * dE[0] + (q[1] - T[1]) * dE[1] < -1.5));
  return [...thin([...out, to], 0.25)].map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]);
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const leg = cityLeg(), f = path.join(ROOT, 'apps/client/src/gameplay/convoy.ts'), t = fs.readFileSync(f, 'utf8');
  fs.writeFileSync(f, t.replace(/const CITY_LEG: XZ\[\] = .*;/, () => `const CITY_LEG: XZ[] = [${leg.map((p) => `[${p}]`).join(', ')}];`));
  console.log(`${leg.length} points, ${Math.round(convoyRoute().route.length)} m: ${convoyRoute().route.streets.join(' > ')}`);
}
