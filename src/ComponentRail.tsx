import { Fragment, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import {
  StickyNote,
  Network,
  Paperclip,
  Image,
  Film,
  Sparkles,
  Type,
  Square,
  ArrowUpRight,
  Pencil,
  Frame,
  Eraser,
} from 'lucide-react'
import type { Point } from './canvas-commands'

const groups = [
  [
    ['note', StickyNote, '便签'],
    ['map', Network, '思维导图'],
    ['image', Image, '添加图片'],
    ['video', Film, '添加视频'],
    ['file', Paperclip, '添加文件'],
    ['intake', Sparkles, '整理资料'],
  ],
  [
    ['text', Type, '文字'],
    ['rectangle', Square, '矩形'],
    ['arrow', ArrowUpRight, '连线'],
    ['frame', Frame, '区域'],
  ],
  [
    ['freedraw', Pencil, '自由画笔'],
    ['eraser', Eraser, '橡皮擦'],
  ],
] as const
export type PaletteItem = (typeof groups)[number][number][0]
export type DrawingTool = Exclude<
  PaletteItem,
  'note' | 'map' | 'image' | 'video' | 'file' | 'intake'
>

export function ComponentRail({
  active,
  onUse,
}: {
  active: string
  onUse: (item: PaletteItem, client?: Point) => void
}) {
  const gesture = useRef<{
    pointer: number
    x: number
    y: number
    dragging: boolean
    button: HTMLButtonElement
  } | null>(null)
  const preview = useRef<HTMLDivElement>(null)
  const skipClick = useRef(false)
  const clear = () => {
    const g = gesture.current
    gesture.current = null
    if (g?.button.hasPointerCapture(g.pointer))
      g.button.releasePointerCapture(g.pointer)
    if (preview.current) preview.current.hidden = true
  }
  useEffect(() => {
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && gesture.current) {
        skipClick.current = true
        clear()
      }
    }
    window.addEventListener('keydown', cancel)
    window.addEventListener('blur', clear)
    return () => {
      clear()
      window.removeEventListener('keydown', cancel)
      window.removeEventListener('blur', clear)
    }
  }, [])
  return (
    <nav className="canvas-tools floating" aria-label="画布工具">
      {groups.map((group, i) => (
        <Fragment key={group[0][0]}>
          {i > 0 && <hr />}
          {group.map(([item, Icon, label]) => (
            <button
              type="button"
              key={item}
              className={'icon' + (active === item ? ' active' : '')}
              aria-label={label}
              title={label}
              aria-pressed={i ? active === item : undefined}
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0) return
                skipClick.current = false
                gesture.current = {
                  pointer: e.pointerId,
                  x: e.clientX,
                  y: e.clientY,
                  dragging: false,
                  button: e.currentTarget,
                }
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerMove={(e) => {
                const g = gesture.current,
                  ghost = preview.current
                if (!g || e.pointerId !== g.pointer || !ghost) return
                if (!g.dragging) {
                  if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return
                  g.dragging = true
                  const icon = g.button.querySelector('svg')!
                  ghost.replaceChildren(
                    icon.cloneNode(true),
                    document.createTextNode(label),
                  )
                  ghost.hidden = false
                }
                ghost.style.transform =
                  'translate3d(' +
                  (e.clientX + 13) +
                  'px,' +
                  (e.clientY + 12) +
                  'px,0)'
              }}
              onPointerUp={(e) => {
                const g = gesture.current
                if (!g || e.pointerId !== g.pointer) return
                if (g.dragging) {
                  skipClick.current = true
                  const surface = document.elementFromPoint(
                    e.clientX,
                    e.clientY,
                  )
                  clear()
                  if (surface?.closest('.canvas-engine,.empty-board'))
                    onUse(item, { x: e.clientX, y: e.clientY })
                } else clear()
              }}
              onPointerCancel={clear}
              onLostPointerCapture={(e) => {
                if (gesture.current?.pointer === e.pointerId) clear()
              }}
              onClick={(e) => {
                if (!skipClick.current || e.detail === 0) onUse(item)
                skipClick.current = false
              }}
            >
              <Icon />
            </button>
          ))}
        </Fragment>
      ))}
      {createPortal(
        <div
          className="component-drag-preview floating"
          aria-hidden="true"
          hidden
          ref={preview}
        />,
        document.body,
      )}
    </nav>
  )
}
