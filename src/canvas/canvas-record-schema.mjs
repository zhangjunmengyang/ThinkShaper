import { z } from 'zod'
import { toRichText } from './canvas-geometry.mjs'

const common = {
  color: 'black',
  labelColor: 'black',
  size: 'm',
  font: 'draw',
  dash: 'draw',
  fill: 'none',
  richText: toRichText(''),
  scale: 1,
  align: 'middle',
  verticalAlign: 'middle'
}
const defaults = {
  note: { ...common, color: 'yellow', w: 200, growY: 0 },
  text: { ...common, w: 200, autoSize: true, textAlign: 'start' },
  geo: { ...common, geo: 'rectangle', w: 200, h: 120 },
  frame: { w: 800, h: 500, name: '', color: 'black' },
  group: {},
  mindmap: { w: 140, h: 46, topics: [] },
  draw: { ...common, segments: [], isComplete: true, isPen: false, isClosed: false },
  highlight: { ...common, segments: [], isComplete: true, isPen: false },
  arrow: {
    ...common,
    start: { x: 0, y: 0 },
    end: { x: 100, y: 100 },
    arrowheadStart: 'none',
    arrowheadEnd: 'arrow',
    bend: 0
  },
  line: { ...common, points: {} },
  image: { w: 300, h: 200, assetId: null, flipX: false, flipY: false },
  video: { w: 400, h: 260, assetId: null },
  embed: { w: 640, h: 480, url: '' },
  bookmark: { w: 300, h: 180, url: '', assetId: null }
}
export const shapeUtils = Object.fromEntries(
  Object.entries(defaults).map(([type, props]) => [
    type,
    { getDefaultProps: () => structuredClone(props) }
  ])
)
const finite = z.number().finite().min(-1e7).max(1e7)
const schema = z
  .object({
    id: z.string().startsWith('shape:').max(199),
    type: z.enum(Object.keys(defaults)),
    parentId: z.string(),
    x: finite,
    y: finite,
    rotation: finite,
    opacity: z.number().min(0).max(1),
    isLocked: z.boolean(),
    props: z.record(z.string(), z.unknown()),
    meta: z.record(z.string(), z.unknown())
  })
  .passthrough()
const topicsSchema = z
  .array(
    z.object({
      id: z.string().min(1),
      body: z.string().optional(),
      parent: z.string().nullable(),
      title: z.string(),
      folded: z.boolean().optional()
    })
  )
  .min(1)
function validateMindMap(value) {
  const topics = topicsSchema.parse(value)
  const children = new Map()
  for (const topic of topics) {
    if (!children.has(topic.parent)) {
      children.set(topic.parent, [])
    }
    children.get(topic.parent).push(topic.id)
  }
  const roots = children.get(null) || []
  const stack = [...roots]
  const seen = new Set()
  while (stack.length) {
    const id = stack.pop()
    if (seen.has(id)) {
      throw new Error('Duplicate mind map topic')
    }
    seen.add(id)
    for (const child of children.get(id) || []) {
      stack.push(child)
    }
  }
  if (roots.length !== 1 || seen.size !== topics.length) {
    throw new Error('Invalid mind map hierarchy')
  }
}
export function validateShape(value) {
  const shape = schema.parse(value)
  for (const key of ['w', 'h', 'scale', 'growY', 'bend']) {
    if (shape.props[key] !== undefined) {
      finite.parse(shape.props[key])
    }
    if (
      ['w', 'h', 'scale'].includes(key) &&
      shape.props[key] !== undefined &&
      shape.props[key] <= 0
    ) {
      throw new Error('Canvas size must be positive')
    }
  }
  if (shape.parentId === shape.id) {
    throw new Error('Canvas parent cycle')
  }
  const attachment = shape.meta.attachment
  if (attachment && (typeof attachment.data !== 'string' || !attachment.data.startsWith('data:') || attachment.data.length > 46_000_000)) {
    throw new Error('附件数据超出范围或格式错误')
  }
  const metadata = attachment ? { ...shape.meta, attachment: {name: attachment.name} } : shape.meta
  if (JSON.stringify({ ...shape, meta: metadata }).length > 2_000_000) {
    throw new Error('Canvas object is too large')
  }
  if (shape.type === 'mindmap') {
    validateMindMap(shape.props.topics)
  }
  return shape
}
export function completeShape(partial, pageId = 'page:page', previous) {
  const util = shapeUtils[partial.type || previous?.type]
  if (!util) {
    throw new Error(`Unsupported canvas object: ${partial.type}`)
  }
  return validateShape({
    typeName: 'shape',
    x: 0,
    y: 0,
    rotation: 0,
    opacity: 1,
    isLocked: false,
    index: 'a1',
    parentId: pageId,
    ...previous,
    ...partial,
    props: { ...util.getDefaultProps(), ...previous?.props, ...partial.props },
    meta: { ...previous?.meta, ...partial.meta }
  })
}
