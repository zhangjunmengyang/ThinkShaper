import { useEffect, useRef } from 'react'
import { hashElementsVersion } from '@excalidraw/excalidraw'
import type { Editor } from './canvas-engine'
import { canvasPalette } from './canvas-palette'
import { noteHighlightPaths, paintNoteHighlights } from './canvas-note-highlights.mjs'

export function CanvasNoteInk({ dark, editor }: { dark: boolean; editor: Editor }): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) {
      return
    }
    const api = editor.api
    const palette = canvasPalette(editor, dark ? 'dark' : 'light')
    let paths: ReturnType<typeof noteHighlightPaths> = []
    let version = -1,
      frame = 0,
      stamp = ''
    const paint = (): void => {
      frame = 0
      const state = api.getAppState(),
        elements = api.getSceneElements()
      const nextVersion = hashElementsVersion(elements)
      if (version !== nextVersion) {
        paths = noteHighlightPaths(elements, palette, context)
        version = nextVersion
      }
      if (!paths.length) {
        if (canvas.width) {
          canvas.width = 0
          canvas.height = 0
        }
        return
      }
      const bounds = canvas.getBoundingClientRect(),
        ratio = window.devicePixelRatio || 1
      const width = Math.round(bounds.width * ratio),
        height = Math.round(bounds.height * ratio)
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      } else {
        context.clearRect(0, 0, width, height)
      }
      paintNoteHighlights(context, paths, elements, {
        x: state.scrollX * state.zoom.value * ratio,
        y: state.scrollY * state.zoom.value * ratio,
        scale: state.zoom.value * ratio,
        zoom: state.zoom.value,
        clipFrames: state.frameRendering.enabled && state.frameRendering.clip
      })
    }
    const schedule = (): void => {
      if (!frame) {
        frame = requestAnimationFrame(paint)
      }
    }
    const stop = api.onChange((elements, state) => {
      const sceneVersion = hashElementsVersion(elements)
      if (sceneVersion === version && !paths.length) return
      const next = `${sceneVersion}:${state.scrollX}:${state.scrollY}:${state.zoom.value}:${state.frameRendering.enabled}:${state.frameRendering.clip}`
      if (next !== stamp) {
        stamp = next
        schedule()
      }
    })
    const observer = new ResizeObserver(schedule)
    observer.observe(canvas)
    const fonts = (): void => {
      version = -1
      schedule()
    }
    document.fonts.addEventListener('loadingdone', fonts)
    schedule()
    return () => {
      stop()
      observer.disconnect()
      cancelAnimationFrame(frame)
      document.fonts.removeEventListener('loadingdone', fonts)
    }
  }, [editor, dark])
  return (
    <canvas
      ref={ref}
      data-canvas-note-ink=""
      data-dark={dark ? '' : undefined}
      aria-hidden="true"
    />
  )
}
