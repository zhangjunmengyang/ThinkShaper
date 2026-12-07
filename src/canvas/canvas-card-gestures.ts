import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { flushSync } from 'react-dom'

export function attachCanvasCardGestures(
  container: HTMLElement,
  api: ExcalidrawImperativeAPI
): () => void {
  let panning = false
  const isCard = (target: EventTarget | null): boolean =>
    target instanceof Element && Boolean(target.closest('[data-file-card], [data-mind-map]'))
  const isFrameTitle = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    !target.closest('input, textarea, [contenteditable="true"]') &&
    Boolean(target.closest('[id*="-frame-name-"]'))
  const canvas = (): HTMLCanvasElement | null => container.querySelector('canvas.interactive')
  const pointerDown = (event: PointerEvent): void => {
    panning = false
    const surface = canvas()
    if ((!isCard(event.target) && !isFrameTitle(event.target)) || !surface) {
      return
    }
    const state = api.getAppState()
    if (event.button === 0 && event.isPrimary && !state.viewModeEnabled &&
        state.activeTool.type === 'frame' && isCard(event.target)) {
      flushSync(() => api.setActiveTool({ type: 'selection' }))
      return
    }
    if (
      event.button !== 1 &&
      state.activeTool.type !== 'hand' &&
      !state.viewModeEnabled &&
      surface.style.cursor !== 'grab'
    ) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    surface.dispatchEvent(new PointerEvent('pointerdown', event))
    panning = true
  }
  const click = (event: MouseEvent): void => {
    if (panning && event.detail > 0 && isCard(event.target)) {
      event.preventDefault()
      event.stopPropagation()
    }
    panning = false
  }
  container.addEventListener('pointerdown', pointerDown, true)
  container.addEventListener('click', click, true)
  return () => {
    container.removeEventListener('pointerdown', pointerDown, true)
    container.removeEventListener('click', click, true)
  }
}
