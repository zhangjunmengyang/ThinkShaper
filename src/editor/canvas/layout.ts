import type { Item, Patch } from '../../core/types'
export type Rect = { x: number; y: number; w: number; h: number }
export type Camera = { x: number; y: number; z: number }

export function arrange(
  _page: Item,
  items: Item[],
  sizes: Map<string, number>,
  trees?: Map<string, Tree>,
) {
  const boxes = new Map<string, Rect>()
  if (!items.length) return boxes
  // Free cards occupy independent slots. A connection never determines geometry.
  const w = (n: Item) => trees?.get(n.id)?.w ?? (n.kind === 'file' ? 410 : 314)
  const h = (n: Item) =>
    trees?.get(n.id)?.h ??
    sizes.get(n.id) ??
    (n.kind === 'file' ? 226 : n.kind === 'map' ? 180 : 118)
  // Reserve each item's original cell when it is dragged. Dragging or wiring
  // one card must not move the other cards underneath the pointer.
  const perColumn = 3
  let x = 0
  for (let i = 0; i < items.length; i += perColumn) {
    const group = items.slice(i, i + perColumn)
    let y = 0
    for (const n of group) {
      boxes.set(n.id, { x: n.x ?? x, y: n.y ?? y, w: w(n), h: h(n) })
      y += h(n) + 46
    }
    x += Math.max(...group.map(w)) + 94
  }
  return boxes
}
export function frame(boxes: Map<string, Rect>, width: number, height: number, max = 1.15): Camera {
  if (!boxes.size) return { x: width / 2, y: height / 2, z: 1 }
  const all = [...boxes.values()]
  const l = Math.min(...all.map((b) => b.x)),
    r = Math.max(...all.map((b) => b.x + b.w))
  const t = Math.min(...all.map((b) => b.y)),
    b = Math.max(...all.map((b) => b.y + b.h))
  const z = Math.max(
    0.08,
    Math.min(max, (width - (width < 820 ? 32 : 80)) / (r - l), (height - 140) / (b - t)),
  )
  return { x: (width - (l + r) * z) / 2, y: (height - 62 - (t + b) * z) / 2, z }
}
export function curve(a: Rect, b: Rect) {
  if (
    Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) &&
    (a.y + a.h <= b.y || b.y + b.h <= a.y)
  ) {
    const up = b.y < a.y
    const start = a.x + a.w / 2,
      end = b.x + b.w / 2,
      y = up ? a.y : a.y + a.h,
      top = up ? b.y + b.h : b.y
    const cy = (y + top) / 2
    return {
      d:
        'M' +
        start +
        ',' +
        y +
        ' C' +
        start +
        ',' +
        cy +
        ' ' +
        end +
        ',' +
        cy +
        ' ' +
        end +
        ',' +
        top,
      start,
      end,
      y,
      top,
    }
  }
  const backward = b.x + b.w / 2 < a.x + a.w / 2
  const start = backward ? a.x : a.x + a.w,
    end = backward ? b.x + b.w : b.x
  const y = a.y + a.h / 2,
    top = b.y + b.h / 2
  const cx = (start + end) / 2
  return {
    d: 'M' + start + ',' + y + ' C' + cx + ',' + y + ' ' + cx + ',' + top + ' ' + end + ',' + top,
    start,
    end,
    y,
    top,
  }
}

export type Pending = { at: string; target: Item; ops: Patch[]; etag: string; rename: boolean }
type Entry = Rect & { n: Item; depth: number }
export type Children = Map<string | null, Item[]>

