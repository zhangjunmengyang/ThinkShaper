import { type Reading } from '../resources/reader'
import { type Item, type Patch, type Kind } from '../../core/types'
import { type MindProps } from '../mindmap/mind'
import { type Insertion } from './insert'
import { type WireSelection } from './wires'
import { type SourceControl } from '../app/sources'

import type { createNavigation } from './navigation'
export type Actions = {
  jump: (p: NonNullable<Item['anchor']>) => void
  source: SourceControl
  choose: (ids: string[]) => void
  remove: (ids: string[]) => void
  copy: (ids: string[]) => void
  clear: () => void
  select: (n: Item, multiple: boolean) => void
  read: (id?: string) => void
  focus: (n: Item) => void
  rename: (n: Item) => void
  replace: (n: Item) => void
  edit: (n: Item) => void
  add: (kind: Kind, parent?: string, pos?: { x: number; y: number }) => void
  apply: (ops: Patch[]) => void
}
export type SceneProps = MindProps & {
  navigation: ReturnType<typeof createNavigation>
  naming?: string
  inserting?: Insertion
  wire?: WireSelection
  pickWire: (value: WireSelection | undefined) => void
  children: (controls: React.ReactNode) => React.ReactNode
  notice: (text: string) => void
  page: Item
  childrenByParent: Map<string | null, Item[]>
  selected: string[]
  tags: Record<string, string>
  hand: boolean
  pan: (value: boolean) => void
  actions: Actions
  reveal?: { id: string; command?: string }
  reading?: Reading
  changes: Set<string>
}
