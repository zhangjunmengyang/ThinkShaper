import { resourceFormat } from '../core/resources.mjs'
import { search } from './search.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { project, atomic } from './project.mjs'
import { inventory, bundle, importDiagram, exportDiagram, previewUpload } from './exchange.mjs'
import { check } from '../core/document.mjs'

const [file, session] = process.argv.slice(2)
const store = project(file, session)
const token = randomBytes(30).toString('hex')
const types = {
  '/': 'text/html',
  '/index.html': 'text/html',
  '/pdf.min.mjs': 'text/javascript',
  '/pdf.worker.min.mjs': 'text/javascript',
  '/app.js': 'text/javascript',
  '/app.css': 'text/css',
  '/icon.svg': 'image/svg+xml',
}
let origin,
  activity = Date.now()
// Watch the directory because saves replace the inode. Notify only sessions of this file.
const listeners = new Map()
let watcher, wake
try {
  watcher = fs.watch(path.dirname(store.file), { persistent: false }, (_, name) => {
    if (name && name !== path.basename(store.file)) return
    clearTimeout(wake)
    wake = setTimeout(() => {
      for (const stream of listeners.keys()) stream.write('change\n')
    }, 8)
  })
  watcher.on('error', () => {
    watcher = undefined
    for (const stream of listeners.keys()) stream.end()
  })
} catch {
  /* Network volumes may lack file events. The client also checks metadata. */
}
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; media-src blob: data:; frame-src blob: 'self' about:; connect-src 'self' blob: data:; base-uri 'none'; form-action 'none'",
  )
  function json(data, code = 200) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(data))
  }
  try {
    check(
      'http://' + req.headers.host === origin &&
        (!req.headers.origin || req.headers.origin === origin),
      '请求来源不符',
      403,
    )
    if (req.method === 'GET' && Object.hasOwn(types, req.url)) {
      const bytes = fs.readFileSync(
        fileURLToPath(
          new URL('../web/' + (req.url === '/' ? 'index.html' : req.url.slice(1)), import.meta.url),
        ),
      )
      res.writeHead(200, { 'Content-Type': types[req.url] + '; charset=utf-8' })
      return res.end(bytes)
    }
    check(
      req.method === 'POST' && req.headers.authorization === 'Bearer ' + token,
      '请在原项目重新打开画布',
      403,
    )
    if (req.url === '/upload-map') {
      const name = decodeURIComponent(String(req.headers['x-map-name'] || ''))
      check(name.length <= 500, '文件名过长')
      let size = 0
      const parts = []
      for await (const part of req) {
        size += part.length
        check(size <= 64 * 1024 * 1024, '请选择 64 MiB 以内的文件')
        parts.push(part)
      }
      const preview = await previewUpload(Buffer.concat(parts), name)
      return json(preview)
    }
    let raw = ''
    req.setEncoding('utf8')
    for await (const part of req) {
      raw += part
      check(raw.length < (req.url === '/apply' ? 12 * 1024 * 1024 : 2e6), '请求过大', 413)
    }
    const data = JSON.parse(raw || '{}')
    activity = Date.now()
    switch (req.url) {
      case '/events': {
        if (!watcher) return json({ error: '未提供通知' }, 503)
        res.writeHead(200, { 'Content-Type': 'text/plain' })
        const client = String(data.client || '').slice(0, 60)
        listeners.set(res, client)
        res.on('close', () => {
          listeners.delete(res)
          // WebKit can drop the last /leave request. A page switch or a
          // reconnect opens a replacement stream with the same client ID.
          if (!client || !watcher || res.writableEnded) return
          setTimeout(() => {
            if (watcher && ![...listeners.values()].includes(client)) store.leave({ client })
          }, 1800).unref()
        })
        return res.write('ready\n')
      }
      case '/alive':
        return json({ pid: process.pid, file })
      case '/stop':
        json({ stopped: true })
        return stop()
      case '/panel':
        store.panel(data)
        return json({})
      case '/leave':
        store.leave(data)
        return json({})
      case '/poll': {
        const { doc, etag, index } = store.display()
        const tags = Object.create(null)
        const visible = new Set(data.visible?.slice(0, 64))
        for (const id of visible) {
          const n = index.get(id)
          if (n?.kind !== 'file' || n.parent !== data.page) continue
          try {
            tags[n.id] = store.asset(n.id, doc, n).tag
          } catch {
            tags[n.id] = 'missing'
          }
        }
        return json({ tags, ...(data.etag === etag ? {} : store.snapshot()) })
      }
      case '/state':
        return json(store.snapshot())
      case '/index':
        return json(store.read().doc)
      case '/source':
        return json(store.source(data.id))
      case '/convert': {
        check(data.id, '请选择已引用的导图')
        const saved = await importDiagram(store, data, !!data.preview, 'user')
        return json(data.preview ? saved : { ...store.snapshot(), converted: saved.id })
      }
      case '/inventory':
        return json(inventory(store))
      case '/bundle': {
        const bytes = await bundle(store, data.stamp)
        res.writeHead(200, { 'Content-Type': 'application/zip' })
        return res.end(bytes)
      }
      case '/download': {
        const result = await exportDiagram(store, data.id, data.format)
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' })
        return res.end(result)
      }
      case '/search':
        return json(await search(store, data.q, () => res.destroyed))
      case '/matches': {
        check(Array.isArray(data.names) && data.names.length <= 100, '一次最多拖入 100 份文件')
        return json(store.scan('', new Set(data.names)))
      }
      case '/files':
        return json(store.scan(data.q))
      case '/export':
        return json({ text: store.exportMD() })
      case '/asset': {
        const a = store.asset(data.id)
        check(a.size <= 64 * 1024 * 1024, '超过 64 MB，请在项目中打开')
        check(data.full || a.size <= 4 * 1024 * 1024, '附件较大，展开卡片查看')
        const type = resourceFormat(a.ext).mime
        if (type.startsWith('text/')) {
          check(a.size <= 2e6, '文本超过 2 MB，请在项目中打开')
          const raw = fs.readFileSync(a.file)
          check(!raw.subarray(0, 4096).includes(0), '请在项目中打开这个文件')
          res.writeHead(200, { 'Content-Type': type, 'X-File-Tag': a.tag })
          return res.end(raw)
        }
        if (type === 'application/pdf' && !data.full) {
          res.writeHead(200, { 'Content-Type': type, 'X-File-Tag': a.tag })
          return res.end()
        }
        const input = fs.createReadStream(a.file)
        res.on('close', () => input.destroy())
        input.on('error', () => res.destroy())
        res.writeHead(200, { 'Content-Type': type, 'X-File-Tag': a.tag })
        return input.pipe(res)
      }
      case '/apply':
      case '/undo':
      case '/redo': {
        const tx = store.transact(req.url.slice(1), { ...data, actor: 'user' })
        return json({ ...store.snapshot(), remap: tx.remap })
      }
      default:
        json({ error: '未找到' }, 404)
    }
  } catch (e) {
    json({ error: e.code === 'ENOENT' ? '找不到文件，请检查引用' : e.message }, e.status || 400)
  }
})
function stop() {
  try {
    if (JSON.parse(fs.readFileSync(store.service, 'utf8')).token === token) {
      fs.rmSync(store.service, { force: true })
      fs.rmSync(store.liveFile, { force: true })
    }
  } catch {}
  watcher?.close()
  for (const stream of listeners.keys()) stream.end()
  server.close()
  setTimeout(() => process.exit(), 300).unref()
}
server.listen(0, '127.0.0.1', () => {
  origin = 'http://127.0.0.1:' + server.address().port
  const details = { origin, token, pid: process.pid }
  atomic(store.service, JSON.stringify(details))
  setInterval(() => {
    if (Date.now() - activity > 2 * 3600000) stop()
  }, 60000).unref()
})
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
