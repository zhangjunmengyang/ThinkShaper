import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import {
  ArrowDownRight,
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  Layers3,
  Network,
  Plus,
} from 'lucide-react'
import type { BoardSession } from './boards'
import type { Editor } from './canvas/canvas-engine'
import {
  insertTopic,
  layoutMindMap,
  moveTopics,
  saveMindMap,
  type Topic,
} from './canvas/canvas-mind-map'
import { entries, objectMarkdown } from './files'
import { createWorkspaceTools } from './workspace-tools'
import { canvasDocumentZoom } from './canvas/canvas-document-zoom'
import { fileCoverTitle } from './canvas/canvas-document-title'
import './object-document.css'

export type DocumentTarget = { id: string; topic?: string; canvas?: boolean; nested?: boolean }
type Draft = { base: string; text: string; etag: string }

export function ObjectDocument({
  editor,
  session,
  target,
  onNavigate,
  onReturn,
}: {
  editor: Editor
  session: BoardSession
  target: DocumentTarget
  onNavigate: (target: DocumentTarget) => void
  onReturn: () => void
}) {
  const [version, refresh] = useState(0)
  useEffect(
    () =>
      editor.store.listen(() => refresh((v) => v + 1), { scope: 'document' }),
    [editor],
  )
  const item = useMemo(
    () => entries(editor).find((e) => e.id === target.id),
    [editor, target.id, version],
  )
  const shape = editor.getShape(target.id)
  const topics = shape?.props.topics as Topic[] | undefined
  const current = topics?.find((t) =>
    target.topic ? t.id === target.topic : !t.parent,
  )
  const missing = !shape || !item || (item.kind === 'map' && !current)
  const markdown =
    missing || current ? '' : objectMarkdown(shape, item, target.topic)
  const writable =
    !missing && !shape.isLocked && !editor.getInstanceState().isReadonly
  const tools = useMemo(
    () => createWorkspaceTools(editor, session, '你'),
    [editor, session],
  )
  const draftKey = JSON.stringify([
    'thinkshaper-document',
    session.board.id,
    target.id,
    target.topic,
  ])
  const [draft, setDraft] = useState<Draft | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(draftKey) || 'null')
    } catch {
      return null
    }
  })
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const zoom = useRef<ReturnType<typeof canvasDocumentZoom>>(undefined)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    if (!el.querySelector('textarea')) el.focus({ preventScroll: true })
    if (target.canvas && !target.nested) {
      zoom.current = canvasDocumentZoom(editor, el, target.id, target.topic)
      void zoom.current?.move(true)
    }
    return () => { zoom.current?.dispose(); zoom.current = undefined; el.close() }
  }, [editor, target.id, target.topic, target.canvas, target.nested])
  const updateDraft = (next: Draft | null) => {
    setDraft(next)
    try {
      if (next) sessionStorage.setItem(draftKey, JSON.stringify(next))
      else sessionStorage.removeItem(draftKey)
    } catch {
      /* The in-memory draft remains editable if session storage is full. */
    }
  }
  async function edit() {
    if (!item || !shape || !writable) return
    setBusy(true)
    setError('')
    try {
      const meta = await tools.read({ path: target.id, scope: 'metadata' })
      const live = editor.getShape(target.id)
      const entry = entries(editor).find((e) => e.id === target.id)
      if (!live || !entry || !('etag' in meta))
        throw Error('文档已变化，请重新打开')
      const base = objectMarkdown(live, entry, target.topic)
      updateDraft({ base, text: base, etag: String(meta.etag) })
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    } finally {
      setBusy(false)
    }
  }
  async function finish(leave = false) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (draft && draft.text !== draft.base)
        await tools.write({
          path: target.id,
          topic: target.topic,
          format: 'markdown',
          content: draft.text,
          expect: draft.etag,
        })
      updateDraft(null)
      if (leave) {
        if (target.canvas && dialog.current) {
          if (!zoom.current || dialog.current.dataset.spatialPhase === 'open') {
            zoom.current?.dispose()
            zoom.current = canvasDocumentZoom(editor, dialog.current, target.id, target.topic, true)
          }
          await zoom.current?.move(false)
        }
        onReturn()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const note = shape?.type === 'note'
  const noteTitle = note ? (markdown.split('\n',1)[0].replace(/^#\s+/, '') || '便签') : ''
  const title = current?.title ?? (note ? noteTitle : shape?.meta.documentCard ? fileCoverTitle(shape.meta) : item?.name) ?? '文档已移除'
  const prose = note ? markdown.slice(markdown.indexOf('\n') < 0 ? markdown.length : markdown.indexOf('\n') + 1) : markdown
  const mapRoot = topics?.find((t) => !t.parent)
  return (
    <dialog
      tabIndex={-1}
      className="object-document"
      ref={dialog}
      aria-label="文档视图"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) void finish(true)
      }}
    >
      <header className="document-bar">
        <div className="document-crumbs">
          <Layers3 size={17} />
          <span>{session.board.title}</span>
          {current && mapRoot && current !== mapRoot && (
            <>
              <ChevronRight size={14} />
              <button
                disabled={!!draft || busy}
                onClick={() => onNavigate({ id: target.id })}
              >
                {mapRoot.title}
              </button>
            </>
          )}
          <ChevronRight size={14} />
          <strong>{title}</strong>
        </div>
        <div className="document-actions">
          {writable && (
            <button
              disabled={busy}
              aria-pressed={!!draft}
              onClick={() => (draft ? void finish() : void edit())}
            >
              {draft ? <FileText /> : <Code2 />}
              {draft ? '完成编辑' : 'Markdown'}
            </button>
          )}
          <button
            className="document-return"
            disabled={busy}
            onClick={() => void finish(true)}
          >
            {topics ? <Network /> : <Layers3 />}
            {topics ? '思维导图' : '返回画布'}
          </button>
        </div>
      </header>
      <main className="document-page">
        {error && (
          <div className="document-error" role="alert">
            {error}
            {draft && (
              <button
                onClick={() => {
                  updateDraft(null)
                  setError('')
                }}
              >
                放弃草稿，查看最新内容
              </button>
            )}
          </div>
        )}
        {draft ? (
          <textarea
            aria-label="Markdown 源文"
            className="document-source"
            autoFocus
            readOnly={!writable || busy}
            value={draft.text}
            onChange={(e) => updateDraft({ ...draft, text: e.target.value })}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault()
                void finish()
              }
            }}
          />
        ) : current && topics && shape ? (
          <DocumentOutline
            topics={topics}
            current={current}
            writable={writable}
            save={(next) =>
              saveMindMap(editor, shape.id, next, layoutMindMap(topics))
            }
            open={(id) => onNavigate({ id: target.id, topic: id })}
          />
        ) : (
          <>
            {(note || !/^#\s+/.test(markdown.trimStart())) && <h1>{title}</h1>}
            {item?.kind === 'image' && item.data && (
              <img className="document-image" src={item.data} alt={title} />
            )}
            {item?.data?.startsWith('data:audio/') && <audio className="media-preview" controls src={item.data} />}
            {item?.data?.startsWith('data:video/') && <video className="media-preview" controls src={item.data} />}
            {item?.data?.startsWith('data:application/pdf') && <object className="pdf-preview" type="application/pdf" data={item.data}><a href={item.data} download={item.name}>下载 PDF</a></object>}
            {item?.kind === 'file' && item.data && !/^data:(text\/|audio\/|video\/|application\/pdf)/.test(item.data) && <a href={item.data} download={item.name}>下载原件</a>}
            {prose ? (
              <div className="document-prose">
                <Markdown>{prose}</Markdown>
              </div>
            ) : (
              !missing &&
              writable && (
                <button className="document-write" onClick={() => void edit()}>
                  <Plus size={16} />
                  写下正文
                </button>
              )
            )}
          </>
        )}
      </main>
    </dialog>
  )
}

