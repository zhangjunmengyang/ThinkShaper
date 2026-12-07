import type { Editor } from './canvas-engine'
import { noteDocumentZoom } from './note-document-zoom'
import { CanvasDocumentTitleMotion } from './canvas-document-title-motion'

// Project the canvas and paper with Rightoo's camera interpolation. The world
// transform is transient so opening a document never saves a new board camera.
export function canvasDocumentZoom(
  editor: Editor,
  panel: HTMLDialogElement,
  id: string,
  topic?: string,
  alreadyOpen = false,
) {
  const engine = editor.getContainer()
  if (editor.getShape(id)?.type === 'note') return noteDocumentZoom(editor, panel, id, alreadyOpen)
  const escaped = CSS.escape(id)
  const file = engine.querySelector<HTMLElement>(
    `[data-file-card][data-shape-id="${escaped}"],[data-file-card][data-shape-id="${CSS.escape(id.replace(/^shape:/, ''))}"]`,
  )
  const svg = engine.querySelector(`[data-mind-map="${escaped}"]`)
  const face = svg?.querySelector(
    topic
      ? `[data-topic="${CSS.escape(topic)}"] .mind-map-face`
      : '[data-root] .mind-map-face',
  )
  const shape = editor.getShape(id)
  const box = editor.getShapePageBounds(id)
  if (!box || !shape || box.w <= 0) return
  const origin = editor.pageToScreen(box)
  const z = editor.getZoomLevel()
  const rect =
    (file ?? face)?.getBoundingClientRect() ??
    new DOMRect(origin.x, origin.y, box.w * z, box.h * z)
  if (!rect.width || !rect.height) return
  const view = engine.getBoundingClientRect()
  const x = rect.x - view.x,
    y = rect.y - view.y
  const width = panel.offsetWidth,
    height = panel.offsetHeight
  const scale = width / rect.width
  const startHeight = Math.min(height, rect.height * scale)
  panel.dataset.spatialPhase = 'entering'
  const cover = document.createElement('div')
  cover.className = 'document-zoom-cover'
  cover.setAttribute('aria-hidden', 'true')
  cover.inert = true
  let title: CanvasDocumentTitleMotion | undefined
  if (file) {
    const copy = file.cloneNode(true) as HTMLElement
    copy.removeAttribute('data-file-card')
    const movie = file.querySelector('video')
    if (movie) {
      const still = document.createElement('canvas')
      still.width = 320
      still.height = Math.round(320 * (movie.videoHeight || 9) / (movie.videoWidth || 16))
      still.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain'
      if (movie.readyState >= 2) still.getContext('2d')?.drawImage(movie, 0, 0, still.width, still.height)
      copy.querySelector('video')?.replaceWith(still)
    }
    copy.style.cssText = `width:${file.offsetWidth}px;height:${file.offsetHeight}px;transform-origin:0 0;transform:scale(${width / file.offsetWidth});`
    cover.append(copy)
    panel.append(cover)
    const label = copy.querySelector<HTMLElement>('[data-document-cover-title]')
    const heading = panel.querySelector<HTMLElement>('h1')
    if (
      label &&
      heading &&
      label.textContent?.trim() === heading.textContent?.trim()
    )
      title = new CanvasDocumentTitleMotion(panel, label, heading)
  }
  let progress = alreadyOpen ? 1 : 0,
    frame = 0
  let wake: (() => void) | undefined
  const reset = () => {
    engine.style.removeProperty('transform')
    engine.style.removeProperty('transform-origin')
    for (const prop of [
      'transform',
      'transform-origin',
      'clip-path',
      'opacity',
      '--paper-reveal',
    ])
      panel.style.removeProperty(prop)
  }
  function draw(p: number) {
    // Interpolate logarithmic zoom and projected origin, as in camera-journey.
    const zoom = Math.exp(Math.log(scale) * p)
    const blend = Math.abs(scale - 1) < 0.00001 ? p : (zoom - 1) / (scale - 1)
    const px = x * (1 - blend),
      py = y * (1 - blend)
    engine.style.transformOrigin = '0 0'
    engine.style.transform = `translate(${px - x * zoom}px,${py - y * zoom}px) scale(${zoom})`
    panel.style.transformOrigin = '0 0'
    panel.style.transform = `translate(${px + view.x}px,${py + view.y}px) scale(${zoom / scale})`
    panel.style.clipPath = `inset(0 0 ${(height - startHeight) * (1 - p)}px 0)`
    const reveal = Math.max(0, Math.min(1, (p - 0.12) / 0.5))
    panel.style.setProperty('--paper-reveal', String(file ? reveal : 1))
    if (!file) panel.style.opacity = String(reveal)
    title?.update(p)
  }
  function move(opening: boolean) {
    cancelAnimationFrame(frame)
    wake?.()
    const start = progress,
      end = opening ? 1 : 0
    panel.dataset.spatialPhase = opening ? 'entering' : 'leaving'
    if (!opening && title && !title.isHeadingInView()) {
      title.dispose()
      title = undefined
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const duration = reduced ? 0 : Math.max(90, 520 * Math.abs(end - start))
    const time = performance.now()
    return new Promise<void>((resolve) => {
      wake = resolve
      const tick = (now: number) => {
        const t = duration ? Math.min(1, (now - time) / duration) : 1
        progress = start + (end - start) * (1 - (1 - t) ** 3)
        draw(progress)
        if (t < 1) frame = requestAnimationFrame(tick)
        else {
          if (opening) {
            panel.dataset.spatialPhase = 'open'
            reset()
          }
          wake = undefined
          resolve()
        }
      }
      tick(time)
    })
  }
  return {
    move,
    dispose() {
      cancelAnimationFrame(frame)
      wake?.()
      title?.dispose()
      cover.remove()
      reset()
      delete panel.dataset.spatialPhase
    },
  }
}
