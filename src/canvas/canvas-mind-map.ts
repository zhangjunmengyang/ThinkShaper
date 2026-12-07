import { createShapeId } from './canvas-geometry.mjs'
import type { Editor } from './canvas-engine'
import type { TLShape } from './canvas-record-types'
import { centeredPlacement } from './region-placement'

export type Topic = {
  id: string
  parent: string | null
  title: string
  folded?: boolean
  body?: string
}
export type Relation = 'child' | 'sibling' | 'parent'
export type DropPosition = 'inside' | 'before' | 'after'
export type TopicBox = {
  topic: Topic
  x: number
  y: number
  w: number
  h: number
  depth: number
  count: number
  hidden: boolean
  lines: string[]
  firstBaseline: number
  lineHeight: number
  branch: number
}
export type MapLayout = {
  boxes: TopicBox[]
  byId: Map<string, TopicBox>
  w: number
  h: number
  top: number
}

export function insertTopic(topics: Topic[], at: Topic, relation: Relation, title: string) {
  const id = createShapeId()
  const child = relation === 'child' || (relation === 'sibling' && !at.parent)
  const parent = child ? at.id : at.parent
  const next = [...topics]
  const index = topics.findIndex((item) => item.id === at.id)
  if (relation === 'parent') {
    next[index] = { ...next[index], parent: id }
  } else if (child && at.folded) {
    next[index] = { ...next[index], folded: false }
  }
  next.splice(child ? next.length : index + Number(relation !== 'parent'), 0, { id, parent, title })
  return { topics: next, id }
}

export function branchIds(topics: Topic[], roots: Iterable<string>): Set<string> {
  const found = new Set(roots)
  const children = Map.groupBy(topics, (node) => node.parent)
  const stack = [...found]
  while (stack.length) {
    for (const child of children.get(stack.pop()!) ?? []) {
      if (!found.has(child.id)) {
        found.add(child.id)
        stack.push(child.id)
      }
    }
  }
  return found
}

export function moveTopics(
  topics: Topic[],
  ids: string[],
  target: Topic,
  position: DropPosition
): Topic[] {
  const moving = branchIds(topics, ids)
  const roots = topics.filter(
    (node) => moving.has(node.id) && (!node.parent || !moving.has(node.parent))
  )
  if (
    !roots.length ||
    roots.some((node) => !node.parent) ||
    moving.has(target.id) ||
    (!target.parent && position !== 'inside')
  ) {
    return topics
  }
  const rootIds = new Set(roots.map((node) => node.id))
  const next = topics
    .filter((node) => !rootIds.has(node.id))
    .map((node) =>
      node.id === target.id && position === 'inside' && node.folded
        ? { ...node, folded: false }
        : node
    )
  const index =
    position === 'inside'
      ? next.length
      : next.findIndex((node) => node.id === target.id) + Number(position === 'after')
  const parent = position === 'inside' ? target.id : target.parent
  next.splice(index, 0, ...roots.map((node) => ({ ...node, parent })))
  return next
}

export const mindMapFont = 'system-ui, -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
let measure: CanvasRenderingContext2D | null
const topicMetrics = new WeakMap<Topic, Pick<TopicBox,'w'|'h'|'lines'|'firstBaseline'|'lineHeight'> & {root:boolean}>()
function topicText(topic: Topic, root: boolean) {
  const cached = topicMetrics.get(topic)
  if (cached?.root === root) {
    return cached
  }
  const title = topic.title
  measure ??= document.createElement('canvas').getContext('2d')
  const size = root ? 20 : 16
  if (measure) {
    measure.font = `${root ? 600 : 500} ${size}px ${mindMapFont}`
  }
  const width = (text: string) => measure?.measureText(text).width ?? [...text].length * size
  const lines: string[] = []
  for (const paragraph of title.split('\n')) {
    let line = ''
    for (const ch of paragraph) {
      if (line && width(line + ch) > 236) {
        lines.push(line)
        line = ''
      }
      line += ch
    }
    lines.push(line)
  }
  // Align the ink of the full block to the connector. WebKit and Chromium use
  // different central SVG baselines when a CJK fallback font is selected.
  const lineHeight = root ? 28 : 24
  const ascent = measure?.measureText(lines[0] || '国').actualBoundingBoxAscent ?? size * .8
  const descent = measure?.measureText(lines[lines.length - 1] || '国').actualBoundingBoxDescent ?? size * .15
  const firstBaseline = (ascent - descent - (lines.length - 1) * lineHeight) / 2
  const metrics = {
    lineHeight, firstBaseline,
    root,
    lines,
    w: Math.ceil(Math.max(root ? 100 : 58, ...lines.map(width)) + (root ? 40 : 28)),
    h: lines.length * lineHeight + (root ? 18 : 10)
  }
  topicMetrics.set(topic, metrics)
  return metrics
}