export function treeLayout(root: Item, kids: Children, pending?: Pending) {
  const draft = pending && !pending.rename ? pending : undefined
  const rows: Entry[] = []
  const byId = new Map<string, Entry>()
  const maxWidth = 284
  let next = 0,
    right = 0
  function visit(n: Item, x: number, depth: number): Entry {
    const edit = pending?.target.id === n.id
    const textSize = Array.from(n.title).reduce((w, c) => w + (c.charCodeAt(0) > 255 ? 15 : 8), 0)
    const w = edit
      ? 184
      : Math.min(maxWidth, Math.max(depth ? 82 : 108, textSize + (depth ? 32 : 44)))
    const b = { x, y: 0, w, h: depth ? 38 : 46, n, depth }
    rows.push(b)
    byId.set(n.id, b)
    right = Math.max(right, x + w)
    let list = n.folded ? [] : kids.get(n.id) || []
    if (draft) {
      if (n.id === draft.target.id) {
        const wrap = draft.ops.find(
          (op) => op.op === 'update' && op.id === draft.at && op.set.parent === n.id,
        )
        if (wrap) list = [kids.get(n.parent)?.find((m) => m.id === draft.at)!]
      } else if (draft.target.parent === n.id) {
        const position = draft.ops.find((op) => op.op === 'update' && op.id === draft.target.id)
        const index =
          position?.op === 'update'
            ? list.findIndex((row) => row.id === position.before)
            : list.length
        list = list.slice()
        if (n.folded) list = [...(kids.get(n.id) || []), draft.target]
        else
          list.splice(
            index < 0 ? list.length : index,
            list[index]?.id === draft.at ? 1 : 0,
            draft.target,
          )
      }
    }
    if (!list.length) {
      b.y = next + (48 - b.h) / 2
      next += 52
    } else {
      const group = list.map((t) => visit(t, x + w + 44, depth + 1))
      const a = group[0],
        z = group.at(-1)!
      b.y = (a.y + a.h / 2 + z.y + z.h / 2) / 2 - b.h / 2
    }
    return b
  }
  visit(root, 0, 0)
  const byY = rows.slice().sort((a, b) => a.y - b.y)
  // Keep the same slot at both scales. A camera gesture never reflows
  // neighbouring objects. Large trees are virtualized instead of collapsed.
  const preview =
    rows.length > 1 ? { w: 314, h: 64 + Math.min(4, rows.length - 1) * 34 } : undefined
  return {
    rows,
    byId,
    byY,
    preview,
    w: Math.max(right, preview?.w || 0),
    h: Math.max(next, preview?.h || 0),
  }
}

export type Tree = ReturnType<typeof treeLayout>

export function treeInView(graph: Tree, view: Rect, editing?: string) {
  const rows = graph.byY
  let lo = 0,
    hi = rows.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (rows[mid].y + 46 < view.y) lo = mid + 1
    else hi = mid
  }
  const visible: Entry[] = []
  for (let i = lo; i < rows.length; i++) {
    const b = rows[i]
    if (b.y > view.y + view.h) break
    if (b.x + b.w >= view.x && b.x <= view.x + view.w) visible.push(b)
  }
  const field = editing && graph.byId.get(editing)
  if (field && !visible.includes(field)) visible.push(field)
  return visible
}

/** External links attach to the actual root. Leave space above or below its
 * children when the link exits through the growing side of a tree. */
export function connection(a: Rect, b: Rect, aTree?: Tree, bTree?: Tree) {
  const port = (box: Rect, tree?: Tree) => {
    const root = tree?.rows[0]
    return root ? { x: box.x + root.x, y: box.y + root.y, w: root.w, h: root.h } : box
  }
  const leftFirst = a.x <= b.x
  const [left, right, tree] = leftFirst ? ([a, b, aTree] as const) : ([b, a, bTree] as const)
  const src = port(left, tree),
    dst = port(right, leftFirst ? bTree : aTree)
  if (!tree || tree.rows.length === 1 || left.x + left.w > right.x)
    return curve(port(a, aTree), port(b, bTree))
  const start = src.x + src.w / 2,
    end = dst.x,
    top = dst.y + dst.h / 2
  const up = top < src.y + src.h / 2
  const y = up ? src.y : src.y + src.h
  const edge = up ? left.y - 17 : left.y + left.h + 17
  const bend = Math.min(42, Math.abs(edge - y) * 0.7)
  const turn = (left.x + left.w + end) / 2
  return {
    start,
    y,
    end,
    top,
    labelX: (start + bend + left.x + left.w) / 2,
    labelY: edge,
    d:
      'M' +
      start +
      ',' +
      y +
      ' Q' +
      start +
      ',' +
      edge +
      ' ' +
      (start + bend) +
      ',' +
      edge +
      ' H' +
      (left.x + left.w) +
      ' C' +
      turn +
      ',' +
      edge +
      ' ' +
      turn +
      ',' +
      top +
      ' ' +
      end +
      ',' +
      top,
  }
}
