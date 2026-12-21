import { check, change, descendants, id } from './document.mjs'

export const isMarkdown = (path) =>
  /\.(md|markdown|mdown|mkd|mdx|markmap|mmd|mermaid)$/i.test(path || '')
const diagramExtensions = new Set([
  '.xmind',
  '.mm',
  '.opml',
  '.mmap',
  '.xmmap',
  '.itmx',
  '.itmz',
  '.mindnode',
  '.drawio',
  '.km',
  '.kityminder',
  '.smm',
  '.freemind',
  '.freeplane',
])
// A generic JSON file is only a candidate on explicit import.
export const diagramUploadExtensions = Object.freeze([...diagramExtensions, '.json'])
const extension = (path) => path?.slice(path.lastIndexOf('.')).toLowerCase()
export const isDiagram = (path) => diagramExtensions.has(extension(path))
export const isDiagramUpload = (path) => diagramUploadExtensions.includes(extension(path))
export const firstLine = (text) =>
  text
    .replace(/^\ufeff?(?:---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$))?/, '')
    .split(/\r?\n/)
    .find((s) => s.trim() && !/^---\s*$/.test(s))
    ?.replace(/^\s*(?:#+|[-*+])\s+/, '')
    .trim()
    .slice(0, 120) || 'Markdown'
const synthetic = (n) => ({ kind: 'map', id: n.id, parent: n.parent, title: n.title, body: '' })
function key(s) {
  let a = 17,
    b = 5381
  for (let i = 0; i < s.length; i++) {
    a = (Math.imul(a, 31) + s.charCodeAt(i)) | 0
    b = Math.imul(b, 33) ^ s.charCodeAt(i)
  }
  return (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36)
}
function label(raw) {
  const shaped = raw.match(
    /^([\w-]*(?:\(\(|\[\[|\(\[|\(|\[|\{|{{))(.*?)(\)\)|\]\]|\]\)|\)|\]|}}|\})$/,
  )
  return shaped && shaped[2].trim() ? [shaped[1], shaped[2], shaped[3]] : ['', raw, '']
}
// Each heading/list marker owns a slice of the source up to the next marker.
// Unchanged slices stay byte-for-byte intact, including comments, fences and whitespace.
export function parseOutline(ref, text, format = 'auto') {
  check(typeof text === 'string' && text.length <= 2e6, '文本过大，最多支持 2 MB')
  const eol = text.match(/\r\n|\n|\r/)?.[0] || '\n'
  const bom = text.startsWith('\ufeff') ? '\ufeff' : ''
  const lines = text.slice(bom.length).match(/[^\r\n]*(?:\r\n|\n|\r|$)/g) || []
  if (!lines.at(-1)) lines.pop()
  const flat = lines.map((l) => l.replace(/[\r\n]+$/, ''))
  let begin = 0,
    end = lines.length
  if (flat[0]?.trim() === '---') {
    const last = flat.findIndex((s, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(s))
    if (last > 0) begin = last + 1
  }
  const first = flat.findIndex((line, i) => i >= begin && line.trim())
  const block = first >= 0 && /^\s*(?:```|~~~)mermaid\s*$/i.test(flat[first])
  const start = block ? first + 1 : first
  const mermaid =
    format === 'mermaid' ||
    /\.(mmd|mermaid)$/i.test(ref.path || '') ||
    /^\s*mindmap\s*$/.test(flat[start] || '')
  if (mermaid) {
    check(/^\s*mindmap\s*$/.test(flat[start] || ''), '只支持 Mermaid mindmap')
    begin = start + 1
    if (block) {
      end = flat.findIndex((s, i) => i >= begin && /^\s*(?:```|~~~)\s*$/.test(s))
      check(
        end >= begin && !flat.slice(end + 1).some((s) => s.trim()),
        '请单独保存 mindmap 代码块再转换',
      )
    }
  }
  let fence = '',
    html = '',
    stack = [],
    entries = []
  const counts = new Map()
  const root = synthetic(ref)
  for (let i = begin; i < end; i++) {
    const line = flat[i]
    if (!line.trim()) continue
    let lead = '',
      title = '',
      trail = '',
      style = '',
      level = 0,
      indent = '',
      bullet = ''
    if (mermaid) {
      if (/^\s*(%%|::)/.test(line)) continue
      indent = line.match(/^\s*/)[0]
      level = indent.replaceAll('\t', '    ').length
      const [pre, t, suf] = label(line.trim())
      lead = indent + pre
      title = t
      trail = suf + line.slice(line.trimEnd().length)
      style = 'mermaid'
    } else {
      if (html) {
        if (line.includes(html)) html = ''
        continue
      }
      if (fence) {
        if (
          line.trim().startsWith(fence) &&
          !line
            .trim()
            .replace(/^`+|^~+/, '')
            .trim()
        )
          fence = ''
        continue
      }
      const code = line.match(/^\s*(`{3,}|~{3,})/)
      if (code) {
        fence = code[1]
        continue
      }
      if (line.trimStart().startsWith('<!--')) {
        if (!line.includes('-->')) html = '-->'
        continue
      }
      const heading = line.match(/^( {0,3}(#{1,6})[ \t]+)(.*?)([ \t]+#+[ \t]*|[ \t]*)$/)
      const list =
        !heading &&
        line.match(/^(([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)(.+?)([ \t]*)$/)
      if (heading) {
        style = 'heading'
        level = heading[2].length
        lead = heading[1]
        title = heading[3]
        trail = heading[4]
      } else if (list) {
        style = 'list'
        lead = list[1]
        indent = list[2]
        bullet = list[3]
        title = list[4]
        trail = list[5]
        level = indent.replaceAll('\t', '    ').length
        if (level >= 4 && stack.at(-1)?.style !== 'list') continue
      } else continue
    }
    if (!title.trim()) continue
    check(title.length <= 500, '分支标题超过 500 字，请先在 Markdown 中精简')
    while (stack.length) {
      const top = stack.at(-1)
      if (style === 'list' && top.style === 'heading') break
      if (style === top.style && top.level < level) break
      stack.pop()
    }
    const parent = stack.at(-1)
    const signature = key((parent?.node.id || ref.id) + '\x00' + title)
    const order = (counts.get(signature) || 0) + 1
    counts.set(signature, order)
    const node = {
      id: 'md-' + signature + '-' + order,
      kind: 'topic',
      parent: parent?.node.id || ref.id,
      title,
      body: '',
    }
    const entry = {
      i,
      node,
      lead,
      title,
      trail,
      style,
      level,
      indent,
      bullet,
      parent,
      ending: lines[i].slice(line.length),
    }
    entries.push(entry)
    stack.push(entry)
    check(stack.length <= 97 && entries.length < 50000, '导图过大或层级超过限制')
  }
  const top = entries[0]
  const single =
    top &&
    (top.style === 'mermaid' || (top.style === 'heading' && top.level === 1)) &&
    !entries.some((e) => e !== top && !e.parent)
  if (mermaid) check(single, 'Mermaid 导图需要一个根节点')
  const prefix = bom + lines.slice(0, begin).join('')
  const tail = lines.slice(end).join('')
  const preface = lines.slice(begin, top?.i ?? end).join('')
  const data = new Map()
  let nodes = [root]
  if (single) {
    root.title = top.title
    top.node = root
  } else root.body = preface.trim()
  for (const [index, e] of entries.entries()) {
    const body = lines.slice(e.i + 1, entries[index + 1]?.i ?? end).join('')
    e.body = body
    e.node.body = body.trim()
    if (e.node !== root) {
      e.node.parent = e.parent?.node.id || root.id
      nodes.push(e.node)
    }
    data.set(e.node.id, e)
  }
  for (const n of nodes) check(n.body.length <= 500000, '单个分支正文过长，请保留为文档')
  const folded = new Set(ref.collapsed || [])
  for (const n of nodes) if (folded.has(n.id)) n.folded = true
  Object.assign(root, {
    x: ref.x,
    y: ref.y,
    from: ref.from,
    links: ref.links,
    edgeLabel: ref.edgeLabel,
    anchor: ref.anchor,
    area: ref.area,
    z: ref.z,
    source: ref.source,
    path: ref.path,
  })
  return { ref, text, mermaid, prefix, tail, preface, data, nodes, eol }
}
function traversal(root, nodes) {
  const groups = Map.groupBy(nodes, (n) => n.parent),
    result = []
  function visit(n, depth) {
    check(depth < 100, '层级过深')
    result.push({ n, depth })
    for (const child of groups.get(n.id) || []) visit(child, depth + 1)
  }
  visit(root, 0)
  return result
}
function cleanTitle(t) {
  check(t.trim() && !/[\n\r]/.test(t), '标题只能使用单行文字')
  return t.trim()
}
// A list or heading in a native note belongs to that note, not the outline.
// Quote these notes in Markdown so re-opening them cannot create phantom branches.
function quoteBody(body) {
  return /^[ \t]*(?:#{1,6}\s|(?:[-+*]|\d{1,9}[.)])\s|`{3,}|~{3,}|<!--)/m.test(body)
}
function bodyText(body, depth) {
  const value = body.replace(/\r\n?/g, '\n')
  return quoteBody(value)
    ? value.replace(/^/gm, '> ')
    : depth < 6
      ? value
      : value.replace(/^/gm, '  '.repeat(depth - 5))
}
function restoreBody(row, old, depth) {
  if (!old) return row.body
  if (row.body === bodyText(old.body, depth).trim()) return old.body
  if (quoteBody(old.body) && row.body.split('\n').every((l) => l.startsWith('> ') || l === '>'))
    return row.body.replace(/^> ?/gm, '')
  return row.body
}
export function toMarkdown(nodes) {
  const rows = traversal(nodes[0], nodes)
  return (
    rows
      .map(({ n, depth }) => {
        const pad = '  '.repeat(Math.max(0, depth - 6))
        const title = (depth < 6 ? '#'.repeat(depth + 1) : pad + '-') + ' ' + cleanTitle(n.title)
        return title + (n.body ? '\n\n' + bodyText(n.body, depth) : '')
      })
      .join('\n\n') + '\n'
  )
}
export function writeOutline(parsed, nodes) {
  const { ref, data, prefix, tail, eol, preface, mermaid } = parsed
  const rows = traversal(nodes[0], nodes)
  const styles = new Map()
  const templates = new Map()
  for (const e of data.values())
    if (e.node !== parsed.nodes[0] && !templates.has(e.node.parent)) templates.set(e.node.parent, e)
  let text = prefix
  const root = rows[0].n
  const hidden = !data.has(root.id) && root.title === parsed.nodes[0].title
  if (!hidden && data.has(root.id)) text += preface
  const lineBreak = () => {
    if (text && !/[\r\n]$/.test(text) && text !== '\ufeff') text += eol
  }
  for (const { n, depth } of rows) {
    const e = data.get(n.id)
    if (depth === 0 && hidden) {
      text += n.body === parsed.nodes[0].body ? preface : n.body
      continue
    }
    lineBreak()
    const parent = styles.get(n.parent)
    const model = e || templates.get(n.parent)
    let style =
      hidden && depth === 1 && !model
        ? 'list'
        : mermaid
          ? 'mermaid'
          : !depth
            ? 'heading'
            : model?.style || (parent?.style === 'list' ? 'list' : 'heading')
    if (style === 'heading' && (parent?.style === 'list' || parent?.level === 6)) style = 'list'
    const same = e && e.node.parent === n.parent && !parent?.moved && style === e.style
    const level = same
      ? e.level
      : style === 'heading'
        ? (parent?.level || 0) + 1
        : parent?.style === style
          ? parent.level + 2
          : 0
    styles.set(n.id, { level, style, moved: !same })
    const title = cleanTitle(n.title)
    let lead = e?.lead || '',
      trail = e?.trail || ''
    if (!same) {
      if (style === 'heading') lead = '#'.repeat(level) + ' '
      else {
        const indent = ' '.repeat(level)
        if (style === 'mermaid') lead = indent + (e ? e.lead.slice(e.indent.length) : '')
        else if (e?.style === 'list') lead = indent + e.lead.slice(e.indent.length)
        else lead = indent + (model?.bullet || '-') + ' '
      }
    }
    text += lead + title + trail + (e ? e.ending : eol)
    const old = e?.node.body ?? (!depth ? parsed.nodes[0].body : '')
    if (n.body !== old) {
      check(!mermaid, 'Mermaid 分支不支持正文，请编辑源文本')
      if (n.body) {
        lineBreak()
        text += n.body.replace(/\r?\n/g, eol) + eol
      }
    } else if (e) text += e.body
    else if (!depth) text += preface
  }
  if (tail) lineBreak()
  text += tail
  const next = parseOutline(ref, text, mermaid ? 'mermaid' : 'auto')
  const remap = Object.create(null)
  const ok =
    rows.length === next.nodes.length &&
    rows.every(({ n }, i) => {
      const actual = next.nodes[i]
      remap[n.id] = actual.id
      return (
        actual.title === n.title &&
        (!i || remap[n.parent] === actual.parent) &&
        actual.body.trim() === n.body.trim()
      )
    })
  check(ok, '这次结构调整会改变其他 Markdown 内容，请在源文中编辑')
  const collapsed = rows.filter((r) => r.n.folded).map((r) => remap[r.n.id])
  for (const { n } of rows) if (remap[n.id] === n.id) delete remap[n.id]
  return { text, remap, collapsed }
}
export function outlineEdit(parsed, ops) {
  const root = parsed.nodes[0]
  const stub = { ...root, parent: 'root', from: null, links: undefined, edgeLabel: undefined }
  const sub = {
    format: 'thinkshaper',
    version: 1,
    revision: 0,
    nodes: [
      { ...synthetic({ id: 'root', parent: null, title: '画布' }), kind: 'board' },
      stub,
      ...parsed.nodes.slice(1),
    ],
  }
  const result = change(sub, ops)
  const nodes = result.doc.nodes.slice(1)
  check(nodes[0]?.id === root.id, '不能删除 Markdown 根节点')
  return { ...writeOutline(parsed, nodes), created: result.created }
}
export function nativeMarkdown(doc, root) {
  const ids = descendants(doc.nodes, root.id)
  return toMarkdown([root, ...doc.nodes.filter((n) => n !== root && ids.has(n.id))])
}
export function nativePatch(doc, n, text) {
  const parsed = parseOutline(n, text)
  check(
    parsed.data.has(n.id) && !parsed.preface.trim() && !parsed.prefix.trim() && !parsed.mermaid,
    '原生导图需要以一个一级标题开头。带前置元数据或多根的内容请保存为 Markdown',
  )
  const ids = descendants(doc.nodes, n.id)
  const prior = traversal(
    n,
    doc.nodes.filter((r) => ids.has(r.id)),
  )
  const pool = new Map()
  for (const { n: r } of prior.slice(1)) {
    const bucket = pool.get(r.title) || []
    bucket.push(r)
    pool.set(r.title, bucket)
  }
  const used = new Set([n.id]),
    aliases = new Map([[n.id, n.id]])
  const keep = new Set(parsed.nodes.map((i) => i.title))
  const depth = new Map([[n.id, 0]])
  const result = parsed.nodes.map((row, i) => {
    if (!i) return { ...n, title: row.title, body: restoreBody(row, n, 0) }
    const level = depth.get(row.parent) + 1
    depth.set(row.id, level)
    const matches = pool.get(row.title)
    let old = matches?.shift()
    if (!old && prior[i] && !keep.has(prior[i].n.title)) old = prior[i].n
    const key = old && !used.has(old.id) ? old.id : id()
    used.add(key)
    aliases.set(row.id, key)
    return {
      ...(old?.id === key ? old : {}),
      ...row,
      body: restoreBody(row, old, level),
      id: key,
      parent: aliases.get(row.parent),
    }
  })
  return { op: 'tree', id: n.id, nodes: result }
}
