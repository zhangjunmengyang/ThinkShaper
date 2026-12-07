import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { branchIds, type Topic } from './canvas-mind-map'
import { dropTargets, findDrop, dropBranches, type Drop } from './mind-map-drop'
import type { Editor } from './canvas-engine'
type Pointer = ReactPointerEvent<SVGElement>
type Preview = { ids: Set<string>; dx: number; dy: number }
type Gesture = {
  pointer: number
  start: DOMPoint
  inverse: DOMMatrix
  local: DOMPoint
  selected: string[]
  ids: Set<string>
  root: boolean
  moved: boolean
  element: HTMLElement
  x: number
  y: number
  angle: number
  zoom: number
  targets: ReturnType<typeof dropTargets>
  hint: Drop | null
}
export function useMindMapDrag(
  editor: Editor,
  mapId: string,
  topics: Topic[],
  angle: number,
  onHint: (value: Drop | null) => void,
) {
  const active = useRef<Gesture | null>(null)
  const [drag, setDrag] = useState<Preview | null>(null)
  const start = (event: Pointer, selected: string[]) => {
    if (active.current || event.button !== 0) return
    const svg = event.currentTarget.ownerSVGElement,
      element = svg?.closest<HTMLElement>('.map-object'),
      matrix = svg?.getScreenCTM()
    if (!element || !matrix) return
    const start = new DOMPoint(event.clientX, event.clientY),
      inverse = matrix.inverse(),
      ids = branchIds(topics, selected)
    const root = topics.some((n) => !n.parent && ids.has(n.id))
    active.current = {
      pointer: event.pointerId,
      start,
      inverse,
      local: start.matrixTransform(inverse),
      selected,
      ids,
      root,
      moved: false,
      element,
      x: parseFloat(element.style.left),
      y: parseFloat(element.style.top),
      angle,
      zoom: editor.getZoomLevel(),
      targets: [],
      hint: null,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const clear = (g: Gesture) => {
    g.element.style.removeProperty('--moving-x')
    g.element.style.removeProperty('--moving-y')
    g.element.removeAttribute('data-root-drag')
    if (g.hint) onHint(null)
    active.current = null
    setDrag(null)
  }
  const cancel = (event?: Pointer) => {
    const g = active.current
    if (g && (!event || event.pointerId === g.pointer)) clear(g)
  }
  useEffect(() => {
    const abort = () => cancel()
    window.addEventListener('blur', abort)
    const host = editor.getContainer()
    host.addEventListener('wheel', abort, true)
    return () => {
      window.removeEventListener('blur', abort)
      host.removeEventListener('wheel', abort, true)
      if (active.current) clear(active.current)
    }
  }, [editor, mapId, onHint])
  function sample(g: Gesture, event: Pointer) {
    const p = new DOMPoint(event.clientX, event.clientY),
      dx = p.x - g.start.x,
      dy = p.y - g.start.y
    if (!g.moved) {
      if (Math.hypot(dx, dy) < 4) return false
      g.moved = true
      if (!g.root) g.targets = dropTargets(editor, mapId, g.ids)
    }
    if (g.root) {
      g.element.dataset.rootDrag = ''
      g.element.style.setProperty('--moving-x', g.x + dx / g.zoom + 'px')
      g.element.style.setProperty('--moving-y', g.y + dy / g.zoom + 'px')
    } else {
      const local = p.matrixTransform(g.inverse)
      setDrag({ ids: g.ids, dx: local.x - g.local.x, dy: local.y - g.local.y })
      const hint = findDrop(g.targets, p, g.hint)
      if (
        hint?.mapId !== g.hint?.mapId ||
        hint?.id !== g.hint?.id ||
        hint?.position !== g.hint?.position
      ) {
        g.hint = hint
        onHint(hint)
      }
    }
    return true
  }
  const move = (event: Pointer) => {
    const g = active.current
    if (g?.pointer === event.pointerId) sample(g, event)
  }
  const end = (event: Pointer) => {
    const g = active.current
    if (!g || g.pointer !== event.pointerId) return
    try {
      if (!sample(g, event)) return
      if (g.root) {
        const s = editor.getShape(mapId)
        if (!s || s.isLocked || editor.getInstanceState().isReadonly) return
        const dx = (event.clientX - g.start.x) / g.zoom,
          dy = (event.clientY - g.start.y) / g.zoom,
          a = g.angle - s.rotation
        editor.updateShape({
          id: s.id,
          type: s.type,
          x: s.x + dx * Math.cos(a) + dy * Math.sin(a),
          y: s.y + dy * Math.cos(a) - dx * Math.sin(a),
        })
      } else if (g.hint) {
        dropBranches(editor, mapId, g.selected, g.hint)
      }
    } finally {
      clear(g)
    }
  }
  return { drag, start, move, end, cancel }
}
