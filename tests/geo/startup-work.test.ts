/**
 * Starting in Abuja Estate (Phase 02B): work that used to hold the main thread in one go now pauses between steps.
 * The pauses must change nothing, and no single step may be most of the work again.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { atOnce, inSlices } from '../../apps/client/src/engine/timeSlice.ts';
import { abujaNetworkJob, buildAbujaNetwork } from '../../apps/client/src/world/link/abujaNetwork.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL('../../apps/client/public/geo/' + p, import.meta.url), 'utf8'));
const roads = read('streets/wuse-2.json').roads, boxes = read('tiles/index.json').tiles.map((t: { bounds: unknown }) => t.bounds);

test('the route network built with pauses is the network built at once', async () => {
  const whole = buildAbujaNetwork(roads, boxes), sliced = await inSlices(abujaNetworkJob(roads, boxes));
  assert.ok(sliced && whole.graph.edges.length > 1000);
  assert.deepEqual(sliced.graph, whole.graph);
  for (const [ax, az, bx, bz] of [[-1500, -900, 900, 600], [0, 0, 1200, 1100], [-600, 300, 500, -400]])
    assert.deepEqual(sliced.route(ax, az, bx, bz, 'drive'), whole.route(ax, az, bx, bz, 'drive'));
});

test('the route network pauses often', () => {
  let steps = 0;
  for (const job = abujaNetworkJob(roads, boxes); !job.next().done;) steps++;
  assert.ok(steps > 50, `${steps} pauses`);
});

test('a job abandoned half way gives nothing and runs no further', async () => {
  let ran = 0, stop = false;
  const job = (function* () { for (let i = 0; i < 50; i++) { ran++; stop = i >= 2; const t = performance.now(); while (performance.now() - t < 12); yield; } return 'done'; })();
  assert.equal(await inSlices(job, () => stop), null);
  assert.ok(ran < 10, `${ran} steps ran`);
  assert.equal(atOnce((function* () { yield; return 7; })()), 7);
});
