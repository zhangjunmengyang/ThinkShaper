import { restoreElements } from '@excalidraw/excalidraw'

// Legacy text stored the box width without the native renderer's wrapped lines.
export function layoutFixedCanvasText(elements) {
  const fixed = elements.filter(
    (e) => e.type === 'text' && !e.containerId && !e.customData?.rightooLabel && !e.autoResize
  )
  if (!fixed.length) {
    return elements
  }
  const measured = new Map(
    restoreElements(
      fixed.map((e) => ({ ...e, text: e.originalText ?? e.text })),
      null,
      { repairBindings: true, refreshDimensions: true }
    ).map((e) => [e.id, e])
  )
  return elements.map((e) => {
    const next = measured.get(e.id)
    if (!next || (e.text === next.text && e.height === next.height)) {
      return e
    }
    return { ...e, text: next.text, height: next.height }
  })
}
