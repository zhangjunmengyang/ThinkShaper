import { resolve } from 'node:path'
import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  use: {
    baseURL: 'http://127.0.0.1:4779',
    viewport: { width: 1440, height: 900 },
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  webServer: {
    env: { THINKSHAPER_COLLECTION_DIR: process.env.THINKSHAPER_COLLECTION_DIR || resolve('test-results/collection') },
    command: 'npm start -- --port 4779 --strictPort',
    url: 'http://127.0.0.1:4779',
    reuseExistingServer: false,
  },
})
