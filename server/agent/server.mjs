import { openCodeChannel } from '../../integrations/opencode/session.mjs'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { knowledgeService, requestBytes } from '../knowledge.mjs'
import { skillLibrary } from '../skills.mjs'
import { randomUUID } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { clipOrigin } from '../browser-clip.mjs'
import { captureService } from '../collection.mjs'
import { configDir, listModels } from './model-config.mjs'

import {
  clients,
  localClients,
  handleCanvasMcp,
  localCommand,
  openLocalTerminal,
} from './local-agents.mjs'

const methods = ['list', 'read', 'create', 'write', 'edit', 'move', 'delete', 'extract']
const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])
const allowed = (request) => {
  try {
    const host = new URL('http://' + request.headers.host)
    const origin = request.headers.origin
    return (
      loopback.has(host.hostname) &&
      (!origin || origin === host.origin || origin === 'https://' + host.host)
    )
  } catch {
    return false
  }
}
function providerError(raw) {
  const msg = String(raw)
  if (/unsupported model/.test(msg)) return '当前模型接口不受支持，请切换模型。'
  if (/OpenCode (startup|events|session|MCP)|Cannot find module|spawn .*ENOENT/.test(msg))
    return 'OpenCode 或画布工具连接失败，请重试。'
  if (/401|403|unauthori|api key|credential/i.test(msg))
    return '模型网关鉴权失败，请检查本机的模型凭据。'
  if (/429|rate limit/i.test(msg)) return '模型网关请求过于频繁，请稍后重试。'
  if (/timeout|timed out/i.test(msg)) return '模型网关响应超时。'
  return '模型网关未完成本次回复，请重试或切换模型。'
}
export function attachAgentServer(httpServer, { dir = configDir, desktopKey } = {}) {
  const collection = captureService(process.env.THINKSHAPER_COLLECTION_DIR || dir)
  httpServer.once('close', collection.close)
  const library = skillLibrary(dir)
  const knowledge = knowledgeService(dir)
  const links = new Map()
  const artifacts = new Map()
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 192 * 1024,
    perMessageDeflate: false,
  })
  const upgrade = (request, socket, head) => {
    if (request.url?.split('?')[0] !== '/api/agent/chat') return
    if (!allowed(request) || !request.headers.origin) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
      return
    }
    sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws, request))
  }
  httpServer.on('upgrade', upgrade)
  sockets.on('connection', (ws, request) => {
    const pending = new Map()
    let boardId,
      openCode,
      conversationId,
      turn,
      link,
      command,
      clientId,
      cleanup,
      disposed = false
    const send = (message) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message))
    }
    const failPending = () => {
      for (const p of pending.values()) p.reject(Error('画布请求已取消'))
      pending.clear()
    }
    const rpc = (method, args) =>
      new Promise((resolve, reject) => {
        if (disposed || (!link && (!turn || turn.cancelled))) return reject(Error('画布连接已关闭'))
        const id = randomUUID()
        const timer = setTimeout(
          () => {
            pending.delete(id)
            reject(Error('读取画布超时'))
          },
          method === 'extract' ? 31 * 60 * 1000 : 30000,
        )
        pending.set(id, {
          resolve: (v) => {
            clearTimeout(timer)
            resolve(v)
          },
          reject: (e) => {
            clearTimeout(timer)
            reject(e)
          },
        })
        send({ type: 'tool', id, method, args, boardId })
      })
    const workspace = Object.fromEntries(methods.map((k) => [k, (args) => rpc(k, args)]))
    ws.on('close', () => {
      disposed = true
      if (cleanup) void cleanup()
      if (link) links.delete(link)
      openCode?.dispose()
      if (turn) {
        turn.cancelled = true
        turn.controller.abort()
      }
      failPending()
    })
    ws.on('error', () => ws.close())
    ws.on('message', async (raw) => {
      let m
      try {
        m = JSON.parse(raw)
      } catch {
        ws.close(1007)
        return
      }
      if (!m || typeof m !== 'object') return
      if (m.type === 'result') {
        const callback = pending.get(m.id)
        if (callback) {
          pending.delete(m.id)
          m.error ? callback.reject(Error(String(m.error).slice(0, 300))) : callback.resolve(m.value)
        }
        return
      }
      if (
        m.type === 'attach' &&
        !boardId &&
        desktopKey &&
        m.desktopKey === desktopKey &&
        Object.hasOwn(clients, m.agent) &&
        typeof m.boardId === 'string' &&
        m.boardId.length <= 128
      ) {
        link = randomUUID()
        boardId = m.boardId
        links.set(link, workspace)
        clientId = m.agent
        command = await localCommand(
          clientId,
          new URL('/api/local-agent/' + link, request.headers.origin).href,
        )
        send({ type: 'attached', command, desktop: true })
        return
      }
      if (link) {
        if (m.type === 'launch' && desktopKey && command) {
          try {
            const remove = await openLocalTerminal(command, dir, clientId)
            if (disposed) await remove()
            else cleanup = remove
            send({ type: 'launched' })
          } catch {
            send({ type: 'launch-error' })
          }
        }
        return
      }
      if (m.type === 'decision') {
        if (!turn?.cancelled) await turn?.reply?.(m)
        return
      }
      if (m.type === 'cancel') {
        if (turn) {
          turn.cancelled = true
          turn.controller.abort()
          failPending()
        }
        return
      }
      if (
        m.type !== 'prompt' ||
        turn ||
        typeof m.text !== 'string' ||
        !m.text.trim() ||
        m.text.length > 16000 ||
        typeof m.boardId !== 'string' ||
        (m.conversationId !== undefined &&
          (typeof m.conversationId !== 'string' ||
            !m.conversationId.length ||
            m.conversationId.length > 128)) ||
        (conversationId !== undefined && conversationId !== (m.conversationId ?? 'main')) ||
        (boardId && boardId !== m.boardId)
      ) {
        send({ type: 'error', message: '请求无效或当前会话仍在回复。' })
        return
      }
      boardId = m.boardId
      conversationId = m.conversationId ?? 'main'
      const current = (turn = { cancelled: false, controller: new AbortController() })
      try {
        if (typeof m.profile !== 'string' || !/^[a-f0-9-]{36}$/i.test(m.profile)) {
          send({ type: 'error', message: '本地会话标识无效，请刷新后重试。' })
          return
        }
        openCode ??= openCodeChannel({
          dir,
          library,
          workspace,
          send,
          scope: [request.headers.origin, m.profile, boardId, conversationId],
          async attach({ name, bytes }) {
            const token = randomUUID()
            artifacts.set(token, bytes)
            try {
              return await rpc('attachFile', { name, token })
            } finally {
              artifacts.delete(token)
            }
          },
        })
        await openCode.prompt(m, current)
      } catch (err) {
        if (!current.cancelled) send({ type: 'error', message: providerError(err.message) })
      } finally {
        if (current.cancelled && !disposed) send({ type: 'cancelled' })
        if (turn === current) turn = undefined
      }
    })
  })
  httpServer.once('close', () => {
    httpServer.off('upgrade', upgrade)
    for (const ws of sockets.clients) ws.terminate()
    sockets.close()
  })
  return async (req, res, next) => {
    const path = req.url?.split('?')[0] || ''
    if (path.startsWith('/api/agent/artifacts/')) {
      const token = path.slice('/api/agent/artifacts/'.length)
      const bytes = artifacts.get(token)
      if (!allowed(req) || !bytes || req.method !== 'GET') return res.writeHead(404).end()
      res
        .writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Length': bytes.length,
        })
        .end(bytes)
      return
    }
    const clipRequest = path === '/api/clipper/destinations' || path === '/api/clipper/captures'
    if (clipRequest || path === '/api/collection' || path.startsWith('/api/collection/')) {
      const permitted = clipRequest
        ? req.method === 'POST' &&
          req.headers.origin === clipOrigin &&
          loopback.has(new URL('http://' + req.headers.host).hostname)
        : allowed(req) && (req.method === 'GET' || req.headers.origin)
      if (!permitted) {
        res.writeHead(403).end()
        return
      }
      try {
        await collection.handle(req, res, path, new URL(req.url, 'http://localhost').searchParams)
      } catch (e) {
        if (!res.headersSent && !res.destroyed)
          res
            .writeHead(400, { 'Content-Type': 'application/json' })
            .end(JSON.stringify({ error: e.message }))
      }
      return
    }
    if (path === '/api/skills' || path.startsWith('/api/knowledge/')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      if (!allowed(req) || (req.method === 'POST' && !req.headers.origin)) {
        res.writeHead(403).end('{}')
        return
      }
      const params = new URL(req.url, 'http://localhost').searchParams
      try {
        const artifact = /^\/api\/knowledge\/bundles\/([0-9a-f-]{36})\.zip$/.exec(path)
        if (artifact && req.method === 'GET') {
          const file = join(dir, 'knowledge', artifact[1] + '.zip')
          if (
            !(await stat(file).then(
              (f) => f.isFile(),
              () => false,
            ))
          ) {
            res.writeHead(404).end('{}')
            return
          }
          res.writeHead(200, {
            'Content-Type': 'application/zip',
            'Content-Disposition': 'attachment; filename="knowledge.zip"',
          })
          createReadStream(file)
            .on('error', () => res.destroy())
            .pipe(res)
          return
        }
        let output
        if (path === '/api/skills' && req.method === 'GET')
          output = params.has('name')
            ? { body: await library.get(params.get('name'), params.get('file') || 'SKILL.md') }
            : await library.overview({
                local: params.get('local') === '1',
                refresh: params.get('refresh') === '1',
              })
        else if (
          path === '/api/skills' &&
          req.method === 'POST' &&
          req.headers['content-type']?.startsWith('application/json')
        )
          output = await library.install(
            JSON.parse((await requestBytes(req, 1024 * 1024)).toString()).files,
          )
        else if (path === '/api/knowledge/status' && req.method === 'GET')
          output = await knowledge.status()
        else if (
          path === '/api/knowledge/extract' &&
          req.method === 'POST' &&
          req.headers['content-type'] === 'application/octet-stream'
        )
          output = await knowledge.processFile(req, res, params)
        else {
          res.writeHead(404).end('{}')
          return
        }
        if (!res.destroyed) res.end(JSON.stringify(output))
      } catch (error) {
        if (!res.destroyed) res.writeHead(400).end(JSON.stringify({ error: error.message }))
      }
      return
    }
    const prefix = '/api/local-agent/'
    if (path.startsWith(prefix)) {
      const workspace = allowed(req) && links.get(path.slice(prefix.length))
      if (!workspace) {
        res.writeHead(404).end()
        return
      }
      try {
        await handleCanvasMcp(req, res, workspace)
      } catch {
        if (!res.headersSent) res.writeHead(400)
        res.end()
      }
      return
    }
    if (path !== '/api/agent/models' && path !== '/api/agent/local-agents') return next()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    if (!allowed(req)) {
      res.statusCode = 403
      res.end('{}')
      return
    }
    if (path === '/api/agent/local-agents') {
      if (!desktopKey || req.headers['x-thinkshaper-desktop'] !== desktopKey) {
        res.writeHead(404).end()
        return
      }
      res.end(JSON.stringify(await localClients()))
      return
    }
    try {
      res.end(JSON.stringify(await listModels(dir)))
    } catch {
      res.statusCode = 503
      res.end(JSON.stringify({ error: '无法加载本机模型配置' }))
    }
  }
}
