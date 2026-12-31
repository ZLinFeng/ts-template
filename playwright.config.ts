import { defineConfig, devices } from "@playwright/test";
import { apiPort, localWeb, remote, webPort } from "./e2e/support/environment.ts";

// 禁止 Playwright 自动将失败页面的表单值写入 error-context.md。
process.env.PLAYWRIGHT_NO_COPY_PROMPT = "1";

export default defineConfig({
  testDir: "./e2e/tests",
  ...(remote ? { testMatch: "**/remote.spec.ts" } : { testIgnore: "**/remote.spec.ts" }),
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: remote ? undefined : localWeb,
    trace: "off",
    screenshot: "off",
    video: "off",
    channel: process.env.E2E_BROWSER_CHANNEL?.trim() || undefined
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: remote
    ? undefined
    : {
        name: "web",
        command: `pnpm --filter ./apps/web exec vite --port ${webPort}`,
        url: localWeb,
        env: { API_PORT: String(apiPort) },
        reuseExistingServer: false,
        timeout: 60_000,
        stderr: "ignore"
      }
});
