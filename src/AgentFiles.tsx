import { useEffect, useMemo, useState } from 'react'
import {
  ChevronRight,
  ChevronLeft,
  FileText,
  Folder,
  Network,
  Search,
} from 'lucide-react'
import { createWorkspaceTools } from './workspace-tools'
import { bytes, toolReplyBytes } from './tool-budget'
import type { BoardSession } from './boards'
import type { Editor } from './canvas/canvas-engine'
type Location = {
  name: string
  path?: string
  kind?: string
  topic?: string
  cursor?: string
  offset?: number
  expect?: string
  match?: string
}
type Result = {
  items?: {
    ref: string
    path?: string
    title?: string
    kind?: string
    children?: number
  }[]
  next?: string | null
  nextOffset?: number | null
  files?: number
  total?: number
  content?: string
  etag?: string
  media?: { mime: string }
  source?: string
}
export function AgentFiles({
  editor,
  session,
}: {
  editor: Editor
  session: BoardSession
}) {
  const tools = useMemo(
    () => createWorkspaceTools(editor, session, '文件预览'),
    [editor, session],
  )
  const [stack, setStack] = useState<Location[]>([{ name: '画布地图' }]),
    [query, setQuery] = useState('')
  const [reply, setReply] = useState<Result | null>(null),
    [error, setError] = useState('')
  const here = stack[stack.length - 1]
  useEffect(() => {
    let active = true
    setError('')
    setReply(null)
    const result =
      here.kind === 'folder' || !here.path
        ? tools.list({
            ...(here.path ? { path: here.path, depth: 1 } : {}),
            ...(here.match ? { match: here.match } : {}),
            cursor: here.cursor,
          })
        : tools.read({
            path: here.path,
            scope: here.kind === 'map' ? 'outline' : undefined,
            topic: here.topic,
            cursor: here.cursor,
            offset: here.offset,
            expect: here.expect,
          })
    void result.then(
      (v) => {
        if (active) setReply(v as Result)
      },
      (e) => {
        if (active) setError(e.message)
      },
    )
    return () => {
      active = false
    }
  }, [here, tools, session.board.revision])
  const open = (location: Location) => setStack((s) => [...s, location])
  return (
    <article className="agent-files">
      <header>
        <button
          className="icon small"
          title="返回上一层"
          disabled={stack.length < 2}
          onClick={() => setStack((s) => s.slice(0, -1))}
        >
          <ChevronLeft />
        </button>
        <h2>{here.name}</h2>
        <small>
          {reply ? bytes(reply) : 0} / {toolReplyBytes} B
        </small>
      </header>
      <form
        className="file-search"
        onSubmit={(e) => {
          e.preventDefault()
          if (query.trim()) open({ name: '搜索结果', match: query.trim() })
        }}
      >
        <Search size={15} />
        <input
          aria-label="Agent 文件搜索"
          placeholder="按文件名或内容查找"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </form>
      {error && (
        <p role="alert">
          {error}{' '}
          <button onClick={() => setStack([{ name: '画布地图' }])}>
            回到画布地图
          </button>
        </p>
      )}
      {reply && (
        <>
          {reply.files !== undefined && (
            <p className="minor">共 {reply.files} 个文件和分组</p>
          )}
          <div className="agent-rows">
            {reply.items?.map((row) => {
              const Icon =
                row.kind === 'folder'
                  ? Folder
                  : row.kind === 'map'
                    ? Network
                    : FileText
              return (
                <button
                  key={row.ref}
                  disabled={row.children === 0}
                  onClick={() =>
                    open(
                      here.kind === 'map'
                        ? {
                            name: row.title!,
                            kind: 'map',
                            path: here.path,
                            topic: row.ref,
                            expect: reply.etag,
                          }
                        : { name: row.path!, path: row.ref, kind: row.kind },
                    )
                  }
                >
                  <Icon size={16} />
                  <span>{row.path || row.title}</span>
                  {row.children !== undefined && <small>{row.children}</small>}
                  {row.children !== 0 && <ChevronRight size={14} />}
                </button>
              )
            })}
          </div>
          {reply.content !== undefined && (
            <pre className="file-body">
              {reply.content || reply.media?.mime || '空文件'}
            </pre>
          )}
          {(reply.next || reply.nextOffset != null) && (
            <button
              className="compact-action"
              onClick={() =>
                open({
                  ...here,
                  cursor: reply.next || undefined,
                  offset: reply.nextOffset ?? undefined,
                  expect: reply.etag,
                })
              }
            >
              读取下一页
            </button>
          )}
          {reply.source && (
            <button
              className="compact-action"
              onClick={() =>
                open({ name: '原始资料', path: reply.source, kind: 'file' })
              }
            >
              读取原始资料
            </button>
          )}
          <details>
            <summary>查看工具返回值</summary>
            <pre>{JSON.stringify(reply, null, 2)}</pre>
          </details>
        </>
      )}
    </article>
  )
}
