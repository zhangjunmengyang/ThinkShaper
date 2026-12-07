import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { Editor } from './canvas-engine'
import { CanvasMindMap } from './CanvasMindMap'

export function MindMapLayer({ editor }: { editor: Editor }) {
  const world = useRef<HTMLDivElement>(null)
  const [maps, setMaps] = useState<readonly ExcalidrawElement[]>([])
  const [interactive, setInteractive] = useState(false)
  useLayoutEffect(() => {
    let last: readonly ExcalidrawElement[] | null = null
    function sync() {
      const state = editor.api.getAppState(),
        zoom = state.zoom.value
      if (world.current)
        world.current.style.transform =
          'translate(' +
          state.scrollX * zoom +
          'px,' +
          state.scrollY * zoom +
          'px) scale(' +
          zoom +
          ')'
      setInteractive(
        state.activeTool.type === 'selection' && !state.viewModeEnabled,
      )
      const elements = editor.api.getSceneElements()
      if (last !== elements) {
        last = elements
        const next = elements.filter(
          (e) =>
            !e.isDeleted && e.customData?.rightoo?.shape?.type === 'mindmap',
        )
        setMaps((previous) =>
          previous.length === next.length &&
          previous.every((e, i) => e === next[i])
            ? previous
            : next,
        )
      }
    }
    sync()
    return editor.api.onChange(sync)
  }, [editor])
  const host = editor.getContainer().querySelector('.excalidraw')
  if (!host) return null
  return createPortal(
    <div className="map-world" ref={world}>
      {maps.map((element) => (
        <div
          key={element.id}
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
          <CanvasMindMap
            editor={editor}
            element={element}
            interactive={interactive && !element.locked}
          />
        </div>
      ))}
    </div>,
    host,
  )
}
