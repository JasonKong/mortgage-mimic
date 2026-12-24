import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  // 用同一套种子数据，串行跑，避免互相踩
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000, // next dev 首次访问页面要现场编译
  expect: { timeout: 30_000 },
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
    // 容器里用系统自带的 chromium（Playwright 自带的那份不支持 alpine）
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
});
