import type { nodeKinds } from './document.mjs'
export type Kind = (typeof nodeKinds)[number]
export type Passage = { id: string; line?: number; quote: string; page?: number }
export type Item = {
  id: string
  title: string
  kind: Kind
  parent: string | null
  body: string
  source?: string
  view?: 'map' | 'document' | null
  collapsed?: string[]
  path?: string
  url?: string
  from?: string | null
  links?: { from: string; label?: string }[]
  edgeLabel?: string
  anchor?: Passage
  x?: number | null
  y?: number | null
  folded?: boolean
  z?: number | null
  area?: string | null
}
export type Board = { format: 'thinkshaper'; version: 1; nodes: Item[]; revision: number }
export type Patch =
  | { op: 'connect' | 'disconnect'; id: string; from: string; label?: string }
  | { op: 'markdown'; id: string; text: string; tag?: string }
  | { op: 'externalize'; id: string; path: string }
  | { op: 'tree'; nodes: Item[] }
  | { op: 'arrange'; id: string }
  | { op: 'update'; id: string; set: Partial<Item>; before?: string | null }
  | { op: 'add'; node: Item }
  | { op: 'remove'; id: string; recursive: boolean }
export type Snapshot = {
  sources?: Record<
    string,
    { kind: Kind; title: string; path?: string; tag?: string; error?: string }
  >
  remap?: Record<string, string>
  converted?: string
  doc: Board
  etag: string
  undo: boolean
  redo: boolean
  changed: {
    id: string
    title: string
    fields: string[]
    line?: number
    before?: string
    after?: string
    path?: string
  }[]
}

export const uid = () => 'n-' + crypto.randomUUID().slice(0, 12)
export function item(kind: Kind, parent: string): Item {
  return { id: uid(), kind, parent, title: '', body: '' }
}
