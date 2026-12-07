import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'

export function attachCanvasTitleDetail(
  container: HTMLElement,
  api: ExcalidrawImperativeAPI
): () => void {
  let frame = 0
  const paint = (): void => {
    frame = 0
    const state = api.getAppState()
    const frames = new Map(
      api
        .getSceneElements()
        .filter((element) => element.type === 'frame')
        .map((element) => [element.id, element])
    )
    for (const label of container.querySelectorAll<HTMLElement>('[id*="-frame-name-"]')) {
      const id = label.id.slice(label.id.indexOf('-frame-name-') + '-frame-name-'.length)
      const element = frames.get(id)
      if (!element) {
        continue
      }
      const width = element.width * state.zoom.value
      label.style.setProperty('--canvas-frame-title-width', `${width}px`)
      label.style.setProperty(
        '--canvas-frame-title-opacity',
        String(Math.max(0, Math.min(1, (width - 24) / 24)))
      )
      label.title = element.name || ''
      label.dataset.canvasTitleEditing = String(state.editingFrame === id)
    }
    container.dataset.canvasDetail = state.zoom.value < 0.55 ? 'overview' : 'reading'
  }
  const schedule = (): void => {
    if (!frame) {
      frame = requestAnimationFrame(paint)
    }
  }
  const unsubscribe = api.onChange(schedule)
  schedule()
  return () => {
    unsubscribe()
    cancelAnimationFrame(frame)
  }
}
