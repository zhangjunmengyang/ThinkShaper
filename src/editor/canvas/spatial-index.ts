import type { Item } from '../../core/types'
import { incoming } from '../../core/document.mjs'
import { arrange, type Rect, type Tree } from './layout.ts'
export type Row = { n: Item; b: Rect }
export type Bounds = { left: number; right: number; top: number; bottom: number }
export function indexEdges(cards: Item[]) {
  type Edge = { from: string; id: string; label?: string }
  const attached = new Map<string, Edge[]>()
  const directed = new Set<string>()
  function add(id: string, edge: Edge) {
    const rows = attached.get(id)
    if (rows) rows.push(edge)
    else attached.set(id, [edge])
  }
  for (const n of cards) {
    if (!n.from && !n.links) continue
    for (const l of incoming(n)) {
      const edge = { from: l.from, id: n.id, label: l.label }
      add(n.id, edge)
      add(l.from, edge)
      directed.add(l.from + '|' + n.id)
    }
  }
  return { attached, directed }
}
export function indexCards(
  page: Item,
  cards: Item[],
  sizes: Map<string, number>,
  trees: Map<string, Tree>,
) {
  const boxes = arrange(page, cards, sizes, trees)
  const list = cards.map((n) => ({ n, b: boxes.get(n.id)! })).sort((a, b) => a.b.y - b.b.y)
  const longest = list.reduce((h, row) => Math.max(h, row.b.h), 0)
  const ranks = new Map<string, number>()
  const areas = new Map<string, { items: Item[]; x: number; y: number; r: number; b: number }>()
  const order = cards.map((n, i) => ({ n, z: n.z ?? i }))
  if (cards.some((n) => n.z != null)) order.sort((a, b) => a.z - b.z)
  for (const [i, { n }] of order.entries()) {
    ranks.set(n.id, i + 1)
    if (!n.area) continue
    const b = boxes.get(n.id)!
    const g = areas.get(n.area) || {
      items: [] as Item[],
      x: Infinity,
      y: Infinity,
      r: -Infinity,
      b: -Infinity,
    }
    g.items.push(n)
    g.x = Math.min(g.x, b.x - 16)
    g.y = Math.min(g.y, b.y - 40)
    g.r = Math.max(g.r, b.x + b.w + 16)
    g.b = Math.max(g.b, b.y + b.h + 16)
    areas.set(n.area, g)
  }
  return { boxes, list, longest, ranks, areas }
}
// Entries are sorted by top edge. Skip preceding rows except those tall
// enough to extend into the current view.
export function visibleRows(
  list: Row[],
  longest: number,
  { left, top, right, bottom }: Bounds,
  buffer: number,
) {
  const visible: typeof list = []
  let lo = 0,
    hi = list.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (list[mid].b.y < top - longest - buffer) lo = mid + 1
    else hi = mid
  }
  for (let k = lo; k < list.length; k++) {
    const row = list[k],
      b = row.b
    if (b.y > bottom + buffer) break
    if (b.y + b.h >= top - buffer && b.x + b.w >= left - buffer && b.x <= right + buffer)
      visible.push(row)
  }

  return visible
}
