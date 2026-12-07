import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  branchIds,
  moveTopics,
  type DropPosition,
  type MapLayout,
  type Topic
} from './canvas-mind-map'

type Point = { x: number; y: number }
type Drop = { id: string; position: DropPosition }
type Drag = { ids: Set<string>; dx: number; dy: number; drop: Drop | null }
type Pointer = ReactPointerEvent<SVGElement>

export function useMindMapDrag(
  layout: MapLayout,
  topics: Topic[],
  commit: (next: Topic[]) => void,
  moveRoot: (dx: number, dy: number) => void
) {
  const gesture = useRef<{
    selected: string[]
    pointer: number
    start: Point
    local: Point
    ids: Set<string>
    moved: boolean
    matrix: DOMMatrix
  } | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const start = (event: Pointer, selected: string[]) => {
    if (gesture.current || event.button !== 0) {
      return
    }
    const svg = event.currentTarget.ownerSVGElement
    const matrix = svg?.getScreenCTM()?.inverse()
    if (!matrix) {
      return
    }
    const point = new DOMPoint(event.clientX, event.clientY)
    gesture.current = {
      selected,
      pointer: event.pointerId,
      start: point,
      local: point.matrixTransform(matrix),
      ids: branchIds(topics, selected),
      moved: false,
      matrix
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function sample(event: Pointer): Drag | null {
    const g = gesture.current
    if (!g || g.pointer !== event.pointerId) {
      return null
    }
    const point = new DOMPoint(event.clientX, event.clientY)
    if (!g.moved && Math.hypot(point.x - g.start.x, point.y - g.start.y) < 4) {
      return null
    }
    g.moved = true
    const local = point.matrixTransform(g.matrix)
    let drop: Drop | null = null
    for (const box of layout.boxes) {
      if (
        box.hidden ||
        g.ids.has(box.topic.id) ||
        local.x < box.x - 8 ||
        local.x > box.x + box.w + 8
      ) {
        continue
      }
      const dy = local.y - box.y
      if (Math.abs(dy) > box.h / 2 + 6) {
        continue
      }
      const position =
        !box.topic.parent || Math.abs(dy) < box.h * 0.27 ? 'inside' : dy < 0 ? 'before' : 'after'
      drop = { id: box.topic.id, position }
      break
    }
    return { ids: g.ids, dx: local.x - g.local.x, dy: local.y - g.local.y, drop }
  }
  const move = (event: Pointer) => {
    const next = sample(event)
    if (next) {
      setDrag(next)
    }
  }
  const cancel = () => {
    gesture.current = null
    setDrag(null)
  }
  const end = (event: Pointer) => {
    const g = gesture.current
    if (!g || g.pointer !== event.pointerId) {
      return
    }
    const last = sample(event)
    cancel()
    if (!last) {
      return
    }
    if (g.ids.has(layout.boxes[0].topic.id)) {
      moveRoot(event.clientX - g.start.x, event.clientY - g.start.y)
    } else if (last.drop) {
      commit(
        moveTopics(topics, g.selected, layout.byId.get(last.drop.id)!.topic, last.drop.position)
      )
    }
  }
  return { drag, start, move, end, cancel }
}
