import type { TLShape } from './canvas/canvas-record-types'
import type { BinaryFiles } from '@excalidraw/excalidraw/types'
import type { Editor } from './canvas/canvas-engine'
import { createShapeId, toRichText } from './canvas/canvas-engine'
import { textFromRichText } from './canvas/canvas-geometry.mjs'
import type { Topic } from './canvas/canvas-mind-map'
import { saveMindMap, layoutMindMap } from './canvas/canvas-mind-map'
export type Entry = {
  id: string
  path: string
  name: string
  text: string
  data?: string
  kind: 'note' | 'map' | 'file' | 'image' | 'shape' | 'folder'
  parent: string
}
const safe = (s: string) =>
  s
    .trim()
    .replace(/[\\/:\u0000-\u001f]/g, '-')
    .slice(0, 96)
export function outlineText(topics: Topic[]) {
  const children = Map.groupBy(topics, (n) => n.parent)
  const lines: string[] = []
  const stack = (children.get(null) ?? []).map((n) => ({ n, level: 0 }))
  const seen = new Set<string>()
  while (stack.length) {
    const { n, level } = stack.pop()!
    if (seen.has(n.id)) continue
    seen.add(n.id)
    lines.push(level ? '  '.repeat(level - 1) + '- ' + n.title : '# ' + n.title)
    for (const child of (children.get(n.id) ?? []).toReversed())
      stack.push({ n: child, level: level + 1 })
  }
  return lines.join('\n')
}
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
      readText = () => textFromRichText(s.props.richText as any)
      name = s.meta.workspaceName
        ? String(s.meta.workspaceName)
        : safe((text = readText()).split('\n', 1)[0] || '便签') + '.md'
    } else if (s.type === 'image') {
      kind = 'image'
      const asset = files[s.props.assetId as string]
      data = asset?.dataURL
      name = String(
        s.meta.workspaceName ||
          '图片.' + (asset?.mimeType?.split('/')[1] || 'png'),
      )
    } else if (s.meta.documentCard) {
      kind = 'file'
      name = String(attachment?.name || s.meta.rightooSourceTitle || '文档')
      text = String(attachment?.text ?? '')
      data = attachment?.data
    } else {
      name = (labels[s.type] || s.type) + '.json'
      readText = () => JSON.stringify({ type: s.type, props: s.props }, null, 2)
    }
    name = safe(String(s.meta.workspaceName || name)) || '文件'
    if (name === '.' || name === '..') name = '_' + name
    pending.set(s.id, {
      id: s.id,
      name,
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
export function editEntry(editor: Editor, item: Entry, value: string) {
  const shape = editor.getShape(item.id)
  if (!shape) return
  if (item.kind === 'map') {
    saveMindMap(
      editor,
      item.id,
      parseOutline(value),
      layoutMindMap(shape.props.topics as Topic[]),
    )
    return
  }
  if (item.kind === 'note') {
    editor.updateShape({
      id: item.id,
      type: shape.type,
      props: { richText: toRichText(value) },
    })
    return
  }
  if (item.kind === 'file') {
    const data = 'data:text/plain;charset=utf-8,' + encodeURIComponent(value)
    editor.updateShape({
      id: item.id,
      type: shape.type,
      meta: {
        attachment: { ...(shape.meta.attachment as object), text: value, data },
      },
    })
  }
}
