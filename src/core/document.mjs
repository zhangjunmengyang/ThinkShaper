export const id = () => 'n-' + crypto.randomUUID().slice(0, 12)
export function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status })
}
export function blank(title) {
  return {
    format: 'thinkshaper',
    version: 1,
    revision: 0,
    nodes: [{ id: 'root', kind: 'board', parent: null, title, body: '' }],
  }
}
export function relativeFile(p) {
  return (
    typeof p === 'string' &&
    p.length <= 640 &&
    !/[\\:\x00-\x1f]/.test(p) &&
    p
      .split('/')
      .every(
        (s) =>
          s &&
          !s.startsWith('.') &&
          !/(^node_modules$|^id_(rsa|ed25519)|\.(key|p12|pem|pfx|thinkshaper)$)/i.test(s),
      )
  )
}
export const nodeKinds = /** @type {const} */ (['board', 'note', 'map', 'topic', 'file', 'link'])
const allowed = [
  'id',
  'kind',
  'parent',
  'title',
  'body',
  'path',
  'url',
  'from',
  'links',
  'edgeLabel',
  'anchor',
  'x',
  'y',
  'source',
  'folded',
  'z',
  'area',
  'view',
  'collapsed',
]
export function incoming(n) {
  return n.from ? [{ from: n.from, label: n.edgeLabel }, ...(n.links || [])] : n.links || []
}
function clearEdges(n, remove) {
  if (n.from && remove(n.from)) {
    delete n.from
    delete n.edgeLabel
  }
  if (n.links) {
    n.links = n.links.filter((link) => !remove(link.from))
    if (!n.links.length) delete n.links
  }
}
const validLabel = (l) => l === undefined || (typeof l === 'string' && l.length <= 80)
export function validate(doc) {
  check(
    doc?.format === 'thinkshaper' && doc.version === 1 && Array.isArray(doc.nodes),
    '这不是项目画布 v1。如是旧版，请用 import-legacy 另存副本。',
  )
  check(
    Number.isSafeInteger(doc.revision) && doc.revision >= 0 && doc.nodes.length <= 50000,
    '画布版本或大小不合法',
  )
  const all = new Map(doc.nodes.map((n) => [n.id, n]))
  check(
    all.size === doc.nodes.length && all.get('root')?.kind === 'board',
    '节点 ID 重复或缺少主画布',
  )
  for (const n of doc.nodes) {
    check(
      Object.keys(n).every((k) => allowed.includes(k)),
      '不支持的节点属性',
    )
    check(
      n.view == null ||
        (n.kind === 'map' && n.view === 'document') ||
        (n.view === 'map' && ['note', 'file'].includes(n.kind)),
      '只有 Markdown 可以显示为导图',
    )
    check(
      n.collapsed == null ||
        (Array.isArray(n.collapsed) &&
          n.collapsed.length <= 50000 &&
          n.collapsed.every((k) => typeof k === 'string' && k.length <= 128)),
      '无效的折叠状态',
    )
    check(n.z == null || Number.isFinite(n.z), '图层无效')
    check(
      n.area == null || (typeof n.area === 'string' && n.area.trim() && n.area.length <= 80),
      '区域名称无效',
    )
    check(n.path === undefined || typeof n.path === 'string', '路径无效')
    check(n.from == null || (typeof n.from === 'string' && n.from), '连线无效')
    check(
      typeof n.id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9:_.-]{0,127}$/.test(n.id),
      '无效节点 ID',
    )
    check(nodeKinds.includes(n.kind), '无法识别节点类型')
    check(
      typeof n.title === 'string' &&
        n.title.trim() &&
        n.title.length <= 500 &&
        typeof n.body === 'string' &&
        n.body.length <= 500000,
      '标题或正文不合法',
    )
    if (n.source !== undefined)
      check(typeof n.source === 'string' && n.source.length <= 2048, '来源太长')
    if (n.folded !== undefined) check(typeof n.folded === 'boolean', '折叠状态无效')
    if (n.kind === 'file') check(relativeFile(n.path), '请使用项目内的普通相对路径')
    if (n.kind === 'link')
      check(
        typeof n.url === 'string' && /^https?:\/\//i.test(n.url) && URL.canParse(n.url),
        '仅支持 HTTP(S) 链接',
      )
    if (n.id === 'root') check(n.parent === null, '主画布不能移动')
    else
      check(
        (n.kind === 'topic' ? ['map', 'topic'] : ['board']).includes(all.get(n.parent)?.kind),
        '父节点不存在或类型错误 ' + n.id,
      )
    if (n.x != null || n.y != null)
      check(
        [n.x, n.y].every((v) => Number.isFinite(v) && Math.abs(v) < 1e6),
        '位置无效',
      )
    if (n.anchor !== undefined) {
      const a = n.anchor
      check(
        a &&
          typeof a.id === 'string' &&
          a.id.length <= 128 &&
          typeof a.quote === 'string' &&
          a.quote.length <= 1800 &&
          [a.line, a.page].every((k) => k === undefined || (Number.isSafeInteger(k) && k > 0)) &&
          Object.keys(a).every((k) => ['id', 'line', 'page', 'quote'].includes(k)),
        '引用位置无效',
      )
    }
    check(validLabel(n.edgeLabel) && (!n.edgeLabel || n.from), '连线名称无效')
    if (n.links !== undefined) {
      check(Array.isArray(n.links) && n.links.length <= 500, '连线过多')
      const seen = new Set([n.from, n.id])
      for (const link of n.links) {
        check(
          link &&
            typeof link.from === 'string' &&
            !seen.has(link.from) &&
            all.get(link.from)?.parent === n.parent &&
            n.kind !== 'topic' &&
            validLabel(link.label) &&
            Object.keys(link).every((k) => k === 'from' || k === 'label'),
          '连线无效或已存在',
        )
        seen.add(link.from)
      }
    }
    if (n.from)
      check(
        n.kind !== 'topic' &&
          all.get(n.from)?.parent === n.parent &&
          all.get(n.from)?.kind !== 'topic',
        '连线不能跨画布',
      )
    let cursor = n
    for (let depth = 0; cursor; depth++) {
      check(depth <= 100, '循环关系或层级超过 100')
      cursor = all.get(cursor.from || cursor.parent)
    }
  }
  return doc
}
export function descendants(nodes, root) {
  const ids = new Set([root])
  const kids = Map.groupBy(nodes, (n) => n.parent)
  for (const key of ids) for (const child of kids.get(key) || []) ids.add(child.id)
  return ids
}
export function change(doc, ops) {
  check(Array.isArray(ops) && ops.length && ops.length <= 1000, '需要 1 至 1000 项操作')
  const result = { ...doc, nodes: doc.nodes.map((n) => ({ ...n })) }
  const index = new Map(result.nodes.map((n) => [n.id, n]))
  const created = [],
    moved = new Set()
  for (const op of ops) {
    const nodes = result.nodes
    if (op.op === 'tree') {
      check(ops.length === 1 && op.nodes?.length && op.nodes[0].kind === 'map', '请选择一棵导图')
      const root = op.nodes[0]
      const existing = index.get(root.id)
      check(
        !existing ||
          (existing.kind === 'map' && op.id === existing.id && root.parent === existing.parent),
        '导图 ID 冲突',
      )
      const ids = existing ? descendants(nodes, existing.id) : new Set()
      const seen = new Set()
      for (const n of op.nodes) {
        check(
          !seen.has(n.id) &&
            (!index.has(n.id) || ids.has(n.id)) &&
            (n === root || (n.kind === 'topic' && seen.has(n.parent))),
          '导图中有无效分支',
        )
        seen.add(n.id)
        if (!ids.has(n.id)) created.push(n.id)
      }
      if (existing) {
        nodes[nodes.indexOf(existing)] = root
        result.nodes = nodes.filter((n) => n === root || !ids.has(n.id)).concat(op.nodes.slice(1))
      } else result.nodes = nodes.concat(op.nodes)
      continue
    }
    if (op.op === 'add') {
      const n = { id: id(), parent: 'root', kind: 'note', body: '', ...op.node }
      check(!index.has(n.id), 'ID 已存在')
      nodes.push(n)
      index.set(n.id, n)
      created.push(n.id)
      continue
    }
    const n = index.get(op.id)
    check(n, '找不到节点 ' + op.id, 409)
    if (op.op === 'connect' || op.op === 'disconnect') {
      const from = op.from
      check(
        from !== n.id &&
          index.has(from) &&
          index.get(from).parent === n.parent &&
          n.kind !== 'topic',
        '请选择同一画布的另一张卡片',
      )
      if (op.op === 'disconnect') {
        clearEdges(n, (k) => k === from)
        continue
      }
      const existing = incoming(n).find((link) => link.from === from)
      if (existing && op.label === undefined) continue
      const label = op.label?.trim() || undefined
      // Keep the legacy primary edge for older files. Additional edges form a graph.
      let primary = !n.from && !existing
      let cursor = index.get(from)
      for (let i = 0; primary && cursor; i++) {
        if (cursor === n || i >= 90) primary = false
        cursor = index.get(cursor.from)
      }
      if (primary || n.from === from) {
        n.from = from
        if (label) n.edgeLabel = label
        else delete n.edgeLabel
      } else n.links = [...(n.links || []).filter((l) => l.from !== from), { from, label }]
    } else if (op.op === 'arrange') {
      check(n.kind === 'board', '请选择画布')
      for (const child of nodes)
        if (child.parent === n.id) {
          delete child.x
          delete child.y
        }
    } else if (op.op === 'update') {
      check(
        op.set &&
          Object.keys(op.set).every((k) => allowed.includes(k) && !['id', 'kind'].includes(k)),
        '只能修改节点的可编辑属性',
      )
      if (op.set.parent && op.set.parent !== n.parent) {
        moved.add(n.id)
        delete n.area
        delete n.z
        delete n.x
        delete n.y
      }
      if ('from' in op.set && op.set.from !== n.from) delete n.edgeLabel
      Object.assign(n, op.set)
      if (op.before !== undefined) {
        check(
          op.before !== n.id &&
            (!op.before || nodes.some((x) => x.id === op.before && x.parent === n.parent)),
          '排序目标不存在',
        )
        nodes.splice(nodes.indexOf(n), 1)
        nodes.splice(op.before ? nodes.findIndex((x) => x.id === op.before) : nodes.length, 0, n)
      }
    } else if (op.op === 'remove') {
      check(n.id !== 'root', '不能删除主画布')
      const ids = descendants(nodes, n.id)
      check(ids.size === 1 || op.recursive === true, '请确认是否同时移除子项')
      for (const k of ids) index.delete(k)
      result.nodes = nodes.filter((x) => !ids.has(x.id))
      for (const x of result.nodes) clearEdges(x, (k) => ids.has(k))
    } else check(false, '不支持的操作')
  }
  if (moved.size)
    for (const n of result.nodes) {
      if (n.from || n.links)
        clearEdges(n, (k) => (moved.has(n.id) || moved.has(k)) && index.get(k)?.parent !== n.parent)
    }
  result.revision++
  return { doc: validate(result), created }
}
export function diff(a, b) {
  const old = new Map(a.nodes.map((n) => [n.id, n]))
  const changes = []
  for (const n of b.nodes) {
    const prev = old.get(n.id)
    const fields = prev
      ? allowed.filter(
          (k) =>
            n[k] !== prev[k] &&
            (typeof n[k] !== 'object' || JSON.stringify(n[k]) !== JSON.stringify(prev[k])),
        )
      : ['added']
    if (fields.length) changes.push({ id: n.id, title: n.title, fields })
    old.delete(n.id)
  }
  for (const n of old.values()) changes.push({ id: n.id, title: n.title, fields: ['removed'] })
  return changes
}
export function markdown(doc, root = 'root') {
  const kids = Map.groupBy(doc.nodes, (n) => n.parent)
  const lines = []
  function visit(n, depth) {
    check(n, '找不到节点')
    lines.push('#'.repeat(Math.min(depth, 6)) + ' ' + n.title, '')
    if (n.path || n.url) lines.push('[' + n.title + '](<' + (n.path || n.url) + '>)', '')
    if (n.body) lines.push(n.body, '')
    if (n.source) lines.push('> 来源　' + n.source, '')
    for (const child of kids.get(n.id) || []) visit(child, depth + 1)
  }
  visit(
    doc.nodes.find((n) => n.id === root),
    1,
  )
  return lines.join('\n')
}
