import { createHash } from 'node:crypto'
import { Worker } from 'node:worker_threads'
import path from 'node:path'
import { check, relativeFile, id } from '../core/document.mjs'
import { isDiagramUpload, isMarkdown, parseOutline, toMarkdown } from '../core/outline.mjs'
function job(data) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./formats-worker.mjs', import.meta.url), {
      workerData: data,
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 192 },
    })
    const timer = setTimeout(() => {
      reject(Error('导图转换超时，原件未修改'))
      void w.terminate()
    }, 12000)
    w.once('message', (m) => (m.error ? reject(Error(m.error)) : resolve(m.result)))
    w.once('error', reject)
    w.once('exit', () => {
      clearTimeout(timer)
      reject(Error('转换终止，请检查文件格式和大小'))
    })
  })
}
function summary({ nodes, format, warnings }) {
  const levels = new Map([[nodes[0].id, 0]])
  const rows = nodes.slice(1, 7)
  const depths = rows.map((n) => {
    const depth = (levels.get(n.parent) ?? 0) + 1
    levels.set(n.id, depth)
    return depth
  })
  return {
    format,
    warnings,
    title: nodes[0].title,
    count: nodes.length,
    sample: rows.map((n) => n.title),
    depths,
  }
}
export async function importDiagram(store, opts, preview = false, actor = 'agent') {
  const current = store.read()
  const ref = opts.id
    ? current.index.get(opts.id)
    : { kind: 'file', id: id(), path: opts.input, parent: opts.page || 'root' }
  check(
    ref?.kind === 'file' &&
      relativeFile(ref.path) &&
      (isDiagramUpload(ref.path) || isMarkdown(ref.path)),
    '请选择项目内的导图文件',
  )
  const a = store.asset(ref.id, current.doc, ref)
  const title = ref.title || path.parse(ref.path).name
  check(a.size <= 64 * 1024 * 1024, '导图过大')
  let result
  if (isMarkdown(ref.path)) {
    const text = store.readText(ref).text
    const parsed = parseOutline({ ...ref, title }, text)
    const keys = new Map(parsed.nodes.map((n) => [n.id, id()]))
    result = {
      format: parsed.mermaid ? 'Mermaid' : 'Markdown',
      warnings: ['副本独立编辑。需要同步原文时，请用「显示为导图」。'],
      nodes: parsed.nodes.map((n) => ({
        ...n,
        id: keys.get(n.id),
        path: undefined,
        parent: keys.get(n.parent) || ref.parent,
      })),
    }
  } else result = await job({ file: a.file, ext: a.ext, title })
  const { nodes } = result
  const root = nodes[0]
  root.parent = ref.parent
  root.source = ref.path
  if (ref.area) root.area = ref.area
  const info = { ...summary(result), tag: a.tag }
  if (preview)
    return opts.outline
      ? { ...info, nodes: nodes.map(({ id, parent, title }) => ({ id, parent, title })) }
      : info
  check(
    (!opts.tag || opts.tag === a.tag) && store.asset(ref.id, current.doc, ref).tag === a.tag,
    '原件已更新，请重新预览',
    409,
  )
  const saved = store.transact('apply', { actor, etag: opts.etag, ops: [{ op: 'tree', nodes }] })
  return { ...info, etag: saved.etag, id: root.id }
}
export async function exportDiagram(store, key, format = 'md') {
  const { index, trees } = store.display()
  const root = index.get(key)
  check(root?.kind === 'map', '请选择导图根节点')
  const outline = trees.get(key)
  if (outline && !outline.mermaid && format === 'md') return Buffer.from(outline.text)
  const rows = store.branch(key).nodes
  const nodes = [root, ...rows.filter((n) => n.id !== root.id)]
  if (format === 'md') return Buffer.from(toMarkdown(nodes))
  check(['opml', 'mm', 'mmd', 'xmind'].includes(format), '不支持此导出格式')
  return Buffer.from(await job({ nodes, format }))
}

export async function previewUpload(bytes, name) {
  const ext = path.extname(name).toLowerCase(),
    title = path.basename(name, ext).slice(0, 240)
  check(isDiagramUpload(name), '请选择支持的导图文件')
  const result = await job({ bytes, ext, title })
  return { nodes: result.nodes, ...summary(result) }
}

export function inventory(store) {
  const { doc, etag } = store.read()
  const files = [],
    missing = [],
    seen = new Set()
  let size = Buffer.byteLength(JSON.stringify(doc, null, 2)) + 1
  for (const n of doc.nodes) {
    if (n.kind !== 'file' || seen.has(n.path)) continue
    seen.add(n.path)
    check(seen.size <= 1000, '便携包最多包含 1000 份原件')
    try {
      const a = store.asset(n.id, doc, n)
      if (
        !a.file.endsWith(path.sep + n.path.split('/').join(path.sep)) ||
        /(^|\/)(?:credentials|secrets?|tokens?|passwords?)(\.|\/|$)/i.test(n.path)
      )
        throw Error()
      size += a.size
      files.push({ id: n.id, path: n.path, tag: a.tag, size: a.size })
    } catch {
      missing.push(n.path)
    }
  }
  const stamp = createHash('sha256')
    .update(JSON.stringify([etag, files, missing]))
    .digest('hex')
  return { stamp, size, files, missing, limit: 64 * 1024 * 1024 }
}
export async function bundle(store, stamp) {
  const list = inventory(store)
  check(stamp === list.stamp, '原件或索引已改变，请重新检查清单', 409)
  check(list.size <= list.limit, '便携包超过 64 MiB，请改用索引副本')
  check(list.missing.length === 0, '部分原件缺失、受限或为目录，请先修复引用')
  const result = await job({ bundle: { file: store.file, stamp } })
  return Buffer.from(result)
}
