// Portable JSON Canvas interchange. No host, browser or filesystem dependencies.
import { check, id, incoming, relativeFile, validate, blank } from './document.mjs'
import { nativeMarkdown, firstLine } from './outline.mjs'
const contains = (g, n) =>
  n.x >= g.x && n.y >= g.y && n.x + n.width <= g.x + g.width && n.y + n.height <= g.y + g.height
function group(n) {
  return n.type === 'group'
}
export function importCanvas(raw, parent = 'root') {
  check(typeof raw === 'string' && raw.length <= 12 * 1024 * 1024, '画布文件过大')
  const { nodes, edges = [] } = JSON.parse(raw.replace(/^\uFEFF/, ''))
  check(
    Array.isArray(nodes) && nodes.length <= 1000 && Array.isArray(edges) && edges.length <= 5000,
    '请选择不超过 1000 个对象、5000 条边的 JSON Canvas',
  )
  const ids = new Set(),
    cards = new Map(),
    groups = nodes.filter(group)
  const warnings = new Set(['卡片会按内容重新排版，颜色、尺寸和连线样式不会保留。'])
  for (const n of nodes) {
    check(typeof n.id === 'string' && n.id && !ids.has(n.id), '节点缺少 ID 或 ID 重复')
    ids.add(n.id)
    check(
      [n.x, n.y, n.width, n.height].every(Number.isFinite) && n.width > 0 && n.height > 0,
      '节点位置或尺寸无效',
    )
  }
  const names = new Map()
  for (const [i, g] of groups.entries()) {
    const base =
      String(g.label || '区域 ' + (i + 1))
        .trim()
        .slice(0, 70) || '区域'
    let name = base,
      j = 1
    while ([...names.values()].includes(name)) name = base + ' ' + ++j
    names.set(g, name)
  }
  const used = new Set()
  for (const n of nodes) {
    if (group(n)) continue
    const card = { id: id(), parent, body: '', x: n.x, y: n.y }
    if (n.type === 'text') {
      check(typeof n.text === 'string', '文本卡片缺少正文')
      Object.assign(card, { kind: 'note', title: firstLine(n.text), body: n.text })
    } else if (n.type === 'file') {
      check(relativeFile(n.file), '文件路径必须是安全的项目相对路径')
      Object.assign(card, {
        kind: 'file',
        path: n.file,
        title: n.file.split('/').pop().slice(0, 500),
      })
      if (n.subpath) {
        check(typeof n.subpath === 'string' && n.subpath.startsWith('#'), '无效的文件锚点')
        card.source = n.file + n.subpath
      }
    } else if (n.type === 'link') {
      check(
        typeof n.url === 'string' && /^https?:\/\//i.test(n.url) && URL.canParse(n.url),
        '只支持 HTTP(S) 网页',
      )
      Object.assign(card, { kind: 'link', title: new URL(n.url).hostname, url: n.url })
    } else throw Error('不支持的画布对象 ' + String(n.type).slice(0, 50))
    const inside = groups
      .filter((g) => contains(g, n))
      .sort((a, b) => a.width * a.height - b.width * b.height)
    if (inside.length) {
      card.area = names.get(inside[0])
      used.add(inside[0])
    }
    if (inside.length > 1) warnings.add('重叠区域只保留最小的一个。')
    cards.set(n.id, card)
  }
  if (groups.length) warnings.add('分组按空间包含关系转换为区域，背景图和空组不导入。')
  const pairs = new Set()
  for (const edge of edges) {
    let a = cards.get(edge.fromNode),
      b = cards.get(edge.toNode)
    if (edge.fromEnd === 'arrow' && edge.toEnd === 'none') [a, b] = [b, a]
    if (!a || !b || a === b || pairs.has(a.id + '|' + b.id)) {
      warnings.add('略过了重复、自连或端点无效的连线。')
      continue
    }
    pairs.add(a.id + '|' + b.id)
    const label = String(edge.label || '')
    if (label.length > 80) warnings.add('连线名称仅保留前 80 字。')
    ;(b.links ??= []).push({ from: a.id, ...(label ? { label: label.slice(0, 80) } : {}) })
  }
  const rows = [...cards.values()]
  check(rows.length, '没有可导入的卡片')
  const sample = blank('preview')
  sample.nodes.push(...rows.map((n) => ({ ...n, parent: 'root' })))
  validate(sample)
  return {
    nodes: rows,
    edges: pairs.size,
    areas: used.size,
    warnings: [...warnings],
    files: rows.filter((n) => n.path).map((n) => n.path),
  }
}
export function exportCanvas(doc, page = 'root', boxes) {
  check(
    doc.nodes.some((n) => n.id === page && n.kind === 'board'),
    '请选择画布',
  )
  const nodes = [],
    edges = [],
    areas = new Map(),
    warnings = new Set()
  const cards = doc.nodes.filter((n) => n.parent === page)
  const reserved = new Set(cards.map((n) => n.id))
  let serial = 0
  const unique = () => {
    while (reserved.has('ts-' + serial)) serial++
    return 'ts-' + serial++
  }
  for (const [i, n] of cards.entries()) {
    const b = boxes?.get(n.id)
    const row = {
      id: n.id,
      x: Math.round(b?.x ?? n.x ?? Math.floor(i / 3) * 480),
      y: Math.round(b?.y ?? n.y ?? (i % 3) * 310),
      width: Math.round(b?.w ?? (n.kind === 'file' ? 410 : 314)),
      height: Math.round(b?.h ?? 240),
    }
    if (n.kind === 'file') {
      Object.assign(row, { type: 'file', file: n.path })
      if (n.source?.startsWith(n.path + '#')) row.subpath = n.source.slice(n.path.length)
    } else if (n.kind === 'link') Object.assign(row, { type: 'link', url: n.url })
    else {
      let text = n.body
      if (n.kind === 'map') {
        text = nativeMarkdown(doc, n)
        warnings.add('导图转换为 Markdown。')
      } else if (!text || firstLine(text) !== n.title)
        text = '# ' + n.title + (text ? '\n\n' + text : '')
      if (n.kind === 'board') warnings.add('子画布只导出标题和摘要。')
      if (n.source) text += '\n\n> ' + n.source
      Object.assign(row, { type: 'text', text })
    }
    if ((n.kind === 'file' || n.kind === 'link') && n.body)
      warnings.add('文件和网页的画布备注不导出。')
    if (n.area) {
      const list = areas.get(n.area) || []
      list.push(row)
      areas.set(n.area, list)
    }
    nodes.push(row)
    for (const link of incoming(n))
      edges.push({
        id: unique(),
        fromNode: link.from,
        toNode: n.id,
        ...(link.label ? { label: link.label } : {}),
      })
  }
  const groups = []
  for (const [label, items] of areas) {
    const x = Math.min(...items.map((n) => n.x)) - 16,
      y = Math.min(...items.map((n) => n.y)) - 40
    groups.push({
      id: unique(),
      type: 'group',
      label,
      x,
      y,
      width: Math.max(...items.map((n) => n.x + n.width)) - x + 16,
      height: Math.max(...items.map((n) => n.y + n.height)) - y + 16,
    })
  }
  return { data: { nodes: [...groups, ...nodes], edges }, warnings: [...warnings] }
}
