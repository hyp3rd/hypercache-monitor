import { defineConfig, devices } from "@playwright/test";
import { CLUSTERS_YAML_PATH } from "./tests/e2e/fixtures/clusters-yaml";
import {
  OIDC_STUB_CLIENT_ID,
  OIDC_STUB_CLIENT_SECRET,
  OIDC_STUB_ISSUER,
} from "./tests/e2e/fixtures/oidc-stub";

// The end-to-end suite runs the app against stand-ins for the cache and
// for the identity provider, which globalSetup starts (see tests/e2e).
//
// The web server is a child process and takes its environment from this
// file, not from anything globalSetup sets later. globalSetup runs first
// and writes the clusters file the server then reads.

// At least 32 characters, as the env schema requires.
const TEST_SESSION_SECRET =
  "playwright-iron-session-secret-not-for-prod-32chars-min";
// Signs the auth.js session cookie.
const TEST_AUTH_SECRET =
  "playwright-auth-js-jwt-secret-not-for-prod-32chars-min";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /.*\.spec\.ts$/,

  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",

  // One at a time: the stand-in servers listen on fixed ports.
  fullyParallel: false,
  forbidOnly: !!process.env["CI"],
  retries: process.env["CI"] ? 2 : 0,
  workers: 1,
  reporter: process.env["CI"] ? "github" : "list",

  use: {
    // Port 3100, so that an `npm run dev` on 3000 is never taken for the
    // server under test.
    //
    // `localhost` and not 127.0.0.1: auth.js builds its redirect_uri from
    // the host, and its state cookies belong to that host. With two
    // spellings of the loopback address in play the callback arrives
    // without its cookies and the sign-in fails.
    baseURL: "http://localhost:3100",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],

  webServer: {
    command: process.env["CI"]
      ? "npm run build && npm run start -- --port 3100 --hostname localhost"
      : "npm run dev -- --port 3100 --hostname localhost",
    url: "http://localhost:3100",
    // Only this suite uses the port, so a server found there is its own.
    reuseExistingServer: !process.env["CI"],
    timeout: 120_000,
    env: {
      HYPERCACHE_MONITOR_CLUSTERS: CLUSTERS_YAML_PATH,
      IRON_SESSION_SECRET: TEST_SESSION_SECRET,
      NODE_ENV: "test",
      // The identity provider stand-in. AUTH_URL fixes the host auth.js
      // uses, for the reason given at baseURL.
      AUTH_URL: "http://localhost:3100",
      AUTH_OIDC_ISSUER: OIDC_STUB_ISSUER,
      AUTH_OIDC_CLIENT_ID: OIDC_STUB_CLIENT_ID,
      AUTH_OIDC_CLIENT_SECRET: OIDC_STUB_CLIENT_SECRET,
      AUTH_OIDC_PROVIDER_NAME: "Test IdP",
      AUTH_OIDC_SCOPES: "openid profile email",
      AUTH_SECRET: TEST_AUTH_SECRET,
    },
  },
});
