import { noteCoverDescription, noteDocumentParts } from './canvas/note-document'
export { noteDocumentParts } from './canvas/note-document'
import type { TLShape } from './canvas/canvas-record-types'
import type { BinaryFiles } from '@excalidraw/excalidraw/types'
import type { Editor } from './canvas/canvas-engine'
import { createShapeId, toRichText } from './canvas/canvas-engine'
import { textFromRichText } from './canvas/canvas-geometry.mjs'
import type { Topic } from './canvas/canvas-mind-map'
import { saveMindMap, layoutMindMap } from './canvas/canvas-mind-map'
import { fileCoverTitle } from './canvas/canvas-document-title'
import { outlineText, replaceBranchMarkdown } from './topic-document'
export { outlineText } from './topic-document'
export type Entry = {
  id: string
  path: string
  name: string
  description: string
  text: string
  data?: string
  kind: 'note' | 'map' | 'file' | 'image' | 'video' | 'shape' | 'folder'
  parent: string
}
export const descriptionLimit = 160
export function cleanDescription(value: unknown): string {
  if (typeof value !== 'string') return ''
  const clean = value.trim().replace(/\s+/gu, ' ')
  return [...clean.slice(0, descriptionLimit * 2)]
    .slice(0, descriptionLimit)
    .join('')
}
export function canvasDescription(custom: string | undefined, items: Entry[]) {
  if (custom) return cleanDescription(custom)
  if (!items.length) return '空白画布，尚未添加内容。'
  const roots = items.filter((entry) => !entry.path.includes('/'))
  const primaryMap = roots.find((entry) => entry.kind === 'map')
  if (primaryMap) {
    return cleanDescription(
      primaryMap.name.replace(/\.md$/i, '') + ' · ' + primaryMap.description,
    )
  }
  const names = (roots.length ? roots : items)
    .slice(0, 3)
    .map((entry) =>
      entry.kind === 'note'
        ? entry.name.replace(/\.md$/i, '').replace(/[，,：:]$/, '')
        : entry.name,
    )
  return cleanDescription(
    '包含' + names.map((name) => '「' + name + '」').join('、') + '。',
  )
}
const safe = (s: string) =>
  s
    .trim()
    .replace(/[\\/:\u0000-\u001f]/g, '-')
    .slice(0, 96)
