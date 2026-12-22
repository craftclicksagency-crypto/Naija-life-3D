import { defineConfig } from '@playwright/test';

/**
 * Automated mobile regression tests (npm run test:mobile).
 *
 * Touch-enabled mobile contexts at four viewports, in Chromium (mobile emulation) and
 * WebKit (Playwright's WebKit build). Runs against the Vite dev server so the dev-only
 * observation hooks (src/dev/testHooks.ts) exist; production builds don't include them.
 *
 * Emulation is not a phone: FPS here is software-rendered and not phone FPS.
 */
const VIEWPORTS = [
  { id: '375x812', width: 375, height: 812 },
  { id: '390x844', width: 390, height: 844 },
  { id: '812x375', width: 812, height: 375 },
  { id: '640x360', width: 640, height: 360 },
];
const PORT = 5180;

export default defineConfig({
  testDir: './tests/mobile',
  outputDir: './test-results/mobile',
  timeout: 420_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'test-results/mobile-report', open: 'never' }], ['json', { outputFile: 'test-results/mobile-results.json' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    // Traces carry screencast frames; video finalising hung context teardown under GPU load.
    video: 'off',
    actionTimeout: 20_000,
  },
  projects: VIEWPORTS.flatMap((v) => [
    {
      name: `chromium-${v.id}`,
      use: {
        browserName: 'chromium' as const,
        // Installed Google Chrome (new headless, GPU). Playwright's own Chromium build fails to
        // start on this machine (side-by-side assembly error) and its headless shell renders
        // WebGL in software, too slowly to composite this scene. Override with PW_CHANNEL.
        channel: process.env.PW_CHANNEL ?? 'chrome',
        launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] },
        viewport: { width: v.width, height: v.height },
      },
    },
    { name: `webkit-${v.id}`, use: { browserName: 'webkit' as const, viewport: { width: v.width, height: v.height } } },
  ]),
  webServer: {
    command: `npm --workspace=apps/client run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    // own Vite cache, so other dev servers rebuilding theirs cannot break this run (vite.config.ts)
    env: { NAIJA_ACCOUNT_DB: ':memory:', VITE_ENABLE_ACCOUNTS: 'true', VITE_CACHE_DIR: 'node_modules/.vite-test-mobile' },
    timeout: 120_000,
  },
});
