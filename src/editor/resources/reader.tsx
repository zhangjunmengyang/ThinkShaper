import { Title, type Guard, type Finish } from '../ui/title'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import type { Item } from '../../core/types'

import type { Passage } from '../../core/types'
export type { Passage } from '../../core/types'
export { isLive } from '../../core/resources.mjs'
export type Reading = {
  mode?: 'source' | 'body' | 'annotation'
  id: string
  line?: number
  page?: number
  quote?: string
}
let beforePinch: { id: string; restore: () => void } | undefined
export function rememberPinch(id: string, restore: () => void) {
  beforePinch = { id, restore }
}
const scroll = new Map<string, number>()
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export function cardRect(id: string) {
  return document.querySelector<HTMLElement>('.world section[data-id="' + CSS.escape(id) + '"]')
}

// The paper and the surrounding world share the same projected origin.
// Only the transient presentation changes. Never write to the document camera.
function travel(el: HTMLElement, card: HTMLElement | null, finish: () => void) {
  const world = document.querySelector<HTMLElement>('.world')
  const scene = world?.parentElement
  let anchor = card?.getBoundingClientRect()
  const original = beforePinch?.id === card?.dataset.id ? beforePinch : undefined
  beforePinch = undefined
  let bounds = scene?.getBoundingClientRect()
  let target = el.getBoundingClientRect()
  let scale = anchor?.width ? target.width / anchor.width : 1
  let distance = Math.log(Math.max(0.01, scale))
  const valid = anchor && bounds && world && target.width && anchor.width
  let pos = 0,
    frame = 0,
    closing = false
  function clear() {
    cancelAnimationFrame(frame)
    if (world) {
      world.style.removeProperty('translate')
      world.style.removeProperty('scale')
    }
    el.style.removeProperty('transform')
    el.style.removeProperty('clip-path')
    el.style.removeProperty('opacity')
  }
  function paint(p: number) {
    if (!valid || !anchor || !bounds) return
    const zoom = Math.exp(distance * p)
    const blend = Math.abs(scale - 1) < 0.0001 ? p : (zoom - 1) / (scale - 1)
    const dx = (anchor.left - target.left) * (1 - blend),
      dy = (anchor.top - target.top) * (1 - blend)
    world.style.translate =
      target.left +
      dx -
      bounds.left -
      (anchor.left - bounds.left) * zoom +
      'px ' +
      (target.top + dy - bounds.top - (anchor.top - bounds.top) * zoom) +
      'px'
    world.style.scale = String(zoom)
    el.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(' + zoom / scale + ')'
    el.style.clipPath =
      'inset(0 0 ' +
      Math.max(0, (target.height - anchor.height * scale) * (1 - p)) +
      'px 0 round ' +
      14 * (1 - p) +
      'px)'
    el.style.opacity = String(Math.min(1, p * 5))
  }
  function move(end: 0 | 1) {
    if (closing) return
    closing = end === 0
    if (closing && pos === 1 && card) {
      target = el.getBoundingClientRect()
      bounds = scene?.getBoundingClientRect()
      anchor = card.getBoundingClientRect()
      scale = target.width / (anchor.width || target.width)
      distance = Math.log(Math.max(0.01, scale))
    }
    cancelAnimationFrame(frame)
    const from = pos,
      start = performance.now()
    const ms = !valid || reduced() ? 0 : Math.max(85, (end ? 490 : 380) * Math.abs(from - end))
    el.dataset.phase = end ? 'entering' : 'leaving'
    function step(now: number) {
      const t = ms ? Math.min(1, Math.max(0, (now - start) / ms)) : 1
      pos = from + (end - from) * (1 - (1 - t) ** 3)
      paint(pos)
      if (t < 1) frame = requestAnimationFrame(step)
      else if (end) {
        el.dataset.phase = 'open'
        clear()
        original?.restore()
      } else finish()
    }
    step(start)
  }
  move(1)
  return { close: () => move(0), clear }
}

