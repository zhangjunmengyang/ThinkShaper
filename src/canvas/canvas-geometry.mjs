import { createNonSecureContextUuid } from './uuid'
export function nativeId(id) {
  return id.startsWith('shape:') ? id : `shape:${id}`
}
export class Box {
  constructor(x = 0, y = 0, w = 0, h = 0) {
    Object.assign(this, { x, y, w, h })
  }
  static Common(boxes) {
    if (!boxes.length) {
      return new Box()
    }
    return pointBounds(
      boxes.flatMap((b) => [
        { x: b.x, y: b.y },
        { x: b.x + b.w, y: b.y + b.h }
      ])
    )
  }
  get center() {
    return { x: this.x + this.w / 2, y: this.y + this.h / 2 }
  }
  get maxX() {
    return this.x + this.w
  }
  get maxY() {
    return this.y + this.h
  }
  expandBy(n) {
    this.x -= n
    this.y -= n
    this.w += n * 2
    this.h += n * 2
    return this
  }
  clone() {
    return new Box(this.x, this.y, this.w, this.h)
  }
  toJson() {
    return { x: this.x, y: this.y, w: this.w, h: this.h }
  }
  containsPoint(p) {
    return p.x >= this.x && p.y >= this.y && p.x <= this.maxX && p.y <= this.maxY
  }
}

export function shapeTransform(shape, records, seen = new Set()) {
  if (seen.has(shape.id)) {
    throw new Error('Canvas parent cycle')
  }
  seen.add(shape.id)
  const parent = records.get(shape.parentId)
  const transform = parent ? shapeTransform(parent, records, seen) : null
  const c = Math.cos(shape.rotation || 0),
    s = Math.sin(shape.rotation || 0)
  return {
    rotation: (transform?.rotation || 0) + (shape.rotation || 0),
    applyToPoint(p) {
      const local = { x: shape.x + p.x * c - p.y * s, y: shape.y + p.x * s + p.y * c }
      return transform ? transform.applyToPoint(local) : local
    },
    invertPoint(p) {
      const local = transform ? transform.invertPoint(p) : p
      const x = local.x - shape.x,
        y = local.y - shape.y
      return { x: x * c + y * s, y: -x * s + y * c }
    }
  }
}

export function textFromRichText(node) {
  if (!node) {
    return ''
  }
  if (typeof node === 'string') {
    return node
  }
  if (node.type === 'text') {
    return node.text || ''
  }
  if (node.type === 'hardBreak') {
    return '\n'
  }
  return (node.content || []).map(textFromRichText).join(node.type === 'doc' ? '\n' : '')
}
export function toRichText(text = '') {
  return {
    type: 'doc',
    content: String(text)
      .split('\n')
      .map((line) => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] }))
  }
}
export function createShapeId(value = createNonSecureContextUuid()) {
  return `shape:${value}`
}
export function compressLegacySegments(segments) {
  return segments
}

export function pointBounds(points) {
  if (!points.length) {
    return new Box(0, 0, 1, 1)
  }
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  return new Box(minX, minY, maxX - minX, maxY - minY)
}
