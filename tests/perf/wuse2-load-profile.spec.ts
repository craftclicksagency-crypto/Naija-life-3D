import { advanceCreator, startCharacterCreation } from '../character-creation';
import { expect, test } from '@playwright/test';
import fs from 'node:fs';

/**
 * CPU profile of the Wuse II load (choose Wuse II → "Enter World" enabled): self time per function
 * and per source file on the main thread, to find what blocks the load.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/wuse2-load-profile.spec.ts --project=desktop
 */
type Node = { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; hitCount?: number; children?: number[] };

test('Wuse II load profile', async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto('/');
  await startCharacterCreation(page);
  await advanceCreator(page);
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  await cdp.send('Profiler.start');
  await page.locator('[data-location="wuse-2"]').click();
  await expect(page.getByRole('button', { name: /Enter World/ })).toBeEnabled({ timeout: 300_000 });
  const { profile } = await cdp.send('Profiler.stop') as { profile: { nodes: Node[]; samples: number[]; timeDeltas: number[] } };
  const byNode = new Map<number, number>();
  profile.samples.forEach((id, i) => byNode.set(id, (byNode.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0) / 1000));
  const fn = new Map<string, number>(), file = new Map<string, number>();
  for (const n of profile.nodes) {
    const ms = byNode.get(n.id) ?? 0;
    if (!ms) continue;
    const f = n.callFrame.url.split('/').pop()!.split('?')[0] || '(native)';
    const k = `${n.callFrame.functionName || '(anonymous)'} @ ${f}:${n.callFrame.lineNumber + 1}`;
    fn.set(k, (fn.get(k) ?? 0) + ms);
    file.set(f, (file.get(f) ?? 0) + ms);
  }
  const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${Math.round(v)} ms  ${k}`);
  const out = { totalMs: Math.round([...byNode.values()].reduce((a, b) => a + b, 0)), files: top(file, 25), functions: top(fn, 40) };
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync('test-results/perf/wuse2-load-profile.json', JSON.stringify(out, null, 2));
  console.log('PROFILE', JSON.stringify(out, null, 1));
});
