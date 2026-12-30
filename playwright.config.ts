import { defineConfig, devices } from "@playwright/test";

// BASE_URL を指定すると、その URL (Vercel の Preview など) に対して実行する。
// 未指定の場合は、ビルド済みの apps/public をローカルで起動して実行する。
const baseURL = process.env.BASE_URL || "http://localhost:3001";

export default defineConfig({
  testDir: "./tests/smoke",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI
    ? [["list"], ["github"], ["html", { open: "never" }]]
    : "list",
  use: {
    baseURL,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    screenshot: "only-on-failure",
    // trace には Cookie が記録される。公開リポジトリの artifact から Preview の
    // 保護を通過できてしまうため、シークレットを使うときは残さない
    trace: process.env.VERCEL_AUTOMATION_BYPASS_SECRET
      ? "off"
      : "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "npm -w apps/public run start",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
      },
});
