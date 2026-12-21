import { check, change } from './document.mjs'
import {
  parseOutline,
  outlineEdit,
  firstLine,
  isMarkdown,
  nativePatch,
  nativeMarkdown,
} from './outline.mjs'

// The index stores a reference or a Markdown body. Parsed branches only exist
// while displaying an outline. Agent and UI resolve the same branch IDs.
export function projectViews(doc, readText) {
  const sources = Object.create(null),
    owners = new Map(),
    trees = new Map()
  let nodes,
    count = doc.nodes.length
  for (const [i, n] of doc.nodes.entries()) {
    if (n.view !== 'map') continue
    try {
      const src = sourceOf(doc, n, readText)
      const parsed = parseOutline(n, src.text)
      count += parsed.nodes.length - 1
      check(count <= 50000, '同时打开的分支过多，请收起其他导图')
      nodes ??= doc.nodes.slice()
      nodes[i] = parsed.nodes[0]
      for (const row of parsed.nodes) {
        check(!owners.has(row.id), '导图分支 ID 重复')
        owners.set(row.id, parsed)
        if (row !== parsed.nodes[0]) nodes.push(row)
      }
      trees.set(n.id, parsed)
      sources[n.id] = { kind: n.kind, tag: src.tag, path: n.path, title: n.title }
    } catch (e) {
      sources[n.id] = { kind: n.kind, path: n.path, title: n.title, error: e.message }
    }
  }
  return { doc: nodes ? { ...doc, nodes } : doc, sources, owners, trees }
}
export function sourceOf(doc, n, readText) {
  check(n, '找不到文档')
  if (n.kind === 'map') return { text: nativeMarkdown(doc, n) }
  if (n.kind === 'note') return { text: n.body }
  check(n.kind === 'file' && isMarkdown(n.path), '请选择 Markdown 文件')
  check(readText, '原生编辑器无法访问项目原件，请在分屏服务中打开')
  return readText(n)
}
function noteFields(n, body, title) {
  return {
    body,
    ...(title ? { title } : n.title === firstLine(n.body) ? { title: firstLine(body) } : {}),
  }
}
export function planEdit(doc, view, ops) {
  check(Array.isArray(ops) && ops.length, '缺少操作')
  const step = ops[0],
    n = doc.nodes.find((r) => r.id === step.id)
  if (step.op === 'markdown') {
    check(ops.length === 1 && n && typeof step.text === 'string', '无效的文档操作')
    if (n.kind === 'map') return { ops: [nativePatch(doc, n, step.text)] }
    check((n.kind === 'file' && isMarkdown(n.path)) || n.kind === 'note', '只能写入 Markdown')
    if (n.view === 'map') parseOutline(n, step.text)
    return n.kind === 'file'
      ? { write: { n, text: step.text, tag: step.tag } }
      : { ops: [{ op: 'update', id: n.id, set: noteFields(n, step.text, step.title) }] }
  }
  let tree
  for (const op of ops) {
    const target = op.op === 'add' ? op.node.parent : op.id
    const which = view.owners.get(target)
    if (!which) continue
    if (
      target === which.ref.id &&
      op.op !== 'add' &&
      (op.op !== 'update' ||
        !Object.keys(op.set).some((k) => ['title', 'body', 'folded'].includes(k)))
    )
      continue
    check(!tree || tree === which, '每次编辑一份 Markdown')
    tree = which
  }
  if (!tree) return { ops }
  const { ref } = tree
  const result = outlineEdit(tree, ops)
  const update = {}
  if (result.collapsed.length || ref.collapsed?.length) update.collapsed = result.collapsed
  let write
  if (result.text !== tree.text) {
    if (ref.kind === 'note') Object.assign(update, noteFields(ref, result.text))
    else write = { n: ref, text: result.text, tag: view.sources[ref.id].tag }
  }
  return {
    ops: Object.keys(update).length ? [{ op: 'update', id: ref.id, set: update }] : undefined,
    write,
    remap: result.remap,
    created: result.created.map((k) => result.remap[k] || k),
  }
}
export function embeddedChange(doc, ops) {
  const view = projectViews(doc)
  const plan = planEdit(doc, view, ops)
  check(!plan.write, '请使用分屏服务编辑独立文件')
  return { doc: plan.ops ? change(doc, plan.ops).doc : doc, remap: plan.remap }
}
