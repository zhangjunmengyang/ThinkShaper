// Import the Node SDK only when serving, keeping it out of the frontend build.
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
export function agentServer() {
  async function attach(server) {
    if (!server.httpServer) return
    const root = server.config.root
    const { attachAgentServer } = await import(
      /* @vite-ignore */ pathToFileURL(resolve(root, 'server/agent/server.mjs')).href
    )
    server.middlewares.use(attachAgentServer(server.httpServer))
  }
  return {
    name: 'thinkshaper-agent-server',
    configureServer: attach,
    configurePreviewServer: attach,
  }
}
