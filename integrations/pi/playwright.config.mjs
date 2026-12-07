import { fileURLToPath } from 'node:url'
import root from '../../playwright.config'
export default {
  ...root,
  testDir: '.',
  testMatch: 'canvas.spec.mjs',
  webServer: {
    ...root.webServer,
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
  },
}
