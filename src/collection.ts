import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import { visit } from 'unist-util-visit'
import { addNote, attachFile, type Point } from './canvas-commands'
import type { Editor } from './canvas/canvas-engine'

export type CaptureKind = 'thought' | 'find'
export type CaptureRow = {
  id: string
  seq: number
  kind: CaptureKind
  scope: string
  title: string
  excerpt: string
  url: string
  filename: string
  mime: string
  size: number
  created: number
  revision: number
  processed: number
}
export type Capture = CaptureRow & {
  note: string
  originalText: string
  knowledge: string
  bundle: string
  clip?: { author?: string; site?: string; published?: string; images: { url: string; local?: string }[] }
}
const endpoint = '/api/collection'
export async function collectionRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(endpoint + path, { cache: 'no-store', ...init })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || '无法读取资料库')
  return result
}
export const jsonRequest = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
export function saveCapture(
  kind: CaptureKind,
  scope: string,
  data: { note?: string; title?: string; url?: string; originalText?: string },
  file?: File,
) {
  if (!file)
    return collectionRequest<Capture>(
      '?' + new URLSearchParams({ kind, scope }),
      jsonRequest('POST', data),
    )
  if (file.size > 32 * 1024 * 1024) throw Error('单个原件最大 32 MB')
  const form = new FormData()
  form.set('file', file)
  form.set('title', data.title || file.name)
  form.set('note', data.note || '')
  return collectionRequest<Capture>(
    '?' + new URLSearchParams({ kind, scope }),
    { method: 'POST', body: form },
  )
}
export function capturePath(id: string, scope: string, operation = '') {
  return (
    '/' +
    encodeURIComponent(id) +
    (operation ? '/' + operation : '') +
    '?' +
    new URLSearchParams({ scope })
  )
}
export async function originalFile(source: Capture) {
  const response = await fetch(
    endpoint + capturePath(source.id, source.scope, 'original'),
  )
  if (!response.ok) throw Error('无法读取原件')
  return new File([await response.blob()], source.filename, {
    type: source.mime,
  })
}
export function findType(row: CaptureRow) {
  if (row.url)
    return new URL(row.url).hostname === 'github.com' ? 'GitHub' : '网页'
  if (row.filename)
    return row.filename.split('.').at(-1)?.toUpperCase().slice(0, 8) || '文件'
  return '文章'
}
function clipDocumentBody(source: Capture) {
  const text = source.knowledge || source.originalText
  if (!source.clip?.images.length) return text
  const archived = new Map(source.clip.images.filter(i => i.local).map(i => [i.url, i.local!]))
  if (!archived.size) return text
  const edits = new Map<number, { end: number; local: string }>()
  const tree = unified().use(remarkParse).use(remarkGfm).parse(text)
  visit(tree, node => {
    if (node.type !== 'image' && node.type !== 'link' && node.type !== 'definition') return
    const local = archived.get(node.url)
    const from = node.position?.start.offset, to = node.position?.end.offset
    if (!local || from === undefined || to === undefined) return
    const at = text.slice(from, to).lastIndexOf(node.url)
    if (at >= 0) edits.set(from + at, { end: from + at + node.url.length, local })
  })
  let body = text
  for (const [from, edit] of [...edits].sort(([a], [b]) => b - a))
    body = body.slice(0, from) + edit.local + body.slice(edit.end)
  return body
}
export async function placeCapture(
  editor: Editor,
  source: Capture,
  point: Point,
) {
  const existing = editor
    .getCurrentPageShapes()
    .find((s) => s.meta.collectionId === source.id)
  if (existing) return existing.id
  let id: string
  if (source.filename)
    id = await attachFile(editor, await originalFile(source), point)
  else {
    const text =
      source.kind === 'thought'
        ? source.note.split('\n')[0] === source.title
          ? source.note.split('\n').slice(1).join('\n').trim()
          : source.note
        : clipDocumentBody(source)
    const description = source.kind === 'find' ? source.note : ''
    const body = [
      '# ' + source.title,
      description && '> ' + description.replace(/\n/g, '\n> '),
      text,
      source.url,
    ]
      .filter(Boolean)
      .join('\n\n')
    id = addNote(
      editor,
      point,
      body,
      source.kind === 'thought' ? 'yellow' : 'green',
      false,
    )
  }
  const shape = editor.getShape(id)
  if (!shape) throw Error('无法将资料放入画布页')
  editor.updateShape({
    id,
    type: shape.type,
    meta: {
      ...shape.meta,
      collectionId: source.id,
      collectionKind: source.kind,
      sourceName: source.filename || source.url || source.title,
      ...(source.url ? { collectionURL: source.url } : {}),
      ...(source.filename && source.knowledge
        ? { knowledgeText: source.knowledge }
        : {}),
      ...(source.bundle ? { knowledgeBundle: source.bundle } : {}),
      ...(source.filename && source.note
        ? { workspaceDescription: source.note.slice(0, 160) }
        : {}),
    },
  })
  return id
}
