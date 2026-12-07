import { randomUUID } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { createCanvasSession } from './index.mjs'
import { configDir, loadModels } from './model-config.mjs'

import {
  clients,
  localClients,
  handleCanvasMcp,
  localCommand,
  openLocalTerminal,
} from './local-agents.mjs'

const methods = ['list', 'read', 'create', 'write', 'edit', 'move', 'delete']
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
  if (/401|403|unauthori|api key|credential/i.test(msg))
    return '模型网关鉴权失败，请检查本机的模型凭据。'
  if (/429|rate limit/i.test(msg)) return '模型网关请求过于频繁，请稍后重试。'
  if (/timeout|timed out/i.test(msg)) return '模型网关响应超时。'
  return '模型网关未完成本次回复，请重试或切换模型。'
}
export function attachPiServer(
  httpServer,
  { dir = configDir, desktopKey } = {},
) {
  const links = new Map()
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 128 * 1024,
    perMessageDeflate: false,
  })
  const upgrade = (request, socket, head) => {
    if (request.url?.split('?')[0] !== '/api/pi/chat') return
    if (!allowed(request) || !request.headers.origin) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
      return
    }
    sockets.handleUpgrade(request, socket, head, (ws) =>
      sockets.emit('connection', ws, request),
    )
  }
  httpServer.on('upgrade', upgrade)
  sockets.on('connection', (ws, request) => {
    const pending = new Map()
    let session,
      boardId,
      modelId,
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
        if (disposed || (!link && (!turn || turn.cancelled)))
          return reject(Error('画布连接已关闭'))
        const id = randomUUID()
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(Error('读取画布超时'))
        }, 30000)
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
    const workspace = Object.fromEntries(
      methods.map((k) => [k, (args) => rpc(k, args)]),
    )
    ws.on('close', () => {
      disposed = true
      if (cleanup) void cleanup()
      if (link) links.delete(link)
      if (turn) turn.cancelled = true
      failPending()
      if (session) {
        void session
          .abort()
          .finally(() => session?.dispose())
          .catch(() => {})
      }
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
          m.error
            ? callback.reject(Error(String(m.error).slice(0, 300)))
            : callback.resolve(m.value)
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
      if (m.type === 'cancel') {
        if (turn) {
          turn.cancelled = true
          failPending()
          void session?.abort().catch(() => {})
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
        (boardId && boardId !== m.boardId)
      ) {
        send({ type: 'error', message: '请求无效或当前会话仍在回复。' })
        return
      }
      boardId = m.boardId
      const current = (turn = { cancelled: false })
      let unsubscribe
      try {
        if (!session || modelId !== m.modelId) {
          const catalog = await loadModels(dir)
          const chosen = m.modelId
            ? catalog.models.find((x) => x.id === m.modelId)
            : catalog.preferred
          if (!chosen) {
            send({
              type: 'error',
              message: '当前画布模型尚未配置，请先导入本机网关。',
            })
            return
          }
          session?.dispose()
          session = undefined
          if (current.cancelled || disposed) return
          const opened = await createCanvasSession(workspace, {
            agentDir: dir,
            model: chosen.model,
            modelRuntime: catalog.runtime,
            thinkingLevel: catalog.thinkingLevel,
          })
          if (disposed || current.cancelled) {
            opened.session.dispose()
            return
          }
          session = opened.session
          modelId = m.modelId
          if (Array.isArray(m.history)) {
            const recent = m.history
              .slice(-8)
              .filter(
                (x) =>
                  x &&
                  ['user', 'assistant'].includes(x.role) &&
                  typeof x.text === 'string',
              )
              .map((x) => ({ role: x.role, text: x.text.slice(0, 800) }))
            if (recent.length)
              await session.sendCustomMessage(
                {
                  customType: 'thinkshaper-recent-chat',
                  content: JSON.stringify(recent),
                  display: false,
                },
                { triggerTurn: false },
              )
          }
        }
        const name = session.model?.name
        send({ type: 'started', model: name })
        unsubscribe = session.subscribe((e) => {
          if (current.cancelled) return
          if (
            e.type === 'message_update' &&
            e.assistantMessageEvent?.type === 'text_delta'
          )
            send({ type: 'delta', text: e.assistantMessageEvent.delta })
        })
        const reference =
          typeof m.reference === 'string'
            ? '\n引用的画布文件 ref：' + m.reference.slice(0, 160)
            : ''
        if (!current.cancelled)
          await session.prompt(m.text + reference, {
            expandPromptTemplates: false,
          })
        const last = session.messages.at(-1)
        if (current.cancelled) return
        if (
          last?.role !== 'assistant' ||
          last.stopReason === 'error' ||
          last.stopReason === 'aborted'
        )
          throw Error(last?.errorMessage || '模型中断')
        send({
          type: 'done',
          text: session.getLastAssistantText() || '已完成画布操作。',
          model: name,
        })
      } catch (err) {
        if (!current.cancelled)
          send({ type: 'error', message: providerError(err.message) })
      } finally {
        unsubscribe?.()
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
    if (path !== '/api/pi/models' && path !== '/api/pi/local-agents')
      return next()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    if (!allowed(req)) {
      res.statusCode = 403
      res.end('{}')
      return
    }
    if (path === '/api/pi/local-agents') {
      if (!desktopKey || req.headers['x-thinkshaper-desktop'] !== desktopKey) {
        res.writeHead(404).end()
        return
      }
      res.end(JSON.stringify(await localClients()))
      return
    }
    try {
      const c = await loadModels(dir)
      res.end(
        JSON.stringify({
          models: c.models.map(({ id, name }) => ({ id, name })),
          defaultModel: c.preferred?.id,
        }),
      )
    } catch {
      res.statusCode = 503
      res.end(JSON.stringify({ error: '无法加载本机模型配置' }))
    }
  }
}
