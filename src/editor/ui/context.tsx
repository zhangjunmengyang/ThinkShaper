import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import type { Item, Patch } from '../../core/types'
export type Action = {
  label: string
  key?: string
  run?: () => void
  group?: Action[]
  divider?: boolean
  danger?: boolean
}
export type Popup = { x: number; y: number; items: Action[]; above?: boolean }
export function ContextMenu({ popup, close }: { popup: Popup; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [group, set] = useState<Action>()
  useLayoutEffect(() => {
    const el = ref.current!
    el.style.left = Math.max(5, Math.min(popup.x, innerWidth - el.offsetWidth - 6)) + 'px'
    el.style.top =
      Math.max(
        5,
        Math.min(popup.y - (popup.above ? el.offsetHeight : 0), innerHeight - el.offsetHeight - 6),
      ) + 'px'
    el.focus({ preventScroll: true })
  }, [popup, group])
  useEffect(() => {
    function outside(e: Event) {
      if (!ref.current?.contains(e.target as Element)) close()
    }
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    window.addEventListener('wheel', outside, true)
    return () => {
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
      window.removeEventListener('wheel', outside, true)
    }
  }, [close])
  return (
    <div
      className="context-menu"
      ref={ref}
      role="menu"
      tabIndex={-1}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || e.key === 'ArrowLeft') {
          e.preventDefault()
          if (group) set(undefined)
          else close()
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          const items = [...ref.current!.querySelectorAll('button')]
          const i = items.indexOf(document.activeElement as HTMLButtonElement)
          items[
            (i + (e.key === 'ArrowDown' ? 1 : i < 0 ? 0 : -1) + items.length) % items.length
          ]?.focus()
        }
      }}
    >
      {group && <button onClick={() => set(undefined)}>‹　{group.label}</button>}
      {(group?.group || popup.items).map((a) => (
        <div key={a.label}>
          {a.divider && <hr />}
          <button
            role="menuitem"
            className={a.danger ? 'danger' : ''}
            onClick={() => {
              if (a.group) set(a)
              else {
                close()
                a.run?.()
              }
            }}
          >
            {a.label}
            {a.key && <kbd>{a.key}</kbd>}
            {a.group && <ChevronRight size={14} />}
          </button>
        </div>
      ))}
    </div>
  )
}
export function layerActions(card: Item, cards: Item[], apply: (ops: Patch[]) => void): Action[] {
  const ordered = cards.map((n, i) => ({ id: n.id, z: n.z ?? i })).sort((a, b) => a.z - b.z)
  const i = ordered.findIndex((row) => row.id === card.id)
  function move(index: number) {
    if (index === i) return
    const [row] = ordered.splice(i, 1)
    ordered.splice(index, 0, row)
    const left = ordered[index - 1]?.z,
      right = ordered[index + 1]?.z
    const z = left == null ? right - 1 : right == null ? left + 1 : (left + right) / 2
    if (z === left || z === right) {
      apply(ordered.map((row, i) => ({ op: 'update', id: row.id, set: { z: i } })))
    } else apply([{ op: 'update', id: card.id, set: { z } }])
  }
  const end = ordered.length - 1
  return [
    { label: '上移一层', run: () => move(Math.min(end, i + 1)) },
    { label: '下移一层', run: () => move(Math.max(0, i - 1)) },
    { label: '置于顶层', run: () => move(end) },
    { label: '置于底层', run: () => move(0) },
  ]
}
