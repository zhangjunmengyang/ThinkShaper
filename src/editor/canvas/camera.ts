import { useEffect, useRef, useState } from 'react'
import type { Camera } from './layout'

export const overscan = (width: number) => (width < 820 ? 152 : 230)
const origin = { x: 0, y: 0, z: 1 }
const clamp = (z: number) => Math.max(0.08, Math.min(5, z))
type Motion = { from: Camera; to: Camera; start: number; duration: number }
type MacGesture = Event & { scale: number; clientX: number; clientY: number }

export function useCamera(
  size: { w: number; h: number },
  dive: (id: string, from: Camera) => void,
) {
  const onDive = useRef(dive)
  onDive.current = dive
  const dense = useRef(false)
  const container = useRef<HTMLDivElement>(null)
  const world = useRef<HTMLDivElement>(null)
  const percent = useRef<HTMLButtonElement>(null)
  const camera = useRef(origin)
  const [cam, paint] = useState(origin)
  const [compact, showPreview] = useState(false)
  const level = useRef(false)
  const [nativeZoom, setZoom] = useState(false)
  const viewport = useRef({ size, dense, cam })
  viewport.current = { size, dense, cam }
  const raf = useRef(0)
  const animation = useRef<Motion | null>(null)
  const idle = useRef(0)

  function render(now: number) {
    raf.current = 0
    const move = animation.current
    if (move) {
      const t = Math.min(1, Math.max(0, (now - move.start) / move.duration))
      const p = 1 - Math.pow(1 - t, 3)
      const { from: a, to: b } = move
      // Interpolate scale logarithmically, conserving the gesture anchor.
      const z = a.z * Math.pow(b.z / a.z, p)
      const m = Math.abs(b.z - a.z) < 1e-6 ? p : (z - a.z) / (b.z - a.z)
      camera.current = t === 1 ? b : { x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m, z }
      if (t === 1) animation.current = null
      else raf.current = requestAnimationFrame(render)
    }
    const { x, y, z } = camera.current
    // Two thresholds avoid flickering at the transition during a pinch.
    const preview = level.current ? z < 0.98 : z < 0.88
    if (preview !== level.current) {
      level.current = preview
      showPreview(preview)
    }
    if (world.current) {
      world.current.style.willChange = animation.current || !move ? 'transform' : 'auto'
      world.current.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')'
    }
    const label = Math.round(z * 100) + '%'
    if (percent.current && percent.current.textContent !== label)
      percent.current.textContent = label
    // The DOM includes a margin around the viewport. Reconcile only
    // when a new edge approaches that margin, or when motion has settled.
    const {
      cam: prev,
      size: { w, h },
      dense,
    } = viewport.current
    const k = prev.z / z
    const dx = prev.x - x * k,
      dy = prev.y - y * k
    if (
      dense.current ||
      Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dx + w * (k - 1)), Math.abs(dy + h * (k - 1))) >
        overscan(w) * 0.52 ||
      (move && !animation.current)
    )
      paint(camera.current)
    if (!raf.current) {
      window.clearTimeout(idle.current)
      idle.current = window.setTimeout(() => {
        if (!animation.current) {
          if (world.current) world.current.style.willChange = 'auto'
          paint(camera.current)
        }
      }, 90)
    }
  }
  function schedule() {
    if (!raf.current) raf.current = requestAnimationFrame(render)
  }
  function stop() {
    animation.current = null
  }
  function setCamera(c: Camera) {
    stop()
    camera.current = c
    schedule()
  }
  function fly(to: Camera, duration = 290) {
    setZoom(true)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setCamera(to)
      return
    }
    animation.current = { from: camera.current, to, start: performance.now(), duration }
    schedule()
  }
  function zoom(ratio: number, x = size.w / 2, y = size.h / 2, animate = true) {
    const c = (animate && animation.current?.to) || camera.current
    const z = ratio === 0 ? 1 : clamp(c.z * ratio)
    const to = { x: x - ((x - c.x) * z) / c.z, y: y - ((y - c.y) * z) / c.z, z }
    setZoom(true)
    if (animate) fly(to, 190)
    else setCamera(to)
  }
  useEffect(() => {
    const el = container.current!
    let pinch: { z: number; scale: number; wx: number; wy: number } | undefined
    let resting = 0,
      origin: Camera | undefined
    function cancelDive() {
      clearTimeout(resting)
      origin = undefined
    }
    // Decide once after a pinch, never measure card layout per sample.
    function consider(from: Camera, x: number, y: number) {
      if (camera.current.z <= from.z) {
        cancelDive()
        return
      }
      origin ??= from
      clearTimeout(resting)
      resting = window.setTimeout(() => {
        const start = origin
        origin = undefined
        if (
          !start ||
          camera.current.z < start.z * 1.28 ||
          document.querySelector('dialog[open],.live-reader[popover],.context-menu')
        )
          return
        const card = document.elementFromPoint(x, y)?.closest<HTMLElement>('section.paper[data-id]')
        if (!card || !el.contains(card)) return
        const b = card.getBoundingClientRect()
        if (b.width >= el.clientWidth * 0.84 || b.height >= el.clientHeight * 0.86)
          onDive.current(card.dataset.id!, start)
      }, 110)
    }
    function pan(dx: number, dy: number) {
      setZoom(true)
      const c = camera.current
      cancelDive()
      setCamera({ ...c, x: c.x - dx, y: c.y - dy })
    }
    function wheelZoom(delta: number, clientX: number, clientY: number) {
      const b = el.getBoundingClientRect()
      const from = camera.current
      zoom(Math.exp(-delta * 0.012), clientX - b.left, clientY - b.top, false)
      consider(from, clientX, clientY)
    }
    function wheel(e: WheelEvent) {
      if ((e.target as Element)?.closest('.reader[popover]')) return
      if (
        e.target instanceof HTMLTextAreaElement &&
        !e.ctrlKey &&
        !e.metaKey &&
        e.target.scrollHeight > e.target.clientHeight
      )
        return
      e.preventDefault()
      if (pinch) return
      const units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1
      if (e.ctrlKey || e.metaKey) wheelZoom(e.deltaY * units, e.clientX, e.clientY)
      else if (e.shiftKey && !e.deltaX) pan(e.deltaY * units, 0)
      else pan(e.deltaX * units, e.deltaY * units)
    }
    function gesture(event: Event) {
      const e = event as MacGesture
      if ((e.target as Element)?.closest('.reader[popover]')) return
      e.preventDefault()
      const c = camera.current,
        b = el.getBoundingClientRect()
      const x = (e.clientX ?? b.left + b.width / 2) - b.left,
        y = (e.clientY ?? b.top + b.height / 2) - b.top
      if (e.type === 'gesturestart') {
        stop()
        pinch = { scale: e.scale || 1, z: c.z, wx: (x - c.x) / c.z, wy: (y - c.y) / c.z }
      } else if (pinch) {
        if (e.scale > 0 && (e.type !== 'gestureend' || e.clientX || e.clientY)) {
          const z = clamp((pinch.z * e.scale) / pinch.scale)
          setZoom(true)
          setCamera({ x: x - pinch.wx * z, y: y - pinch.wy * z, z })
          if (c.z !== z) consider(c, x + b.left, y + b.top)
        }
        if (e.type === 'gestureend') pinch = undefined
      }
    }
    function reset() {
      pinch = undefined
      cancelDive()
    }
    el.addEventListener('wheel', wheel, { passive: false })
    const types = ['gesturestart', 'gesturechange', 'gestureend']
    for (const type of types) el.addEventListener(type, gesture, { passive: false })
    window.addEventListener('blur', reset)
    return () => {
      cancelDive()
      cancelAnimationFrame(raf.current)
      window.clearTimeout(idle.current)
      el.removeEventListener('wheel', wheel)
      for (const type of types) el.removeEventListener(type, gesture)
      window.removeEventListener('blur', reset)
    }
  }, [])
  return {
    denseRef: dense,
    compact,
    container,
    world,
    percent,
    camera,
    cam,
    nativeZoom,
    setZoom,
    setCamera,
    zoom,
    temporaryFly(to: Camera) {
      const from = camera.current
      fly(to, 170)
      return () => {
        // A subsequent manual pan or zoom supersedes this temporary move.
        if ((animation.current?.to ?? camera.current) === to) fly(from, 170)
      }
    },
    fly,
    stop,
  }
}
