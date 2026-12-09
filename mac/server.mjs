import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { attachAgentServer } from '../server/agent/server.mjs'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
}
const portArg = process.argv.indexOf('--port')
const desktop = Boolean(process.env.THINKSHAPER_DESKTOP_SESSION)
const port = Number(process.env.THINKSHAPER_DESKTOP_PORT ?? (portArg >= 0 ? process.argv[portArg+1] : process.env.PORT || 4776))
const server = createServer((req, res) => {
  if (!['127.0.0.1','localhost'].some(host => req.headers.host === host+':'+server.address().port)) {
    res.writeHead(403).end()
    return
  }
  void api(req, res, async () => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end()
      return
    }
    try {
      const path = decodeURIComponent(
        new URL(req.url, 'http://localhost').pathname,
      )
      const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path))
      if (
        !file.startsWith(resolve(dist) + sep) ||
        !(await stat(file)).isFile()
      ) {
        res.writeHead(404).end()
        return
      }
      res.setHeader(
        'Content-Type',
        mime[extname(file)] || 'application/octet-stream',
      )
      res.setHeader('X-Content-Type-Options', 'nosniff')
      if (req.method === 'HEAD') {
        res.end()
        return
      }
      createReadStream(file)
        .on('error', () => res.destroy())
        .pipe(res)
    } catch {
      res.writeHead(404).end()
    }
  }).catch(() => {
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
})
const api = attachAgentServer(server, {
  desktopKey: process.env.THINKSHAPER_DESKTOP_SESSION,
})
server.listen(port, '127.0.0.1', () =>
  console.log('READY ' + server.address().port),
)
// Run the exit hooks that stop OpenCode when AppKit or a web process manager sends SIGTERM.
for (const signal of ['SIGTERM','SIGINT']) process.once(signal, () => process.exit(0))
// The window owns the runtime, including when macOS terminates it abruptly.
if (desktop) {
  process.stdin.resume()
  process.stdin.on('end', () => process.exit(0))
}
