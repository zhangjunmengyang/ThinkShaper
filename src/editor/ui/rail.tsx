import { useEffect, useRef } from 'react'
import {
  MousePointer2,
  Hand,
  Type,
  Network,
  MoveUpRight,
  Paperclip,
  Link2,
  Frame,
} from 'lucide-react'

const insert = [
  ['note', '文字', Type],
  ['map', '思维导图', Network],
  ['file', '添加文件', Paperclip],
  ['link', '网页链接', Link2],
] as const
type Insert = (typeof insert)[number][0]
export type Tool = 'select' | 'hand' | 'wire' | 'area'

// Match the original ThinkShaper rail. Dragging places content in world
// coordinates. A click uses the same editor with automatic placement.
export function Rail({
  active,
  tool,
  add,
}: {
  active: Tool
  tool: (mode: Tool) => void
  add: (kind: Insert, x?: number, y?: number) => void
}) {
  const gesture = useRef<{
    id: number
    x: number
    y: number
    drag: boolean
    button: HTMLButtonElement
  }>(undefined)
  const preview = useRef<HTMLDivElement>(null)
  const skip = useRef(false)
  function reset() {
    const g = gesture.current
    gesture.current = undefined
    if (g?.button.hasPointerCapture(g.id)) g.button.releasePointerCapture(g.id)
    if (preview.current) preview.current.hidden = true
  }
  useEffect(() => {
    function cancel(e: KeyboardEvent) {
      if (e.key === 'Escape' && gesture.current) {
        e.preventDefault()
        skip.current = true
        reset()
      }
    }
    window.addEventListener('keydown', cancel, true)
    window.addEventListener('blur', reset)
    return () => {
      reset()
      window.removeEventListener('keydown', cancel, true)
      window.removeEventListener('blur', reset)
    }
  }, [])
  function mode(id: Tool, title: string, Icon: typeof Hand) {
    return (
      <button
        key={id}
        type="button"
        title={title}
        aria-label={title}
        aria-pressed={active === id}
        onClick={() => tool(id === active ? 'select' : id)}
      >
        <Icon />
      </button>
    )
  }
  return (
    <>
      <nav className="rail glass" aria-label="画布工具">
        {mode('select', '选择', MousePointer2)}
        {mode('hand', '平移', Hand)}
        {insert.map(([kind, title, Icon]) => (
          <button
            key={kind}
            type="button"
            aria-label={title}
            title={title}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return
              skip.current = false
              e.currentTarget.setPointerCapture(e.pointerId)
              gesture.current = {
                id: e.pointerId,
                x: e.clientX,
                y: e.clientY,
                drag: false,
                button: e.currentTarget,
              }
            }}
            onPointerMove={(e) => {
              const g = gesture.current,
                el = preview.current
              if (!g || !el || e.pointerId !== g.id) return
              if (!g.drag) {
                if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return
                g.drag = skip.current = true
                el.replaceChildren(g.button.querySelector('svg')!.cloneNode(true), title)
                el.hidden = false
              }
              el.style.transform =
                'translate3d(' + (e.clientX + 10) + 'px,' + (e.clientY + 8) + 'px,0)'
            }}
            onPointerUp={(e) => {
              const g = gesture.current
              if (!g || e.pointerId !== g.id) return
              reset()
              if (g.drag && document.elementFromPoint(e.clientX, e.clientY)?.closest('.scene'))
                add(kind, e.clientX, e.clientY)
            }}
            onPointerCancel={reset}
            onLostPointerCapture={reset}
            onClick={(e) => {
              if (!skip.current || e.detail === 0) add(kind)
              skip.current = false
            }}
          >
            <Icon />
          </button>
        ))}
        {mode('wire', '连线', MoveUpRight)}
        {mode('area', '区域', Frame)}
      </nav>
      <div ref={preview} className="rail-preview glass" aria-hidden="true" hidden />
    </>
  )
}
