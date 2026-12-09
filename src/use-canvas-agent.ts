import { useEffect, useMemo, useReducer, useState } from 'react'
import { createWorkspaceTools } from './workspace-tools'
import { conversationOf } from './chat-history'
import { createNonSecureContextUuid } from './canvas/uuid'
import type { AgentStep, BoardSession } from './boards'
import type { Editor } from './canvas/canvas-engine'

type ModelOption = { id: string; name: string }
const actions = [
  'extract',
  'attachFile',
  'list',
  'read',
  'create',
  'write',
  'edit',
  'move',
  'delete',
] as const
const statusText: Record<string, string> = {
  extract: '正在处理原件',
  attachFile: '正在添加附件',
  list: '正在查看目录',
  read: '正在读取文件',
  create: '正在创建画布对象',
  edit: '正在编辑文件',
  write: '正在保存文件',
  move: '正在移动文件',
  delete: '正在删除文件',
}
export type Decision = {
  id: string
  type: 'approval' | 'question'
  action?: string
  body?: string
  questions?: {
    header: string
    question: string
    multiple?: boolean
    custom?: boolean
    options: { label: string; description: string }[]
  }[]
}
function profileId() {
  const key = 'thinkshaper-agent-profile'
  let value = localStorage.getItem(key)
  if (!value || !/^[a-f0-9-]{36}$/i.test(value)) {
    value = createNonSecureContextUuid()
    localStorage.setItem(key, value)
  }
  return value
}
// The OpenCode database owns the full conversation. Use a byte-bounded transcript
// only to seed new sessions and carry over legacy messages.
function recentMessages(session: BoardSession, id: string) {
  const rows = session.board.messages.filter((m) => conversationOf(m) === id)
  const history = []
  const encoder = new TextEncoder()
  let budget = 48000
  for (let index = rows.length - 1; index >= 0; index--) {
    const { role, text, engine } = rows[index]
    const message = { role, text, engine }
    const size = encoder.encode(JSON.stringify(message)).length + 1
    if (size > budget) break
    history.unshift(message)
    budget -= size
  }
  return history
}
function newChannel() {
  return {
    socket: null as WebSocket | null,
    status: '',
    answer: '',
    error: '',
    steps: [] as AgentStep[],
    requests: [] as Decision[],
    model: '',
    latest: '',
    cancelled: false,
    extraction: undefined as AbortController | undefined,
    renderTimer: undefined as number | undefined,
  }
}
type Channel = ReturnType<typeof newChannel>
function disconnect(channel: Channel) {
  window.clearTimeout(channel.renderTimer)
  channel.renderTimer = undefined
  const socket = channel.socket
  channel.socket = null
  channel.extraction?.abort()
  socket?.close()
}

