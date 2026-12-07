import { getCommonBounds } from '@excalidraw/excalidraw'
import type { Editor } from './canvas-engine'
import { isCanvasCard } from './scene-planes.mjs'

type Camera = ReturnType<Editor['getCamera']>
type Rect = [number, number, number, number]

const geometry = new WeakMap<Editor, { revision?: number; boxes?: Rect[] }>()

function nativeBounds(editor: Editor) {
  const revision = editor.documentStamp
  const cached = geometry.get(editor)
  if (cached && cached.revision === revision) return cached.boxes
  const elements = editor.api.getSceneElements().filter((e) => !isCanvasCard(e))
  const boxes = elements.some(
    (e) => e.type === 'embeddable' || e.type === 'iframe',
  )
    ? undefined
    : elements.map((e) => getCommonBounds([e]) as Rect)
  geometry.set(editor, { revision, boxes })
  return boxes
}

function pageRect(c: Camera, w: number, h: number): Rect {
  return [-c.x, -c.y, w / c.z - c.x, h / c.z - c.y]
}

// While the backing bitmap has all the pixels needed for the next view, move
// it in the compositor. If a previously clipped object comes into view, let the
// renderer paint it before showing that camera position.
export function cameraPreview(editor: Editor, w: number, h: number) {
  const host = editor.getContainer()
  const base = editor.getCamera()
  const revision = editor.documentStamp
  const backing = pageRect(base, w, h)
  const clipped: Rect[] = []
  const scene = host.querySelector<HTMLElement>('.scene-planes')
  const state = editor.api.getAppState()
  if (
    !scene ||
    state.editingTextElement ||
    state.selectedElementsAreBeingDragged ||
    state.editingFrame ||
    state.resizingElement ||
    state.newElement
  )
    return
  const margin = 30 / base.z
  const boxes = nativeBounds(editor)
  if (!boxes) return
  for (const [l, t, r, b] of boxes) {
    const box: Rect = [l - margin, t - margin, r + margin, b + margin]
    if (
      box[0] < backing[0] ||
      box[1] < backing[1] ||
      box[2] > backing[2] ||
      box[3] > backing[3]
    )
      clipped.push(box)
  }
  const layers = [
    ...host.querySelectorAll<HTMLCanvasElement>(
      'canvas.static,canvas[data-scene-plane],canvas.scene-interaction-overlay,[data-canvas-paper-material],[data-canvas-note-ink]',
    ),
  ].filter((c) => c.width && c.height)
  const labels = [
    ...host.querySelectorAll<HTMLElement>('[data-region-title]'),
  ].map((label) => ({
    label,
    x: parseFloat(label.style.left),
    y: h - parseFloat(label.style.bottom),
  }))
  let active = false
  return {
    draw(c: Camera) {
      const s = c.z / base.z
      if (revision !== editor.documentStamp || s < 0.8 || s > 1.25) return false
      const view = pageRect(c, w, h)
      for (const [l, t, r, b] of clipped) {
        const left = Math.max(l, view[0]),
          top = Math.max(t, view[1]),
          right = Math.min(r, view[2]),
          bottom = Math.min(b, view[3])
        if (
          left < right &&
          top < bottom &&
          (left < backing[0] ||
            top < backing[1] ||
            right > backing[2] ||
            bottom > backing[3])
        )
          return false
      }
      if (!active) {
        active = true
        host.dataset.cameraPreview = ''
      }
      const dx = (c.x - base.x) * c.z,
        dy = (c.y - base.y) * c.z
      const transform = `translate3d(${dx}px,${dy}px,0) scale(${s})`
      for (const layer of layers) layer.style.transform = transform
      for (const { label, x, y } of labels) {
        label.style.translate = `${dx + x * (s - 1)}px ${dy + y * (s - 1)}px`
      }
      scene.style.setProperty(
        '--scene-camera',
        `translate3d(${c.x * c.z}px,${c.y * c.z}px,0) scale(${c.z})`,
      )
      return true
    },
    clear() {
      if (!active) return
      active = false
      for (const layer of layers) layer.style.removeProperty('transform')
      for (const { label } of labels) label.style.removeProperty('translate')
      delete host.dataset.cameraPreview
      // A round trip can end on the original camera without a native change event.
      scene.style.setProperty(
        '--scene-camera',
        `translate(${base.x * base.z}px,${base.y * base.z}px) scale(${base.z})`,
      )
    },
  }
}
