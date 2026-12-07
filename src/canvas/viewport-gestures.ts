import { flushSync } from 'react-dom'
import { cameraPreview } from './camera-preview'
import type { Editor } from './canvas-engine'

type Camera = ReturnType<Editor['getCamera']>
type MacGesture = Event & { scale?: number; clientX?: number; clientY?: number }

const clampZoom = (z: number) => Math.max(0.15, Math.min(4, z))

export function attachViewportGestures(
  editor: Editor,
  mode: 'mouse' | 'trackpad',
  showZoom: (zoom: number) => void,
) {
  const host = editor.getContainer()
  let pending: Camera | undefined
  let bounds: ReturnType<Editor['getViewportScreenBounds']> | undefined
  let frame = 0
  let idle = 0
  let pinch:
    | {
        scale: number
        zoom: number
        anchorX: number
        anchorY: number
        x: number
        y: number
      }
    | undefined
  const viewport = () => (bounds ??= editor.getViewportScreenBounds())
  let preview: ReturnType<typeof cameraPreview>
  let displayed: Camera | undefined
  const commit = (camera: Camera, moving: boolean) => {
    preview?.clear()
    preview = undefined
    // Switch all native and DOM layers to the same camera before the browser paints.
    flushSync(() => editor.setCamera(camera, { moving }))
  }
  const flush = () => {
    frame = 0
    if (pending) {
      commit(pending, true)
      displayed = pending
      pending = undefined
    }
    if (displayed) showZoom(Math.round(displayed.z * 100))
  }
  const settle = () => {
    cancelAnimationFrame(frame)
    frame = 0
    const final = pending ?? displayed
    if (final) commit(final, false)
    pending = displayed = undefined
    bounds = undefined
    editor.finishCameraMotion()
  }
  const queue = (camera: Camera) => {
    const v = viewport()
    preview ??= cameraPreview(editor, v.w, v.h)
    // CSS writes can join the next compositor transaction immediately. Batch
    // only the expensive backing repaint and the React zoom label to a frame.
    if (preview?.draw(camera)) {
      displayed = camera
      pending = undefined
    } else {
      pending = camera
    }
    if (!frame) frame = requestAnimationFrame(flush)
    clearTimeout(idle)
    idle = window.setTimeout(settle, 120)
  }
  const isEditorInput = (el: Element) =>
    !!el.closest(
      'textarea,input,[contenteditable=true],[role=menu],button:not(.file-card)',
    )
  // Preserve the world point underneath the gesture even when its center moves.
  const capture = (e: Event) => {
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  const wheel = (e: WheelEvent) => {
    if (!(e.target instanceof Element) || isEditorInput(e.target)) return
    capture(e)
    if (pinch) return
    const c = pending ?? displayed ?? editor.getCamera()
    const v = viewport()
    const units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? v.h : 1
    if (mode === 'trackpad' && !e.ctrlKey && !e.metaKey) {
      const horizontal = e.shiftKey && !e.deltaX
      queue({
        x: c.x - ((horizontal ? e.deltaY : e.deltaX) * units) / c.z,
        y: c.y - ((horizontal ? 0 : e.deltaY) * units) / c.z,
        z: c.z,
      })
    } else {
      const z = clampZoom(
        c.z * Math.exp(-e.deltaY * units * (e.ctrlKey ? 0.012 : 0.002)),
      )
      queue({
        x: c.x + (e.clientX - v.x) * (1 / z - 1 / c.z),
        y: c.y + (e.clientY - v.y) * (1 / z - 1 / c.z),
        z,
      })
    }
  }
  const start = (e: MacGesture) => {
    // Touchscreens have native pointer-pair handling in the canvas engine.
    if (navigator.maxTouchPoints > 1) return
    const x = e.clientX,
      y = e.clientY
    const target =
      e.target instanceof Element && host.contains(e.target)
        ? e.target
        : x != null && y != null
          ? document.elementFromPoint(x, y)
          : null
    if (!target || !host.contains(target) || isEditorInput(target)) return
    capture(e)
    const c = pending ?? displayed ?? editor.getCamera(),
      v = viewport()
    const px = x ?? v.x + v.w / 2,
      py = y ?? v.y + v.h / 2
    pinch = {
      scale: e.scale || 1,
      zoom: c.z,
      x: px,
      y: py,
      anchorX: (px - v.x) / c.z - c.x,
      anchorY: (py - v.y) / c.z - c.y,
    }
  }
  const change = (e: MacGesture) => {
    if (!pinch) return
    capture(e)
    if (!e.scale || !Number.isFinite(e.scale)) return
    const v = viewport(),
      z = clampZoom((pinch.zoom * e.scale) / pinch.scale)
    // WebKit can omit the center in the final gesture event.
    if (e.type !== 'gestureend' || e.clientX || e.clientY) {
      pinch.x = e.clientX ?? pinch.x
      pinch.y = e.clientY ?? pinch.y
    }
    queue({
      x: (pinch.x - v.x) / z - pinch.anchorX,
      y: (pinch.y - v.y) / z - pinch.anchorY,
      z,
    })
  }
  const end = (e: MacGesture) => {
    if (!pinch) return
    change(e)
    pinch = undefined
    clearTimeout(idle)
    settle()
  }
  const reset = () => {
    pinch = undefined
    clearTimeout(idle)
    settle()
  }
  const options = { capture: true, passive: false }
  host.addEventListener('wheel', wheel, options)
  document.addEventListener('gesturestart', start, options)
  document.addEventListener('gesturechange', change, options)
  document.addEventListener('gestureend', end, options)
  const interrupt = () => {
    if (pending || displayed) reset()
  }
  const stopEdits = editor.store.listen(interrupt, { scope: 'document' })
  const inputs = [
    'pointerdown',
    'keydown',
    'contextmenu',
    'pagehide',
    'visibilitychange',
  ] as const
  for (const type of inputs) window.addEventListener(type, interrupt, true)
  window.addEventListener('resize', reset)
  window.addEventListener('blur', reset)
  return () => {
    host.removeEventListener('wheel', wheel, true)
    document.removeEventListener('gesturestart', start, true)
    document.removeEventListener('gesturechange', change, true)
    document.removeEventListener('gestureend', end, true)
    stopEdits()
    for (const type of inputs) window.removeEventListener(type, interrupt, true)
    window.removeEventListener('resize', reset)
    window.removeEventListener('blur', reset)
    cancelAnimationFrame(frame)
    clearTimeout(idle)
    preview?.clear()
    if (!editor.disposed && (pending || displayed)) {
      editor.setCamera((pending ?? displayed)!)
      editor.finishCameraMotion()
    }
  }
}
