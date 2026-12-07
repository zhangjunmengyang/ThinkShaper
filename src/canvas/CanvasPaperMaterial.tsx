import { useEffect, useRef } from 'react'
import { hashElementsVersion } from '@excalidraw/excalidraw'
import type { Editor } from './canvas-engine'
import { canvasPalette } from './canvas-palette'
import { updateElevation } from './scene-planes.mjs'
import { draggingPaperIds, PaperLift } from './canvas-paper-lift'
import { isPaperNote } from './canvas-paper-material.mjs'
import { paintCanvasRegions } from './canvas-region-material.mjs'

export function CanvasPaperMaterial({
  editor,
  dark
}: {
  editor: Editor
  dark: boolean
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) {
      return
    }
    let frame = 0
    let previous = ''
    const lift = new PaperLift()
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let lastDragged = ''
    const api = editor.api
    const materials = canvasPalette(editor, 'light')
    const ink = materials.ink
    const palette = canvasPalette(editor, dark ? 'dark' : 'light')
    const paint = (): void => {
      frame = 0
      const bounds = canvas.getBoundingClientRect()
      const ratio = window.devicePixelRatio || 1
      const state = api.getAppState()
      const elevation = lift.sample(performance.now())
      canvas.dataset.paperLift = elevation.values.size ? 'raised' : 'resting'
      const width = Math.round(bounds.width * ratio)
      const height = Math.round(bounds.height * ratio)
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      } else {
        context.clearRect(0, 0, width, height)
      }
      const projection = {
        x: state.scrollX * state.zoom.value * ratio,
        y: state.scrollY * state.zoom.value * ratio,
        scale: state.zoom.value * ratio
      }
      const elements = api.getSceneElements()
      if (state.frameRendering.enabled) {
        paintCanvasRegions(context, elements, { ...projection, palette })
      }
      if (elevation.moving || elevation.values.size || canvas.dataset.wasRaised) {
        updateElevation(editor.getContainer(), elevation.values, ink)
        if (elevation.values.size) canvas.dataset.wasRaised = '1'
        else delete canvas.dataset.wasRaised
      }
      if (elevation.moving) {
        schedule()
      }
    }
    const schedule = (): void => {
      if (!frame) {
        frame = requestAnimationFrame(paint)
      }
    }
    let pressed: string | undefined
    const setLift = (dragged: Set<string>) => {
      const dragStamp = [...dragged].sort().join(':')
      if (dragStamp !== lastDragged) {
        lastDragged = dragStamp
        lift.target(dragged, performance.now(), reduced.matches)
        schedule()
      }
    }
    const stopPress = api.onPointerDown((tool, pointer, event) => {
      const hit = pointer.hit.element
      if (tool.type !== 'selection' || event.button !== 0 || !event.isPrimary ||
          !hit || hit.locked || pointer.resize.isResizing || !isPaperNote(hit)) return
      pressed = hit.id
      setLift(new Set([pressed]))
    })
    const unsubscribe = api.onChange((elements, state) => {
      const dragged = draggingPaperIds(elements, state)
      if (pressed) dragged.add(pressed)
      setLift(dragged)
      const clipFrames = state.frameRendering.enabled && state.frameRendering.clip
      const stamp = `${hashElementsVersion(elements)}:${state.scrollX}:${state.scrollY}:${state.zoom.value}:${clipFrames}:${state.frameRendering.enabled}`
      if (stamp !== previous) {
        previous = stamp
        schedule()
      }
    })
    const release = (): void => {
      pressed = undefined
      if (!lastDragged) return
      lastDragged = ''
      lift.target(new Set(), performance.now(), reduced.matches)
      schedule()
    }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    window.addEventListener('blur', release)
    const observer = new ResizeObserver(schedule)
    observer.observe(canvas)
    schedule()
    return () => {
      unsubscribe()
      stopPress()
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('blur', release)
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [editor, dark])
  return <canvas ref={ref} data-canvas-paper-material="" aria-hidden="true" />
}
