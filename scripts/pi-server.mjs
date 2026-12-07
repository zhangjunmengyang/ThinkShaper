// Import the Node SDK only when serving, keeping it out of the frontend build.
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
export function piServer() {
  async function attach(server) {
    if (!server.httpServer) return
    const root = server.config.root
    const { attachPiServer } = await import(
      /* @vite-ignore */ pathToFileURL(
        resolve(root, 'integrations/pi/server.mjs'),
      ).href
    )
    server.middlewares.use(attachPiServer(server.httpServer))
  }
  return {
    name: 'thinkshaper-pi-server',
    configureServer: attach,
    configurePreviewServer: attach,
  }
}