export function Reader({
  n,
  live = false,
  open = true,
  hide,
  tools,
  guard,
  children,
  reading,
  quote,
}: {
  n: Item
  live?: boolean
  open?: boolean
  hide: () => void
  tools?: ReactNode
  guard?: Guard
  children: ReactNode
  reading?: Reading
  quote?: (p?: Passage) => void
}) {
  const host = useRef<HTMLElement | null>(null),
    exit = useRef(() => {}),
    action = useRef(hide)
  const onQuote = useRef(quote)
  onQuote.current = quote
  action.current = hide
  const fallbackGuard = useRef<Finish | undefined>(undefined)
  const editor = guard ?? fallbackGuard
  const body = useRef<HTMLDivElement>(null)
  const key = n.id + '|' + (n.path || '')
  useLayoutEffect(() => {
    const el = host.current!,
      content = body.current!
    if (!open) return
    const card = cardRect(n.id)
    const prev = document.activeElement as HTMLElement | null
    const frozen: HTMLElement[] = []
    if (live) {
      if (card) card.style.height = card.offsetHeight + 'px'
      el.setAttribute('popover', 'manual')
      el.showPopover()
      for (
        let node: HTMLElement | null = el;
        node && node !== document.body;
        node = node.parentElement
      ) {
        for (const sibling of Array.from(node.parentElement?.children || [])) {
          if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert) {
            sibling.inert = true
            frozen.push(sibling)
          }
        }
      }
    } else (el as HTMLDialogElement).showModal()
    // Start on the reading surface. Tab still reaches the controls and the
    // scroll keys work immediately without highlighting the back button.
    content.focus({ preventScroll: true })
    let movie = el.querySelector('iframe')
    function browse(active: boolean) {
      movie?.contentWindow?.postMessage({ type: 'thinkshaper:browse', active }, '*')
    }
    const loaded = () => {
      movie = el.querySelector('iframe')
      browse(true)
    }
    el.addEventListener('load', loaded, true)
    browse(true)
    const journey = travel(el, card, () => {
      action.current()
    })
    let leaving = false
    async function leave() {
      if (leaving) return
      leaving = true
      if (editor.current && !(await editor.current())) {
        leaving = false
        return
      }
      journey.close()
    }
    exit.current = leave
    function esc(e: KeyboardEvent) {
      if (
        e.key === 'Escape' &&
        !e.isComposing &&
        e.keyCode !== 229 &&
        !(e.target as Element)?.closest?.('.editing-title') &&
        !e.defaultPrevented &&
        !document.querySelector('dialog[open]:not(.reader)')
      ) {
        e.stopPropagation()
        e.preventDefault()
        void leave()
      }
    }
    let sum = 0,
      last = 0,
      gestureStart = 1
    function pinchOut(v: number) {
      if (el.dataset.phase !== 'open') return
      const now = performance.now()
      sum = Math.max(0, (now - last < 200 ? sum : 0) + v)
      last = now
      if (sum > 24) void leave()
    }
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        e.stopPropagation()
        pinchOut(e.deltaY * (e.deltaMode ? 16 : 1))
      }
    }
    function native(e: Event) {
      e.preventDefault()
      e.stopPropagation()
      const v = (e as Event & { scale: number }).scale
      if (e.type === 'gesturestart') gestureStart = v || 1
      if (v > 0 && v / gestureStart < 0.75) void leave()
    }
    el.addEventListener('wheel', wheel, { passive: false })
    const gestures = ['gesturestart', 'gesturechange', 'gestureend']
    for (const t of gestures) el.addEventListener(t, native, { passive: false })
    function message(e: MessageEvent) {
      if (
        e.origin === 'null' &&
        movie?.contentWindow &&
        e.source === movie.contentWindow &&
        e.data?.type === 'thinkshaper:exit'
      )
        void leave()
    }
    // Only publish settled ranges. Keep the last selection while focus moves
    // to a chat in a different webview, even if the browser collapses it on blur.
    let pending: ReturnType<typeof setTimeout> | undefined
    function publish() {
      clearTimeout(pending)
      if (leaving || !onQuote.current) return
      const selection = getSelection()
      const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined
      const source = content.querySelector('.resource') || content
      const node = range?.startContainer
      const base = node?.nodeType === 1 ? (node as Element) : node?.parentElement
      const text = selection?.toString().trim()
      if (
        !text ||
        !range ||
        !source.contains(range.commonAncestorContainer) ||
        (editor.current && !base?.closest('.formatted'))
      ) {
        if (document.hasFocus()) onQuote.current()
        return
      }
      const block = base?.closest<HTMLElement>('[data-line],[data-pdf-page]')
      onQuote.current({
        id: n.id,
        quote: text.slice(0, 1800),
        line: Number(block?.dataset.line) || undefined,
        page: Number(block?.dataset.pdfPage) || undefined,
      })
    }
    function selected() {
      if (!onQuote.current) return
      clearTimeout(pending)
      pending = setTimeout(publish, 100)
    }
    function position() {
      const source = content.querySelector('.resource') || content
      if (source !== content && !source.querySelector('.prose, pre, .pdf-page, img')) return false
      if (reading?.line) {
        const rows = [...source.querySelectorAll<HTMLElement>('[data-line]')]
        const exact = reading.quote && rows.find((r) => r.textContent?.includes(reading.quote!))
        const row =
          source.querySelector<HTMLElement>('.located') ||
          exact ||
          rows.filter((r) => Number(r.dataset.line) <= reading.line!).at(-1) ||
          rows[0]
        if (!row) return false
        const ratio = content.getBoundingClientRect().width / content.offsetWidth || 1
        content.scrollTop +=
          (row.getBoundingClientRect().top - content.getBoundingClientRect().top) / ratio - 24
        if (!row.closest('.formatted')) row.classList.add('located')
        if (reading.quote && !exact)
          source.insertAdjacentElement(
            'afterbegin',
            Object.assign(document.createElement('small'), {
              textContent: '原文可能已修改，已定位到上次引用的位置。',
              className: 'fault',
            }),
          )
      } else content.scrollTop = scroll.get(key) || 0
      return true
    }
    const observer = new MutationObserver(() => {
      if (position()) observer.disconnect()
    })
    if (!position()) observer.observe(content, { childList: true, subtree: true })
    window.addEventListener('keydown', esc, true)
    document.addEventListener('selectionchange', selected)
    content.addEventListener('pointerup', publish)
    // Flush keyboard selection and cancellation before a quick blur or Escape.
    content.addEventListener('keyup', publish)
    window.addEventListener('blur', publish)
    window.addEventListener('message', message)
    return () => {
      if (!live) {
        scroll.set(key, content.scrollTop)
        if (scroll.size > 120) scroll.delete(scroll.keys().next().value!)
      }
      observer.disconnect()
      journey.clear()
      browse(false)
      el.removeEventListener('load', loaded, true)
      delete el.dataset.phase
      el.removeEventListener('wheel', wheel)
      for (const t of gestures) el.removeEventListener(t, native)
      window.removeEventListener('message', message)
      document.removeEventListener('selectionchange', selected)
      content.removeEventListener('pointerup', publish)
      content.removeEventListener('keyup', publish)
      window.removeEventListener('blur', publish)
      clearTimeout(pending)
      window.removeEventListener('keydown', esc, true)
      if (live) {
        if (el.matches(':popover-open')) el.hidePopover()
        el.removeAttribute('popover')
        if (card) card.style.removeProperty('height')
        frozen.forEach((elem) => (elem.inert = false))
      } else (el as HTMLDialogElement).close()
      if (prev?.isConnected) prev.focus({ preventScroll: true })
    }
  }, [open, key])
  const Tag = live ? 'div' : 'dialog'
  return (
    <Tag
      ref={(el: HTMLElement | null) => {
        host.current = el
      }}
      className={live ? 'reader live-reader' : 'reader'}
      role={open ? 'dialog' : undefined}
      aria-modal={open || undefined}
      aria-label={open ? n.title : undefined}
      onCancel={(e) => {
        e.preventDefault()
        exit.current()
      }}
      onPointerDown={open ? (e) => e.stopPropagation() : undefined}
      onDoubleClick={open ? (e) => e.stopPropagation() : undefined}
      onContextMenu={open ? (e) => e.stopPropagation() : undefined}
    >
      {open && (
        <div className="reader-head">
          <button title="返回画布" aria-label="返回画布" onClick={() => exit.current()}>
            <ArrowLeft size={19} />
          </button>
          <Title node={n} place="reader" guard={editor} />
          {tools}
        </div>
      )}
      <div ref={body} tabIndex={open ? -1 : undefined} className="reader-body">
        {children}
      </div>
    </Tag>
  )
}
