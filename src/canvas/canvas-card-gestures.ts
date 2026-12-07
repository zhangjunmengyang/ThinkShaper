import { flushSync } from 'react-dom'
import type { Editor } from './canvas-engine'

export function attachCanvasCardGestures(
  container: HTMLElement,
  editor: Editor,
): () => void {
  const api = editor.api
  let panning = false
  let filePress:
    | { start: PointerEvent; object: HTMLElement; id: string }
    | undefined
  let movedFile = false
  const isCard = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    Boolean(target.closest('[data-file-card], [data-mind-map]'))
  const isFrameTitle = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    !target.closest('input, textarea, [contenteditable="true"]') &&
    Boolean(target.closest('[id*="-frame-name-"]'))
  const canvas = (): HTMLCanvasElement | null =>
    container.querySelector('canvas.interactive')
  const pointerDown = (event: PointerEvent): void => {
    panning = false
    cancelFile()
    movedFile = false
    const surface = canvas()
    if ((!isCard(event.target) && !isFrameTitle(event.target)) || !surface) {
      return
    }
    const state = api.getAppState()
    if (
      event.button === 0 &&
      event.isPrimary &&
      !state.viewModeEnabled &&
      state.activeTool.type === 'frame' &&
      isCard(event.target)
    ) {
      flushSync(() => api.setActiveTool({ type: 'selection' }))
    }
    if (
      event.button !== 1 &&
      state.activeTool.type !== 'hand' &&
      !state.viewModeEnabled &&
      surface.style.cursor !== 'grab'
    ) {
      if (
        event.button === 0 &&
        event.isPrimary &&
        !event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        event.target instanceof Element &&
        !event.target.closest('input,textarea,[contenteditable=true]')
      ) {
        const world = event.target.closest<HTMLElement>('.map-world')
        if (world?.dataset.elementId)
          editor.pickUp(world.dataset.elementId, false)
        if (event.target.closest('[data-media-control]')) return
        const file = event.target.closest<HTMLElement>('[data-file-card]')
        const object = file?.closest<HTMLElement>('.map-object')
        if (file && object && world?.dataset.elementId) {
          const raw = world.dataset.elementId
          const id = raw.startsWith('shape:') ? raw : 'shape:' + raw
          if (
            !editor.getShape(id)?.isLocked &&
            !editor.getInstanceState().isReadonly
          ) {
            filePress = { start: event, object, id }
            file.setPointerCapture(event.pointerId)
          }
        }
      }
      return
    }
    event.preventDefault()
    event.stopPropagation()
    surface.dispatchEvent(new PointerEvent('pointerdown', event))
    panning = true
  }
  function moveFile(event: PointerEvent) {
    if (!filePress || filePress.start.pointerId !== event.pointerId) return
    const { start, object } = filePress
    const dx = event.clientX - start.clientX,
      dy = event.clientY - start.clientY
    if (Math.hypot(dx, dy) < 4 && !movedFile) return
    movedFile = true
    const z = editor.getZoomLevel()
    object.style.translate = `${dx / z}px ${dy / z}px`
  }
  function cancelFile() {
    if (filePress) filePress.object.style.removeProperty('translate')
    filePress = undefined
  }
  function endFile(event: PointerEvent) {
    if (!filePress || filePress.start.pointerId !== event.pointerId) return
    const { id, start } = filePress
    const shape = editor.getShape(id)
    try {
      if (
        !movedFile ||
        !shape ||
        shape.isLocked ||
        editor.getInstanceState().isReadonly
      )
        return
      const parent = editor.getShape(shape.parentId)
      const point = (e: PointerEvent) => {
        const p = editor.screenToPage({ x: e.clientX, y: e.clientY })
        return parent ? editor.getPointInShapeSpace(parent, p) : p
      }
      const a = point(start),
        b = point(event)
      editor.updateShape({
        id,
        type: shape.type,
        x: shape.x + b.x - a.x,
        y: shape.y + b.y - a.y,
      })
      editor.select(id)
    } finally {
      cancelFile()
    }
  }
  const click = (event: MouseEvent): void => {
    if ((panning || movedFile) && event.detail > 0 && isCard(event.target)) {
      event.preventDefault()
      event.stopPropagation()
    }
    panning = false
  }
  container.addEventListener('pointerdown', pointerDown, true)
  container.addEventListener('click', click, true)
  window.addEventListener('pointermove', moveFile, true)
  window.addEventListener('pointerup', endFile)
  window.addEventListener('pointercancel', cancelFile)
  window.addEventListener('blur', cancelFile)
  let nativePick: string | undefined
  let attached = true
  const stopPicking = api.onPointerDown((tool, pointer, event) => {
    nativePick = undefined
    const hit = pointer.hit.element
    if (
      tool.type === 'selection' &&
      hit &&
      !pointer.resize.isResizing &&
      event.button === 0 &&
      event.isPrimary &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      nativePick = hit.id
      editor.pickUp(hit.id, true)
    }
  })
  const stopDrop = api.onPointerUp(() => {
    const id = nativePick
    nativePick = undefined
    // The native drop may reinsert a shape beside a frame while assigning its
    // membership. Reconcile that final order after the same pointer event.
    if (id) queueMicrotask(() => { if (attached) editor.pickUp(id, true) })
  })
  return () => {
    attached = false
    cancelFile()
    stopDrop()
    stopPicking()
    window.removeEventListener('pointermove', moveFile, true)
    window.removeEventListener('pointerup', endFile)
    window.removeEventListener('pointercancel', cancelFile)
    window.removeEventListener('blur', cancelFile)
    container.removeEventListener('pointerdown', pointerDown, true)
    container.removeEventListener('click', click, true)
  }
}