export function parseOutline(input: string, title?: string): Topic[] {
  const lines = input
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim())
  if (!lines.length) throw Error('请先添加文字')
  const root = {
    id: createShapeId(),
    parent: null,
    title:
      title ||
      lines
        .shift()!
        .trim()
        .replace(/^#+\s*/, ''),
  }
  const topics: Topic[] = [root],
    parents = [root.id]
  let section = 0
  if (lines.length > 600)
    throw Error('单张导图最多支持 600 行，请选取章节后再生成')
  if (/^#\s+/.test(input.trimStart()) || /^\s*>/m.test(input)) {
    const markdown = title ? '# ' + title + '\n' + input : input
    return replaceBranchMarkdown(topics, root.id, markdown)
  }
  for (const line of lines) {
    const value = line.trim(),
      heading = value.match(/^(#{1,6})\s+(.+)/),
      bullet = line.match(/^(\s*)(?:[-*•]|\d+[.)、])\s*(.+)/)
    let level = heading
      ? Math.max(1, heading[1].length - 1)
      : bullet
        ? section + 1 + Math.floor(bullet[1].replace(/\t/g, '  ').length / 2)
        : Math.max(1, section + 1)
    if (heading) section = level
    level = Math.min(level, parents.length)
    const id = createShapeId()
    topics.push({
      id,
      parent: parents[level - 1],
      title: heading?.[2] || bullet?.[2] || value,
    })
    parents.splice(level, parents.length, id)
  }
  return topics
}
export function entries(editor: Editor): Entry[] {
  return projectEntries(
    editor.getCurrentPageShapes(),
    (editor.snapshot() as any).excalidraw.files,
  )
}
export function projectEntries(shapes: TLShape[], files: BinaryFiles): Entry[] {
  const byId = new Map(shapes.map((s) => [s.id, s]))
  const pending = new Map<string, Entry>()
  const contents = Map.groupBy(shapes, (shape) => shape.parentId)
  for (const s of shapes) {
    const attachment = s.meta.attachment as
      { name?: string; text?: string; data?: string } | undefined
    let kind: Entry['kind'] = 'shape',
      text: string | undefined,
      readText = () => '',
      data: string | undefined,
      name: string
    const labels: Record<string, string> = {
      arrow: '连线',
      geo: '形状',
      draw: '笔迹',
      line: '线段',
      highlight: '标注',
    }
    if (s.type === 'frame' || s.type === 'group') {
      kind = 'folder'
      name = safe(String(s.props.name || s.meta.workspaceName || '分组'))
    } else if (s.type === 'mindmap') {
      kind = 'map'
      const ts = s.props.topics as Topic[]
      readText = () => outlineText(ts)
      name =
        safe(ts.find((t) => t.parent === null)?.title || '思维导图') + '.md'
    } else if (s.type === 'note' || s.type === 'text') {
      kind = 'note'
      const cover = textFromRichText(s.props.richText as any)
      readText = () => s.type === 'note' && typeof s.meta.noteMarkdownTail === 'string'
        ? String(s.meta.noteHeadingPrefix || '') + cover + s.meta.noteMarkdownTail
        : cover
      name = s.meta.workspaceName
        ? String(s.meta.workspaceName)
        : safe(cover.split('\n', 1)[0].replace(/^#\s+/, '') || '便签') + '.md'
    } else if (s.type === 'image') {
      kind = 'image'
      const asset = files[s.props.assetId as string]
      data = asset?.dataURL
      name = String(
        s.meta.workspaceName ||
          '图片.' + (asset?.mimeType?.split('/')[1] || 'png'),
      )
    } else if (s.type === 'video' || attachment?.data?.startsWith('data:video/')) {
      kind = 'video'
      name = String(attachment?.name || s.meta.rightooSourceTitle || '视频')
      data = attachment?.data || String(s.props.url || '')
    } else if (s.meta.documentCard) {
      kind = 'file'
      name = String(attachment?.name || s.meta.rightooSourceTitle || '文档')
      if (s.meta.markdownFile) name = fileCoverTitle(s.meta) + '.md'
      text = String(attachment?.text ?? s.meta.documentPreview ?? '')
      data = attachment?.data
    } else {
      name = (labels[s.type] || s.type) + '.json'
      readText = () => JSON.stringify({ type: s.type, props: s.props }, null, 2)
    }
    if (typeof s.meta.knowledgeText === 'string') text = s.meta.knowledgeText
    name = safe(String(s.meta.workspaceName || name)) || '文件'
    if (name === '.' || name === '..') name = '_' + name
    const describe = () => {
      if (s.type === 'note') return cleanDescription(noteCoverDescription(s.meta))
      const custom = cleanDescription(s.meta.workspaceDescription)
      if (custom) return custom
      if (kind === 'folder') {
        const children = contents.get(s.id) || []
        if (!children.length) return '空文件夹，可在此归集资料。'
        const names = children
          .slice(0, 3)
          .map((c) => pending.get(c.id)?.name)
          .filter(Boolean)
        return cleanDescription(
          `含 ${children.length} 个直属项目：${names.join('、')}`,
        )
      }
      if (kind === 'map') {
        const topics = s.props.topics as Topic[]
        const root = topics.find((t) => t.parent === null)
        const branches: string[] = []
        for (const t of topics) {
          if (t.parent === root?.id) branches.push(t.title)
          if (branches.length === 3) break
        }
        return cleanDescription(
          branches.length
            ? '主要分支：' + branches.join('、')
            : '单一主题：' + (root?.title || '新导图'),
        )
      }
      if (kind === 'note' || kind === 'file') {
        const excerpt = (text ??= readText()).slice(0, 1200).trim()
        if (excerpt) {
          const newline = excerpt.indexOf('\n')
          const body =
            newline >= 0 &&
            !/[，,：:]$/.test(excerpt.slice(0, newline)) &&
            safe(excerpt.slice(0, newline)) + '.md' === name
              ? excerpt.slice(newline + 1).trim() || excerpt
              : excerpt
          return cleanDescription(body)
        }
        if (kind === 'note') return '空白便签，可写入文字。'
      }
      if (kind === 'file' || kind === 'image' || kind === 'video') {
        const originalName =
          attachment?.name || String(s.meta.sourceName || name)
        const extension = originalName
          .match(/\.([a-z0-9]{1,12})$/i)?.[1]
          .toUpperCase()
        return (
          (extension ? extension + ' ' : '') +
          (kind === 'image' ? '图片原件' : kind === 'video' ? '视频原件' : '附件原件')
        )
      }
      return (labels[s.type] || '图形') + '的画布对象记录'
    }
    let description: string | undefined
    pending.set(s.id, {
      id: s.id,
      name,
      get description() {
        return (description ??= describe())
      },
      path: '',
      kind,
      get text() {
        return (text ??= readText())
      },
      data,
      parent: s.parentId,
    })
  }
  // Resolve duplicate names independently of paint order, including duplicate folder names.
  const occupied = new Set<string>(),
    nextNumber = new Map<string, number>()
  const visiting = new Set<string>()
  function assign(item: Entry): string {
    if (item.path) return item.path
    if (visiting.has(item.id)) throw Error('文件夹存在循环引用')
    visiting.add(item.id)
    const parent = pending.get(item.parent)
    const prefix = parent?.kind === 'folder' ? assign(parent) + '/' : ''
    const original = item.name
    const base = prefix + original
    let n = nextNumber.get(base) ?? 1
    while (occupied.has(prefix + item.name)) {
      item.name = original.replace(
        /(\.[^./]+)?$/,
        (_m, ext) => ' · ' + ++n + (ext || ''),
      )
    }
    nextNumber.set(base, n)
    occupied.add(prefix + item.name)
    visiting.delete(item.id)
    item.path = prefix + item.name
    return item.path
  }
  for (const id of [...byId.keys()].sort()) assign(pending.get(id)!)
  return [...pending.values()]
}
export function editEntry(editor: Editor, item: Entry, value: string, description?: string) {
  const shape = editor.getShape(item.id)
  if (!shape) return
  if (item.kind === 'map') {
    saveMindMap(
      editor,
      item.id,
      replaceBranchMarkdown(shape.props.topics as Topic[], (shape.props.topics as Topic[]).find(t => !t.parent)!.id, value),
      layoutMindMap(shape.props.topics as Topic[]),
    )
    return
  }
  if (item.kind === 'note') {
    editor.updateShape({
      id: item.id,
      type: shape.type,
      ...(shape.type === 'note' ? noteDocumentParts(value, description, shape.meta.workspaceDescription) : {props: { richText: toRichText(value) }}),
    })
    return
  }
  if (item.kind === 'file') {
    const mime = item.data?.match(/^data:(text\/[a-z+.-]+)/i)?.[1] ?? 'text/plain'
    const data = 'data:' + mime + ';charset=utf-8,' + encodeURIComponent(value)
    editor.updateShape({
      id: item.id,
      type: shape.type,
      meta: {
        attachment: { ...(shape.meta.attachment as object), text: value, data },
      },
    })
  }
}

export function usesTextContent(item: Entry, shape: TLShape) {
  if (item.kind === 'note') return true
  if (item.kind !== 'file') return false
  const mime = item.data?.match(/^data:([^;,]*)/)?.[1]
  if (mime?.startsWith('text/')) return true
  if (mime && mime !== 'application/octet-stream') return false
  const original = (shape.meta.attachment as { name?: string } | undefined)?.name
  return /\.(md|markdown|txt|log|csv)$/i.test(original ?? item.name)
}

export function objectMarkdown(shape: TLShape, item: Entry, topic?: string): string {
  if (item.kind === 'map') return outlineText(shape.props.topics as Topic[], topic)
  if (topic) throw Error('此对象没有导图主题')
  if (usesTextContent(item, shape)) return item.text
  return typeof shape.meta.workspaceMarkdown === 'string' ? shape.meta.workspaceMarkdown
    : item.kind === 'file' ? item.text : ''
}

export function writeObjectMarkdown(editor: Editor, item: Entry, content: string, topic?: string, bullets = false) {
  const shape = editor.getShape(item.id)
  if (!shape || shape.isLocked || editor.getInstanceState().isReadonly) throw Error('文档当前不可编辑')
  if (bullets && item.kind !== 'map') throw Error('只有思维导图支持大纲列表')
  if (!bullets && objectMarkdown(shape, item, topic) === content) return
  if (item.kind === 'map') {
    const topics = shape.props.topics as Topic[]
    const id = topic ?? topics.find(t => !t.parent)!.id
    saveMindMap(editor, item.id, replaceBranchMarkdown(topics, id, content, bullets), layoutMindMap(topics))
  } else if (usesTextContent(item, shape)) editEntry(editor, item, content)
  else editor.updateShape({ id: item.id, type: shape.type, meta: { workspaceMarkdown: content } })
}
