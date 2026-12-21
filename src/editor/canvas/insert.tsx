import { useLayoutEffect, useRef, useState } from 'react'
import { type Item } from '../../core/types'
import { firstLine } from '../../core/outline.mjs'
import type { Rect, Camera } from './layout'
import { Icon } from '../app/dialogs'

type Point = Pick<Rect, 'x' | 'y'>

export type Insertion = {
  node: Item
  finish: (node: Item | undefined, child: boolean, blur: boolean) => Promise<void>
}
export type AreaEdit = { items: Item[]; name?: string; etag: string }

// A dropped item keeps its exact world coordinates. For a click, try the
// centre and nearby gaps before extending the board past the visible cards.
function findSpace(boxes: Map<string, Rect>, view: Rect, w: number, h: number): Point {
  const cx = view.x + (view.w - w) / 2
  const cy = view.y + (view.h - h) / 2
  const gap = 22
  const nearby = [...boxes.values()].filter(
    (b) => b.x + b.w + gap > view.x && b.x < view.x + view.w + gap,
  )
  let best = { x: cx, y: cy },
    score = Infinity
  for (const x of [cx, view.x, view.x + view.w - w]) {
    const col = nearby
      .filter((b) => b.x + b.w + gap > x && b.x < x + w + gap)
      .sort((a, b) => a.y - b.y)
    let y = view.y
    function consider(end: number) {
      if (end < y + h) return
      const top = Math.max(y, Math.min(end - h, cy))
      const d = Math.hypot(x - cx, top - cy)
      if (d < score) {
        score = d
        best = { x, y: top }
      }
    }
    for (const b of col) {
      if (b.y >= view.y + view.h + gap) break
      consider(Math.min(b.y - gap, view.y + view.h))
      y = Math.max(y, b.y + b.h + gap)
    }
    consider(view.y + view.h)
    // Don't place the new item on a card just below the viewport.
    if (!Number.isFinite(score)) {
      for (const b of col) {
        if (b.y - gap >= y + h) break
        y = Math.max(y, b.y + b.h + gap)
      }
      consider(Infinity)
    }
  }
  return { x: Math.round(best.x), y: Math.round(best.y) }
}

export function fileItem(node: Item, path: string) {
  const name = path.split('/').at(-1)!
  return { ...node, path, title: (name.replace(/\.[^.]+$/, '') || name).slice(0, 500) }
}
function fromText(node: Item, raw: string): Item {
  const title = raw.trim()
  if (node.kind === 'note') return { ...node, title: firstLine(raw), body: raw }
  if (node.kind === 'file') return fileItem(node, title)
  if (node.kind === 'link') {
    let url = title
    if (!/^https?:\/\//i.test(url) && /^[^\s/:]+\.[^\s/:]+(?::\d+)?(?:\/|$)/.test(url))
      url = 'https://' + url
    if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) throw Error('请输入完整的网址')
    return { ...node, url, title: new URL(url).hostname.replace(/^www\./i, '').slice(0, 500) }
  }
  return { ...node, title: title || '中心主题' }
}

type Props = {
  boxes: Map<string, Rect>
  camera: Camera
  width: number
  height: number
  reveal: (box: Rect) => (() => void) | undefined
  cancel: () => void
} & (
  | { add: Insertion; area?: never }
  | { add?: never; area: AreaEdit; names: string[]; finishArea: (name: string) => Promise<void> }
)

