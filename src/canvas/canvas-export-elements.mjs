import { noteCoverLabels } from './note-cover-labels.mjs'
import { mindMapExportFile } from './canvas-mind-map-export'
import { convertToExcalidrawElements } from '@excalidraw/excalidraw'

// Export only already-rendered text. Never resolve a source path or fetch a file here.
// The preview makes this bounded, static document rendition visible before download.
export function exportCanvasElements(elements, container, palette, files) {
  const cards = new Map(
    [...container.querySelectorAll('[data-file-card]')].map((node) => [node.dataset.shapeId, node])
  )
  const measure = document.createElement('canvas').getContext('2d')
  const bound = new Map(elements.filter(e => e.containerId).map(e => [e.containerId, e]))
  const covers = new Map()
  for (const element of elements) {
    const labels = noteCoverLabels(element, bound.get(element.id))
    if (labels) covers.set(element.id, labels)
  }
  return elements.flatMap((element) => {
    if (covers.has(element.containerId)) return []
    if (covers.has(element.id)) return [
      { ...element, customData: { thinkshaperPaper: true }, boundElements: element.boundElements?.filter(b => b.type !== 'text') },
      ...covers.get(element.id),
    ]
    const shape = element.customData?.rightoo?.shape
    if (shape?.type === 'mindmap') {
      const fileId = `mindmap-${element.id}`
      files[fileId] = mindMapExportFile(fileId, shape.props.topics, palette)
      return [
        {
          ...element,
          type: 'image',
          fileId,
          scale: [1, 1],
          status: 'saved',
          crop: null,
          link: null,
          customData: undefined
        }
      ]
    }
    if (element.type !== 'embeddable' || !shape?.meta?.documentCard) {
      return [
        { ...element, customData: shape?.type === 'note' ? { thinkshaperPaper: true } : undefined }
      ]
    }
    const title = String(
      cards.get(element.id)?.querySelector('[data-document-cover-title]')?.textContent ||
        shape.meta.rightooSourceTitle ||
        shape.meta.rightooSource?.path?.split('/').at(-1) ||
        ''
    )
    const loaded =
      cards
        .get(element.id)
        ?.querySelector('[data-document-page] .markdown-body, [data-document-page] pre')
        ?.innerText?.trim() || ''
    const padding = Math.min(32, element.width * 0.12)
    const size = Math.max(4, Math.min(14, element.width / 50))
    const textWidth = Math.max(1, element.width - padding * 2)
    const maxLines = Math.max(1, Math.floor((element.height - padding * 2) / (size * 1.5)))
    const text = wrapText(loaded || title, textWidth, size, maxLines, measure)
    const base = {
      ...element,
      type: 'rectangle',
      link: null,
      customData: { thinkshaperPaper: true },
      boundElements: null,
      roundness: null,
      strokeColor: 'transparent',
      backgroundColor: palette.white,
      fillStyle: 'solid',
      roughness: 0
    }
    if (!text) {
      return [base]
    }
    const [label] = convertToExcalidrawElements([
      {
        type: 'text',
        id: `${element.id}-export-text`,
        x: element.x + padding,
        y: element.y + padding,
        text,
        fontFamily: 2,
        fontSize: size,
        strokeColor: palette.ink,
        lineHeight: 1.5
      }
    ])
    // Rotate the text around the same paper center, without changing scene geometry.
    const dx = label.x + label.width / 2 - (element.x + element.width / 2)
    const dy = label.y + label.height / 2 - (element.y + element.height / 2)
    const cos = Math.cos(element.angle),
      sin = Math.sin(element.angle)
    return [
      base,
      {
        ...label,
        x: element.x + element.width / 2 + dx * cos - dy * sin - label.width / 2,
        y: element.y + element.height / 2 + dx * sin + dy * cos - label.height / 2,
        angle: element.angle,
        frameId: element.frameId,
        opacity: element.opacity
      }
    ]
  })
}

function wrapText(value, width, size, maxLines, measure) {
  if (measure) {
    measure.font = `${size}px Arial, sans-serif`
  }
  const lines = []
  let line = ''
  for (const character of value.slice(0, 12000)) {
    const next = line + character
    if (
      character === '\n' ||
      (line && (measure?.measureText(next).width ?? next.length * size) > width)
    ) {
      lines.push(line)
      line = character === '\n' ? '' : character
      if (lines.length >= maxLines) {
        return lines.join('\n')
      }
    } else {
      line = next
    }
  }
  if (line && lines.length < maxLines) {
    lines.push(line)
  }
  return lines.join('\n')
}
