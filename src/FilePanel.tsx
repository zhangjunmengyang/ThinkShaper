import { ProjectFinds } from './ProjectFinds'
import { CaptureDetail } from './CaptureDetail'
import type { Capture } from './collection'
import { listProjects, projectIdOf } from './boards'
import { Outline } from './Outline'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  FolderOpen,
  FileText,
  X,
  ArrowUpRight,
  Copy,
  Download,
  Check,
  FilePenLine,
  ArrowLeft,
  Plus,
  History,
  Terminal,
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
import { entries, projectEntries, type Entry } from './files'
import { focusShapes } from './canvas-commands'
const ObjectDocument = lazy(() => import('./ObjectDocument').then(m => ({default:m.ObjectDocument})))
export function FilePanel({
  editor,
  session,
  restore,
  onAdd, onFinds, onPlace,onSource,
  onClose,
  onNotice,
}: {
  editor: Editor
  session: BoardSession
  restore: (b: Board) => void
  onSource:(id:string)=>void
  onFinds: () => void
  onPlace: (item:Capture) => Promise<void>
  onAdd: () => void
  onClose: () => void
  onNotice: (m: string) => void
}) {
  const [document, setDocument] = useState<{id:string; topic?:string} | null>(null)
  const [find,setFind]=useState<string|null>(null), [findVersion,refreshFinds]=useState(0)
  const [projects,setProjects]=useState<{id:string;title:string}[]>([session.board])
  useEffect(()=>{if(find)void listProjects().then(setProjects).catch(()=>onNotice('无法读取画布列表'))},[find,session])
  const beforeLeave = useRef<(() => Promise<boolean>) | null>(null)
  async function leave(action: () => void) {
    if (beforeLeave.current && !await beforeLeave.current()) return
    action()
  }
  function read(id: string, topic?: string) {
    void leave(() => {
      setDetails(false)
      setFind(null)
      setSelected(topic ? id + '/' + topic : id)
      setDocument({id,topic})
    })
  }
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
    [selected, setSelected] = useState<string | null>(null),
    [details, setDetails] = useState(false),
    [editing, setEditing] = useState(false),
    [draft, setDraft] = useState('')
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
  function showInfo(entry: Entry) {
    setDocument(null)
    setFind(null)
    setSelected(entry.id)
    setDetails(true)
    setDescriptionEdit(null)
    setEditing(false)
    setMovePath(null)
  }
  const kind = {
    note: '便签',
    map: '思维导图',
    file: '原件',
    image: '图片',
    video: '视频',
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
    <section className={'file-panel floating' + (!history && !agent && !details ? ((document || find) ? ' tree-panel with-document' : ' tree-panel') : '')} aria-label="画布文件夹">
      <header>
        <div>
          <FolderOpen size={18} />
          <button
            className={'file-tab ' + (!history && !agent ? 'on' : '')}
            onClick={() => {
              setHistory(false)
              setAgent(false)
              setDetails(false)
            }}
          >
            画布文件夹
          </button>
          <button
            className={'file-tab ' + (history ? 'on' : '')}
            onClick={() => void leave(() => {
              setDocument(null)
              setOnly(undefined)
              setHistory(true)
              setAgent(false)
            })}
            aria-label="版本历史" title="版本历史"
          >
            <History size={16}/>
          </button>
          <button
            className={'file-tab ' + (agent ? 'on' : '')}
            onClick={() => void leave(() => {
              setDocument(null)
              setHistory(false)
              setAgent(true)
            })}
            aria-label="Agent 视图" title="Agent 视图"
          >
            <Terminal size={16}/>
          </button>
        </div>
        <button className="icon" title="关闭文件夹" onClick={() => void leave(onClose)}>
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
      ) : <>
        <div className="file-tree-page" hidden={details && !!item}>
          <Outline editor={editor} items={items} boardId={session.board.id} selected={document ? selected : null}
            sources={query=><ProjectFinds scope={projectIdOf(session.board)} query={query} version={findVersion} selected={find}
              onCollect={()=>void leave(onFinds)} onRead={id=>void leave(()=>{setDocument(null);setSelected(null);setDetails(false);setFind(id)})}/>}
            onRead={read}
            onInfo={entry => void leave(() => showInfo(entry))} onMenu={(entry,event) => {
              event.preventDefault()
              setMenu({entry,x:event.clientX,y:event.clientY})
            }} />
          <button className="outline-add" onClick={() => void leave(onAdd)}><Plus size={15}/>新建思维导图</button>
        </div>
        {find && <div className="file-document-pane docked-find"><CaptureDetail key={find} id={find} scope={projectIdOf(session.board)} projects={projects}
          back={()=>setFind(null)} moved={()=>{setFind(null);refreshFinds(n=>n+1)}} onChange={()=>refreshFinds(n=>n+1)} placed={onPlace}/></div>}
        {document && <div className="file-document-pane">
          <Suspense fallback={null}><ObjectDocument key={JSON.stringify(document)} editor={editor} session={session}
            target={document} onSource={onSource} docked beforeLeave={beforeLeave} onNavigate={next => read(next.id,next.topic)}
            onReturn={() => setDocument(null)} /></Suspense>
        </div>}
        {details && item && <div className="files-split file-inspector">
          <article>
            {item ? (
              <>
                <div className="file-path">
                  <button className="icon small" title="返回文件列表" onClick={() => setDetails(false)}><ArrowLeft /></button>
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
                      placeholder={editor.getShape(item.id)?.type === 'note' ? '写下便签摘要' : '简述用途或内容；留空时自动生成'}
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
                              item.kind !== 'note' && typeof custom === 'string' && custom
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
                    onClick={() => read(source.id)}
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
                  {!editing && <button onClick={() => read(item.id)}><FileText />文档视图</button>}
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
                            const parts = noteDocumentParts(draft, undefined, shape.meta.workspaceDescription)
                            Object.assign(shape.meta, parts.meta)
                            Object.assign(shape.props, parts.props)
                            const [note] = projectEntries([shape], {})
                            entry.text = note.text
                            entry.description = note.description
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
            ) : null}
          </article>
        </div>}
      </>}
      {menu && (
        <div
          className="file-context board-context"
          role="menu"
          style={{
            position: 'fixed',
            left: Math.min(menu.x, innerWidth - 184),
            top: Math.min(menu.y, innerHeight - 165),
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button role="menuitem" onClick={() => void leave(() => { showInfo(menu.entry); setMenu(null) })}>文件信息</button>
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
