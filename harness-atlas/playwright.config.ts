import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3000);
const baseURL = `http://127.0.0.1:${port}`;
const launchOptions = {
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
};

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 180_000,
  expect: {
    timeout: 30_000,
  },
  fullyParallel: true,
  workers: 4,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: Boolean(process.env.CI),
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  webServer: {
    command: process.env.PLAYWRIGHT_STATIC
      ? `python3 -m http.server ${port} --bind 127.0.0.1 --directory out`
      : `pnpm ${process.env.PLAYWRIGHT_PRODUCTION ? "start" : "dev"} --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    stderr: "pipe",
    reuseExistingServer: !process.env.CI && !process.env.PLAYWRIGHT_PRODUCTION && !process.env.PLAYWRIGHT_STATIC,
    timeout: 120_000,
  },
  projects: [
    {
      name: "chromium",
      grepInvert: /@phone|@webgl/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        launchOptions,
      },
    },
    {
      name: "firefox",
      grepInvert: /@phone|@webgl/,
      use: {
        ...devices["Desktop Firefox"],
        viewport: { width: 1440, height: 900 },
      },
    },
    // SwiftShader shares the runner CPU with the browser. Serialize the
    // graphics tests and avoid streaming a video of every rendered frame.
    {
      name: "webgl-chromium",
      grep: /@webgl/,
      workers: 1,
      dependencies: ["chromium", "firefox", "mobile-chromium"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        launchOptions,
        video: "off",
        trace: { mode: "retain-on-failure", screenshots: false },
      },
    },
    {
      name: "mobile-chromium",
      grep: /@phone/,
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 390, height: 844 },
        launchOptions,
      },
    },
  ],
});
