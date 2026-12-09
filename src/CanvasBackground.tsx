import { useState } from 'react'
import { Check, Pipette } from 'lucide-react'
import type { BoardSession } from './boards'
import './canvas-background.css'

export const defaultBackground = '#f6f6f7'
const presets = [
  ['默认', defaultBackground],
  ['纯白', '#ffffff'],
  ['暖杏', '#faf1df'],
  ['薄荷', '#e2f1e8'],
  ['雾蓝', '#e3eefb'],
  ['浅紫', '#efe8f9'],
] as const

export function isDarkBackground(color: string) {
  const n = parseInt(color.slice(1), 16)
  return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 140
}

export function CanvasBackground({ session }: { session: BoardSession }) {
  const color = session.board.backgroundColor ?? defaultBackground
  const [draft, setDraft] = useState<string>()
  const custom = !presets.some(([, value]) => value === color)
  function apply(value: string) {
    setDraft(undefined)
    if (value !== color)
      session.change({
        backgroundColor: value === defaultBackground ? undefined : value,
      })
  }
  function commit() {
    const hex = draft?.trim().replace(/^#/, '').toLowerCase()
    if (hex && /^(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(hex))
      apply('#' + (hex.length === 3 ? hex.replace(/./g, '$&$&') : hex))
    else setDraft(undefined)
  }
  return (
    <div className="canvas-background" role="group" aria-label="画布背景">
      <div className="background-heading">
        <span>画布背景</span>
        <input
          aria-label="画布背景色值"
          spellCheck={false}
          value={draft ?? color.toUpperCase()}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const next = e.target.value
            if (/^#?[0-9a-f]{6}$/i.test(next))
              apply('#' + next.slice(-6).toLowerCase())
            else setDraft(next)
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              e.preventDefault()
              setDraft(undefined)
            }
            e.stopPropagation()
          }}
        />
      </div>
      <div className="background-colors">
        {presets.map(([label, value]) => (
          <button
            key={value}
            type="button"
            title={'画布背景 · ' + label}
            aria-pressed={value === color}
            onClick={() => apply(value)}
          >
            <i style={{ backgroundColor: value }}>
              {value === color && <Check />}
            </i>
          </button>
        ))}
        <label title="自定义画布背景" data-active={custom || undefined}>
          <i
            style={{
              backgroundColor: custom ? color : undefined,
              color: custom && isDarkBackground(color) ? 'white' : undefined,
            }}
          >
            <Pipette />
          </i>
          <input
            type="color"
            aria-label="自定义画布背景"
            value={color}
            onChange={(e) => apply(e.target.value)}
          />
        </label>
      </div>
    </div>
  )
}
