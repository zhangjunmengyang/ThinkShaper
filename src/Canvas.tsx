import { memo, useEffect, useRef, useState } from 'react'
import { Excalidraw, hashElementsVersion } from '@excalidraw/excalidraw'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { createWorkspaceTools } from './workspace-tools'
import { CanvasMenu } from './CanvasMenu'
import { CanvasBackground, defaultBackground, isDarkBackground } from './CanvasBackground'
import { routeOccludedPointer } from './canvas/scene-planes.mjs'
import { ExcalidrawEditor, type Editor } from './canvas/canvas-engine'
import { MindMapLayer } from './canvas/MindMapLayer'
import { CanvasPaperMaterial } from './canvas/CanvasPaperMaterial'
import { CanvasNoteInk } from './canvas/CanvasNoteInk'
import { attachCanvasCardGestures } from './canvas/canvas-card-gestures'
import { addNote, sampleBoard } from './canvas-commands'
import type { BoardSession } from './boards'
import '@excalidraw/excalidraw/index.css'
import './canvas/canvas-mind-map.css'

export const Canvas = memo(function Canvas({
  session,
  backgroundColor,
  onReady,
  onDocument,
  onRead,
  onError,
  example,inactive,
}: {
  session: BoardSession
  backgroundColor: string
  inactive: boolean
  example: boolean
  onReady: (editor: Editor | null) => void
  onDocument: (id: string) => void
  onRead: (id: string, topic?: string) => void
  onError: (message: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null),
    callbacks = useRef({ onReady, onDocument, onRead, onError })
  callbacks.current = { onReady, onDocument, onRead, onError }
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null),
    [editor, setEditor] = useState<Editor | null>(null)
  useEffect(() => {
    if (!api || !ref.current) return
    const el = ref.current,
      ed = new ExcalidrawEditor(api, el)
    let hydrating = false,
      ready = false,
      failed = false,
      disposed = false
    const init = () => {
      if (
        ready ||
        hydrating ||
        failed ||
        disposed ||
        api.getAppState().isLoading
      )
        return
      hydrating = true
      try {
        // A region groups objects spatially. Keep their exposed edges visible and
        // hittable even when Excalidraw assigns frameId during a drag.
        api.updateFrameRendering({ outline: false, clip: false })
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
        ready = true
        hydrating = false
        ed.documentStamp = hashElementsVersion(ed.elements)
        if (!session.board.revision) {
          session.change({ snapshot: ed.snapshot(), camera: ed.getCamera() })
          // A second window needs the same starter IDs before it can merge edits.
          if (example) void session.flush().catch(() => {})
        }
        Object.assign(window, {
          thinkshaper: {
            workspace: (actor = 'Agent') =>
              createWorkspaceTools(ed, session, actor),
          },
        })
        setEditor(ed)
        callbacks.current.onReady(ed)
      } catch (e) {
        failed = true
        ed.updateInstanceState({ isReadonly: true })
        callbacks.current.onError('画布打开失败，已保留原始文件。')
      }
    }
    session.replace = (board) => {
      if (!board.snapshot || disposed || !ready) return
      hydrating = true
      try {
        const camera = ed.getCamera()
        ed.load(board.snapshot)
        ed.setCamera(camera)
        ed.documentStamp = hashElementsVersion(ed.elements)
      } finally {
        hydrating = false
      }
    }
    const unsubscribe = api.onChange((elements, state, files) => {
      if (!ready) init()
      else if (!failed) ed.receive(elements, state, files)
    })
    init()
    const save = ed.store.listen(
      () => {
        if (ready && !hydrating && !failed)
          session.change({ snapshot: ed.snapshot() })
      },
      { scope: 'document' },
    )
    const view = ed.store.listen(
      () => {
        if (ready && !failed) session.rememberCamera(ed.getCamera())
      },
      { scope: 'session' },
    )
    const occlusion = (event: Event) => routeOccludedPointer(el, event)
    const hitEvents = ['pointerdown', 'contextmenu', 'dblclick', 'click']
    for (const type of hitEvents) el.addEventListener(type, occlusion, true)
    const gestures = attachCanvasCardGestures(el, ed)
    let directHit: string | undefined
    const stopHit = api.onPointerDown((_tool, pointer) => {
      const hit = pointer.hit.element
      directHit = hit && !pointer.resize.isResizing ? ((hit.type === 'text' && hit.containerId) || hit.id) : undefined
    })
    const dbl = (event: MouseEvent) => {
      if (
        event.detail < 2 ||
        !ready ||
        failed ||
        !(event.target instanceof Element) ||
        !event.target.matches('canvas.interactive') ||
        !['selection', 'hand'].includes(api.getAppState().activeTool.type)
      )
        return
      const pt = ed.screenToPage({ x: event.clientX, y: event.clientY }),
        hit = ed.getShapeAtPoint(pt)
      const selected = directHit && ed.getShape(directHit.startsWith('shape:') ? directHit : 'shape:' + directHit)
      if (selected && ['note','image'].includes(selected.type)) {
        event.preventDefault()
        event.stopImmediatePropagation()
        callbacks.current.onRead(selected.id)
      } else if (!hit) {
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
      Reflect.deleteProperty(window, 'thinkshaper')
      session.replace = () => {}
      stopHit()
      unsubscribe()
      save()
      view()
      gestures()
      for (const type of hitEvents)
        el.removeEventListener(type, occlusion, true)
      observer.disconnect()
      el.removeEventListener('dblclick', dbl, true)
      ed.dispose()
      callbacks.current.onReady(null)
    }
  }, [api, session, example])
  return (
    <div
      ref={ref}
      inert={inactive}
      aria-hidden={inactive || undefined}
      data-canvas-engine=""
      data-company-canvas=""
      className="canvas-engine"
      style={{ backgroundColor }}
      data-custom-background={backgroundColor !== defaultBackground || undefined}
      data-dark-background={isDarkBackground(backgroundColor) || undefined}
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
              callbacks.current.onRead(element.id)
          }
        }}
        renderEmbeddable={() => <span data-card-placeholder="" />}
      />
      {editor && (
        <CanvasMenu
          editor={editor}
          backgroundPicker={<CanvasBackground session={session} />}
          onFile={(id) => callbacks.current.onDocument(id)}
          onError={(msg) => callbacks.current.onError(msg)}
        />
      )}
      {editor && (
        <MindMapLayer
          onRead={onRead}
          editor={editor}
        />
      )}
      {editor && <CanvasNoteInk editor={editor} dark={false} />}
    </div>
  )
})
