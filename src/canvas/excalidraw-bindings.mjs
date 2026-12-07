import { nativePoint } from './excalidraw-element-geometry.mjs'
import { pointBounds } from './canvas-geometry.mjs'

export function migrateArrowBindings(elements, bindings) {
  const byId = new Map(elements.map((e) => [e.id, e]))
  for (const binding of bindings) {
    if (binding.type !== 'arrow') {
      throw new Error('Unsupported legacy binding')
    }
    const arrow = byId.get(binding.fromId),
      target = byId.get(binding.toId)
    if (!arrow || !target) {
      continue
    }
    const terminal = binding.props?.terminal
    if (arrow.type !== 'arrow' || !['start', 'end'].includes(terminal)) {
      throw new Error('Invalid legacy arrow binding')
    }
    arrow[`${terminal}Binding`] = { elementId: target.id, focus: 0, gap: 0, fixedPoint: null }
    target.boundElements = [
      ...(target.boundElements || []).filter((b) => b.id !== arrow.id),
      { type: 'arrow', id: arrow.id }
    ]
  }
  return elements
}

export function moveBoundArrows(elements, previous) {
  const before = new Map(previous.map((e) => [e.id, e])),
    after = new Map(elements.map((e) => [e.id, e]))
  return elements.map((arrow) => {
    if (arrow.type !== 'arrow' || arrow.isDeleted) {
      return arrow
    }
    const points = arrow.points.map((p) => nativePoint(arrow, p))
    let changed = false
    for (const [terminal, index] of [
      ['start', 0],
      ['end', points.length - 1]
    ]) {
      const id = arrow[`${terminal}Binding`]?.elementId,
        old = before.get(id),
        next = after.get(id)
      if (
        !old ||
        !next ||
        next.isDeleted ||
        ['x', 'y', 'width', 'height', 'angle'].every((k) => old[k] === next[k])
      ) {
        continue
      }
      const origin = nativePoint(old, [0, 0]),
        c = Math.cos(old.angle),
        s = Math.sin(old.angle)
      const dx = points[index].x - origin.x,
        dy = points[index].y - origin.y
      points[index] = nativePoint(next, [
        ((dx * c + dy * s) * next.width) / (old.width || 1),
        ((-dx * s + dy * c) * next.height) / (old.height || 1)
      ])
      changed = true
    }
    if (!changed) {
      return arrow
    }
    const origin = points[0],
      bounds = pointBounds(points)
    return {
      ...arrow,
      x: origin.x,
      y: origin.y,
      angle: 0,
      width: bounds.w,
      height: bounds.h,
      points: points.map((p) => [p.x - origin.x, p.y - origin.y]),
      version: arrow.version + 1,
      versionNonce: Math.floor(Math.random() * 2 ** 30)
    }
  })
}
