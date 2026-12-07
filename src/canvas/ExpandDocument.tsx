import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Expand } from 'lucide-react'
import type { Editor } from './canvas-engine'

// Keep the control in screen space so zooming never changes its hit area.
export function ExpandDocument({
  editor,
  id,
  topic,
  open,
}: {
  editor: Editor
  id: string
  topic?: string
  open: (id: string, topic?: string) => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const host = editor.getContainer()
    const control = button.current!
    const place = () => {
      const viewport = host.getBoundingClientRect()
      const bounds = editor.getShapePageBounds(id)
      const target =
        topic &&
        host.querySelector(
          `[data-mind-map="${CSS.escape(id)}"] [data-topic="${CSS.escape(topic)}"] .mind-map-face`,
        )
      const state = editor.api.getAppState()
      if (
        !bounds ||
        (topic && !target) ||
        state.selectedElementsAreBeingDragged ||
        state.editingTextElement ||
        state.activeTool.type !== 'selection'
      ) {
        control.hidden = true
        return
      }
      const start = editor.pageToScreen(bounds)
      const zoom = editor.getZoomLevel()
      const rect = target
        ? target.getBoundingClientRect()
        : new DOMRect(start.x, start.y, bounds.w * zoom, bounds.h * zoom)
      control.hidden =
        rect.right < viewport.left ||
        rect.left > viewport.right ||
        rect.bottom < viewport.top ||
        rect.top > viewport.bottom
      const x = Math.min(
        viewport.width - 20,
        Math.max(20, rect.left + rect.width / 2 - viewport.left),
      )
      const top = rect.top - viewport.top
      // Leave room for the native rotation handle above a selected canvas shape.
      const gap = topic ? 7 : 31
      const y =
        top > gap + 36
          ? top - gap - 32
          : Math.min(viewport.height - 36, rect.bottom - viewport.top + 8)
      control.style.transform = `translate(${Math.round(x - 16)}px, ${Math.round(y)}px)`
    }
    place()
    const stop = editor.api.onChange(place)
    const resize = new ResizeObserver(place)
    resize.observe(host)
    host.addEventListener('transitionend', place)
    return () => {
      stop()
      resize.disconnect()
      host.removeEventListener('transitionend', place)
    }
  }, [editor, id, topic])
  return createPortal(
    <button
      ref={button}
      className="component-expand"
      data-expand-owner={id}
      title="放大查看"
      aria-label="放大查看"
      onPointerDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onClick={(e) => {
        e.stopPropagation()
        open(id, topic)
      }}
    >
      <Expand size={16} />
    </button>,
    editor.getContainer(),
  )
}
