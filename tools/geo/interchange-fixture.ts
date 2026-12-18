/**
 * Wuse II Stage C.4-A.2, development only: a MADE-UP interchange on flat ground with ramps on both sides of one deck, to
 * check and show left-side merges. It is not a real place: the pilot has right-side merges only. Nothing in the game reads
 * it; the preview shows it as "Test: both sides", and tests/geo/bridge-sides.test.ts checks it.
 * Run: node tools/geo/interchange-fixture.ts  (writes apps/client/src/dev/bridgePilot/both-sides-fixture.json)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContract, report, type SiteInfo } from './interchange-contract.ts';
import type { Way, XZ } from './interchange-design.ts';

const way = (id: number, highway: string, pts: XZ[], more: Record<string, string> = {}): Way => ({ id, tags: { highway, oneway: 'yes', ...more }, pts });
const mirror = (p: XZ[], dx = 0): XZ[] => p.map(([x, z]) => [x + dx, -z]);
const main = { name: 'Test Road' }, below = { name: 'Test Expressway' };
// the deck runs east: right is south (+z). Each ramp has a twin on the other side.
const TAPER: XZ[] = [[-120, 0], [-95, 4.2], [-70, 10], [-52, 17], [-41, 29], [-36, 46], [-34, 130]], SQUARE: XZ[] = [[95, 0], [95.5, 14], [98, 30], [103, 60], [104, 130]];
export const FIXTURE: SiteInfo = {
  id: 'both-sides', name: 'TEST FIXTURE, not a real place: ramps on both sides of one deck', bridges: [2], below: [10, 11], reachM: 300, exitText: ['Test', 'Expressway'], ownStructure: [],
  sourceNote: 'nothing: the roads are made up for testing and do not exist', groundNote: 'flat ground at 0 m',
};
export const FIXTURE_WAYS: Way[] = [
  way(1, 'primary', [[-320, 0], [-145, 0], [-120, 0], [-26, 0]], main), way(2, 'primary', [[-26, 0], [26, 0]], { ...main, bridge: 'yes', layer: '1', lanes: '2' }), way(3, 'primary', [[26, 0], [95, 0], [120, 0], [320, 0]], main),
  way(10, 'trunk', [[-10, -300], [-10, 300]], below), way(11, 'trunk', [[10, 300], [10, -300]], below),
  way(20, 'trunk_link', TAPER), way(21, 'trunk_link', [[-145, 0], ...mirror(TAPER, -25).slice(1)]), // exits before the bridge, right and left
  way(22, 'trunk_link', SQUARE), way(23, 'trunk_link', [[120, 0], ...mirror(SQUARE, 25).slice(1)]), // and after it
];
export const fixtureWidth = (id: number) => (id < 10 ? 7 : id < 20 ? 10.95 : 4.5);
export const flat = (x: number, z: number) => (Math.abs(x) <= 320 && Math.abs(z) <= 320 ? 0 : null);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { contract, cut } = buildContract(FIXTURE, FIXTURE_WAYS, fixtureWidth, flat);
  fs.writeFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../apps/client/src/dev/bridgePilot/both-sides-fixture.json'), JSON.stringify(contract) + '\n');
  report(contract, cut.roads);
}
