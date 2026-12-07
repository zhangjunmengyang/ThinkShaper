import { convertToExcalidrawElements, restoreElements } from '@excalidraw/excalidraw'
import { nativeId, shapeTransform, textFromRichText } from './canvas-geometry.mjs'
import { elementGeometry, nativePosition } from './excalidraw-element-geometry.mjs'
import { legacyPolygon } from './canvas-legacy-polygons.mjs'
import { layoutFixedCanvasText } from './canvas-fixed-text-layout.mjs'
export { shapeSize } from './excalidraw-element-geometry.mjs'

export { nativeId }
export function ownerId(element) {
  return element.customData?.rightooLabel || nativeId(element.containerId || element.id)
}
export function labelId(id) {
  return `${id}:label`
}

export function shapeElements(shape, records, palette, previous = []) {
  if (shape.type === 'group') {
    return []
  }
  const p = shape.props,
    geometry = elementGeometry(shape),
    { w, h } = geometry
  const transform = shapeTransform(shape, records),
    position = nativePosition(transform, geometry)
  const old = previous.find((e) => nativeId(e.id) === shape.id && !e.containerId)
  const geo = p.geo || 'rectangle'
  const polygon =
    shape.type === 'geo' && !['rectangle', 'ellipse', 'diamond', 'oval'].includes(geo)
      ? legacyPolygon(geo, w, h)
      : null
  let type =
    {
      note: 'rectangle',
      mindmap: 'rectangle',
      geo: geo === 'oval' ? 'ellipse' : geo,
      draw: 'freedraw',
      highlight: 'freedraw',
      bookmark: 'embeddable',
      embed: 'embeddable',
      video: 'embeddable'
    }[shape.type] || shape.type
  if (polygon) {
    type = 'line'
  }
  if (shape.meta.documentCard) {
    type = 'embeddable'
  }
  const ancestors = []
  let parent = records.get(shape.parentId)
  while (parent) {
    ancestors.push(parent)
    parent = records.get(parent.parentId)
  }
  const frame = ancestors.find(s => s.type === 'frame' && !s.meta.aiSketch)
  // Hand-drawn frames can have bare Excalidraw IDs; the document tree uses
  // shape-prefixed IDs. Native drag and hit testing need the actual frame ID.
  const frameId = frame && (previous.find(e => e.type === 'frame' && nativeId(e.id) === frame.id)?.id ?? frame.id)
  const ink = palette[`ink-${String(p.color || 'black').replace('light-', '')}`] || palette.ink
  const saved = old?.customData?.rightoo?.shape?.props
  const keepStyle = saved && old.type === type && ['color', 'fill', 'dash', 'size'].every((key) => saved[key] === p[key])
  const base = {
    id: old?.id || shape.id,
    type,
    ...position,
    width: w,
    height: h,
    angle: transform.rotation,
    strokeColor: ink,
    backgroundColor:
      shape.type === 'note'
        ? palette[p.color] || palette.yellow
        : p.fill === 'none' || !p.fill
          ? 'transparent'
          : palette[p.color] || palette.white,
    fillStyle: p.fill === 'pattern' ? 'hachure' : 'solid',
    strokeWidth:
      shape.type === 'note'
        ? 1
        : shape.meta.aiStroke?.width || (shape.meta.aiAnnotation ? 0.65 : 2),
    strokeStyle: p.dash === 'dashed' ? 'dashed' : p.dash === 'dotted' ? 'dotted' : 'solid',
    roughness: p.dash === 'draw' ? 1 : 0,
    opacity: shape.opacity * 100,
    groupIds: ancestors.filter((s) => s.type === 'group').map((s) => s.id),
    frameId: frameId || null,
    roundness: type === 'rectangle' ? { type: 3, value: 8 } : null,
    seed: old?.seed || hash(shape.id),
    version: (old?.version || 0) + 1,
    versionNonce: Math.floor(Math.random() * 2 ** 30),
    isDeleted: false,
    index: old?.index,
    boundElements: old?.boundElements?.filter((e) => e.type !== 'text') || [],
    updated: Date.now(),
    link: p.url || null,
    locked: shape.isLocked
  }
  if (shape.type === 'note') {
    base.strokeColor = palette.border
    base.roughness = 0
    base.roundness = null
  }
  if (keepStyle) {
    for (const key of [
      'strokeColor',
      'backgroundColor',
      'fillStyle',
      'strokeWidth',
      'strokeStyle',
      'roughness',
      'roundness'
    ]) {
      base[key] = old[key]
    }
  }
  if (shape.type === 'frame') {
    base.name = p.name
    if (shape.meta.aiSketch) {
      base.opacity = 0
      base.strokeColor = 'transparent'
      base.backgroundColor = 'transparent'
    }
  }
  if (type === 'embeddable') {
    base.link = p.url || `rightoo:document/${encodeURIComponent(shape.id)}`
    base.backgroundColor = palette.white
    if (shape.meta.documentCard) {
      base.strokeColor = 'transparent'
      base.roughness = 0
      base.roundness = { type: 3, value: 12 }
    }
  }
  if (shape.type === 'mindmap') {
    base.link = null
    base.strokeColor = 'transparent'
    base.backgroundColor = 'transparent'
    base.roughness = 0
    base.roundness = null
  }
  if (type === 'image') {
    base.fileId = p.assetId
    base.status = 'saved'
    base.scale = [p.flipX ? -1 : 1, p.flipY ? -1 : 1]
  }
  if (type === 'freedraw') {
    base.points = geometry.points.map((q) => [q.x - geometry.origin.x, q.y - geometry.origin.y])
    base.pressures = geometry.points.map((q) => Math.min(1, Math.max(0, q.z ?? 0.5)))
    if (base.points.length === 1) {
      base.points.push([...base.points[0]])
      base.pressures.push(base.pressures[0])
    }
    base.simulatePressure = !p.isPen
    base.lastCommittedPoint = null
    if (shape.type === 'highlight') {
      base.opacity *= 0.35
    }
  }
  if (type === 'arrow' || type === 'line') {
    base.points =
      polygon || geometry.points.map((q) => [q.x - geometry.origin.x, q.y - geometry.origin.y])
    base.startArrowhead = p.arrowheadStart && p.arrowheadStart !== 'none' ? p.arrowheadStart : null
    base.endArrowhead = type === 'arrow' && p.arrowheadEnd !== 'none' ? 'arrow' : null
    base.startBinding = old?.startBinding || null
    base.endBinding = old?.endBinding || null
    base.elbowed = false
  }
  const text = textFromRichText(p.richText),
    scale = p.scale || 1
  const textStyle = {
    text,
    originalText: text,
    fontSize: ({ s: 18, m: 24, l: 32, xl: 40 }[p.size] || 24) * scale,
    fontFamily: p.font === 'mono' ? 3 : p.font === 'sans' ? 2 : 1,
    textAlign:
      p.align === 'start' || p.textAlign === 'start'
        ? 'left'
        : p.align === 'end'
          ? 'right'
          : 'center',
    verticalAlign: p.verticalAlign === 'start' ? 'top' : 'middle',
    lineHeight: 1.4,
    autoResize: false,
    containerId: null
  }
  const oldLabel =
    old?.type === 'text'
      ? old
      : previous.find((e) => (old && e.containerId === old.id) || e.customData?.rightooLabel === shape.id)
  if (oldLabel && saved && saved.font === p.font && saved?.size === p.size && saved?.scale === p.scale) {
    for (const key of ['fontFamily', 'fontSize', 'lineHeight', 'textAlign', 'verticalAlign']) {
      if (key === 'textAlign' && (saved.align !== p.align || saved.textAlign !== p.textAlign)) {
        continue
      }
      if (key === 'verticalAlign' && saved.verticalAlign !== p.verticalAlign) {
        continue
      }
      textStyle[key] = oldLabel[key]
    }
  }
  if (type === 'text') {
    Object.assign(base, textStyle, {
      textAlign: p.textAlign === 'middle' ? 'center' : 'left',
      strokeColor: ink
    })
  }
  if (polygon) {
    base.groupIds = [`rightoo-label:${shape.id}`, ...base.groupIds]
  }
  const result = [base]
  if (text && ['rectangle', 'ellipse', 'diamond', 'arrow'].includes(type)) {
    const converted = convertToExcalidrawElements([{ ...base, label: { ...textStyle, text } }], {
      regenerateIds: false
    })
    const label = converted.find((e) => e.type === 'text')
    if (label) {
      if (shape.type === 'note') {
        base.height = Math.max(base.height, converted.find((e) => e.id === base.id)?.height || 0)
      }
      const id = labelId(base.id)
      base.boundElements = [...base.boundElements, { type: 'text', id }]
      result.push({
        ...label,
        id,
        strokeColor: shape.type === 'note' ? palette.ink : ink,
        customData: { rightooLabel: shape.id }
      })
    }
  }
  if (polygon && text) {
    const label = convertToExcalidrawElements([
      { type: 'text', x: base.x, y: base.y + h / 2 - textStyle.fontSize, width: w, ...textStyle }
    ])[0]
    result.push({
      ...label,
      x: base.x + (w - label.width) / 2,
      y: base.y + (h - label.height) / 2,
      id: labelId(base.id),
      angle: base.angle,
      frameId: base.frameId,
      groupIds: base.groupIds,
      strokeColor: ink,
      customData: { rightooLabel: shape.id }
    })
  }
  const restored = restoreElements(result, null, {
    repairBindings: false,
    refreshDimensions: false
  })
  if (!restored.length) {
    throw new Error('Canvas object cannot be rendered')
  }
  const element = restored[0]
  element.customData = {
    ...old?.customData,
    rightoo: {
      shape,
      size: { w: element.width, h: element.height },
      nativeX: element.x,
      nativeY: element.y,
      angle: element.angle,
      origin: geometry.origin,
      elementVersion: element.version
    }
  }
  return layoutFixedCanvasText(restored)
}
function hash(value) {
  let n = 1
  for (const c of value) {
    n = (Math.imul(n, 31) + c.charCodeAt(0)) | 0
  }
  return Math.abs(n) || 1
}
