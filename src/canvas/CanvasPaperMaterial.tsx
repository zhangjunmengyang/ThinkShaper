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
    const api = editor.api
    let frame = 0
    let version: number | undefined
    let regions: Editor['elements'] = api.getSceneElements().filter(e => e.type === 'frame' && e.opacity > 0)
    let backgroundDirty = true
    let previousView = ''
    const lift = new PaperLift()
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let lastDragged = ''
    const materials = canvasPalette(editor, 'light')
    const ink = materials.ink
    const palette = canvasPalette(editor, dark ? 'dark' : 'light')
    const paint = (): void => {
      frame = 0
      const elevation = lift.sample(performance.now())
      canvas.dataset.paperLift = elevation.values.size ? 'raised' : 'resting'
      if (backgroundDirty) {
        backgroundDirty = false
        const state = api.getAppState()
        if (regions.length && state.frameRendering.enabled) {
          const bounds = canvas.getBoundingClientRect()
          const ratio = window.devicePixelRatio || 1
          const width = Math.round(bounds.width * ratio), height = Math.round(bounds.height * ratio)
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width
            canvas.height = height
          } else {
            context.clearRect(0, 0, width, height)
          }
          const scale = state.zoom.value * ratio
          paintCanvasRegions(context, regions, { x: state.scrollX * scale, y: state.scrollY * scale, scale, palette })
        } else if (canvas.width) {
          canvas.width = 0
          canvas.height = 0
        }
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
      const stamp = hashElementsVersion(elements)
      const changed = stamp !== version
      if (changed) {
        version = stamp
        regions = elements.filter(e => !e.isDeleted && e.type === 'frame' && e.opacity > 0)
      }
      const view = `${state.scrollX}:${state.scrollY}:${state.zoom.value}:${state.frameRendering.enabled}`
      if ((changed || previousView !== view) && (regions.length || canvas.width)) {
        backgroundDirty = true
        schedule()
      }
      previousView = view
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
    const observer = new ResizeObserver(() => { backgroundDirty = true; schedule() })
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
