import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Expand } from 'lucide-react'
import { Box, type Editor } from './canvas-engine'
import { canvasWorkArea } from '../canvas-commands'

// Position controls in screen space so their hit areas stay usable at every zoom.
export function SelectionAnchor({ editor, ids, topic, children }: {
  editor: Editor; ids: string[]; topic?: string; children: ReactNode
}) {
  const anchor = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const host = editor.getContainer()
    const control = anchor.current!
    const place = () => {
      const state = editor.api.getAppState()
      if (state.selectedElementsAreBeingDragged || state.editingTextElement || state.activeTool.type !== 'selection') {
        control.hidden = true
        return
      }
      let rect: DOMRect
      if (topic) {
        const target = host.querySelector(`[data-mind-map="${CSS.escape(ids[0])}"] [data-topic="${CSS.escape(topic)}"] .mind-map-face`)
        if (!target) { control.hidden = true; return }
        rect = target.getBoundingClientRect()
      } else {
        const boxes = ids.flatMap(id => editor.getShapePageBounds(id) ?? [])
        if (!boxes.length) { control.hidden = true; return }
        const bounds = Box.Common(boxes)
        const start = editor.pageToScreen(bounds)
        const zoom = editor.getZoomLevel()
        rect = new DOMRect(start.x, start.y, bounds.w * zoom, bounds.h * zoom)
      }
      const viewport = host.getBoundingClientRect()
      const area = canvasWorkArea(editor)
      control.hidden = rect.right < area.left || rect.left > area.right ||
        rect.bottom < viewport.top || rect.top > viewport.bottom
      if (control.hidden) return
      const width = control.offsetWidth
      const height = control.offsetHeight
      const x = Math.max(area.left, Math.min(area.right - width, rect.left + (rect.width - width) / 2))
      // A whole shape has a rotation handle above its top edge.
      const above = rect.top - height - (topic ? 7 : 28)
      const y = above >= viewport.top + 8 ? above :
        Math.min(viewport.bottom - height - 8, rect.bottom + 8)
      control.style.transform = `translate(${Math.round(x - viewport.left)}px, ${Math.round(y - viewport.top)}px)`
      control.style.setProperty('--palette-left', (area.left - x) + 'px')
      control.style.setProperty('--palette-right', (area.right - x) + 'px')
      control.toggleAttribute('data-palette-above', y + height + 50 > viewport.bottom)
    }
    place()
    const stop = editor.api.onChange(place)
    const resize = new ResizeObserver(place)
    resize.observe(host)
    resize.observe(control)
    host.addEventListener('transitionend', place)
    return () => {
      stop()
      resize.disconnect()
      host.removeEventListener('transitionend', place)
    }
  }, [editor, ids, topic])
  return createPortal(<div ref={anchor} className="selection-anchor"
    onPointerDown={event => { event.preventDefault(); event.stopPropagation() }}
    onClick={event => event.stopPropagation()}>{children}</div>, editor.getContainer())
}

export function ExpandButton({ id, action }: { id: string; action: () => void }) {
  return <button className="icon" data-expand-owner={id} title="放大查看" aria-label="放大查看" onClick={action}>
    <Expand size={16} />
  </button>
}

export function ExpandDocument({ editor, id, topic, open }: {
  editor: Editor; id: string; topic: string; open: (id: string, topic?: string) => void
}) {
  const ids = useMemo(() => [id], [id])
  return <SelectionAnchor editor={editor} ids={ids} topic={topic}>
    <div className="floating selection-tools"><ExpandButton id={id} action={() => open(id, topic)} /></div>
  </SelectionAnchor>
}
