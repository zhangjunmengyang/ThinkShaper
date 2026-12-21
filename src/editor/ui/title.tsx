import { flushSync } from 'react-dom'
import { createContext, useContext, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Item, Patch, Snapshot } from '../../core/types'

export type Finish = () => Promise<boolean>
export type Guard = RefObject<Finish | undefined>
export type Save = (ops: Patch[], etag?: string) => Promise<Snapshot>
export type Naming = { node: Item; etag: string; place: 'card' | 'reader' | 'page' }
export const Titles = createContext<{
  current?: Naming
  begin: (n: Item, place: Naming['place']) => void
  end: (target: Naming) => void
  save: Save
}>(null!)

export function Title({
  node,
  place,
  guard,
}: {
  node: Item
  place: Naming['place']
  guard?: Guard
}) {
  const { current, begin, end, save } = useContext(Titles)
  if (current?.node.id === node.id && current.place === place)
    return <NameInput target={current} guard={guard} close={() => end(current)} save={save} />
  return (
    <strong
      title={node.path || node.title}
      onClick={
        place === 'reader'
          ? async () => {
              if (!guard?.current || (await guard.current())) begin(node, place)
            }
          : undefined
      }
    >
      {node.title}
    </strong>
  )
}

function NameInput({
  target,
  guard,
  close,
  save,
}: {
  target: Naming
  guard?: Guard
  close: () => void
  save: Save
}) {
  const field = useRef<HTMLInputElement>(null)
  const busy = useRef<Promise<boolean> | undefined>(undefined)
  const cancelled = useRef(false)
  const [error, fail] = useState('')
  const n = target.node
  function finish() {
    if (busy.current) return busy.current
    const input = field.current!
    const title = input.value.trim()
    if (cancelled.current || !title || title === n.title) {
      close()
      return Promise.resolve(true)
    }
    input.readOnly = true
    const write = async () => {
      try {
        await save([{ op: 'update', id: n.id, set: { title } }], target.etag)
        flushSync(close)
        return true
      } catch (e) {
        busy.current = undefined
        input.readOnly = false
        fail((e as Error).message)
        input.focus({ preventScroll: true })
        return false
      }
    }
    return (busy.current = write())
  }
  useLayoutEffect(() => {
    const input = field.current!
    input.focus({ preventScroll: true })
    input.select()
    if (guard) guard.current = finish
    return () => {
      if (guard?.current === finish) guard.current = undefined
    }
  }, [])
  return (
    <span
      className="editing-title"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <input
        ref={field}
        aria-label="标题"
        maxLength={500}
        defaultValue={n.title}
        onBlur={() => {
          if (document.hasFocus()) void finish()
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return
          if (e.key === 'Escape' || e.key === 'Enter') {
            e.preventDefault()
            if (e.key === 'Escape' && !busy.current) {
              cancelled.current = true
              close()
            } else void finish()
          }
        }}
      />
      {error && (
        <small role="alert" className="fault">
          {error} · Esc 取消
        </small>
      )}
    </span>
  )
}
