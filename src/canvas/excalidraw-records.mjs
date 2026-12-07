import { completeShape } from './canvas-record-schema.mjs'
import { nativeId, ownerId } from './excalidraw-shapes.mjs'
import { shapeTransform, toRichText, textFromRichText } from './canvas-geometry.mjs'
import { elementGeometry, nativeOrigin } from './excalidraw-element-geometry.mjs'

export function sceneRecords(elements, groups, pageId) {
  const live = elements.filter((e) => !e.isDeleted)
  const byId = new Map(live.map((e) => [e.id, e]))
  const labels = new Map(
    live.filter((e) => e.customData?.rightooLabel).map((e) => [e.customData.rightooLabel, e])
  )
  const pending = live.filter((e) => !e.containerId && !e.customData?.rightooLabel)
  const records = new Map()
  const groupIds = new Set(
    pending
      .flatMap((e) => (e.groupIds || []).filter((id) => !id.startsWith('rightoo-label:')))
      .map(nativeId)
  )
  for (const id of groupIds) {
    records.set(id, groups.find((g) => g.id === id) || completeShape({ id, type: 'group' }, pageId))
  }
  for (const e of pending) {
    const saved = e.customData?.rightoo?.shape,
      id = nativeId(e.id)
    records.set(
      id,
      saved
        ? { ...saved, id }
        : completeShape({ id, type: nativeType(e), props: {}, meta: {} }, pageId)
    )
  }
  const visiting = new Set(),
    done = new Set(),
    natives = new Map(pending.map((e) => [nativeId(e.id), e]))
  function project(id) {
    if (done.has(id) || !natives.has(id)) {
      return
    }
    if (visiting.has(id)) {
      throw new Error('Canvas parent cycle')
    }
    visiting.add(id)
    const e = natives.get(id),
      record = records.get(id),
      saved = e.customData?.rightoo
    const type = record.type,
      p = { ...record.props },
      meta = { ...record.meta }
    const group = e.groupIds?.find((id) => !id.startsWith('rightoo-label:'))
    const sketchParent = records.get(record.parentId)?.meta.aiSketch ? record.parentId : null
    const parentId = group
      ? nativeId(group)
      : e.frameId
        ? nativeId(e.frameId)
        : sketchParent || pageId
    project(parentId)
    const parent = records.get(parentId)
    const changed =
      !saved ||
      e.x !== saved.nativeX ||
      e.y !== saved.nativeY ||
      e.angle !== saved.angle ||
      e.width !== saved.size.w ||
      e.height !== saved.size.h ||
      parentId !== record.parentId
    let x = record.x,
      y = record.y,
      rotation = record.rotation
    const origin = saved?.origin || { x: 0, y: 0 }
    if (changed) {
      const world = nativeOrigin(e),
        c = Math.cos(e.angle),
        s = Math.sin(e.angle)
      world.x -= origin.x * c - origin.y * s
      world.y -= origin.x * s + origin.y * c
      const transform = parent ? shapeTransform(parent, records) : null
      const local = transform ? transform.invertPoint(world) : world
      x = local.x
      y = local.y
      rotation = e.angle - (transform?.rotation || 0)
      if (!['draw', 'highlight', 'arrow', 'line'].includes(type)) {
        p.w = Math.max(1, e.width) / (p.scale || 1)
        p.h = Math.max(1, e.height) / (p.scale || 1)
      }
    }
    const label =
      e.type === 'text'
        ? e
        : (e.boundElements || []).map((b) => byId.get(b.id)).find((b) => b?.type === 'text') ||
          labels.get(id)
    if (label) {
      const text = label.originalText ?? label.text
      if (text !== textFromRichText(p.richText)) {
        p.richText = toRichText(text)
      }
      p.font = label.fontFamily === 3 ? 'mono' : label.fontFamily === 2 ? 'sans' : 'draw'
    }
    if (!saved && type === 'geo') {
      p.geo = e.type
    }
    if (e.type === 'freedraw' && (!saved || e.version !== saved.elementVersion)) {
      p.segments = [
        {
          type: 'free',
          points: e.points.map(([px, py], i) => ({
            x: px + origin.x,
            y: py + origin.y,
            z: e.pressures?.[i] ?? 0.5
          }))
        }
      ]
      p.isPen = !e.simulatePressure
    }
    if (e.type === 'frame') {
      p.name = e.name || ''
      p.w = e.width
      p.h = e.height
    }
    if (['arrow', 'line'].includes(e.type) && (!saved || e.version !== saved.elementVersion)) {
      const points = e.points.map(([px, py]) => ({ x: px + origin.x, y: py + origin.y }))
      if (e.type === 'arrow') {
        p.start = points[0]
        p.end = points.at(-1)
        if (points.length === 2) {
          p.bend = 0
        }
      } else {
        p.points = Object.fromEntries(
          points.map((point, i) => [
            `p${i}`,
            { ...point, id: `p${i}`, index: String(i).padStart(6, '0') }
          ])
        )
      }
    }
    if (e.type === 'image') {
      p.assetId = e.fileId
      p.flipX = e.scale?.[0] === -1
      p.flipY = e.scale?.[1] === -1
    }
    if (e.type === 'embeddable' && type !== 'mindmap' && !meta.documentCard) {
      p.url = e.link || ''
    }
    records.set(id, {
      ...record,
      id,
      x,
      y,
      rotation,
      parentId,
      isLocked: e.locked,
      opacity:
        saved && e.opacity === 0 && meta.aiSketch
          ? record.opacity
          : type === 'highlight'
            ? Math.min(1, e.opacity / 35)
            : e.opacity / 100,
      props: p,
      meta
    })
    visiting.delete(id)
    done.add(id)
  }
  for (const id of natives.keys()) {
    project(id)
  }
  for (const group of records.values()) {
    if (group.type === 'group' && !records.has(group.parentId)) {
      group.parentId = pageId
    }
  }
  return records
}
function nativeType(e) {
  return (
    {
      rectangle: 'geo',
      ellipse: 'geo',
      diamond: 'geo',
      freedraw: 'draw',
      embeddable: 'embed',
      iframe: 'embed',
      magicframe: 'frame'
    }[e.type] || e.type
  )
}

