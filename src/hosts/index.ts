import { createLocal } from './local'
import { createOrca, type OrcaDocument } from './orca'
import type { Queries, Mutation, Edit } from './protocol'
import type { Snapshot } from '../core/types'

export type { Mutation, Preview } from './protocol'

export const client = crypto.randomUUID()
const buffer = (window as Window & { orca?: { document?: OrcaDocument } }).orca?.document
const host = buffer ? createOrca(buffer) : createLocal(client)
export const capabilities = Object.freeze({ files: !!host.files, selection: host.selection })
export const listen = host.listen
export const leave = host.leave ?? (() => {})
export function api<K extends keyof Queries>(
  key: K,
  ...args: Queries[K][0] extends undefined ? [] : [Queries[K][0]]
) {
  return host.send(key, args[0] ?? {}) as Promise<Queries[K][1]>
}
export function mutate(action: Mutation, edit: Edit) {
  return host.send(action, edit) as Promise<Snapshot>
}
function files() {
  if (!host.files) throw Error('当前宿主无法访问项目文件')
  return host.files
}
export const request: NonNullable<typeof host.files>['request'] = (...args) =>
  files().request(...args)
export const previewUpload = (file: File) => files().previewUpload(file)
export const exportFile = async (id: string, format: string) =>
  (await request('download', { id, format })).blob()
export const asset = (id: string, signal: AbortSignal, full: boolean) =>
  request('asset', { id, full }, signal)
