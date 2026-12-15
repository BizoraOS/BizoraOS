import { defineConfig, devices } from "@playwright/test";
import { API_URL, WEB_URL } from "./e2e/emulator";

/**
 * End-to-end tests against the Firebase emulators (not in `pnpm test` or CI yet).
 * Start the emulators first (`pnpm emulators`, needs Java 21+), then from the repo
 * root: `pnpm build && pnpm --filter @stellaros/web test:e2e`.
 *
 * A web app on :3000 or an API on :3001 that is already running is reused; otherwise
 * Playwright starts them pointed at the emulators.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  globalSetup: "./e2e/global-setup.ts",
  // One browser, one test at a time: the flows share the emulators and dev server.
  workers: 1,
  fullyParallel: false,
  timeout: 180_000,
  // Navigations under `next dev` can wait on a compile.
  expect: { timeout: 60_000 },
  reporter: [["list"]],
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
    // The locally installed Chrome; run `pnpm exec playwright install chromium` and
    // drop this line to use Playwright's own build instead.
    channel: "chrome",
  },
  webServer: [
    {
      command: "node ../../services/api/dist/main.js",
      url: `${API_URL}/health`,
      reuseExistingServer: true,
      timeout: 120_000,
      env: {
        // Not on Google Cloud: skip the metadata-server probe, which otherwise delays
        // startup by ~15 s while it times out.
        METADATA_SERVER_DETECTION: "none",
        NODE_ENV: "test",
        PORT: "3001",
        CORS_ORIGINS: WEB_URL,
        FIREBASE_PROJECT_ID: "demo-stellaros",
        FIREBASE_STORAGE_BUCKET: "demo-stellaros.appspot.com",
        FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
        FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
        FIREBASE_STORAGE_EMULATOR_HOST: "127.0.0.1:9199",
        GCP_PROJECT_ID: "demo-stellaros",
      },
    },
    {
      // Reads apps/web/.env.local, which must target the emulators (the defaults in
      // .env.example do).
      command: "pnpm exec next dev -p 3000",
      url: `${WEB_URL}/login`,
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
});
