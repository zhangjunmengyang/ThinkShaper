import { pointBounds, textFromRichText } from './canvas-geometry.mjs'
import { legacyStrokePoints } from './canvas-legacy-strokes.mjs'

export function shapeSize(shape) {
  const p = shape.props,
    scale = p.scale || 1
  const fontSize = { s: 18, m: 24, l: 32, xl: 40 }[p.size] || 24
  const text = textFromRichText(p.richText),
    w = p.w ?? 200
  const lines = text
    .split('\n')
    .reduce((n, line) => n + Math.max(1, Math.ceil(([...line].length * fontSize) / w)), 0)
  const h =
    p.h ?? (shape.type === 'note' ? 200 + (p.growY || 0) : Math.max(1, lines) * fontSize * 1.4)
  return { w: w * scale, h: h * scale }
}
export function elementGeometry(shape) {
  const p = shape.props
  let points
  if (['draw', 'highlight'].includes(shape.type)) {
    points = legacyStrokePoints(p.segments)
  } else if (shape.type === 'arrow') {
    points = [p.start, p.end]
    if (p.bend) {
      const dx = p.end.x - p.start.x,
        dy = p.end.y - p.start.y,
        length = Math.hypot(dx, dy) || 1
      points = [
        p.start,
        {
          x: (p.start.x + p.end.x) / 2 - (dy / length) * p.bend,
          y: (p.start.y + p.end.y) / 2 + (dx / length) * p.bend
        },
        p.end
      ]
    }
  } else if (shape.type === 'line') {
    points = Object.values(p.points || {}).sort((a, b) =>
      String(a.index).localeCompare(String(b.index))
    )
  }
  if (!points) {
    return { ...shapeSize(shape), origin: { x: 0, y: 0 } }
  }
  if (!points.length) {
    points = [{ x: 0, y: 0 }]
  }
  for (const point of points) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      throw new Error('Invalid canvas point')
    }
  }
  const bounds = pointBounds(points)
  // Linear elements rotate around their point bounds, even when the first point is not the minimum.
  const origin = ['arrow', 'line'].includes(shape.type) ? points[0] : { x: bounds.x, y: bounds.y }
  return { w: bounds.w, h: bounds.h, origin, points, bounds }
}
export function nativeOrigin(element) {
  const bounds = element.points
    ? pointBounds(element.points.map(([x, y]) => ({ x, y })))
    : { x: 0, y: 0, w: element.width, h: element.height }
  const cx = bounds.x + bounds.w / 2,
    cy = bounds.y + bounds.h / 2,
    c = Math.cos(element.angle),
    s = Math.sin(element.angle)
  return { x: element.x + cx - cx * c + cy * s, y: element.y + cy - cx * s - cy * c }
}
export function nativePoint(element, point) {
  const origin = nativeOrigin(element),
    c = Math.cos(element.angle),
    s = Math.sin(element.angle)
  return { x: origin.x + point[0] * c - point[1] * s, y: origin.y + point[0] * s + point[1] * c }
}
export function nativePosition(transform, geometry) {
  const { w, h, origin, bounds } = geometry
  const center = bounds ? { x: bounds.x + w / 2, y: bounds.y + h / 2 } : { x: w / 2, y: h / 2 }
  const world = transform.applyToPoint(center)
  return { x: world.x - (center.x - origin.x), y: world.y - (center.y - origin.y) }
}