export function InlineDraft(props: Props) {
  const { add, area, boxes, camera, width, height } = props
  const n = add?.node
  const kind = n?.kind || 'area'
  const note = kind === 'note',
    tree = kind === 'map'
  const restore = useRef<(() => void) | undefined>(undefined)
  function cancel() {
    restore.current?.()
    props.cancel()
  }
  const saving = useRef(false)
  const composing = useRef(false)
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)
  const [fault, report] = useState('')
  // Freeze the anchor through camera movement, DOM measurements and external edits.
  const [box] = useState(() => {
    const w = area || tree ? 184 : 314
    const h = area ? 34 : tree ? 46 : note ? 118 : 64
    if (area) {
      const members = area.items.map((item) => boxes.get(item.id)!)
      const x = Math.min(...members.map((m) => m.x)) - 16,
        y = Math.min(...members.map((m) => m.y)) - 40
      const r = Math.max(...members.map((m) => m.x + m.w)) + 16,
        b = Math.max(...members.map((m) => m.y + m.h)) + 16
      return { x, y, w, h, region: { width: r - x, height: b - y } }
    }
    if (n?.x != null && n.y != null) return { x: n.x, y: n.y, w, h }
    const view = {
      x: (16 - camera.x) / camera.z,
      y: (16 - camera.y) / camera.z,
      w: (width - 32) / camera.z,
      h: (height - 104) / camera.z,
    }
    return { ...findSpace(boxes, view, w, h), w, h }
  })
  useLayoutEffect(() => {
    restore.current = props.reveal(box)
    const input = inputRef.current!
    input.focus({ preventScroll: true })
    input.select()
  }, [])
  async function finish(child = false, blur = false) {
    if (saving.current || composing.current) return
    const input = inputRef.current!
    const text = input.value
    saving.current = true
    if (!text.trim() && !child) {
      cancel()
      return
    }
    try {
      input.readOnly = true
      if (area) await props.finishArea(text.trim())
      else await add.finish(fromText({ ...add.node, x: box.x, y: box.y }, text), child, blur)
    } catch (e) {
      saving.current = false
      input.readOnly = false
      report((e as Error).message)
      input.focus({ preventScroll: true })
    }
  }
  const label = {
    map: '中心主题',
    note: '正文',
    board: '子画布名称',
    link: '网址',
    file: '项目内路径',
    area: '区域名称',
    topic: '分支标题',
  }[kind]
  return (
    <div
      className={'inline-draft draft-' + kind + (tree ? ' branch central current' : '')}
      style={{
        left: box.x,
        top: box.y,
        width: box.w,
        fontSize: Math.min(26, Math.max(tree ? 16 : 15, 14 / camera.z)),
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onCompositionStart={() => {
        composing.current = true
      }}
      onCompositionEnd={() => {
        composing.current = false
      }}
      onInput={() => {
        if (fault) report('')
      }}
      onBlur={() => {
        if (document.hasFocus()) void finish(false, true)
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229 || composing.current) return
        if (e.key === 'Escape') {
          e.preventDefault()
          if (!saving.current) {
            saving.current = true
            cancel()
          }
        } else if ((e.key === 'Enter' && !(note && e.shiftKey)) || (tree && e.key === 'Tab')) {
          e.preventDefault()
          if (!e.repeat) void finish(tree && e.key === 'Tab')
        }
      }}
    >
      {box.region && <div className="area" style={box.region} />}
      {n && !tree && !note && <Icon n={n} size={18} />}
      {note ? (
        <textarea
          ref={(el) => {
            inputRef.current = el
          }}
          aria-label={label}
          rows={2}
          maxLength={500000}
          placeholder="写点什么…"
          onInput={(e) => {
            const el = e.currentTarget
            el.style.height = 'auto'
            el.style.height = el.scrollHeight + 'px'
          }}
        />
      ) : (
        <input
          ref={(el) => {
            inputRef.current = el
          }}
          aria-label={label}
          defaultValue={area?.name ?? n?.url ?? n?.path}
          list={area ? 'known-areas' : undefined}
          maxLength={area ? 80 : tree || kind === 'board' ? 500 : undefined}
          placeholder={kind === 'link' ? '粘贴网址' : label}
          autoComplete="off"
        />
      )}
      {area && (
        <datalist id="known-areas">
          {props.names.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      )}
      {fault && <small role="alert">{fault}</small>}
    </div>
  )
}