export function migrateLegacyRecords(snapshot) {
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    !snapshot.store ||
    typeof snapshot.store !== 'object'
  ) {
    throw new Error('Invalid saved canvas')
  }
  const store = Object.values(snapshot.store),
    records = new Map()
  const pages = store.filter((r) => r.typeName === 'page').map((r) => ({ id: r.id, name: r.name }))
  if (!pages.length) {
    throw new Error('Canvas has no page')
  }
  for (const raw of store.filter((r) => r.typeName === 'shape')) {
    records.set(raw.id, completeShape(raw, pages[0].id))
  }
  for (const r of records.values()) {
    if (!records.has(r.parentId) && !pages.some((p) => p.id === r.parentId)) {
      throw new Error('Canvas object has a missing parent')
    }
    shapeTransform(r, records)
  }
  return {
    records,
    pages,
    assets: store.filter((r) => r.typeName === 'asset'),
    bindings: store.filter((r) => r.typeName === 'binding')
  }
}
export function pageRecords(records, pageId) {
  return [...records.values()].filter((shape) => {
    let current = shape
    while (records.has(current.parentId)) {
      current = records.get(current.parentId)
    }
    return current.parentId === pageId
  })
}
export function localBounds(shape, records) {
  if (shape.type === 'group') {
    const transform = shapeTransform(shape, records)
    const children = [...records.values()].filter((s) => s.parentId === shape.id)
    return children.length
      ? children.flatMap((s) =>
          boundsCorners(s, records).map((point) => transform.invertPoint(point))
        )
      : [
          { x: 0, y: 0 },
          { x: 1, y: 1 }
        ]
  }
  const geometry = elementGeometry(shape)
  return (
    geometry.points || [
      { x: 0, y: 0 },
      { x: geometry.w, y: 0 },
      { x: geometry.w, y: geometry.h },
      { x: 0, y: geometry.h }
    ]
  )
}
export function boundsCorners(shape, records) {
  const transform = shapeTransform(shape, records)
  return localBounds(shape, records).map((p) => transform.applyToPoint(p))
}
export function sceneOwnerIds(elements) {
  return new Set(elements.filter((e) => !e.isDeleted).map(ownerId))
}
