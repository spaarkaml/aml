import { defineConfig, devices } from "@playwright/test";

/**
 * E2E runs the React shell in Chromium against the Vite dev server with Tauri IPC mocked
 * (src/dev-mocks.ts). tauri-driver does not support macOS WebKit, so true in-app e2e is
 * limited to Windows CI later (WP-8.x). Everything shell-level is covered here.
 */
/** A second checkout (a worktree) sets AML_DEV_PORT so its tests never reuse this server. */
const PORT = Number(process.env.AML_DEV_PORT ?? 1420);

export default defineConfig({
  testDir: "e2e",
  timeout: 20_000,
  fullyParallel: true,
  // One worker: the Vite dev server and Chromium share the CPU, and under contention Chromium
  // coalesces or drops synthetic keystrokes into ProseMirror — a test-harness artefact, not an
  // app bug (every editor spec is deterministic in isolation). ~15 s total is acceptable.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm dev",
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
