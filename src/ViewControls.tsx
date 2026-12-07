import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Mouse,
  Touchpad,
  Minus,
  Plus,
  LocateFixed,
  Maximize,
  Minimize,
  MousePointer2,
  Hand,
  ChevronDown,
} from 'lucide-react'
import type { Editor } from './canvas/canvas-engine'
import { focusShapes } from './canvas-commands'
import { overHandle } from './canvas/scene-planes.mjs'

type InputMode = 'mouse' | 'trackpad'
export function ViewControls({
  editor,
  zoom,
  scale,
  focus,
  toggleFocus,
}: {
  editor: Editor | null
  zoom: number
  scale: (f: number) => void
  focus: boolean
  toggleFocus: () => void
}) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<InputMode>(() => {
    const stored = localStorage.getItem('thinkshaper-input')
    return stored === 'mouse' || stored === 'trackpad'
      ? stored
      : /Mac/i.test(navigator.platform)
        ? 'trackpad'
        : 'mouse'
  })
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        ref.current?.querySelector<HTMLElement>('[aria-haspopup]')?.focus()
      }
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', escape)
    }
  }, [open])
  useEffect(() => {
    if (!editor) return
    const el = editor.getContainer()
    const wheel = (e: WheelEvent) => {
      if (
        (e.target as Element).closest(
          'textarea,input,[contenteditable=true],[role=menu]',
        )
      )
        return
      e.preventDefault()
      e.stopImmediatePropagation()
      const c = editor.getCamera(),
        v = editor.getViewportScreenBounds(),
        units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? v.h : 1
      if (mode === 'trackpad' && !e.ctrlKey && !e.metaKey) {
        editor.setCamera({
          x:
            c.x -
            ((e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * units) / c.z,
          y: c.y - ((e.shiftKey && !e.deltaX ? 0 : e.deltaY) * units) / c.z,
          z: c.z,
        })
      } else {
        const z = Math.max(
          0.15,
          Math.min(
            4,
            c.z * Math.exp(-e.deltaY * units * (e.ctrlKey ? 0.012 : 0.002)),
          ),
        )
        editor.setCamera({
          x: c.x + (e.clientX - v.x) * (1 / z - 1 / c.z),
          y: c.y + (e.clientY - v.y) * (1 / z - 1 / c.z),
          z,
        })
      }
    }
    el.addEventListener('wheel', wheel, { passive: false, capture: true })
    return () => el.removeEventListener('wheel', wheel, true)
  }, [mode, editor])
  useEffect(() => {
    if (!editor || mode !== 'mouse') return
    const host = editor.getContainer()
    let pan: {
      id: number
      start: { x: number; y: number }
      camera: ReturnType<Editor['getCamera']>
      target: Element
    } | null = null
    const down = (e: PointerEvent) => {
      if (
        e.button !== 0 ||
        !e.isPrimary ||
        e.shiftKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        editor.api.getAppState().activeTool.type !== 'selection'
      )
        return
      const target = e.target as Element
      if (!target.matches('canvas.interactive') || overHandle(host, e)) return
      const start = { x: e.clientX, y: e.clientY },
        hit = editor.getShapeAtPoint(editor.screenToPage(start))
      if (
        hit &&
        (hit.type !== 'mindmap' ||
          editor.getSelectedShapeIds().includes(hit.id))
      )
        return
      pan = { id: e.pointerId, start, camera: editor.getCamera(), target }
      target.setPointerCapture(e.pointerId)
      target.classList.add('panning-background')
      e.preventDefault()
      e.stopImmediatePropagation()
      host
        .querySelector<HTMLElement>('.excalidraw')
        ?.focus({ preventScroll: true })
    }
    const move = (e: PointerEvent) => {
      if (pan?.id !== e.pointerId) return
      const { camera, start } = pan
      editor.setCamera({
        x: camera.x + (e.clientX - start.x) / camera.z,
        y: camera.y + (e.clientY - start.y) / camera.z,
        z: camera.z,
      })
      e.stopImmediatePropagation()
    }
    const stop = () => {
      const g = pan
      pan = null
      if (!g) return
      g.target.classList.remove('panning-background')
      if (g.target.hasPointerCapture(g.id)) g.target.releasePointerCapture(g.id)
    }
    const end = (e: PointerEvent) => {
      if (e.pointerId !== pan?.id) return
      if (
        e.type === 'pointerup' &&
        Math.hypot(e.clientX - pan.start.x, e.clientY - pan.start.y) < 3
      )
        editor.select()
      stop()
      e.stopImmediatePropagation()
    }
    host.addEventListener('pointerdown', down, true)
    host.addEventListener('pointermove', move, true)
    host.addEventListener('pointerup', end, true)
    host.addEventListener('pointercancel', end, true)
    host.addEventListener('lostpointercapture', end, true)
    window.addEventListener('blur', stop)
    return () => {
      stop()
      host.removeEventListener('pointerdown', down, true)
      host.removeEventListener('pointermove', move, true)
      host.removeEventListener('pointerup', end, true)
      host.removeEventListener('pointercancel', end, true)
      host.removeEventListener('lostpointercapture', end, true)
      window.removeEventListener('blur', stop)
    }
  }, [mode, editor])
  const Gesture = mode === 'mouse' ? Hand : MousePointer2
  const Focus = focus ? Minimize : Maximize
  return (
    <div
      className="view-controls floating"
      ref={ref}
      role="group"
      aria-label="视图控制"
    >
      <button
        className="icon gesture-mode"
        title={mode === 'mouse' ? '鼠标 · 拖动平移' : '触控板 · 拖动框选'}
        aria-label="输入方式"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Gesture />
        <ChevronDown size={10} />
      </button>
      <i />
      <button className="icon" title="缩小" onClick={() => scale(1 / 1.2)}>
        <Minus />
      </button>
      <button
        className="zoom-value"
        title="恢复 100%"
        onClick={() => scale(100 / zoom)}
      >
        {zoom}%
      </button>
      <button className="icon" title="放大" onClick={() => scale(1.2)}>
        <Plus />
      </button>
      <i />
      <button
        className="icon"
        title="定位画布"
        onClick={() => editor && focusShapes(editor)}
      >
        <LocateFixed />
      </button>
      <button
        className="icon"
        title={focus ? '退出沉浸' : '沉浸模式'}
        aria-pressed={focus}
        onClick={toggleFocus}
      >
        <Focus />
      </button>
      {open && (
        <div className="input-menu floating" role="menu" aria-label="输入方式">
          {(['trackpad', 'mouse'] as const).map((value) => {
            const Icon = value === 'mouse' ? Mouse : Touchpad
            return (
              <button
                key={value}
                role="menuitemradio"
                aria-checked={mode === value}
                onClick={() => {
                  setMode(value)
                  editor?.api.setActiveTool({ type: 'selection' })
                  localStorage.setItem('thinkshaper-input', value)
                  setOpen(false)
                }}
              >
                <Icon size={15} />
                <span>
                  {value === 'mouse' ? '鼠标' : '触控板'}
                  <small>
                    {value === 'mouse'
                      ? '拖动平移 · 滚轮缩放 · ⇧ 拖动框选'
                      : '拖动框选 · 双指平移 · 捏合缩放'}
                  </small>
                </span>
                {mode === value && <Check size={14} />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