export function layoutMindMap(topics: Topic[]): MapLayout {
  const children = Map.groupBy(topics, (topic) => topic.parent)
  const boxes: TopicBox[] = []
  const byId = new Map<string, TopicBox>()
  const heights = new Map<string, number>()
  const root = children.get(null)?.[0]
  const stack = root ? [{ topic: root, depth: 0, branch: 0 }] : []
  while (stack.length) {
    const { topic, depth, branch } = stack.pop()!
    if (byId.has(topic.id)) {
      continue
    }
    const box = {
      topic,
      depth,
      branch,
      ...topicText(topic, depth === 0),
      x: 0,
      y: 0,
      hidden: false,
      count: 0
    }
    boxes.push(box)
    byId.set(topic.id, box)
    const kids = children.get(topic.id) ?? []
    for (let i = kids.length - 1; i >= 0; i--) {
      stack.push({ topic: kids[i], depth: depth + 1, branch: depth === 0 ? i : branch })
    }
  }
  for (let i = boxes.length - 1; i >= 0; i--) {
    const box = boxes[i]
    const kids = children.get(box.topic.id) ?? []
    box.count = kids.reduce((sum, kid) => sum + 1 + (byId.get(kid.id)?.count ?? 0), 0)
    const total = kids.reduce((sum, kid) => sum + (heights.get(kid.id) ?? 0) + 16, -16)
    heights.set(box.topic.id, Math.max(box.h, box.topic.folded ? 0 : total))
  }
  let right = 0,
    top = 0,
    bottom = 0
  for (const box of boxes) {
    if (!box.hidden) {
      right = Math.max(right, box.x + box.w)
      top = Math.min(top, box.y - box.h / 2)
      bottom = Math.max(bottom, box.y + box.h / 2)
    }
    const kids = children.get(box.topic.id) ?? []
    const span = kids.reduce((sum, kid) => sum + (heights.get(kid.id) ?? 0) + 16, -16)
    let cursor = box.y - span / 2
    for (const kid of kids) {
      const child = byId.get(kid.id)!
      child.hidden = box.hidden || Boolean(box.topic.folded)
      child.x = child.hidden ? box.x + (box.hidden ? 0 : box.w) : box.x + box.w + 64
      child.y = child.hidden ? box.y : cursor + heights.get(kid.id)! / 2
      cursor += heights.get(kid.id)! + 16
    }
  }
  return { boxes, byId, w: Math.max(1, right), h: Math.max(1, bottom - top), top }
}

export const mindMapBranches = ['violet', 'green', 'blue', 'orange'] as const
export function branchPath(x: number, y: number, endX: number, endY: number) {
  const middle = (x + endX) / 2
  return `M ${x} ${y} C ${middle} ${y} ${middle} ${endY} ${endX} ${endY}`
}

export const freshMindMaps = new WeakMap<Editor, string>()

export function createMindMap(editor: Editor, title: string, point?: { x: number; y: number }, reveal = true) {
  if (editor.getInstanceState().isReadonly) {
    return
  }
  const id = createShapeId()
  const topics = [{ id: createShapeId(), parent: null, title }]
  const { w, h } = layoutMindMap(topics)
  const viewport = editor.getViewportScreenBounds()
  const center = point ?? editor.getViewportPageBounds().center
  if (reveal && editor.getZoomLevel() < 0.8) {
    editor.setCamera({ x: viewport.w / 2 - center.x, y: viewport.h / 2 - center.y, z: 1 })
  }
  freshMindMaps.set(editor, id)
  const { x, y, parentId } = centeredPlacement(editor, center, w, h)
  editor.api.setActiveTool({ type: 'selection' })
  editor.select()
  editor.createShape({
    id,
    type: 'mindmap',
    x, y, parentId,
    props: { topics, w, h }
  })
}

export function saveMindMap(editor: Editor, id: string, topics: Topic[], previous: MapLayout) {
  const shape = editor.getShape(id)
  if (!shape || shape.isLocked || editor.getInstanceState().isReadonly) {
    return
  }
  editor.updateShape(mindMapUpdate(shape, topics, previous))
}
export function mindMapUpdate(shape: TLShape, topics: Topic[], previous: MapLayout) {
  const layout = layoutMindMap(topics)
  const sx = Number(shape.props.w) / previous.w,
    sy = Number(shape.props.h) / previous.h
  const dy = (layout.top - previous.top) * sy
  return {
    id: shape.id,
    type: 'mindmap',
    x: shape.x - Math.sin(shape.rotation) * dy,
    y: shape.y + Math.cos(shape.rotation) * dy,
    props: { topics, w: layout.w * sx, h: layout.h * sy }
  }
}
