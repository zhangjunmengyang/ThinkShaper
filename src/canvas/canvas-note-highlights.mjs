import { locateCanvasQuote } from './canvas-native-text-layout.mjs'
import { nativeTextFont } from './excalidraw-text-bounds.mjs'
import { ownerId } from './excalidraw-shapes.mjs'
import { canvasFrameMap, elementCorners } from './canvas-frame-clip.mjs'

import { noteHighlightRanges } from './canvas-note-highlight-ranges.mjs'

function sweep({ x, y, w, h }, seed) {
  const d = h * 0.045,
    lift = ((seed % 3) - 1) * d
  const top = y + h * 0.28,
    bottom = y + h * 0.88
  return `M ${x - d} ${top + d} C ${x + w * 0.3} ${top - d} ${x + w * 0.66} ${top + d + lift} ${x + w + d} ${top - lift} L ${x + w - d} ${bottom - d} C ${x + w * 0.7} ${bottom + d} ${x + w * 0.3} ${bottom - d + lift} ${x - d * 2} ${bottom} Z`
}

export function noteHighlightPaths(elements, palette, measure) {
  const notes = new Map(
    elements
      .filter((e) => !e.isDeleted && e.customData?.rightoo?.shape?.type === 'note')
      .map((e) => [ownerId(e), e])
  )
  const paths = []
  for (const label of elements) {
    if (label.isDeleted || label.type !== 'text') {
      continue
    }
    const note = notes.get(ownerId(label))
    const shape = note?.customData.rightoo.shape
    if (!shape?.meta.noteHighlights) {
      continue
    }
    const text = label.originalText ?? label.text
    measure.font = nativeTextFont(label)
    for (const range of noteHighlightRanges(shape.meta.noteHighlights, text)) {
      const quote = text.slice(range.start, range.end)
      if (!quote.trim()) {
        continue
      }
      let at = text.indexOf(quote),
        occurrence = 0
      while (at >= 0 && at < range.start) {
        occurrence++
        at = text.indexOf(quote, at + 1)
      }
      let found
      try {
        found = locateCanvasQuote(label, quote, {
          occurrence,
          measureText: (s) => measure.measureText(s)
        })
      } catch {
        continue
      }
      if (found.status !== 'found') {
        continue
      }
      const paper = String(shape.props.color || '').replace('light-', '')
      const tone = ['blue', 'violet', 'green', 'red'].includes(paper) ? paper : 'orange'
      for (const segment of found.segments) {
        paths.push({
          path: sweep(segment.rect, range.start + segment.lineIndex),
          label,
          note,
          frameId: note.frameId,
          color: palette[`ink-${tone}`],
          opacity: (note.opacity / 100) * 0.23
        })
      }
    }
  }
  return paths
}

function clip(context, element) {
  const [first, ...rest] = elementCorners(element)
  context.beginPath()
  context.moveTo(first.x, first.y)
  for (const point of rest) {
    context.lineTo(point.x, point.y)
  }
  context.closePath()
  context.clip()
}

export function paintNoteHighlights(
  context,
  paths,
  elements,
  { x, y, scale, zoom = 1, clipFrames = true }
) {
  const frames = clipFrames ? canvasFrameMap(elements) : new Map()
  context.save()
  context.setTransform(scale, 0, 0, scale, x, y)
  for (const mark of paths) {
    const { label, note } = mark
    const opacity = Math.max(0, Math.min(1, (label.fontSize * zoom - 6) / 4))
    if (!opacity) {
      continue
    }
    context.save()
    clip(context, note)
    if (frames.has(mark.frameId)) {
      clip(context, frames.get(mark.frameId))
    }
    context.translate(label.x + label.width / 2, label.y + label.height / 2)
    context.rotate(label.angle)
    context.translate(-label.width / 2, -label.height / 2)
    context.globalAlpha = mark.opacity * opacity
    context.fillStyle = mark.color
    mark.geometry ??= new Path2D(mark.path)
    context.fill(mark.geometry)
    context.restore()
  }
  context.restore()
}

export function addNoteHighlightsToSvg(svg, paths, elements, { x, y, clipFrames = true }) {
  const ns = 'http://www.w3.org/2000/svg'
  const node = (name, attrs) => {
    const el = document.createElementNS(ns, name)
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v))
    }
    return el
  }
  const defs = node('defs', {})
  const frames = clipFrames ? canvasFrameMap(elements) : new Map()
  const group = node('g', {
    transform: `translate(${-x} ${-y})`,
    style: 'mix-blend-mode:multiply',
    'data-note-highlights': ''
  })
  paths.forEach((mark, i) => {
    let holder = group
    for (const [j, element] of [mark.note, frames.get(mark.frameId)].filter(Boolean).entries()) {
      const id = `note-ink-${i}-${j}`
      const clip = node('clipPath', { id })
      clip.append(
        node('polygon', {
          points: elementCorners(element)
            .map((p) => `${p.x},${p.y}`)
            .join(' ')
        })
      )
      defs.append(clip)
      const child = node('g', { 'clip-path': `url(#${id})` })
      holder.append(child)
      holder = child
    }
    const l = mark.label
    holder.append(
      node('path', {
        d: mark.path,
        fill: mark.color,
        opacity: mark.opacity,
        transform: `rotate(${(l.angle * 180) / Math.PI} ${l.x + l.width / 2} ${l.y + l.height / 2}) translate(${l.x} ${l.y})`
      })
    )
  })
  svg.append(defs, group)
}
