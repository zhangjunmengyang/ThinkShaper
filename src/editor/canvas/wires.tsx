import { useId, useRef, useEffect, useState, type PointerEvent } from 'react'
import { Check, Pencil, Unlink, X } from 'lucide-react'
import { curve, type Rect } from './layout'
import type { Item, Patch } from '../../core/types'

export type WireSelection = {
  from: string
  id: string
  label?: string
  edit: boolean
  etag: string
}

export function Wire({
  source,
  dest,
  label,
  route,
  paired,
  hot,
  selected,
  pick,
  zoom,
}: {
  source: Item
  dest: Item
  label?: string
  route: ReturnType<typeof curve> & { labelX?: number; labelY?: number }
  paired: boolean
  hot: boolean
  selected: boolean
  pick: (edit: boolean) => void
  zoom: number
}) {
  const key = useId()
  const { start, end, top, y, d, labelX, labelY } = route
  const offset = paired ? (source.id < dest.id ? 10 : -10) : 0
  const vertical = Math.abs(start - end) < Math.abs(top - y) && labelX == null
  const caption = source.title + ' → ' + dest.title + (label ? ' · ' + label : '')
  return (
    <g
      transform={
        paired
          ? 'translate(' + (vertical ? offset : 0) + ',' + (vertical ? 0 : offset) + ')'
          : undefined
      }
      className={'wire' + (selected ? ' current' : hot ? ' hot' : '')}
      role="button"
      tabIndex={0}
      aria-label={'连线 ' + caption}
      aria-pressed={selected}
      onClick={(e) => {
        e.stopPropagation()
        pick(e.detail > 1)
      }}
      onDoubleClick={(e) => {
        e.stopPropagation()
        pick(true)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        pick(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'F2') {
          e.preventDefault()
          pick(e.key !== ' ')
        }
      }}
    >
      <title>{caption}</title>
      <path id={key} d={d} />
      {/* The invisible second stroke follows the exact same curve at every scale. */}
      <use href={'#' + key} strokeWidth={16 / zoom} />
      <circle cx={start} cy={y} r={2.3} />
      <circle cx={end} cy={top} r={2.3} />
      {label && (
        <text
          x={(labelX ?? (start + end) / 2) + (paired && vertical ? Math.sign(offset) * 6 : 0)}
          y={(labelY ?? (y + top) / 2) - 5}
          textAnchor={paired && vertical ? (offset > 0 ? 'start' : 'end') : 'middle'}
        >
          {Array.from(label).length > 24 ? Array.from(label).slice(0, 23).join('') + '…' : label}
        </text>
      )}
    </g>
  )
}

export function WireTools({
  wire,
  source,
  dest,
  edit,
  close,
  save,
  dirty,
}: {
  wire: WireSelection
  source: Item
  dest: Item
  edit: () => void
  close: () => void
  save: (ops: Patch[], etag: string) => Promise<unknown>
  dirty: (value: boolean) => void
}) {
  const [busy, lock] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const title = source.title + ' → ' + dest.title
  const { from, id, label, etag } = wire
  async function submit(op: 'disconnect' | 'connect', name?: string) {
    if (busy) return
    lock(true)
    try {
      if (op === 'disconnect' || (label || '') !== name)
        await save([{ op, id, from, label: name }], etag)
      close()
    } catch {
      lock(false)
    }
  }
  useEffect(() => {
    if (!wire.edit) return
    input.current?.focus({ preventScroll: true })
    input.current?.select()
    dirty(true)
    return () => dirty(false)
  }, [wire.edit, dirty])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        document.querySelector('dialog[open],.live-reader[popover],.context-menu')
      )
        return
      if (
        (e.target as Element)?.closest('input,textarea,[contenteditable=true]') &&
        e.target !== input.current
      )
        return
      if (e.key === 'Escape') close()
      else if (!wire.edit && (e.key === 'Delete' || e.key === 'Backspace')) {
        if (!e.repeat) void submit('disconnect')
      } else if (
        !wire.edit &&
        (e.key === 'F2' || (e.key === 'Enter' && !(e.target as Element)?.closest('button')))
      )
        edit()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  return (
    <form
      className="selection glass wire-tools"
      aria-label={title}
      onSubmit={(e) => {
        e.preventDefault()
        void submit('connect', input.current?.value.trim())
      }}
    >
      {wire.edit ? (
        <>
          <input
            ref={input}
            aria-label="连线名称"
            placeholder="连线名称"
            maxLength={80}
            defaultValue={label || ''}
          />
          <button type="submit" title="保存连线名称" disabled={busy}>
            <Check />
          </button>
        </>
      ) : (
        <>
          <button type="button" className="wire-name" title="编辑连线名称" onClick={edit}>
            <span title={title}>{label || title}</span>
            <Pencil />
          </button>
          <button
            type="button"
            title="断开连线"
            disabled={busy}
            onClick={() => void submit('disconnect')}
          >
            <Unlink />
          </button>
        </>
      )}
      <button type="button" title="取消选择连线" onClick={close}>
        <X />
      </button>
    </form>
  )
}

