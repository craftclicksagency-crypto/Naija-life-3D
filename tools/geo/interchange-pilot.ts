/**
 * Wuse II Stages C.4-A to C.4-A.2: the pilot interchange, Ahmadu Bello Way over Nnamdi Azikiwe Expressway (structure
 * site 4 of data/geo/grade-crossings-c4a.json, square [-1,0]). The design is in interchange-design.ts, and the contract,
 * audit and signs in interchange-contract.ts; both take any site. This file holds the pilot's site and writes its outputs.
 *
 * VERIFIED (OpenStreetMap, © OpenStreetMap contributors, ODbL): road alignments, which ways are bridges, the roads
 * below, the ramps and where they join, road names. Positions are the OSM vertices, unchanged.
 * APPROXIMATE: ground heights, from the tiles' 30 m surface model.
 * GAME DESIGN VALUES (clearance and gradient approved by the owner on 18 Dec 2026; the rest assumptions): DESIGN.
 *
 * Writes
 *   data/geo/interchange-pilot-ab-nae.json            the elevation contract (schema 2); copied for the dev preview
 *   data/geo/interchange-pilot-ab-nae-cut.json        which stretches leave the ground (for pilot-ground-roads.mjs)
 *   data/geo/interchange-pilot-ab-nae-checks.json     points with the surfaces expected there, to test an engine against
 * Run: node tools/geo/interchange-pilot.ts, then node tools/geo/pilot-ground-roads.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { levelMap } from '../../apps/client/src/world/infrastructure/levels.ts';
import type { InterchangeContract } from '../../apps/client/src/world/infrastructure/contract.ts';
import { analyse, ROOT } from './wuse2-connectivity.ts';
import { buildContract, report, type SiteInfo } from './interchange-contract.ts';
import type { Way } from './interchange-design.ts';
import { groundAt } from './terrain-sample.ts';

export const PILOT: SiteInfo = {
  id: 'ab-nae', name: 'Ahmadu Bello Way over Nnamdi Azikiwe Expressway (square [-1,0]; data/geo/grade-crossings-c4a.json site 4)',
  bridges: [169545041, 169545010], // Ahmadu Bello Way, bridge=yes, layer=1 (northeast-bound, southwest-bound)
  below: [169454097, 169454127, 169454090, 172233418], // Nnamdi Azikiwe Expressway carriageways (layer 0)
  reachM: 450, exitText: ['Nnamdi Azikiwe', 'Expressway'],
  ownStructure: [169622029], // the owner's decision, 18 Dec 2026
  deckGrade: { 169545010: 0.0575 }, // southwest-bound: ramp 368774505 merges on the inside of its bend and would exceed 6 % otherwise
};

/** every OSM way of the area, and road widths as the game draws them */
export function pilotData() {
  const J = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
  const ways = analyse().rawWays as Way[], byId = new Map(ways.map((w) => [w.id, w]));
  // road surface widths: from the tiles' roads.json (estimates by class and lanes), as the game draws them
  const widthOf = new Map<number, number>();
  for (const t of J('apps/client/public/geo/tiles/index.json').tiles as { base: string }[]) for (const r of J(`apps/client/public/${t.base}roads.json`).roads as { osmId: number; widthM: number }[]) if (!widthOf.has(r.osmId)) widthOf.set(r.osmId, r.widthM);
  const width = (id: number) => widthOf.get(id) ?? (/(motorway|trunk)$/.test(byId.get(id)?.tags.highway ?? '') ? 10.95 : /_link$/.test(byId.get(id)?.tags.highway ?? '') ? 4.5 : 7);
  return { ways, width };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { ways, width } = pilotData(), { contract, cut } = buildContract(PILOT, ways, width);
  const write = (p: string, data: object) => { fs.mkdirSync(path.dirname(path.join(ROOT, p)), { recursive: true }); fs.writeFileSync(path.join(ROOT, p), JSON.stringify(data) + '\n'); };
  write('data/geo/interchange-pilot-ab-nae.json', contract);
  write('apps/client/src/dev/bridgePilot/ab-nae-pilot.json', contract);
  write('data/geo/interchange-pilot-ab-nae-cut.json', { note: 'Stretches of OSM ways that leave the ground in the C.4-A pilot, for tools/geo/pilot-ground-roads.mjs (© OpenStreetMap contributors, ODbL)', ...cut });
  // a point on every road and walkway every 20 m, and on every road below where a deck covers it
  const K = contract as unknown as InterchangeContract, map = levelMap(K), col = (n: string) => K.sectionColumns.indexOf(n), points: [number, number][] = [];
  for (const road of [...K.decks, ...K.ramps]) for (let k = 0, last = -1e9; k < road.sections.length; k++) {
    const q = road.sections[k]; if (q[col('s')] - last < 20) continue; last = q[col('s')];
    for (const o of 'bridgeWay' in road ? [0, 2.5, q[col('b')] + K.design.barrierM + K.design.walkwayM / 2] : [0]) points.push([q[col('x')] + q[col('ux')] * o, q[col('z')] + q[col('uz')] * o]);
  }
  for (const d of K.decks) for (const l of d.underLights ?? []) points.push([l.x, l.z]);
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  write('data/geo/interchange-pilot-ab-nae-checks.json', {
    note: 'For each point: the ground height and the surfaces of the structure there, lowest first. Written by the reference in apps/client/src/world/infrastructure/levels.ts. © OpenStreetMap contributors, ODbL',
    toleranceM: 0.02,
    points: points.map((p) => p.map(r3)).map(([x, z]) => ({ x, z, groundY: r3(groundAt(x, z) ?? 0), surfaces: map.at(x, z).map((s) => ({ y: r3(s.y), kind: s.kind, road: s.road, soffitY: s.soffitY == null ? null : r3(s.soffitY) })) })),
  });
  report(contract, cut.roads);
}
