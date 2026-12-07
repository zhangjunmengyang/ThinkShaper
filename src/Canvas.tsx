import { useEffect, useRef, useState } from 'react'
import { Excalidraw } from '@excalidraw/excalidraw'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { CanvasMenu } from './CanvasMenu'
import { FileText } from 'lucide-react'
import { ExcalidrawEditor, type Editor } from './canvas/canvas-engine'
import { MindMapLayer } from './canvas/MindMapLayer'
import { CanvasPaperMaterial } from './canvas/CanvasPaperMaterial'
import { CanvasNoteInk } from './canvas/CanvasNoteInk'
import { attachCanvasCardGestures } from './canvas/canvas-card-gestures'
import { addNote, sampleBoard } from './canvas-commands'
import type { BoardSession } from './boards'
import '@excalidraw/excalidraw/index.css'
import './canvas/canvas-mind-map.css'

export function Canvas({
  session,
  onReady,
  onDocument,
  onError,
  example,
}: {
  session: BoardSession
  example: boolean
  onReady: (editor: Editor | null) => void
  onDocument: (id: string) => void
  onError: (message: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null),
    callbacks = useRef({ onReady, onDocument, onError })
  callbacks.current = { onReady, onDocument, onError }
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null),
    [editor, setEditor] = useState<Editor | null>(null)
  useEffect(() => {
    if (!api || !ref.current) return
    const el = ref.current,
      ed = new ExcalidrawEditor(api, el)
    let ready = false,
      failed = false,
      disposed = false
    const init = () => {
      if (ready || failed || disposed || api.getAppState().isLoading) return
      ready = true
      try {
        api.updateFrameRendering({ outline: false })
        api.updateScene({
          appState: {
            viewBackgroundColor: 'transparent',
            currentItemRoughness: 0,
            currentItemFontFamily: 2,
          },
        })
        if (session.board.snapshot) {
          ed.load(session.board.snapshot)
          if (session.board.camera) ed.setCamera(session.board.camera)
          else if (ed.getCurrentPageShapes().length) ed.zoomToFit()
        } else if (example) sampleBoard(ed)
        session.change({ snapshot: ed.snapshot(), camera: ed.getCamera() })
        setEditor(ed)
        callbacks.current.onReady(ed)
      } catch (e) {
        failed = true
        ed.updateInstanceState({ isReadonly: true })
        callbacks.current.onError('画布打开失败，已保留原始文件。')
      }
    }
    const unsubscribe = api.onChange((elements, state, files) => {
      if (!ready) init()
      else if (!failed) ed.receive(elements, state, files)
    })
    init()
    const save = ed.store.listen(
      () => {
        if (ready && !failed) session.change({ snapshot: ed.snapshot() })
      },
      { scope: 'document' },
    )
    const view = ed.store.listen(
      () => {
        if (ready && !failed) session.change({ camera: ed.getCamera() })
      },
      { scope: 'session' },
    )
    const gestures = attachCanvasCardGestures(el, api, ed)
    const dbl = (event: MouseEvent) => {
      if (
        !ready ||
        failed ||
        !(event.target instanceof Element) ||
        !event.target.matches('canvas.interactive') ||
        !['selection', 'hand'].includes(api.getAppState().activeTool.type)
      )
        return
      const pt = ed.screenToPage({ x: event.clientX, y: event.clientY }),
        hit = ed.getShapeAtPoint(pt)
      if (!hit) {
        event.stopImmediatePropagation()
        event.preventDefault()
        addNote(ed, pt)
      }
    }
    el.addEventListener('dblclick', dbl, true)
    const observer = new ResizeObserver(() => api.refresh())
    observer.observe(el)
    return () => {
      disposed = true
      unsubscribe()
      save()
      view()
      gestures()
      observer.disconnect()
      el.removeEventListener('dblclick', dbl, true)
      ed.dispose()
      callbacks.current.onReady(null)
    }
  }, [api, session, example])
  return (
    <div
      ref={ref}
      data-canvas-engine=""
      data-company-canvas=""
      className="canvas-engine"
    >
      {editor && <CanvasPaperMaterial editor={editor} dark={false} />}
      <Excalidraw
        excalidrawAPI={setApi}
        langCode="zh-CN"
        handleKeyboardGlobally={false}
        initialData={{
          appState: {
            viewBackgroundColor: 'transparent',
            currentItemFontFamily: 2,
          },
        }}
        UIOptions={{
          canvasActions: {
            loadScene: false,
            saveToActiveFile: false,
            export: false,
            toggleTheme: false,
            changeViewBackgroundColor: false,
          },
          tools: { image: true },
        }}
        validateEmbeddable={(url) => url.startsWith('rightoo:document/')}
        onLinkOpen={(element, event) => {
          if (element.link?.startsWith('rightoo:')) {
            event.preventDefault()
            if (element.customData?.rightoo?.shape?.meta?.documentCard)
              callbacks.current.onDocument(element.id)
          }
        }}
        renderEmbeddable={(element) => {
          const s = element.customData?.rightoo?.shape
          if (s?.meta?.documentCard)
            return (
              <button
                className="file-card"
                data-file-card=""
                data-shape-id={element.id}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => callbacks.current.onDocument(element.id)}
              >
                <FileText size={24} />
                <span data-document-cover-title="">
                  {s.meta.rightooSourceTitle || '文档'}
                </span>
              </button>
            )
          return <span />
        }}
      />
      {editor && (
        <CanvasMenu
          editor={editor}
          onFile={(id) => callbacks.current.onDocument(id)}
          onError={(msg) => callbacks.current.onError(msg)}
        />
      )}
      {editor && <MindMapLayer editor={editor} />}
      {editor && <CanvasNoteInk editor={editor} dark={false} />}
    </div>
  )
}
