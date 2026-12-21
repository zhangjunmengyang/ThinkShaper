import type { Board, Item, Passage, Patch, Snapshot } from '../core/types'
type Manifest = {
  stamp: string
  files: { path: string }[]
  missing: string[]
  size: number
  limit: number
}
export type Preview = {
  nodes?: Item[]
  format: string
  warnings: string[]
  sample: string[]
  depths: number[]
  title: string
  count: number
  tag: string
}

export type Mutation = 'apply' | 'undo' | 'redo' | 'convert'
export type Queries = {
  index: [undefined, Board]
  inventory: [undefined, Manifest]
  export: [undefined, { text: string }]
  source: [{ id: string }, { text: string; tag?: string }]
  files: [{ q: string }, string[]]
  matches: [{ names: string[] }, string[]]
  convert: [{ id: string; preview: true; outline: true }, Preview]
  poll: [
    { etag?: string; page: string; visible: (string | undefined)[] },
    (Snapshot | { doc?: undefined }) & { tags?: Record<string, string> },
  ]
  panel: [
    {
      client: string
      page: string
      selected: string[]
      edge?: { from: string; id: string }
      passage?: Passage
      editing: boolean
      etag: string
    },
    unknown,
  ]
}
export type Action = keyof Queries | Mutation
export type Edit = { ops: Patch[]; etag?: string; id?: string; tag?: string }
export type Transport = {
  selection: boolean
  send: (action: Action, args: object) => Promise<unknown>
  listen: (signal: AbortSignal, notify: () => void) => void
  leave?: () => void
  files?: {
    request: (
      route: 'asset' | 'bundle' | 'download' | 'search',
      args: object,
      signal?: AbortSignal,
    ) => Promise<Response>
    previewUpload: (file: File) => Promise<Preview>
  }
}
