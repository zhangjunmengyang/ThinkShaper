import { useEffect, useMemo, useState } from 'react'
import {
  Folder,
  FolderOpen,
  FileText,
  Network,
  Image,
  Square,
  Search,
  X,
  ArrowUpRight,
  Copy,
  Download,
  Check,
  FilePenLine,
  ChevronRight,
  List,
  LayoutGrid,
} from 'lucide-react'
import { download, type BoardSession, type Board } from './boards'
import { AgentFiles } from './AgentFiles'
import { FileTimeline } from './FileTimeline'
import { createWorkspaceTools } from './workspace-tools'
import { toRichText } from './canvas/canvas-engine'
import { descriptionLimit, usesTextContent, noteDocumentParts } from './files'
import { replaceBranchMarkdown } from './topic-document'
import {
  layoutMindMap,
  mindMapUpdate,
  type Topic,
} from './canvas/canvas-mind-map'
import type { StoredFile } from './file-history'
import { Versions } from './Versions'
import type { Editor } from './canvas/canvas-engine'
import { entries, type Entry } from './files'
import { focusShapes } from './canvas-commands'
export function FilePanel({
  editor,
  session,
  restore,
  initialId,
  onRead,
  onClose,
  onNotice,
}: {
  editor: Editor
  session: BoardSession
  restore: (b: Board) => void
  initialId: string | null
  onRead: (id: string) => void
  onClose: () => void
  onNotice: (m: string) => void
}) {
  const [history, setHistory] = useState(
    Boolean(session.board.conflicts?.length),
  )
  const [agent, setAgent] = useState(false),
    [only, setOnly] = useState<string>(),
    [movePath, setMovePath] = useState<string | null>(null)
  const [menu, setMenu] = useState<{
    entry: Entry
    x: number
    y: number
  } | null>(null)
  const [descriptionEdit, setDescriptionEdit] = useState<{
    value: string
    initial: string
    etag: string
  } | null>(null)
  const [savingDescription, setSavingDescription] = useState(false)
  const [base, setBase] = useState<(StoredFile & { etag: string }) | null>(null)
  const tools = useMemo(
    () => createWorkspaceTools(editor, session, '你'),
    [editor, session],
  )
  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [menu])
  const [version, setVersion] = useState(0),
    [selected, setSelected] = useState(initialId),
    [query, setQuery] = useState(''),
    [grid, setGrid] = useState(false),
    [editing, setEditing] = useState(false),
    [draft, setDraft] = useState(''),
    [folder, setFolder] = useState('')
  useEffect(
    () =>
      editor.store.listen(() => setVersion((v) => v + 1), {
        scope: 'document',
      }),
    [editor],
  )
  const items = useMemo(() => entries(editor), [editor, version])
  const item =
    items.find((i) => i.id === selected) ?? (editing ? base?.entry : undefined)
  const source =
    item && items.find((i) => i.id === editor.getShape(item.id)?.meta.sourceId)
  const list = items.filter((i) =>
    query
      ? (i.path + ' ' + i.description)
          .toLowerCase()
          .includes(query.toLowerCase())
      : i.path.slice(0, Math.max(0, i.path.lastIndexOf('/') + 1)) === folder,
  )
  function choose(e: Entry) {
    setSelected(e.id)
    setDescriptionEdit(null)
    setEditing(false)
    setMovePath(null)
    if (e.kind === 'folder') {
      setFolder(e.path + '/')
      setQuery('')
    }
  }
  const icon = {
    note: FileText,
    map: Network,
    file: FileText,
    image: Image,
    shape: Square,
    folder: Folder,
  }
  const kind = {
    note: '便签',
    map: '思维导图',
    file: '原件',
    image: '图片',
    shape: '画布对象',
    folder: '文件夹',
  }
  async function getOriginal() {
    if (!item) return
    try {
      if (item.data) {
        const res = await fetch(item.data)
        download(await res.blob(), item.name)
      } else
        download(
          new Blob([item.text], { type: 'text/plain;charset=utf-8' }),
          item.name,
        )
    } catch {
      onNotice('无法读取原件')
    }
  }
  return (
    <section className="file-panel floating" aria-label="画布文件夹">
      <header>
        <div>
          <FolderOpen size={18} />
          <button
            className={'file-tab ' + (!history && !agent ? 'on' : '')}
            onClick={() => {
              setHistory(false)
              setAgent(false)
            }}
          >
            画布文件夹
          </button>
          <button
            className={'file-tab ' + (history ? 'on' : '')}
            onClick={() => {
              setOnly(undefined)
              setHistory(true)
              setAgent(false)
            }}
          >
            版本历史
          </button>
          <button
            className={'file-tab ' + (agent ? 'on' : '')}
            onClick={() => {
              setHistory(false)
              setAgent(true)
            }}
          >
            Agent 视图
          </button>
        </div>
        <button className="icon" title="关闭文件夹" onClick={onClose}>
          <X />
        </button>
      </header>
      {agent ? (
        <AgentFiles editor={editor} session={session} />
      ) : history ? (
        <div className="history-scroll">
          <FileTimeline
            editor={editor}
            session={session}
            only={only}
            onNotice={onNotice}
          />
          {!only && (
            <Versions
              session={session}
              onRestore={restore}
              onNotice={onNotice}
            />
          )}
        </div>
      ) : (
        <div className="files-split">
          <aside>
            <div className="file-search">
              <Search size={15} />
              <input
                placeholder="搜索文件"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button
                className="icon small"
                title="切换列表视图"
                onClick={() => setGrid(!grid)}
              >
                {grid ? <List /> : <LayoutGrid />}
              </button>
            </div>
            <div className="crumb">
              <button
                onClick={() => {
                  setFolder('')
                  setSelected(null)
                }}
              >
                画布
              </button>
              {folder && (
                <>
                  <ChevronRight size={12} />
                  {folder.replace(/\/$/, '')}
                </>
              )}
            </div>
            <div className={grid ? 'file-list grid' : 'file-list'}>
              {list.map((e) => {
                const Icon = icon[e.kind]
                return (
                  <button
                    key={e.id}
                    className={selected === e.id ? 'current' : ''}
                    onClick={() => choose(e)}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      setMenu({ entry: e, x: event.clientX, y: event.clientY })
                    }}
                  >
                    <Icon size={16} />
                    <span>{e.name}</span>
                  </button>
                )
              })}
              {!list.length && <p className="minor">这里还没有文件</p>}
            </div>
          </aside>
          <article>
            {item ? (
              <>
                <div className="file-path">
                  <code title={item.path}>{item.path}</code>
                  <button
                    className="icon small"
                    title="复制路径"
                    onClick={() =>
                      void navigator.clipboard.writeText(item.path).then(
                        () => onNotice('路径已复制'),
                        () => onNotice('无法访问剪贴板'),
                      )
                    }
                  >
                    <Copy />
                  </button>
                </div>
                <h2>{item.name}</h2>
                {movePath !== null && (
                  <form
                    className="path-editor"
                    onSubmit={async (e) => {
                      e.preventDefault()
                      try {
                        await tools.move({ from: item.id, to: movePath })
                        setMovePath(null)
                        onNotice('路径已更新')
                      } catch (e) {
                        onNotice((e as Error).message)
                      }
                    }}
                  >
                    <input
                      autoFocus
                      aria-label="新文件路径"
                      value={movePath}
                      onChange={(e) => setMovePath(e.target.value)}
                    />
                    <button>移动</button>
                    <button type="button" onClick={() => setMovePath(null)}>
                      取消
                    </button>
                  </form>
                )}
                <span className="minor">{kind[item.kind]}</span>
                {descriptionEdit ? (
                  <form
                    className="description-editor"
                    onSubmit={async (event) => {
                      event.preventDefault()
                      if (savingDescription) return
                      setSavingDescription(true)
                      try {
                        if (descriptionEdit.value !== descriptionEdit.initial) {
                          await tools.write({
                            path: item.id,
                            description: descriptionEdit.value,
                            expect: descriptionEdit.etag,
                          })
                        }
                        setDescriptionEdit(null)
                      } catch (err) {
                        onNotice((err as Error).message)
                      } finally {
                        setSavingDescription(false)
                      }
                    }}
                  >
                    <textarea
                      disabled={savingDescription}
                      autoFocus
                      aria-label="文件描述"
                      rows={2}
                      maxLength={descriptionLimit}
                      value={descriptionEdit.value}
                      placeholder="简述用途或内容；留空时自动生成"
                      onChange={(e) =>
                        setDescriptionEdit({
                          ...descriptionEdit,
                          value: e.target.value,
                        })
                      }
                    />
                    <div>
                      <button
                        type="button"
                        onClick={() => setDescriptionEdit(null)}
                      >
                        取消
                      </button>
                      <button
                        className="compact-action"
                        disabled={savingDescription}
                      >
                        {savingDescription ? '正在保存…' : '保存描述'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="file-description">
                    <p>{item.description}</p>
                    <button
                      className="icon small"
                      title="编辑描述"
                      onClick={async () => {
                        try {
                          const metadata = await tools.read({
                            path: item.id,
                            scope: 'metadata',
                          })
                          if (
                            'etag' in metadata &&
                            typeof metadata.etag === 'string'
                          ) {
                            const custom = editor.getShape(item.id)?.meta
                              .workspaceDescription
                            const initial =
                              typeof custom === 'string' && custom
                                ? custom
                                : item.description
                            setDescriptionEdit({
                              value: initial,
                              initial,
                              etag: metadata.etag,
                            })
                          }
                        } catch (err) {
                          onNotice((err as Error).message)
                        }
                      }}
                    >
                      <FilePenLine />
                    </button>
                  </div>
                )}
                {source && (
                  <button
                    className="source-link"
                    onClick={() => choose(source)}
                  >
                    查看原始资料 · {source.name} <ArrowUpRight size={12} />
                  </button>
                )}
                {editing ? (
                  <textarea
                    className="file-body edit"
                    aria-label="文件内容"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                ) : item.kind === 'folder' ? null : item.kind === 'image' &&
                  item.data ? (
                  <img className="file-image" src={item.data} alt={item.name} />
                ) : item.data?.startsWith('data:audio/') ? (
                  <audio className="media-preview" controls src={item.data} />
                ) : item.data?.startsWith('data:video/') ? (
                  <video className="media-preview" controls src={item.data} />
                ) : item.data?.startsWith('data:application/pdf') ? (
                  <object
                    className="pdf-preview"
                    type="application/pdf"
                    data={item.data}
                  >
                    <p>可下载原件查看 PDF。</p>
                  </object>
                ) : (
                  <pre className="file-body">
                    {item.text || '原件已保存在画布中。'}
                  </pre>
                )}
                <div className="file-actions">
                  {!editing && <button onClick={() => onRead(item.id)}><FileText />文档视图</button>}
                  {(item.kind === 'map' ||
                    usesTextContent(item, editor.getShape(item.id)!)) && (
                    <button
                      onClick={async () => {
                        try {
                          if (!editing) {
                            const metadata = await tools.read({
                              path: item.id,
                              scope: 'metadata',
                            })
                            if (
                              !('etag' in metadata) ||
                              typeof metadata.etag !== 'string'
                            )
                              return
                            setBase({
                              etag: metadata.etag,
                              entry: item,
                              shape: editor.getShape(item.id)!,
                            })
                            setDraft(item.text)
                            setEditing(true)
                            return
                          }
                          if (!base || draft === base.entry.text) {
                            setEditing(false)
                            return
                          }
                          await tools.write({
                            path: base.entry.path,
                            content: draft,
                            expect: base.etag,
                          })
                          setEditing(false)
                        } catch (e) {
                          if (
                            !editing ||
                            !base ||
                            !/重新读取|不存在|已移动/.test(String(e))
                          ) {
                            onNotice((e as Error).message)
                            return
                          }
                          const shape = {
                            ...base.shape,
                            props: { ...base.shape.props },
                            meta: { ...base.shape.meta },
                          }
                          const entry = { ...base.entry, text: draft }
                          if (entry.kind === 'map') {
                            const update = mindMapUpdate(
                              shape,
                              replaceBranchMarkdown(shape.props.topics as Topic[], (shape.props.topics as Topic[]).find(t => !t.parent)!.id, draft),
                              layoutMindMap(shape.props.topics as Topic[]),
                            )
                            Object.assign(shape, {
                              ...update,
                              props: { ...shape.props, ...update.props },
                            })
                          } else if (shape.type === 'note') {
                            const parts = noteDocumentParts(draft)
                            Object.assign(shape.meta, parts.meta)
                            Object.assign(shape.props, parts.props)
                          } else if (entry.kind === 'note') shape.props.richText = toRichText(draft)
                          else {
                            entry.data =
                              'data:text/plain;charset=utf-8,' +
                              encodeURIComponent(draft)
                            shape.meta.attachment = {
                              ...(shape.meta.attachment as object),
                              text: draft,
                              data: entry.data,
                            }
                          }
                          session.change({
                            conflicts: [
                              ...(session.board.conflicts || []),
                              {
                                key: crypto.randomUUID(),
                                fileId: base.entry.id,
                                path: entry.path,
                                actor: '此窗口',
                                draft: { shape, entry },
                              },
                            ],
                          })
                          await session.flush()
                          setEditing(false)
                          setOnly(undefined)
                          setHistory(true)
                        }
                      }}
                    >
                      {editing ? <Check /> : <FilePenLine />}
                      {editing ? '保存' : '编辑'}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      editor.select(item.id)
                      onClose()
                      focusShapes(editor, [item.id])
                    }}
                  >
                    <ArrowUpRight />
                    定位
                  </button>
                  <button
                    onClick={() => {
                      setOnly(item.id)
                      setHistory(true)
                    }}
                  >
                    <FileText />
                    历史
                  </button>
                  <button
                    onClick={async () => {
                      await tools.read({ path: item.id })
                      setMovePath(item.path)
                    }}
                  >
                    <FilePenLine />
                    改名或移动
                  </button>
                  {item.kind !== 'folder' && (
                    <button onClick={() => void getOriginal()}>
                      <Download />
                      下载
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="file-empty">
                <FolderOpen />
                <span>选择文件查看内容</span>
              </div>
            )}
          </article>
        </div>
      )}
      {menu && (
        <div
          className="file-context board-context"
          role="menu"
          style={{
            position: 'fixed',
            left: Math.min(menu.x, innerWidth - 184),
            top: Math.min(menu.y, innerHeight - 126),
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            role="menuitem"
            onClick={() => {
              setOnly(menu.entry.id)
              setHistory(true)
              setMenu(null)
            }}
          >
            <FileText />
            文件历史
          </button>
          <button
            role="menuitem"
            onClick={() => {
              void navigator.clipboard
                .writeText(menu.entry.path)
                .catch(() => onNotice('无法复制路径'))
              setMenu(null)
            }}
          >
            <Copy />
            复制路径
          </button>
          <button
            role="menuitem"
            onClick={async () => {
              const item = menu.entry
              setMenu(null)
              try {
                await tools.read({ path: item.id })
                await tools.delete({ path: item.id })
                onNotice('已删除，可从版本历史恢复')
              } catch (e) {
                onNotice(String(e))
              }
            }}
          >
            <X />
            删除
          </button>
        </div>
      )}
    </section>
  )
}
