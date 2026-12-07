import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import type { CanvasAgent } from './use-canvas-agent'

export function ChatModelPicker({ agent }: { agent: CanvasAgent }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const listId = useId()
  const selected = agent.models.find((m) => m.id === agent.selected)
  const matches = agent.models.filter((m) =>
    m.name.toLowerCase().includes(query.trim().toLowerCase()),
  )

  function show() {
    setQuery('')
    setActive(Math.max(0, agent.models.findIndex((m) => m.id === agent.selected)))
    setOpen(true)
  }
  function close() {
    setOpen(false)
    trigger.current?.focus()
  }
  function pick(id: string) {
    agent.choose(id)
    close()
  }
  useEffect(() => {
    if (!open) return
    search.current?.focus()
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  useEffect(() => {
    if (open) root.current?.querySelectorAll('[role=option]')[active]?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  return (
    <div className="model-picker" ref={root} onBlur={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
    }}>
      <button className="model-trigger" ref={trigger} disabled={!!agent.status}
        title={selected?.name} aria-label={'选择对话模型，当前为' + (selected?.name || '未选择')}
        aria-expanded={open} aria-haspopup="listbox" aria-controls={open ? listId : undefined}
        onClick={() => open ? close() : show()} onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show() }
        }}>
        <span>{selected?.name || '选择模型'}</span><ChevronDown size={12} />
      </button>
      {open && (
        <div className="model-popover">
          <label className="model-filter">
            <Search size={14} aria-hidden="true" />
            <input ref={search} role="combobox" aria-label="搜索模型" placeholder="搜索模型"
              aria-expanded="true" aria-autocomplete="list" aria-controls={listId}
              aria-activedescendant={matches[active] ? listId + '-' + active : undefined}
              value={query} onChange={(e) => { setQuery(e.target.value); setActive(0) }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Escape') { e.preventDefault(); close(); return }
                if (e.key === 'Enter') { e.preventDefault(); if (matches[active]) pick(matches[active].id); return }
                if (matches.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                  e.preventDefault()
                  setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
                }
              }} />
          </label>
          <div role="listbox" aria-label="可用模型" id={listId} className="model-options">
            {matches.map((m, i) => (
              <button key={m.id} type="button" role="option" id={listId + '-' + i}
                aria-selected={m.id === agent.selected} data-active={i === active}
                tabIndex={-1} onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => setActive(i)} onClick={() => pick(m.id)}>
                <span>{m.name}</span>{m.id === agent.selected && <Check size={15} />}
              </button>
            ))}
          </div>
          {!matches.length && <p className="model-empty" role="status">没有匹配的模型</p>}
        </div>
      )}
    </div>
  )
}
