import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { NoteDocumentSurface } from './NoteDocumentSurface'
import { MarkdownSurface } from './MarkdownSurface'
import { useMarkdownDraft } from './use-markdown-draft'
import { ChevronRight, Layers3, Shrink, PanelRightClose } from 'lucide-react'
import type { BoardSession } from './boards'
import type { Editor } from './canvas/canvas-engine'
import type { Topic } from './canvas/canvas-mind-map'
import { outlineText } from './topic-document'
import { entries, objectMarkdown } from './files'
import { createWorkspaceTools } from './workspace-tools'
import { canvasDocumentZoom } from './canvas/canvas-document-zoom'
import { fileCoverTitle } from './canvas/canvas-document-title'
import './object-document.css'

export type DocumentTarget = { id: string; topic?: string; canvas?: boolean; nested?: boolean }

export function ObjectDocument({
  editor,
  session,
  target,
  onNavigate,
  onReturn,
  docked,
  beforeLeave,onSource,
}: {
  editor: Editor
  session: BoardSession
  target: DocumentTarget
  onNavigate: (target: DocumentTarget) => void
  onReturn: () => void
  onSource?: (id:string)=>void
  docked?: boolean
  beforeLeave?: RefObject<(() => Promise<boolean>) | null>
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
  const originId=shape?.meta.collectionId || shape?.meta.originCaptureId
  const topics = shape?.props.topics as Topic[] | undefined
  const current = topics?.find((t) =>
    target.topic ? t.id === target.topic : !t.parent,
  )
  const missing = !shape || !item || (item.kind === 'map' && !current)
  const markdown =
    missing ? '' : topics ? outlineText(topics, target.topic, true) : objectMarkdown(shape, item, target.topic)
  const writable =
    !missing && !shape.isLocked && !editor.getInstanceState().isReadonly
  const tools = useMemo(
    () => createWorkspaceTools(editor, session, '你'),
    [editor, session],
  )
  const draftKey = JSON.stringify([
    topics ? 'thinkshaper-topic-list' : 'thinkshaper-document',
    session.board.id,
    target.id,
    target.topic,
  ])
  const editing = useMarkdownDraft(draftKey, markdown, async () => {
    const head = await tools.read({ path: target.id, scope: 'metadata' })
    const live = editor.getShape(target.id)
    const entry = entries(editor).find(e => e.id === target.id)
    if (!live || !entry || !('etag' in head)) throw Error('文档已变化，请重新打开')
    const text = entry.kind === 'map' ? outlineText(live.props.topics as Topic[], target.topic, true) : objectMarkdown(live, entry)
    return { text, etag: String(head.etag) }
  }, async (text, etag) => {
    await tools.write({ path: target.id, topic: target.topic, format: topics ? 'bullets' : 'markdown', content: text, expect: etag })
  }, !!topics)
  const flush = useRef(editing.flush)
  flush.current = editing.flush
  useLayoutEffect(() => {
    if (!beforeLeave) return
    beforeLeave.current = () => flush.current()
    return () => { beforeLeave.current = null; void flush.current() }
  }, [beforeLeave])
  const { draft, error } = editing
  const [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const zoom = useRef<ReturnType<typeof canvasDocumentZoom>>(undefined)
  useLayoutEffect(() => {
    const el = dialog.current!
    editor.getContainer().querySelectorAll<HTMLVideoElement>('video').forEach(player => player.pause())
    if (docked) el.show()
    else el.showModal()
    if (!el.querySelector('textarea') && !el.querySelector('.cm-focused')) el.focus({ preventScroll: true })
    if (target.canvas && !target.nested) {
      zoom.current = canvasDocumentZoom(editor, el, target.id, target.topic)
      void zoom.current?.move(true)
    }
    return () => { zoom.current?.dispose(); zoom.current = undefined; el.close() }
  }, [editor, target.id, target.topic, target.canvas, target.nested, docked])
  async function closeDocument() {
    if (busy) return
    setBusy(true)
    try {
      if (!await editing.flush()) return
      if (target.canvas && dialog.current) {
        if (!zoom.current || dialog.current.dataset.spatialPhase === 'open') {
          zoom.current?.dispose()
          zoom.current = canvasDocumentZoom(editor, dialog.current, target.id, target.topic, true)
        }
        await zoom.current?.move(false)
      }
      onReturn()
    } finally {
      setBusy(false)
    }
  }
  const note = shape?.type === 'note'
  const noteTitle = note ? (markdown.split('\n',1)[0].replace(/^#\s+/, '') || '便签') : ''
  const title = current?.title ?? (note ? noteTitle : shape?.meta.documentCard ? fileCoverTitle(shape.meta) : item?.name) ?? '文档已移除'
  const mapRoot = topics?.find((t) => !t.parent)
  return (
    <dialog
      tabIndex={-1}
      className={docked ? "object-document docked-document" : "object-document"}
      ref={dialog}
      aria-label="文档视图"
      onCompositionStart={() => { editing.composing.current = true }}
      onCompositionEnd={() => { editing.composing.current = false }}
      onKeyDownCapture={(event) => {
        if (event.defaultPrevented || (event.target as Element).closest('dialog') !== event.currentTarget) return
        if (event.key !== 'Escape' || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
        if (event.currentTarget.querySelector('.milkdown-slash-menu[data-show="true"]')) return
        event.preventDefault()
        event.stopPropagation()
        void closeDocument()
      }}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) void closeDocument()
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
                disabled={busy}
                onClick={async () => { if (await editing.flush()) onNavigate({ id: target.id }) }}
              >
                {mapRoot.title}
              </button>
            </>
          )}
          <ChevronRight size={14} />
          <strong>{title}</strong>
        </div>
        <div className="document-actions">
          <button
            className="document-return"
            aria-label={docked ? '收起文档' : topics ? '思维导图' : '返回画布'}
            title="收起文档（Esc）"
            disabled={busy}
            onClick={() => void closeDocument()}
          >
            {docked ? <PanelRightClose size={18}/> : <Shrink size={18} strokeWidth={1.7} aria-hidden="true" />}
          </button>
        </div>
      </header>
      <main className="document-page">
        {error && (
          <div className="document-error" role="alert">
            {error}
            {draft && (
              <button
                onClick={editing.discard}
              >
                放弃草稿，查看最新内容
              </button>
            )}
          </div>
        )}
        {(!topics && !note && !/^#\s+/.test(markdown.trimStart()) || missing) && <h1>{title}</h1>}
        {item?.kind === 'image' && item.data && (
          <img className="document-image" src={item.data} alt={title} />
        )}
        {item?.data?.startsWith('data:audio/') && <audio className="media-preview" controls src={item.data} />}
        {item?.kind === 'video' && <video playsInline className="media-preview" controls src={item.data} />}
        {typeof shape?.meta.knowledgeBundle === 'string' && <a href={'/api/knowledge/bundles/'+shape.meta.knowledgeBundle+'.zip'} download>下载知识包</a>}
        {item?.data?.startsWith('data:application/pdf') && <object className="pdf-preview" type="application/pdf" data={item.data}><a href={item.data} download={item.name}>下载 PDF</a></object>}
        {item?.kind === 'file' && item.data && !/^data:(text\/|audio\/|video\/|application\/pdf)/.test(item.data) && <a href={item.data} download={item.name}>下载原件</a>}
        {!missing && (note
          ? <NoteDocumentSurface value={draft?.text ?? markdown} onChange={editing.change}
              writable={writable && !busy} legacyDescription={shape.meta.workspaceDescription} />
          : <MarkdownSurface value={draft?.text ?? markdown} onChange={editing.change}
              writable={writable && !busy} bullets={!!topics} />)}
        {onSource && typeof originId==='string' && <button className="document-origin-link" onClick={async()=>{
          if(await editing.flush())onSource(originId)
        }}>{shape?.meta.collectionKind==='thought'?'查看原始闪念':'查看原始见闻'}</button>}
      </main>
    </dialog>
  )
}
