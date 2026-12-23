import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: 'http://localhost:3207',
    channel: process.env.CI ? undefined : 'chrome',
    screenshot: 'only-on-failure',
  },
  webServer: {
    url: 'http://localhost:3207/api/health',
    command: 'pnpm dev -p 3207 -H 127.0.0.1',
    reuseExistingServer: false,
    timeout: 120000,
  },
})
