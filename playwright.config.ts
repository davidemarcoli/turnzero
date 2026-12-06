import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3210);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    locale: "de-CH",
    timezoneId: "Europe/Zurich",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, grepInvert: /@mobile/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
  webServer: {
    // Fresh database for every run (migrations are applied on server start).
    command: `rm -f data/e2e.db data/e2e.db-wal data/e2e.db-shm && pnpm next dev --port ${PORT}`,
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      APP_URL: baseURL,
      DATABASE_URL: "file:./data/e2e.db",
      AUTH_SECRET: "e2e-secret-0123456789abcdefghijklmnopqrstuvwxyz",
      ENABLE_TEST_AUTH: "1",
      DISCORD_CLIENT_ID: "",
      DISCORD_CLIENT_SECRET: "",
      DEFAULT_TIMEZONE: "Europe/Zurich",
      NEXT_DIST_DIR: ".next-e2e",
    },
  },
});