export function useCanvasAgent(editor: Editor | null, session: BoardSession | null) {
  const [models, setModels] = useState<ModelOption[]>([]),
    [selected, setSelected] = useState(''),
    [catalogError, setCatalogError] = useState('')
  const channels = useMemo(() => new Map<string, Channel>(), [editor, session])
  const [, render] = useReducer((n: number) => n + 1, 0)
  const id = session?.activeConversation
  const current = id ? channels.get(id) : undefined
  useEffect(() => {
    const abort = new AbortController()
    void fetch('/api/agent/models', { signal: abort.signal })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const catalog = await r.json()
        if (!Array.isArray(catalog.models)) throw Error()
        setModels(catalog.models)
        const saved = localStorage.getItem('thinkshaper-model')
        setSelected(
          catalog.models.some((m: ModelOption) => m.id === saved) ? saved : catalog.defaultModel || '',
        )
        if (!catalog.models.length) setCatalogError('尚未配置模型，请在本机导入模型网关。')
      })
      .catch(() => {
        if (!abort.signal.aborted) setCatalogError('本机服务未连接，仍可使用画布和本地大纲。')
      })
    return () => abort.abort()
  }, [])
  useEffect(
    () => () => {
      for (const channel of channels.values()) disconnect(channel)
      channels.clear()
    },
    [channels],
  )
  useEffect(() => {
    for (const [otherId, channel] of channels) {
      if (otherId !== id && !channel.status) disconnect(channel)
    }
  }, [channels, id])

  function choose(id: string) {
    if (current?.status) return
    setSelected(id)
    localStorage.setItem('thinkshaper-model', id)
    if (current) current.error = ''
    render()
  }
  function decide(requestId: string, allow: boolean, answers?: string[][]) {
    const socket = current?.socket
    if (!current || !socket || socket.readyState !== WebSocket.OPEN) return
    socket.send(JSON.stringify({ type: 'decision', id: requestId, allow, answers }))
    current.requests = current.requests.filter((r) => r.id !== requestId)
    current.status = allow ? '正在继续' : '已拒绝，正在继续'
    render()
  }
  function cancel() {
    if (!current?.status) return
    current.extraction?.abort()
    current.cancelled = true
    current.requests = []
    current.status = '正在停止'
    render()
    const ws = current.socket
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'cancel' }))
    else ws?.close()
  }
  function send(text: string, reference?: { id: string; name: string }, skill?: string) {
    if (!editor || !session || !id || !text.trim()) return false
    const channel = channels.get(id) || newChannel()
    if (channel.status) return false
    channels.set(id, channel)
    const refresh = () => {
      if (session.activeConversation === id) render()
    }
    if (!selected || text.length > 16000) {
      channel.error = !selected ? '没有可用的模型，请检查本机网关配置。' : '单条消息最多 16000 个字符。'
      refresh()
      return false
    }
    const prompt = {
      type: 'prompt',
      profile: profileId(),
      conversationId: id,
      skill,
      boardId: session.board.id,
      modelId: selected,
      text,
      reference: reference?.id,
      history: recentMessages(session, id),
    }
    session.appendMessage(id, {
      role: 'user',
      engine: 'OpenCode',
      text:
        (skill ? '/skill:' + skill + '  ' : '') + (reference ? '@' + reference.name + '  ' : '') + text,
    })
    channel.error = ''
    channel.steps = []
    channel.requests = []
    channel.answer = channel.latest = ''
    channel.status = '正在连接模型'
    channel.cancelled = false
    refresh()
    let ws = channel.socket
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(prompt))
      return true
    }
    if (ws) disconnect(channel)
    const url = new URL('/api/agent/chat', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    ws = new WebSocket(url)
    channel.socket = ws
    const client = ws
    const tools = createWorkspaceTools(editor, session, 'OpenCode')
    const save = (text: string, model: string, stopped = false) => {
      const steps = channel.steps.map((step) =>
        step.state === 'running'
          ? { ...step, state: stopped ? ('cancelled' as const) : ('error' as const) }
          : step,
      )
      session.appendMessage(id, { role: 'assistant', text, model, steps, engine: 'OpenCode' })
    }
    const finish = (message?: string) => {
      window.clearTimeout(channel.renderTimer)
      channel.renderTimer = undefined
      if (message && (channel.steps.length || channel.latest))
        save(channel.latest || message, channel.model, channel.cancelled)
      channel.steps = []
      channel.requests = []
      channel.answer = channel.status = channel.latest = ''
      channel.error = message || ''
      if (session.activeConversation !== id) disconnect(channel)
      refresh()
    }
    client.onopen = () => {
      if (channel.socket === client) client.send(JSON.stringify(prompt))
    }
    client.onclose = () => {
      if (channel.socket === client) channel.extraction?.abort()
      if (channel.socket !== client) return
      channel.socket = null
      if (channel.status)
        finish(channel.cancelled ? '已停止。' : '连接中断，画布中已保存的操作可以从版本历史查看。')
    }
    client.onmessage = async (event) => {
      if (channel.socket !== client || !channel.status) return
      const m = JSON.parse(event.data)
      if (m.type === 'tool') {
        if (m.boardId !== session.board.id || !actions.includes(m.method) || channel.cancelled) return
        channel.status = statusText[m.method]
        refresh()
        const respond = (packet: object) => {
          if (client.readyState === WebSocket.OPEN && channel.socket === client)
            client.send(JSON.stringify({ type: 'result', id: m.id, ...packet }))
        }
        try {
          if (m.method === 'extract' || m.method === 'attachFile') {
            const controller = new AbortController()
            channel.extraction = controller
            try {
              respond({
                value: await (m.method === 'extract' ? tools.extract : tools.attachFile)(
                  m.args,
                  controller.signal,
                ),
              })
            } finally {
              if (channel.extraction === controller) channel.extraction = undefined
            }
            return
          }
          const method = tools[m.method as keyof typeof tools] as (args: never) => Promise<unknown>
          const value = await method(m.args as never)
          respond({ value })
        } catch (err) {
          respond({
            error: err instanceof Error ? err.message : '画布操作失败',
          })
        }
      } else if (m.type === 'step' && !channel.cancelled) {
        const step: AgentStep = m.step
        channel.steps = channel.steps.some((s) => s.id === step.id)
          ? channel.steps.map((s) =>
              s.id === step.id ? { ...step, target: step.target || s.target } : s,
            )
          : [...channel.steps, step]
        channel.status = step.state === 'running' ? '正在执行' : '正在处理'
        refresh()
      } else if (m.type === 'progress' && !channel.cancelled) {
        channel.status = m.text
        refresh()
      } else if ((m.type === 'approval' || m.type === 'question') && !channel.cancelled) {
        channel.requests = [...channel.requests, m]
        refresh()
      } else if (m.type === 'resolved') {
        channel.requests = channel.requests.filter((r) => r.id !== m.id)
        refresh()
      } else if (m.type === 'started') {
        channel.model = m.model
        channel.status = '正在思考'
        refresh()
      } else if (m.type === 'delta' && !channel.cancelled) {
        channel.latest += m.text
        // Parse one Markdown update per short batch, including the latest partial block.
        if (channel.renderTimer === undefined) {
          channel.renderTimer = window.setTimeout(() => {
            channel.renderTimer = undefined
            if (channel.cancelled) return
            channel.answer = channel.latest
            channel.status = '正在回复'
            refresh()
          }, 64)
        }
      } else if (m.type === 'done') {
        save(m.text, m.model || channel.model)
        finish()
      } else if (m.type === 'error') finish(m.message)
      else if (m.type === 'cancelled') {
        finish('已停止。')
      }
    }
    return true
  }
  return {
    models,
    selected,
    choose,
    send,
    cancel,
    decide,
    steps: current?.steps,
    request: current?.requests[0],
    status: current?.requests.length ? '等待你确认' : current?.status || '',
    answer: current?.answer || '',
    error: current?.error || catalogError,
  }
}
export type CanvasAgent = ReturnType<typeof useCanvasAgent>
