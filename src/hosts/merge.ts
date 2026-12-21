import type { Board, Item } from '../core/types'
import { validate } from '../core/document.mjs'

// Changes to a connection and its label, or to the two coordinates, must
// resolve together. A missing property is a real edit (e.g. disconnect).
const pairs: (keyof Item)[][] = [
  ['from', 'edgeLabel'],
  ['x', 'y'],
]
function mergeFields(base: Item, outside: Item, mine: Item) {
  const keys = new Set([...Object.keys(base), ...Object.keys(mine)] as (keyof Item)[])
  let clash = false
  for (const key of keys) {
    const group = pairs.find((pair) => pair.includes(key)) ?? [key]
    for (const field of group) keys.delete(field)
    const same = (a: Item, b: Item) =>
      group.every(
        (k) =>
          a[k] === b[k] ||
          (typeof a[k] === 'object' && JSON.stringify(a[k]) === JSON.stringify(b[k])),
      )
    if (same(mine, base) || same(mine, outside)) continue
    if (!same(outside, base)) {
      clash = true
      continue
    }
    for (const field of group) {
      if (Object.hasOwn(mine, field)) Object.assign(outside, { [field]: mine[field] })
      else delete outside[field]
    }
  }
  return clash
}

// Orca owns the file buffer. Keep both edits to the same property as a separate conflict note.
export function merge(base: Board, outside: Board, mine: Board) {
  const result = structuredClone(outside)
  const index = (doc: Board) => new Map(doc.nodes.map((n) => [n.id, n]))
  const original = index(base),
    local = index(mine),
    remote = index(result)
  const conflicts: Item[] = []
  function conflict(n: Item) {
    conflicts.push({
      id: crypto.randomUUID(),
      parent: 'root',
      kind: 'note',
      title: '冲突草稿 · ' + n.title.slice(0, 220),
      body: JSON.stringify(n, null, 2),
    })
  }
  for (const n of mine.nodes) {
    const old = original.get(n.id),
      other = remote.get(n.id)
    if (!old && !other) {
      result.nodes.push(n)
      continue
    }
    if (!old) {
      conflict(n)
      continue
    }
    if (!other) {
      if (JSON.stringify(old) !== JSON.stringify(n)) conflict(n)
      continue
    }
    if (mergeFields(old, other, n)) conflict(n)
  }
  result.nodes = result.nodes.filter(
    (n) =>
      !original.has(n.id) ||
      local.has(n.id) ||
      JSON.stringify(n) !== JSON.stringify(original.get(n.id)),
  )
  result.nodes.push(...conflicts)
  result.revision = Math.max(mine.revision, outside.revision) + 1
  try {
    return validate(result)
  } catch {
    throw new Error('层级冲突，请先保留草稿')
  }
}
