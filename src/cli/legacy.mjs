import { blank, id, check, validate } from '../core/document.mjs'
function plain(v) {
  if (typeof v === 'string') return v
  if (v?.text) return v.text
  return (v?.content || []).map(plain).join(v?.type === 'doc' ? '\n' : '')
}
export function migrate(raw) {
  const snapshot = raw.snapshot ?? raw
  const original = snapshot.excalidraw
  check(original?.scenes || snapshot.store, '无法识别旧版文件')
  const doc = blank(raw.title || '导入的画布')
  const warnings = []
  const rows = original
    ? Object.values(original.scenes).flatMap((scene) =>
        scene.elements
          .filter((e) => !e.isDeleted && !e.containerId && !e.customData?.rightooLabel)
          .map((e) => [e.customData?.rightoo?.shape, e]),
      )
    : Object.values(snapshot.store)
        .filter((s) => s.typeName === 'shape')
        .map((s) => [s, s])
  const unique = new Set(['root'])
  function uid(key) {
    const next = key && !unique.has(key) && /^[a-z0-9][a-z0-9:_.-]{0,127}$/i.test(key) ? key : id()
    unique.add(next)
    return next
  }
  for (const [s, el] of rows) {
    const type = s?.type || el.type
    const props = s?.props || {}
    const meta = s?.meta || {}
    const base = { id: uid(s?.id || el.id), parent: 'root', x: el.x || 0, y: el.y || 0 }
    if (type === 'mindmap' && props.topics?.length) {
      const ids = new Map(props.topics.map((t) => [t.id, t.parent ? uid(t.id) : base.id]))
      for (const t of props.topics)
        doc.nodes.push({
          ...(!t.parent ? base : { id: ids.get(t.id), parent: ids.get(t.parent) }),
          kind: t.parent ? 'topic' : 'map',
          title: t.title || '未命名',
          body: t.body || '',
          folded: !!t.folded,
        })
    } else if (['note', 'text', 'frame'].includes(type) || meta.markdownFile) {
      const text =
        plain(props.richText) || props.text || el.text || el.name || meta.workspaceName || '未命名'
      doc.nodes.push({
        ...base,
        kind: 'note',
        title: text.split('\n')[0].slice(0, 500) || '未命名',
        body:
          meta.attachment?.text ??
          text.split('\n').slice(1).join('\n') +
            (meta.noteMarkdownTail || meta.workspaceMarkdown || ''),
      })
    } else warnings.push({ type, id: el.id })
  }
  return {
    doc: validate(doc),
    unsupported: warnings,
    notice: '另存内容副本。旧图形样式、分组、原始附件、聊天和历史仅保留在原件中。',
  }
}
