import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { Editor } from './canvas-engine'
import type { Drop } from './mind-map-drop'
import { FileText } from 'lucide-react'
import { isCanvasCard, scenePlanes } from './scene-planes.mjs'
import { useTopicMarquee } from './use-topic-marquee'
import { CanvasMindMap } from './CanvasMindMap'

export function MindMapLayer({
  editor,
  onFile,
}: {
  editor: Editor
  onFile: (id: string) => void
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
        const next = visible.filter(isCanvasCard)
        const positions = new Map(visible.map((e, i) => [e.id, i * 2]))
        const changed = next.some(
          (e) => order.current.get(e.id) !== positions.get(e.id),
        )
        order.current = positions
        setMaps((previous) =>
          !changed &&
          previous.length === next.length &&
          previous.every((e, i) => e === next[i])
            ? previous
            : next,
        )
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
            {element.customData?.rightoo?.shape?.meta?.documentCard ? (
              <button
                className="file-card"
                data-file-card=""
                data-shape-id={element.id}
                style={{ pointerEvents: interactive ? 'auto' : 'none' }}
                onClick={() => onFile(element.id)}
              >
                <FileText size={24} />
                <span data-document-cover-title="">
                  {element.customData.rightoo.shape.meta.workspaceName ||
                    element.customData.rightoo.shape.meta.rightooSourceTitle ||
                    '文档'}
                </span>
              </button>
            ) : (
              <CanvasMindMap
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
