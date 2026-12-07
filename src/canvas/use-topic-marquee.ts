import { useCallback, useEffect, useRef, useState } from 'react'
import type { Editor } from './canvas-engine'
import {
  branchIds,
  layoutMindMap,
  mindMapUpdate,
  type Topic,
} from './canvas-mind-map'

type Picks = ReadonlyMap<string, string[]>
const empty: Picks = new Map()

export function useTopicMarquee(editor: Editor) {
  const [picks, setPicks] = useState<Picks>(empty)
  const current = useRef(empty)
  const publish = useCallback((next: Picks) => {
    const prev = current.current
    if (
      prev.size === next.size &&
      [...next].every(
        ([key, ids]) =>
          ids.length === prev.get(key)?.length &&
          ids.every((id, i) => id === prev.get(key)?.[i]),
      )
    )
      return
    current.current = next
    setPicks(next)
  }, [])
  const clear = useCallback(() => publish(empty), [publish])
  const remove = useCallback(
    (snapshot: Picks = current.current) => {
      if (!snapshot.size || editor.getInstanceState().isReadonly) return false
      const whole = editor
        .getSelectedShapeIds()
        .filter((id) => !editor.getShape(id)?.isLocked)
      editor.run(() => {
        for (const [id, ids] of snapshot) {
          const shape = editor.getShape(id)
          if (
            !shape ||
            shape.isLocked ||
            shape.type !== 'mindmap' ||
            whole.includes(id)
          )
            continue
          const topics = shape.props.topics as Topic[]
          const children = new Set(
            topics.filter((t) => t.parent).map((t) => t.id),
          )
          const removed = branchIds(
            topics,
            ids.filter((key) => children.has(key)),
          )
          if (removed.size)
            editor.updateShape(
              mindMapUpdate(
                shape,
                topics.filter((t) => !removed.has(t.id)),
                layoutMindMap(topics),
              ),
            )
        }
        if (whole.length) editor.deleteShapes(whole)
      })
      clear()
      return true
    },
    [editor, clear],
  )

  useEffect(() => {
    const host = editor.getContainer()
    let base = empty
    let start: { x: number; y: number; pointer: number } | undefined
    let sawBox = false,
      released = false
    let candidates:
      | {
          map: string
          topic: string
          left: number
          right: number
          top: number
          bottom: number
        }[]
      | undefined
    const down = (e: PointerEvent) => {
      const target = e.target as Element
      start =
        target.matches('canvas.interactive') && e.button === 0
          ? {
              ...editor.screenToPage({ x: e.clientX, y: e.clientY }),
              pointer: e.pointerId,
            }
          : undefined
      sawBox = false
      released = false
      // A second click on a highlighted branch starts a branch drag or opens its menu.
      if (target.closest('[data-topic][aria-selected="true"],.board-context'))
        return
      base = e.shiftKey && host.contains(target) ? current.current : empty
      if (!base.size) clear()
      candidates = undefined
    }
    function hitTest(box: {
      x: number
      y: number
      width: number
      height: number
    }) {
      // Use the actual rendered positions once per gesture, including rotations and zoom.
      candidates ??= Array.from(
        host.querySelectorAll<SVGRectElement>(
          '[data-mind-map][data-interactive] [data-topic]:not([data-hidden],[data-root]) > .mind-map-face',
        ),
        (face) => {
          const bounds = face.getBoundingClientRect()
          const min = editor.screenToPage({ x: bounds.left, y: bounds.top })
          const max = editor.screenToPage({ x: bounds.right, y: bounds.bottom })
          return {
            map: face
              .closest('[data-mind-map]')!
              .getAttribute('data-mind-map')!,
            topic: face.parentElement!.getAttribute('data-topic')!,
            left: min.x,
            top: min.y,
            right: max.x,
            bottom: max.y,
          }
        },
      )
      const x2 = box.x + box.width,
        y2 = box.y + box.height
      const next = new Map([...base].map(([id, ids]) => [id, new Set(ids)]))
      for (const point of candidates) {
        if (
          point.right < Math.min(box.x, x2) ||
          point.left > Math.max(box.x, x2) ||
          point.bottom < Math.min(box.y, y2) ||
          point.top > Math.max(box.y, y2)
        )
          continue
        const ids = next.get(point.map) ?? new Set<string>()
        ids.add(point.topic)
        next.set(point.map, ids)
      }
      for (const id of editor.getSelectedShapeIds()) next.delete(id)
      publish(new Map([...next].map(([id, ids]) => [id, [...ids]])))
    }
    const stop = editor.api.onChange(() => {
      const state = editor.api.getAppState(),
        box = state.selectionElement
      if (state.activeTool.type !== 'selection' || state.viewModeEnabled) {
        clear()
        start = undefined
        return
      }
      if (!box || !start || released) return
      sawBox = true
      if (Math.abs(box.width * box.height) < 1) return
      hitTest(box)
    })
    const up = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.pointer) return
      const state = editor.api.getAppState()
      if (
        (!sawBox && !state.selectionElement) ||
        state.selectedElementsAreBeingDragged ||
        state.resizingElement ||
        state.activeTool.type !== 'selection'
      )
        return
      if (!e.altKey) {
        const end = editor.screenToPage({ x: e.clientX, y: e.clientY })
        if (Math.hypot(end.x - start.x, end.y - start.y) * state.zoom.value < 3)
          return
        candidates = undefined
        hitTest({
          x: start.x,
          y: start.y,
          width: end.x - start.x,
          height: end.y - start.y,
        })
      }
      released = true
    }
    const cancel = () => {
      if (start && sawBox && !released) publish(base)
      start = undefined
      candidates = undefined
    }

    const key = (e: KeyboardEvent) => {
      const target = e.target as Element
      if (
        !current.current.size ||
        e.isComposing ||
        target.closest('input,textarea,[contenteditable=true]') ||
        !(host.contains(target) || target === document.body)
      )
        return
      if (e.key === 'Escape') {
        clear()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (!e.repeat) remove()
      }
    }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', cancel, true)
    window.addEventListener('blur', cancel)
    window.addEventListener('keydown', key, true)
    return () => {
      stop()
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', cancel, true)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('keydown', key, true)
    }
  }, [editor, clear, publish, remove])
  return { picks, clear, remove }
}
