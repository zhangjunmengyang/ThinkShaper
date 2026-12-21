import { uid, type Item, type Patch, type Snapshot } from '../../core/types'
import { api } from '../../hosts/index'
import type { Rect } from './layout'

export const alignments = {
  left: '左对齐',
  center: '水平居中',
  right: '右对齐',
  top: '顶端对齐',
  middle: '垂直居中',
  bottom: '底端对齐',
  across: '水平等间距',
  down: '垂直等间距',
}
export type Arrangement = keyof typeof alignments
export type Placement = Rect & { id: string }

export function position(id: string, x: number, y: number): Patch {
  return { op: 'update', id, set: { x, y } }
}

// Equal gaps use the edges of the actual cards, including mixed widths.
// Keep the first and last edges fixed unless they would force overlap.
export function align(rows: Placement[], mode: Arrangement) {
  const horizontal = ['left', 'center', 'right', 'across'].includes(mode)
  const axis = horizontal ? 'x' : 'y',
    dim = horizontal ? 'w' : 'h'
  const low = Math.min(...rows.map((r) => r[axis]))
  const high = Math.max(...rows.map((r) => r[axis] + r[dim]))
  const distribute = mode === 'across' || mode === 'down'
  const order = distribute ? rows.slice().sort((a, b) => a[axis] - b[axis]) : rows
  const room = high - low - rows.reduce((sum, r) => sum + r[dim], 0)
  const gap = room < 0 ? 32 : room / (rows.length - 1)
  const factor =
    mode === 'left' || mode === 'top' ? 0 : mode === 'center' || mode === 'middle' ? 0.5 : 1
  const ops: Patch[] = []
  let cursor = low
  for (const r of order) {
    const next = distribute ? cursor : low + factor * (high - low - r[dim])
    cursor += r[dim] + gap
    if (Math.abs(next - r[axis]) < 0.001) continue
    ops.push(position(r.id, horizontal ? next : r.x, horizontal ? r.y : next))
  }
  return ops
}

// Copy persisted nodes, never the transient topics parsed from Markdown.
// All references stay local to the original files. Only duplicate wires whose
// two endpoints are in the selection, including wires inside subcanvases.
export async function duplicateCards(rows: Placement[], snapshot: Snapshot) {
  const doc = Object.keys(snapshot.sources || {}).length ? await api('index') : snapshot.doc
  const roots = new Map(rows.map((r) => [r.id, r]))
  const kids = Map.groupBy(doc.nodes, (n) => n.parent)
  const ids = new Map<string, string>()
  function visit(n: Item) {
    if (ids.size >= 1000) throw Error('连同子项一次最多复制 1,000 项，请缩小选区')
    ids.set(n.id, uid())
    for (const child of kids.get(n.id) || []) visit(child)
  }
  for (const n of doc.nodes) if (roots.has(n.id)) visit(n)
  if (rows.some((r) => !ids.has(r.id))) throw Error('选区已改变，请重新选择')
  const ops: Patch[] = []
  for (const original of doc.nodes) {
    const id = ids.get(original.id)
    if (!id) continue
    const n = { ...original, id }
    const placement = roots.get(original.id)
    if (placement) {
      n.x = placement.x + 32
      n.y = placement.y + 32
      delete n.z
    } else n.parent = ids.get(original.parent!)!
    if (n.from) {
      n.from = ids.get(n.from)
      if (!n.from) delete n.edgeLabel
    }
    if (n.links) {
      n.links = n.links
        .filter((l) => ids.has(l.from))
        .map((l) => ({ ...l, from: ids.get(l.from)! }))
      if (!n.links.length) delete n.links
    }
    if (n.anchor && ids.has(n.anchor.id)) n.anchor = { ...n.anchor, id: ids.get(n.anchor.id)! }
    if (n.view === 'map') delete n.collapsed
    ops.push({ op: 'add', node: n })
  }
  return { ops, selected: rows.map((r) => ids.get(r.id)!) }
}

export type Guide = { axis: 'x' | 'y'; at: number; start: number; end: number }
export type Motion = { x: number; y: number; guides: Guide[] }

// Cache the small visible set at drag start. Moving a group snaps the outer
// boundary, preserving all relative distances. Tolerance is in screen pixels.
export function dragSnap(rows: Rect[], rest: Rect[], zoom: number) {
  const x = Math.min(...rows.map((r) => r.x)),
    y = Math.min(...rows.map((r) => r.y))
  const box = {
    x,
    y,
    w: Math.max(...rows.map((r) => r.x + r.w)) - x,
    h: Math.max(...rows.map((r) => r.y + r.h)) - y,
  }
  const radius = 5 / zoom
  const stops = [0, 0.5, 1]
  return (dx: number, dy: number, bypass: boolean): Motion => {
    const next: Motion = { x: dx, y: dy, guides: [] }
    if (bypass) return next
    for (const axis of ['x', 'y'] as const) {
      const dim = axis === 'x' ? 'w' : 'h'
      let best = radius,
        match: Rect | undefined,
        at = 0,
        delta = 0
      for (const other of rest) {
        for (const t of stops) {
          const line = other[axis] + t * other[dim]
          const gap = line - (box[axis] + next[axis] + t * box[dim])
          if (Math.abs(gap) >= best) continue
          delta = gap
          best = Math.abs(gap)
          at = line
          match = other
        }
      }
      if (!match) continue
      next[axis] += delta
      const along = axis === 'x' ? 'y' : 'x',
        len = axis === 'x' ? 'h' : 'w'
      const a = box[along] + next[along]
      next.guides.push({
        axis,
        at,
        start: Math.min(a, match[along]) - 8 / zoom,
        end: Math.max(a + box[len], match[along] + match[len]) + 8 / zoom,
      })
    }
    return next
  }
}
