import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { sceneRenderer } from './scripts/scene-renderer.mjs'

const engine = fileURLToPath(
  new URL(
    './node_modules/@excalidraw/excalidraw/dist/dev/index.js',
    import.meta.url,
  ),
)
import { piServer } from './scripts/pi-server.mjs'
export default defineConfig({
  base: './',
  server: { watch: { ignored: ['**/release/**', '**/test-results/**', '**/playwright-report/**'] } },
  cacheDir:
    'node_modules/.vite-thinkshaper-' +
    createHash('sha256')
      .update(
        readFileSync(new URL('./scripts/scene-renderer.mjs', import.meta.url)),
      )
      .digest('hex')
      .slice(0, 8),
  plugins: [sceneRenderer(), react(), piServer()],
  optimizeDeps: { rolldownOptions: { plugins: [sceneRenderer()] } },
  resolve: {
    alias: [{ find: /^@excalidraw\/excalidraw$/, replacement: engine }],
    dedupe: ['react', 'react-dom', 'clsx'],
  },
})
