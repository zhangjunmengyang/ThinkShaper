import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import type { Editor } from './canvas-engine'

export function attachCanvasCardGestures(
  container: HTMLElement,
  api: ExcalidrawImperativeAPI,
  editor: Editor
): () => void {
  let panning = false
  let zoomEnd: ReturnType<typeof setTimeout> | undefined
  const chromium = /(?:Chrome|Chromium)\//.test(navigator.userAgent)
  const isCard = (target: EventTarget | null): boolean =>
    target instanceof Element && Boolean(target.closest('[data-file-card], [data-mind-map]'))
  const isFrameTitle = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    !target.closest('input, textarea, [contenteditable="true"]') &&
    Boolean(target.closest('[id*="-frame-name-"]'))
  const canvas = (): HTMLCanvasElement | null => container.querySelector('canvas.interactive')
  const wheel = (event: WheelEvent): void => {
    const surface = canvas()
    if (!surface) {
      return
    }
    if (event.target === surface) {
      if (!event.ctrlKey && !event.metaKey) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const previous = editor.getCamera()
      const point = editor.screenToPage({ x: event.clientX, y: event.clientY })
      const viewport = editor.getViewportScreenBounds()
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.h : 1
      // Chromium converts native pinch deltas to CSS pixels before dispatch.
      const density = chromium ? window.devicePixelRatio : 1
      const z = Math.min(
        30,
        Math.max(0.1, previous.z * Math.exp((-event.deltaY * unit * density) / 200))
      )
      editor.setCamera(
        {
          x: (event.clientX - viewport.x) / z - point.x,
          y: (event.clientY - viewport.y) / z - point.y,
          z
        },
        { moving: true }
      )
      clearTimeout(zoomEnd)
      zoomEnd = setTimeout(() => editor.finishCameraMotion(), 150)
      return
    }
    const overChrome =
      event.target instanceof Element &&
      Boolean(event.target.closest('[data-canvas-controls], [data-canvas-tool-dock]'))
    if (
      !event.ctrlKey &&
      !event.metaKey &&
      !isCard(event.target) &&
      !isFrameTitle(event.target) &&
      !overChrome
    ) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    // Chrome must not turn a trackpad pinch over an overlay into page zoom.
    surface.dispatchEvent(new PointerEvent('pointermove', event))
    surface.dispatchEvent(new WheelEvent('wheel', event))
  }
  const pointerDown = (event: PointerEvent): void => {
    panning = false
    const surface = canvas()
    if ((!isCard(event.target) && !isFrameTitle(event.target)) || !surface) {
      return
    }
    const state = api.getAppState()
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
  container.addEventListener('wheel', wheel, { capture: true, passive: false })
  container.addEventListener('pointerdown', pointerDown, true)
  container.addEventListener('click', click, true)
  return () => {
    clearTimeout(zoomEnd)
    container.removeEventListener('wheel', wheel, true)
    container.removeEventListener('pointerdown', pointerDown, true)
    container.removeEventListener('click', click, true)
  }
}
