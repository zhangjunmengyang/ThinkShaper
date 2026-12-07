import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  use: {
    baseURL: 'http://127.0.0.1:4779',
    viewport: { width: 1440, height: 900 },
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  webServer: {
    command: 'npm start -- --port 4779 --strictPort',
    url: 'http://127.0.0.1:4779',
    reuseExistingServer: false,
  },
})
