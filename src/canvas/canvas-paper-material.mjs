import { canvasFrameMap, elementCorners } from './canvas-frame-clip.mjs'

// An upper-left light casts every shadow down and to the right in board space.
export const paperLight = { x: 0.48, y: 0.88 }

export function isPaperNote(e) {
  return (
    !e.isDeleted &&
    e.opacity > 0 &&
    e.type === 'rectangle' &&
    (e.customData?.rightoo?.shape?.type === 'note' || e.customData?.thinkshaperPaper)
  )
}

export function paperNotes(elements, includeDocuments = false) {
  return elements.filter(
    (e) =>
      !e.isDeleted &&
      ((includeDocuments &&
        e.type === 'embeddable' &&
        e.customData?.rightoo?.shape?.meta?.documentCard) ||
        isPaperNote(e)) &&
      e.opacity === 100 &&
      e.fillStyle === 'solid' &&
      e.backgroundColor !== 'transparent'
  )
}

export function paintPaperShadows(
  context,
  elements,
  { x, y, scale, ink, lift = new Map(), clipFrames = true, includeDocuments = false }
) {
  const frames = clipFrames ? canvasFrameMap(elements) : new Map()
  context.save()
  context.setTransform(scale, 0, 0, scale, x, y)
  for (const e of paperNotes(elements, includeDocuments)) {
    const radius = Math.hypot(e.width, e.height) / 2 + 24
    const centerX = e.x + e.width / 2,
      centerY = e.y + e.height / 2
    if (
      centerX + radius < -x / scale ||
      centerX - radius > (context.canvas.width - x) / scale ||
      centerY + radius < -y / scale ||
      centerY - radius > (context.canvas.height - y) / scale
    ) {
      continue
    }
    const height = Math.max(0, ((lift.get(e.id) || 0) - 0.26) / 0.74)
    context.save()
    const frame = frames.get(e.frameId)
    if (frame) {
      const [first, ...rest] = elementCorners(frame)
      context.beginPath()
      context.moveTo(first.x, first.y)
      for (const point of rest) {
        context.lineTo(point.x, point.y)
      }
      context.closePath()
      context.clip()
    }
    context.translate(e.x + e.width / 2, e.y + e.height / 2)
    context.rotate(e.angle)
    context.globalAlpha = 0.18 + height * 0.055
    context.shadowColor = ink
    context.shadowBlur = (6 + height * 10) * scale
    const distance = (3 + height * 9) * scale
    context.shadowOffsetX = paperLight.x * distance
    context.shadowOffsetY = paperLight.y * distance
    context.fillStyle = e.backgroundColor
    context.beginPath()
    context.roundRect(-e.width / 2, -e.height / 2, e.width, e.height, e.roundness ? 8 : 0)
    context.fill()
    context.shadowColor = 'transparent'
    context.globalAlpha = 0.14 * (1 - height)
    context.fillStyle = ink
    context.rotate(-e.angle)
    context.translate(paperLight.x * 2, paperLight.y * 2)
    context.rotate(e.angle)
    context.beginPath()
    context.roundRect(-e.width / 2, -e.height / 2, e.width, e.height, e.roundness ? 8 : 0)
    context.fill()
    context.restore()
  }
  context.restore()
}

export function addPaperShadowsToSvg(svg, elements, { x, y, ink, clipFrames = true }) {
  const notes = paperNotes(elements, true)
  if (!notes.length) {
    return
  }
  const ns = 'http://www.w3.org/2000/svg'
  const node = (name, attributes) => {
    const el = document.createElementNS(ns, name)
    for (const [key, value] of Object.entries(attributes)) {
      el.setAttribute(key, String(value))
    }
    return el
  }
  const defs = node('defs', {})
  const clips = new Map()
  for (const frame of clipFrames ? canvasFrameMap(elements).values() : []) {
    const id = `rightoo-paper-frame-${clips.size}`
    const clip = node('clipPath', { id, clipPathUnits: 'userSpaceOnUse' })
    clip.append(
      node('polygon', {
        points: elementCorners(frame)
          .map((p) => `${p.x},${p.y}`)
          .join(' ')
      })
    )
    defs.append(clip)
    clips.set(frame.id, id)
  }
  const filter = node('filter', {
    id: 'rightoo-paper-contact',
    x: '-50%',
    y: '-50%',
    width: '200%',
    height: '200%'
  })
  filter.append(
    node('feDropShadow', {
      dx: paperLight.x * 3,
      dy: paperLight.y * 3,
      stdDeviation: 3,
      'flood-color': ink
    })
  )
  defs.append(filter)
  for (const e of notes) {
    const group = node('g', {
      transform: `translate(${-x} ${-y})`,
      'data-paper-material': '',
      'pointer-events': 'none'
    })
    const holder = clips.has(e.frameId)
      ? node('g', { 'clip-path': `url(#${clips.get(e.frameId)})` })
      : group
    const cast = node('g', { filter: 'url(#rightoo-paper-contact)', opacity: 0.18 })
    cast.append(
      node('rect', {
        x: e.x,
        y: e.y,
        width: e.width,
        height: e.height,
        rx: e.roundness ? 8 : 0,
        fill: e.backgroundColor,
        transform: `rotate(${(e.angle * 180) / Math.PI} ${e.x + e.width / 2} ${e.y + e.height / 2})`
      })
    )
    holder.append(cast)
    holder.append(
      node('rect', {
        x: e.x,
        y: e.y,
        width: e.width,
        height: e.height,
        rx: e.roundness ? 8 : 0,
        fill: ink,
        opacity: 0.14,
        transform: `translate(${paperLight.x * 2} ${paperLight.y * 2}) rotate(${(e.angle * 180) / Math.PI} ${e.x + e.width / 2} ${e.y + e.height / 2})`
      })
    )
    if (holder !== group) {
      group.append(holder)
    }
    const target = svg.querySelector('[data-id="' + CSS.escape(e.id) + '"]')
    target?.before(group)
  }
  svg.prepend(defs)
}
