import { defineConfig } from '@playwright/test';

/**
 * Vehicle level-of-detail evidence (F08.2-A.1, 18 Dec 2026): visual comparisons (lodcmp), the controlled benchmark
 * (bench) and level switching in the real game (lodgame). Run from the repository root against a development server
 * (the fleet preview and the selector's debug data exist only in development builds):
 *
 *   SPEC=lodcmp npx playwright test -c tools/vehicle-lods/playwright.config.ts --project desktop-1600x720
 *
 * Evidence goes to EVIDENCE (default .local/evidence/f082b2 since F08.2-B.2; B.1 used f082b1, A.1 f082a1; git-ignored; give an absolute path) — never under test-results/, which
 * Playwright empties at the start of any run of a config that uses it as its output folder (that wiped the F08.1 and
 * F08.2-A screenshots on 18 Dec 2026). This config's own output folder is its own for the same reason.
 *
 * The 390×844, 812×375 and 640×360 projects are phone-sized viewports on this computer's desktop GPU: viewport
 * testing, not Android hardware.
 */
const SIZES = [
  { id: 'desktop-1600x720', width: 1600, height: 720, mobile: false },
  { id: 'portrait-390x844', width: 390, height: 844, mobile: true },
  { id: 'landscape-812x375', width: 812, height: 375, mobile: true },
  { id: 'landscape-640x360', width: 640, height: 360, mobile: true },
];
const bench = process.env.SPEC === 'bench';
export default defineConfig({
  testDir: '.',
  testMatch: `${process.env.SPEC ?? 'lodcmp'}.spec.ts`,
  // per round (F08.2-B.1: f082b1), so a new run never empties an earlier round's folder
  outputDir: `${process.env.EVIDENCE ?? '../../.local/evidence/f082b2'}/playwright-output`,
  timeout: 3_600_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: process.env.BASE ?? 'http://localhost:5173', hasTouch: true, deviceScaleFactor: 1, actionTimeout: 20_000 },
  projects: SIZES.map((s) => ({
    name: s.id,
    use: {
      browserName: 'chromium' as const,
      channel: 'chrome',
      isMobile: s.mobile,
      viewport: { width: s.width, height: s.height },
      launchOptions: {
        args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
          // the benchmark measures uncapped frame times
          ...(bench ? ['--disable-gpu-vsync', '--disable-frame-rate-limit', '--enable-precise-memory-info'] : [])],
      },
    },
  })),
});