// Pointer capture keeps a drag alive over iframe previews and outside the card.
// Only the transient path and the previous/current drop targets change per sample.
export function Port({
  source,
  box,
  onLink,
  onArm,
  zoom,
  left,
}: {
  source: string
  box: Rect
  onLink: (id: string) => void
  onArm: () => void
  zoom: number
  left: boolean
}) {
  const button = useRef<HTMLButtonElement>(null)
  const armOnClick = useRef(false)
  const path = useRef<SVGPathElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean; target?: HTMLElement | null }>(
    undefined,
  )
  const x = left ? box.x : box.x + box.w,
    y = box.y + box.h / 2
  function reset() {
    drag.current?.target?.classList.remove('wire-target')
    path.current?.removeAttribute('d')
    drag.current = undefined
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && drag.current) {
        e.preventDefault()
        reset()
      }
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', reset)
    return () => {
      reset()
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', reset)
    }
  }, [source])
  function update(e: PointerEvent) {
    const at = drag.current
    if (!at) return
    const dx = e.clientX - at.x,
      dy = e.clientY - at.y
    if (!at.moved && Math.hypot(dx, dy) < 4) return
    at.moved = true
    const over = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>('section[data-id]')
    const target = over?.dataset.id !== source ? over : null
    if (at.target !== target) {
      at.target?.classList.remove('wire-target')
      at.target = target
      target?.classList.add('wire-target')
    }
    const bounds = button.current!.getBoundingClientRect()
    const endX = x + (e.clientX - bounds.left - bounds.width / 2) / zoom
    const endY = y + (e.clientY - bounds.top - bounds.height / 2) / zoom
    path.current!.setAttribute('d', curve({ x, y, w: 0, h: 0 }, { x: endX, y: endY, w: 0, h: 0 }).d)
  }
  return (
    <>
      <svg className="wire-draft" aria-hidden="true">
        <path ref={path} />
      </svg>
      <button
        ref={button}
        className="wire-port"
        title="拖动连线，或点击后选择目标卡片"
        aria-label="从此卡片连线"
        style={{ left: x, top: y, transform: 'translate(-50%, -50%) scale(' + 1 / zoom + ')' }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          armOnClick.current = false
          drag.current = { x: e.clientX, y: e.clientY, moved: false }
        }}
        onPointerMove={update}
        onPointerUp={(e) => {
          if (!drag.current) return
          e.stopPropagation()
          update(e)
          const id = drag.current.target?.dataset.id
          const moved = drag.current.moved
          reset()
          if (id) onLink(id)
          else armOnClick.current = !moved
        }}
        onPointerCancel={reset}
        onLostPointerCapture={reset}
        onClick={(e) => {
          e.stopPropagation()
          if (!e.detail || armOnClick.current) onArm()
        }}
        onDoubleClick={(e) => e.stopPropagation()}
      />
    </>
  )
}
