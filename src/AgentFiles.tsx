import { useEffect, useMemo, useState } from 'react'
import {
  ChevronRight,
  ChevronLeft,
  FileText,
  Folder,
  Network,
  Info,
  Search,
} from 'lucide-react'
import { createWorkspaceTools } from './workspace-tools'
import { bytes, toolReplyBytes } from './tool-budget'
import type { BoardSession } from './boards'
import type { Editor } from './canvas/canvas-engine'
type Location = {
  name: string
  version?: number
  path?: string
  kind?: string
  topic?: string
  cursor?: string
  offset?: number
  expect?: string
  match?: string
  metadata?: boolean
}
type Result = {
  description?: string
  path?: string
  name?: string
  by?: string
  revision?: number
  sourceRevision?: number
  sourceName?: string
  canvas?: { name: string; description: string }
  items?: {
    ref: string
    path?: string
    name?: string
    description?: string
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
    const result = here.metadata
      ? tools.read({
          path: here.path || '.',
          version: here.version,
          scope: 'metadata',
          offset: here.offset,
          expect: here.expect,
        })
      : here.kind === 'folder' || !here.path
        ? tools.list({
            ...(here.path ? { path: here.path } : {}),
            ...(here.path || !here.match ? { depth: 1 } : {}),
            ...(here.match ? { match: here.match } : {}),
            cursor: here.cursor,
          })
        : tools.read({
            path: here.path,
            version: here.version,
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
        <h2>{reply?.name || reply?.canvas?.name || here.name}</h2>
        {reply?.canvas && (
          <button
            className="icon small"
            title="画布页信息"
            onClick={() => open({ name: reply.canvas!.name, metadata: true })}
          >
            <Info />
          </button>
        )}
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
          placeholder="搜索名称、描述或正文"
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
          {here.metadata && reply.description && (
            <section className="agent-metadata">
              {reply.path && <code>{reply.path}</code>}
              <p>{reply.description}</p>
              <small>
                {[
                  reply.by,
                  reply.revision !== undefined ? '版本 ' + reply.revision : '',
                  reply.sourceName,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              {here.path && (
                <button
                  className="compact-action"
                  onClick={() =>
                    open({
                      name: reply.name || here.name,
                      path: here.path,
                      version: here.version,
                      kind: here.kind,
                    })
                  }
                >
                  {here.kind === 'folder'
                    ? '展开目录'
                    : here.kind === 'map'
                      ? '查看分支'
                      : '打开文件'}
                </button>
              )}
            </section>
          )}
          {reply.canvas && (
            <p className="agent-purpose">{reply.canvas.description}</p>
          )}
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
                <div className="agent-row" key={row.ref}>
                  <button
                    disabled={row.children === 0}
                    onClick={() =>
                      open(
                        here.kind === 'map'
                          ? {
                              name: row.title!,
                              kind: 'map',
                              path: here.path,
                              topic: row.ref,
                              version: here.version,
                              expect: reply.etag,
                            }
                          : {
                              name: row.name || row.path!,
                              path: row.ref,
                              kind: row.kind,
                            },
                      )
                    }
                  >
                    <Icon size={16} />
                    <span title={row.path}>
                      {row.name || row.path || row.title}
                      {row.description && (
                        <small className="agent-description">
                          {row.description}
                        </small>
                      )}
                    </span>
                    {row.children !== undefined && (
                      <small>{row.children}</small>
                    )}
                    {row.children !== 0 && <ChevronRight size={14} />}
                  </button>
                  {row.kind && (
                    <button
                      className="icon small row-info"
                      title="查看文件信息"
                      onClick={() =>
                        open({
                          name: row.name || row.path!,
                          path: row.ref,
                          kind: row.kind,
                          metadata: true,
                        })
                      }
                    >
                      <Info size={14} />
                    </button>
                  )}
                </div>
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
                open({
                  name: '原始资料',
                  path: reply.source,
                  kind: 'file',
                  version: reply.sourceRevision,
                })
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
