import { useEffect, useRef, useState } from 'react'
import { createWorkspaceTools } from './workspace-tools'
import type { BoardSession } from './boards'
import type { Editor } from './canvas/canvas-engine'

declare global {
  interface Window {
    thinkshaperDesktopKey?: string
  }
}
type Client = {
  id: 'codex' | 'claude'
  name: string
  status: 'missing' | 'login' | 'subscribed'
}
type Link = { client: Client; command?: string; desktop?: boolean }
const methods = [
  'list',
  'read',
  'create',
  'write',
  'edit',
  'move',
  'delete',
] as const

export function useLocalAgent(
  editor: Editor | null,
  session: BoardSession | null,
) {
  const socket = useRef<WebSocket | null>(null)
  const [link, setLink] = useState<Link | null>(null),
    [notice, setNotice] = useState('')
  const [clients, setClients] = useState<Client[]>([])
  async function refresh() {
    try {
      const response = await fetch('/api/agent/local-agents', {
        headers: {
          'X-ThinkShaper-Desktop': window.thinkshaperDesktopKey || '',
        },
      })
      if (!response.ok) throw Error()
      const result = await response.json()
      if (!Array.isArray(result)) throw Error()
      setClients(result)
      setNotice('')
    } catch {
      setNotice('请启动 ThinkShaper 本机服务后重试。')
    }
  }
  function disconnect() {
    const ws = socket.current
    socket.current = null
    ws?.close()
    setLink(null)
    setNotice('')
  }
  useEffect(() => {
    setLink(null)
    setNotice('')
    return () => {
      const ws = socket.current
      socket.current = null
      ws?.close()
    }
  }, [editor, session])
  function connect(client: Client) {
    if (!editor || !session || !window.thinkshaperDesktopKey) return
    disconnect()
    const url = new URL('/api/agent/chat', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(url)
    socket.current = ws
    const workspace = createWorkspaceTools(editor, session, client.name)
    setLink({ client })
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          type: 'attach',
          boardId: session.board.id,
          agent: client.id,
          desktopKey: window.thinkshaperDesktopKey,
        }),
      )
    ws.onclose = () => {
      if (socket.current === ws) {
        socket.current = null
        setLink(null)
        setNotice('连接已关闭，可重新连接。')
      }
    }
    ws.onmessage = async (event) => {
      if (socket.current !== ws) return
      const m = JSON.parse(event.data)
      if (m.type === 'attached') {
        setLink({ client, command: m.command, desktop: m.desktop })
        return
      }
      if (m.type === 'launched') {
        setNotice('已打开终端')
        return
      }
      if (m.type === 'launch-error') {
        setNotice('未能打开终端，可以复制命令手动运行。')
        return
      }
      if (
        m.type !== 'tool' ||
        m.boardId !== session.board.id ||
        !methods.includes(m.method)
      )
        return
      const reply = (fields: object) => {
        if (socket.current === ws && ws.readyState === WebSocket.OPEN)
          ws.send(JSON.stringify({ type: 'result', id: m.id, ...fields }))
      }
      try {
        const fn = workspace[m.method as (typeof methods)[number]] as (
          args: never,
        ) => Promise<unknown>
        reply({ value: await fn(m.args as never) })
      } catch (e) {
        reply({ error: e instanceof Error ? e.message : '画布操作失败' })
      }
    }
  }
  async function copy() {
    if (!link?.command) return
    try {
      await navigator.clipboard.writeText(link.command)
      setNotice('已复制，在本机终端粘贴运行。')
    } catch {
      setNotice('请选择并复制下面的启动命令。')
    }
  }
  function launch() {
    if (link?.desktop) socket.current?.send(JSON.stringify({ type: 'launch' }))
  }
  return { link, clients, notice, refresh, connect, disconnect, copy, launch }
}
export type LocalAgent = ReturnType<typeof useLocalAgent>
