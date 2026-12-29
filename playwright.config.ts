/** Browser tests of the built site in `dist/`. Run `npm run build` first. */
import { defineConfig } from "@playwright/test";

const address = `http://127.0.0.1:4183${process.env.VITE_BASE || "/"}`;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 3,
  timeout: 90_000, // GitHub draws the cells without a graphics card.
  expect: { timeout: 30_000 },
  forbidOnly: !!process.env.CI,
  reporter: "line",
  use: { baseURL: address, viewport: { width: 1280, height: 800 }, serviceWorkers: "block" },
  webServer: { command: "npx vite preview --host 127.0.0.1 --port 4183 --strictPort", url: address },
});
