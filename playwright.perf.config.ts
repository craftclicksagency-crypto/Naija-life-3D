import { defineConfig } from '@playwright/test';

/**
 * Performance benchmark (measurement only). In bash:
 *   PERF_TARGET=dev  PERF_LABEL=before npx playwright test -c playwright.perf.config.ts tests/perf/bench.spec.ts
 *   PERF_TARGET=prod PERF_LABEL=before npx playwright test -c playwright.perf.config.ts tests/perf/bench.spec.ts
 * (prod serves the existing apps/client/dist: run `npm run build` first). PowerShell: set
 * $env:PERF_TARGET first. Uses the installed Chrome with the GPU enabled.
 * Results: test-results/perf/<label>-<target>-<project>.json.
 * A/B against another build of the client: PERF_PREVIEW_CWD=<its apps/client folder> PERF_PORT=<port> serves
 * that folder's dist instead (prod only), so both builds are measured back to back on the same machine.
 * Desktop = 1280x720 keyboard/mouse; mobile = 390x844 at 3x pixel ratio with touch
 * (emulation on this PC's GPU, not phone performance).
 */
const TARGET = process.env.PERF_TARGET ?? 'dev';
const PORT = Number(process.env.PERF_PORT ?? (TARGET === 'prod' ? 5181 : 5180));
const PREVIEW_CWD = process.env.PERF_PREVIEW_CWD;

export default defineConfig({
  testDir: './tests/perf',
  outputDir: './test-results/perf-artifacts',
  timeout: 900_000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    browserName: 'chromium',
    channel: process.env.PW_CHANNEL ?? 'chrome',
    // PERF_UNCAPPED=1 lifts the vsync cap to compare GPU cost between versions (not real fps).
    launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info', ...(process.env.PERF_UNCAPPED === '1' ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] },
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
    { name: 'mobile-landscape', use: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
  ],
  webServer:
    TARGET === 'prod'
      ? PREVIEW_CWD
        ? { command: `npx vite preview --port ${PORT} --strictPort`, cwd: PREVIEW_CWD, url: `http://localhost:${PORT}`, reuseExistingServer: false, timeout: 120_000, env: { NAIJA_ACCOUNT_DB: ':memory:' } }
        : { command: `npm --workspace=apps/client run preview -- --port ${PORT} --strictPort`, url: `http://localhost:${PORT}`, reuseExistingServer: false, timeout: 120_000, env: { NAIJA_ACCOUNT_DB: ':memory:' } }
      : { command: `npm --workspace=apps/client run dev -- --port ${PORT} --strictPort`, url: `http://localhost:${PORT}`, reuseExistingServer: false, timeout: 120_000, env: { NAIJA_ACCOUNT_DB: ':memory:', VITE_ENABLE_ACCOUNTS: 'true', VITE_CACHE_DIR: `node_modules/.vite-test-${PORT}` } }, // own Vite cache: see vite.config.ts
});
