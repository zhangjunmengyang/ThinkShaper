import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { Editor } from './canvas-engine'
import type { Drop } from './mind-map-drop'
import { fileCoverTitle } from './canvas-document-title'
import { CanvasVideo } from './CanvasVideo'
import { FileText } from 'lucide-react'
import { isCanvasCard, scenePlanes } from './scene-planes.mjs'
import { useTopicMarquee } from './use-topic-marquee'
import { CanvasMindMap } from './CanvasMindMap'

export function MindMapLayer({
  editor,
  onRead,
}: {
  editor: Editor
  onRead: (id: string, topic?: string) => void
}) {
  const host = scenePlanes(
    editor.getContainer().querySelector('.excalidraw'),
  ) as HTMLDivElement
  const marquee = useTopicMarquee(editor)
  const order = useRef(new Map<string, number>())
  const [maps, setMaps] = useState<readonly ExcalidrawElement[]>([])
  const [hint, setHint] = useState<Drop | null>(null)
  const [interactive, setInteractive] = useState(false)
  useLayoutEffect(() => {
    let last: readonly ExcalidrawElement[] | null = null
    let lastCamera = ''
    function sync() {
      const state = editor.api.getAppState(),
        zoom = state.zoom.value
      const camera = `translate(${state.scrollX * zoom}px,${state.scrollY * zoom}px) scale(${zoom})`
      if (camera !== lastCamera) {
        lastCamera = camera
        host.style.setProperty('--scene-camera', camera)
      }
      setInteractive(
        (state.activeTool.type === 'selection' || state.activeTool.type === 'frame') &&
          !state.viewModeEnabled,
      )
      const elements = editor.elements
      if (last !== elements) {
        last = elements
        const visible = elements.filter((e) => !e.isDeleted)
        const cards = new Map(visible.filter(isCanvasCard).map(e => [e.id, e]))
        const positions = new Map(visible.map((e, i) => [e.id, i * 2]))
        const changed = [...cards.values()].some(
          (e) => order.current.get(e.id) !== positions.get(e.id),
        )
        order.current = positions
        setMaps((previous) => {
          // Keep DOM hosts mounted in the same order while z-index changes.
          // Moving a live SVG in the DOM can release its pointer capture.
          const next: ExcalidrawElement[] = []
          for (const old of previous) {
            const card = cards.get(old.id)
            if (card) next.push(card)
          }
          const mounted = new Set(next.map(card => card.id))
          for (const card of cards.values()) if (!mounted.has(card.id)) next.push(card)
          return !changed &&
          previous.length === next.length &&
          previous.every((e, i) => e === next[i])
            ? previous
            : next
        })
      }
    }
    sync()
    const view = editor.api.onChange(sync),
      doc = editor.store.listen(sync, { scope: 'document' })
    return () => {
      view()
      doc()
    }
  }, [editor])
  return createPortal(
    <>
      {maps.map((element) => (
        <div
          key={element.id}
          data-element-id={element.id}
          className="map-world"
          style={{ zIndex: order.current.get(element.id) }}
        >
          <div
            className="map-object"
            style={{
              left: element.x,
              top: element.y,
              width: element.width,
              height: element.height,
              opacity: element.opacity / 100,
              transform: 'rotate(' + element.angle + 'rad)',
            }}
          >
            {element.customData?.rightoo?.shape?.type === 'video' ? (
              <CanvasVideo id={element.id} interactive={interactive} name={fileCoverTitle(element.customData.rightoo.shape.meta)}
                src={element.customData.rightoo.shape.meta.attachment?.data || element.customData.rightoo.shape.props.url}
                select={() => editor.select(element.id.startsWith('shape:') ? element.id : 'shape:' + element.id)}
                open={() => onRead(element.id)} />
            ) : element.customData?.rightoo?.shape?.meta?.documentCard ? (
              <button
                className="file-card"
                data-file-card=""
                data-shape-id={element.id}
                style={{ pointerEvents: interactive ? 'auto' : 'none' }}
                onClick={event => {
                  if (event.detail === 0) onRead(element.id)
                  else editor.select(element.id.startsWith('shape:') ? element.id : 'shape:' + element.id)
                }}
                onDoubleClick={() => onRead(element.id)}
              >
                <FileText size={24} />
                <span data-document-cover-title="">
                  {fileCoverTitle(element.customData.rightoo.shape.meta)}
                </span>
              </button>
            ) : (
              <CanvasMindMap
                onRead={onRead}
                editor={editor}
                element={element}
                boxed={marquee.picks.get(
                  element.id.startsWith('shape:')
                    ? element.id
                    : 'shape:' + element.id,
                )}
                clearBox={marquee.clear}
                removeBox={marquee.remove}
                onHint={setHint}
                hint={
                  hint?.mapId ===
                  (element.id.startsWith('shape:')
                    ? element.id
                    : 'shape:' + element.id)
                    ? hint
                    : null
                }
                interactive={interactive && !element.locked}
              />
            )}
          </div>
        </div>
      ))}
    </>,
    host,
  )
}
