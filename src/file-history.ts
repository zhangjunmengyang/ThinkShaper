import type { BinaryFileData, BinaryFiles } from '@excalidraw/excalidraw/types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { Board } from './boards'
import { projectEntries, type Entry } from './files'
import type { TLShape } from './canvas/canvas-record-types'
import { ownerId } from './canvas/excalidraw-shapes.mjs'
import { sceneRecords } from './canvas/excalidraw-records.mjs'

type Scene = { elements: ExcalidrawElement[]; groups: TLShape[] }
type Native = {
  pageId: string
  scenes: Record<string, Scene>
  files: BinaryFiles
}
export type StoredFile = {
  entry: Entry
  shape: TLShape
  asset?: BinaryFileData
}
export type FileVersion = {
  boardId: string
  revision: number
  id: string
  path: string
  time: number
  action: '新增' | '修改' | '移动' | '删除' | '恢复' | '冲突稿'
  restoredFrom?: number
  actor: string
  value?: StoredFile
}
export type Conflict = {
  key: string
  fileId: string
  path: string
  draft?: StoredFile
  actor: string
}
export const equivalent = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b)
const native = (board?: Board) =>
  board?.snapshot?.excalidraw as Native | undefined

export function boardFiles(board?: Board) {
  const n = native(board),
    result = new Map<string, StoredFile>()
  if (!n) return result
  for (const [page, scene] of Object.entries(n.scenes)) {
    const records = sceneRecords(scene.elements, scene.groups, page) as Map<
      string,
      TLShape
    >
    for (const entry of projectEntries([...records.values()], n.files)) {
      const shape = records.get(entry.id)!
      result.set(entry.id, {
        entry,
        shape,
        asset: n.files[String(shape.props.assetId)],
      })
    }
  }
  return result
}
function sameFile(a?: StoredFile, b?: StoredFile) {
  if (!a || !b) return a === b
  return (
    a.entry.path === b.entry.path &&
    a.entry.kind === b.entry.kind &&
    (a.shape.meta.workspaceMarkdown ?? '') === (b.shape.meta.workspaceMarkdown ?? '') &&
    (a.shape.meta.workspaceDescription || '') ===
      (b.shape.meta.workspaceDescription || '') &&
    a.entry.description === b.entry.description &&
    a.entry.text === b.entry.text &&
    a.entry.data === b.entry.data &&
    a.shape.props.color === b.shape.props.color &&
    (a.shape.meta.sourceId || '') === (b.shape.meta.sourceId || '') &&
    (a.shape.meta.sourceRevision ?? null) ===
      (b.shape.meta.sourceRevision ?? null)
  )
}
export function fileChanges(
  previous: Board | undefined,
  next: Board,
  actor: string,
) {
  if (previous?.snapshot === next.snapshot) return []
  const before = boardFiles(previous),
    after = boardFiles(next)
  const versions: FileVersion[] = []
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(id),
      file = after.get(id)
    if (sameFile(old, file)) continue
    versions.push({
      boardId: next.id,
      revision: next.revision,
      id,
      time: next.updated,
      actor,
      value: file,
      path: (file || old)!.entry.path,
      action: !old
        ? '新增'
        : !file
          ? '删除'
          : file.entry.path !== old.entry.path
            ? '移动'
            : '修改',
    })
  }
  return versions
}
function bundles(scene?: Scene) {
  const result = new Map<string, ExcalidrawElement[]>()
  for (const el of scene?.elements || []) {
    const id = ownerId(el)
    const items = result.get(id)
    if (items) items.push(el)
    else result.set(id, [el])
  }
  return result
}
function sameBundle(a?: ExcalidrawElement[], b?: ExcalidrawElement[]) {
  const live = (els?: ExcalidrawElement[]) =>
    els
      ?.filter((e) => !e.isDeleted)
      .map((e) => {
        const { version, versionNonce, updated, seed, index, ...body } = e
        return body
      }) || []
  return equivalent(live(a), live(b))
}
// Rebase changes by card identity. A bound label and its shape always travel together.
export function mergeBoards(
  base: Board,
  draft: Board,
  disk: Board,
  actor: string,
): Board {
  const original = native(base),
    local = native(draft),
    remote = native(disk)
  if (!local || !remote)
    throw Error('无法合并此画布格式，编辑已保留在当前窗口。')
  const conflicts = new Map((disk.conflicts || []).map((c) => [c.key, c]))
  for (const c of base.conflicts || [])
    if (!draft.conflicts?.some((d) => d.key === c.key)) conflicts.delete(c.key)
  for (const c of draft.conflicts || [])
    if (!base.conflicts?.some((d) => d.key === c.key)) conflicts.set(c.key, c)
  const scenes = { ...remote.scenes }
  const files = boardFiles(draft)
  for (const [page, scene] of Object.entries(local.scenes)) {
    if (!remote.scenes[page]) {
      scenes[page] = scene
      continue
    }
    const old = bundles(original?.scenes[page]),
      ours = bundles(scene),
      theirs = bundles(remote.scenes[page])
    const oldOrder = [...old.keys()],
      ourOrder = [...ours.keys()],
      theirOrder = [...theirs.keys()]
    const ordered = equivalent(oldOrder, ourOrder)
      ? [...theirOrder, ...ourOrder]
      : [...ourOrder, ...theirOrder]
    const elements: ExcalidrawElement[] = []
    for (const id of new Set(ordered)) {
      const a = old.get(id),
        b = ours.get(id),
        c = theirs.get(id)
      if (sameBundle(a, b) || sameBundle(b, c)) elements.push(...(c || []))
      else if (sameBundle(a, c)) elements.push(...(b || []))
      else {
        elements.push(...(c || []))
        const key = crypto.randomUUID(),
          file = files.get(id)
        conflicts.set(key, {
          key,
          fileId: id,
          path: file?.entry.path || boardFiles(disk).get(id)?.entry.path || id,
          draft: file,
          actor,
        })
      }
    }
    const groups = new Map(remote.scenes[page].groups.map((g) => [g.id, g]))
    for (const g of scene.groups)
      if (
        !equivalent(
          g,
          original?.scenes[page]?.groups.find((v) => v.id === g.id),
        )
      )
        groups.set(g.id, g)
    scenes[page] = { elements, groups: [...groups.values()] }
  }
  const messages = equivalent(base.messages, draft.messages)
    ? disk.messages
    : [...disk.messages, ...draft.messages.slice(base.messages.length)]
  return {
    ...disk,
    description:
      base.description === draft.description
        ? disk.description
        : draft.description,
    title: base.title === draft.title ? disk.title : draft.title,
    backgroundColor: base.backgroundColor === draft.backgroundColor
      ? disk.backgroundColor
      : draft.backgroundColor,
    messages,
    conversationStarts: { ...disk.conversationStarts, ...draft.conversationStarts },
    conflicts: [...conflicts.values()],
    snapshot: {
      ...disk.snapshot,
      excalidraw: {
        ...remote,
        scenes,
        files: { ...remote.files, ...local.files },
      },
    },
  }
}