function DocumentOutline({
  topics,
  current,
  writable,
  save,
  open,
}: {
  topics: Topic[]
  current: Topic
  writable: boolean
  save: (next: Topic[]) => void
  open: (id: string) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const children = useMemo(() => Map.groupBy(topics, (t) => t.parent), [topics])
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set(topics.filter((t) => t.folded).map((t) => t.id)),
  )
  const change = (id: string, title: string) =>
    topics.map((t) =>
      t.id === id && title.trim() ? { ...t, title: title.trim() } : t,
    )
  const title = (t: Topic) =>
    editing === t.id && writable ? (
      <input
        autoFocus
        key={t.id}
        aria-label="文档主题标题"
        defaultValue={t.title}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => {
          if (e.target.dataset.finished) return
          if (e.target.value.trim() && e.target.value.trim() !== t.title)
            save(change(t.id, e.target.value))
          setEditing(null)
        }}
        onKeyDown={(e) => {
          if (
            e.nativeEvent.isComposing ||
            !['Enter', 'Tab', 'Escape'].includes(e.key)
          )
            return
          e.preventDefault()
          e.stopPropagation()
          const field = e.currentTarget
          if (e.key === 'Escape') {
            field.dataset.finished = 'true'
            setEditing(null)
            return
          }
          const next = change(t.id, field.value)
          if (e.key === 'Enter') {
            field.dataset.finished = 'true'
            const added = insertTopic(
              next,
              t,
              t.id === current.id ? 'child' : 'sibling',
              '新主题',
            )
            save(added.topics)
            setEditing(added.id)
          } else if (t.id !== current.id && t.parent) {
            const peers = children.get(t.parent)!,
              previous = peers[peers.findIndex((n) => n.id === t.id) - 1]
            const parent = topics.find((n) => n.id === t.parent)!
            if (e.shiftKey && parent.id !== current.id) {
              field.dataset.finished = 'true'
              save(moveTopics(next, [t.id], parent, 'after'))
            } else if (!e.shiftKey && previous) {
              field.dataset.finished = 'true'
              setCollapsed((prev) => {
                const s = new Set(prev)
                s.delete(previous.id)
                return s
              })
              save(moveTopics(next, [t.id], previous, 'inside'))
            }
          }
        }}
      />
    ) : (
      <button
        className="document-topic-title"
        disabled={!writable}
        title="编辑标题"
        onClick={() => setEditing(t.id)}
      >
        <Markdown allowedElements={['strong', 'em', 'code']} unwrapDisallowed>
          {t.title}
        </Markdown>
      </button>
    )
  const rows = (id: string): React.ReactNode => (
    <ul>
      {children.get(id)?.map((t) => {
        const kids = children.has(t.id),
          folded = collapsed.has(t.id)
        return (
          <li key={t.id}>
            <div className="document-row">
              {kids ? (
                <button
                  className="document-bullet"
                  aria-expanded={!folded}
                  aria-label={(folded ? '展开' : '折叠') + t.title}
                  onClick={() =>
                    setCollapsed((prev) => {
                      const s = new Set(prev)
                      if (folded) s.delete(t.id)
                      else s.add(t.id)
                      return s
                    })
                  }
                >
                  {folded ? <ChevronRight /> : <ChevronDown />}
                </button>
              ) : (
                <span className="document-dot" />
              )}
              {title(t)}
              <button
                className="document-drill"
                aria-label={'打开节点文档 · ' + t.title}
                onClick={() => open(t.id)}
              >
                <ArrowDownRight size={15} />
              </button>
            </div>
            {t.body && (
              <div className="document-prose">
                <Markdown>{t.body}</Markdown>
              </div>
            )}
            {kids && !folded && rows(t.id)}
          </li>
        )
      })}
    </ul>
  )
  return (
    <>
      <h1>{title(current)}</h1>
      {current.body && (
        <div className="document-prose">
          <Markdown>{current.body}</Markdown>
        </div>
      )}
      <div className="document-outline">{rows(current.id)}</div>
      {writable && (
        <button
          className="document-write"
          onClick={() => {
            const next = insertTopic(topics, current, 'child', '新主题')
            save(next.topics)
            setEditing(next.id)
          }}
        >
          <Plus size={16} />
          添加子主题
        </button>
      )}
    </>
  )
}
