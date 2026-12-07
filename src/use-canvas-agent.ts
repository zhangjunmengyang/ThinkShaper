import { useEffect, useRef, useState } from 'react'
import { createWorkspaceTools } from './workspace-tools'
import type { BoardSession } from './boards'
import type { Editor } from './canvas/canvas-engine'

type ModelOption = { id: string; name: string }
const actions = [
  'list',
  'read',
  'create',
  'write',
  'edit',
  'move',
  'delete',
] as const
const statusText: Record<string, string> = {
  list: '正在查看目录',
  read: '正在读取文件',
  create: '正在创建画布对象',
  edit: '正在编辑文件',
  write: '正在保存文件',
  move: '正在移动文件',
  delete: '正在删除文件',
}
export function useCanvasAgent(
  editor: Editor | null,
  session: BoardSession | null,
) {
  const [models, setModels] = useState<ModelOption[]>([]),
    [selected, setSelected] = useState(''),
    [status, setStatus] = useState(''),
    [answer, setAnswer] = useState(''),
    [error, setError] = useState('')
  const socket = useRef<WebSocket | null>(null),
    busy = useRef(false),
    cancelled = useRef(false),
    active = useRef<string>(''),
    latest = useRef(''),
    pendingRender = useRef<number | undefined>(undefined)
  function clearPendingRender() {
    window.clearTimeout(pendingRender.current)
    pendingRender.current = undefined
  }
  useEffect(() => {
    const abort = new AbortController()
    void fetch('/api/pi/models', { signal: abort.signal })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const catalog = await r.json()
        if (!Array.isArray(catalog.models)) throw Error()
        setModels(catalog.models)
        const saved = localStorage.getItem('thinkshaper-model')
        setSelected(
          catalog.models.some((m: ModelOption) => m.id === saved)
            ? saved
            : catalog.defaultModel || '',
        )
        if (!catalog.models.length)
          setError('尚未配置模型，请在本机导入模型网关。')
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setError('Pi 后端未连接，仍可使用画布和本地大纲。')
      })
    return () => abort.abort()
  }, [])
  useEffect(() => {
    setAnswer('')
    setStatus('')
    return () => {
      clearPendingRender()
      const ws = socket.current
      socket.current = null
      busy.current = false
      ws?.close()
    }
  }, [editor, session])
  function choose(id: string) {
    if (busy.current) return
    setSelected(id)
    localStorage.setItem('thinkshaper-model', id)
    setError('')
  }
  function cancel() {
    if (!busy.current) return
    cancelled.current = true
    setStatus('正在停止')
    const ws = socket.current
    if (ws?.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify({ type: 'cancel' }))
    else ws?.close()
  }
  function send(text: string, reference?: { id: string; name: string }) {
    if (!editor || !session || busy.current || !text.trim()) return false
    if (!selected) {
      setError('没有可用的 Pi 模型，请检查本机网关配置。')
      return false
    }
    if (text.length > 16000) {
      setError('单条消息最多 16000 个字符。')
      return false
    }
    const previous = session.board.messages.slice(-8)
    const prompt = {
      type: 'prompt',
      boardId: session.board.id,
      modelId: selected,
      text,
      reference: reference?.id,
      history: previous.map((m) => ({
        role: m.role,
        text: m.text.slice(0, 800),
      })),
    }
    session.change({
      messages: [
        ...session.board.messages,
        {
          role: 'user',
          text: (reference ? '@' + reference.name + '  ' : '') + text,
        },
      ],
    })
    setError('')
    setAnswer('')
    setStatus('正在连接模型')
    busy.current = true
    cancelled.current = false
    latest.current = ''
    let ws = socket.current
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(prompt))
      return true
    }
    const url = new URL('/api/pi/chat', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    ws = new WebSocket(url)
    socket.current = ws
    const client = ws
    const tools = createWorkspaceTools(editor, session, 'Pi')
    const finish = (message?: string) => {
      clearPendingRender()
      setAnswer('')
      setStatus('')
      busy.current = false
      latest.current = ''
      if (message) setError(message)
    }
    client.onopen = () => {
      if (socket.current === client) client.send(JSON.stringify(prompt))
    }
    client.onclose = () => {
      if (socket.current !== client) return
      socket.current = null
      if (busy.current)
        finish(
          cancelled.current
            ? '已停止。'
            : 'Pi 连接中断，画布中已保存的操作可以从版本历史查看。',
        )
    }
    client.onmessage = async (event) => {
      if (socket.current !== client || !busy.current) return
      const m = JSON.parse(event.data)
      if (m.type === 'tool') {
        if (
          m.boardId !== session.board.id ||
          !actions.includes(m.method) ||
          cancelled.current
        )
          return
        setStatus(statusText[m.method])
        const respond = (packet: object) => {
          if (client.readyState === WebSocket.OPEN && socket.current === client)
            client.send(JSON.stringify({ type: 'result', id: m.id, ...packet }))
        }
        try {
          const method = tools[m.method as keyof typeof tools] as (
            args: never,
          ) => Promise<unknown>
          const value = await method(m.args as never)
          respond({ value })
        } catch (err) {
          respond({
            error: err instanceof Error ? err.message : '画布操作失败',
          })
        }
      } else if (m.type === 'started') {
        active.current = m.model
        setStatus('正在思考')
      } else if (m.type === 'delta' && !cancelled.current) {
        latest.current += m.text
        // Parse one Markdown update per short batch, including the latest partial block.
        if (pendingRender.current === undefined) {
          pendingRender.current = window.setTimeout(() => {
            pendingRender.current = undefined
            if (cancelled.current) return
            setAnswer(latest.current)
            setStatus('正在回复')
          }, 64)
        }
      } else if (m.type === 'done') {
        session.change({
          messages: [
            ...session.board.messages,
            {
              role: 'assistant',
              text: m.text,
              model: m.model || active.current,
            },
          ],
        })
        finish()
      } else if (m.type === 'error') finish(m.message)
      else if (m.type === 'cancelled') {
        if (latest.current)
          session.change({
            messages: [
              ...session.board.messages,
              {
                role: 'assistant',
                text: latest.current,
                model: active.current,
              },
            ],
          })
        finish('已停止。')
      }
    }
    return true
  }
  return { models, selected, choose, send, cancel, status, answer, error }
}
export type CanvasAgent = ReturnType<typeof useCanvasAgent>
