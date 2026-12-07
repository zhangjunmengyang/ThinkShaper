import { noteCoverDescription } from './note-document'
import { nativeTextFont } from './excalidraw-text-bounds.mjs'

const cache = new WeakMap()
let measure
function wrappedLines(text, width, max, font) {
  if (!text || !max) return []
  measure ??= document.createElement('canvas').getContext('2d')
  measure.font = font
  const lines = []
  let line = ''
  for (const char of text) {
    if (line && measure.measureText(line + char).width > width) {
      if (lines.length + 1 === max) {
        while (line && measure.measureText(line + '…').width > width) line = Array.from(line).slice(0, -1).join('')
        return [...lines, line + '…']
      }
      lines.push(line)
      line = ''
    }
    line += char
  }
  return [...lines, line]
}

// These are display labels, never extra canvas objects. Both exports and the
// interactive renderer draw them at the paper's own position in the stack.
export function noteCoverLabels(paper, bound) {
  const shape = paper.customData?.rightoo?.shape
  if (shape?.type !== 'note') return null
  const previous = cache.get(paper)
  if (previous && previous.version === paper.version && previous.bound === bound &&
      previous.labelVersion === bound?.version) return previous.labels
  const description = noteCoverDescription(shape.meta)
  let labels = null
  if (description) {
    const size = bound?.fontSize ?? 18, small = size * .68
    const width = Math.max(1, paper.width - Math.min(28, paper.width * .14))
    const height = Math.max(1, paper.height - Math.min(20, paper.height * .12))
    const title = bound?.originalText ?? ''
    const titleRows = wrappedLines(title, width, Math.min(3, Math.max(1, Math.floor((height - small * 1.45) / (size * 1.35)))),
      nativeTextFont({ fontFamily: bound?.fontFamily ?? 2, fontSize: size }))
    const gap = titleRows.length ? size * .42 : 0
    const rows = wrappedLines(description, width, Math.min(3, Math.max(0, Math.floor((height - titleRows.length * size * 1.35 - gap) / (small * 1.45)))),
      nativeTextFont({ fontFamily: 2, fontSize: small }))
    let top = -(titleRows.length * size * 1.35 + gap + rows.length * small * 1.45) / 2
    labels = []
    function append(lines, fontSize, lineHeight, summary) {
      if (!lines.length) return
      const h = lines.length * fontSize * lineHeight
      const dy = top + h / 2
      labels.push({
        ...(bound || paper), id: paper.id + (summary ? ':cover-summary' : ':cover-title'), type: 'text',
        x: paper.x + paper.width / 2 - dy * Math.sin(paper.angle) - width / 2,
        y: paper.y + paper.height / 2 + dy * Math.cos(paper.angle) - h / 2,
        width, height: h, angle: paper.angle, text: lines.join('\n'), originalText: lines.join('\n'),
        textAlign: 'center', verticalAlign: 'top', fontFamily: summary ? 2 : bound?.fontFamily ?? 2,
        fontSize, lineHeight, autoResize: false, strokeColor: bound?.strokeColor || '#302e38',
        opacity: paper.opacity * (summary ? .72 : 1), containerId: null, boundElements: null,
        frameId: paper.frameId, customData: undefined, link: null,
      })
      top += h
    }
    append(titleRows, size, 1.35, false)
    top += gap
    append(rows, small, 1.45, true)
  }
  cache.set(paper, { version: paper.version, bound, labelVersion: bound?.version, labels })
  return labels
}
