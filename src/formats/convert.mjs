import { unzipSync, zipSync, strToU8 } from 'fflate'
import { SaxesParser } from 'saxes'
import plist from 'bplist-parser'
import { inflateRawSync } from 'node:zlib'
import { randomUUID } from 'node:crypto'

const max = 16 * 1024 * 1024
function ensure(ok, message = '没有识别到可转换的导图结构') {
  if (!ok) throw Error(message)
}
function decode(buf) {
  const encoding =
    buf[0] === 255 && buf[1] === 254
      ? 'utf-16le'
      : buf[0] === 254 && buf[1] === 255
        ? 'utf-16be'
        : 'utf-8'
  return new TextDecoder(encoding, { fatal: true }).decode(buf)
}
function xml(text) {
  const p = new SaxesParser()
  const stack = []
  let root,
    count = 0
  p.on('doctype', (s) => ensure(!s.includes('['), '不支持自定义 XML 实体'))
  p.on('opentag', (n) => {
    ensure(++count < 250000 && stack.length < 360, 'XML 结构过大')
    const row = { name: n.name.split(':').pop().toLowerCase(), a: n.attributes, c: [], value: '' }
    if (stack.length) stack.at(-1).c.push(row)
    else root = row
    stack.push(row)
  })
  const add = (s) => {
    if (stack.length) stack.at(-1).value += s
  }
  p.on('text', add)
  p.on('cdata', add)
  p.on('closetag', () => stack.pop())
  p.write(text).close()
  return root
}
const children = (n, key) => n?.c.filter((c) => c.name === key) || []
const one = (n, key) => n?.c.find((c) => c.name === key)
const full = (n) => (n ? (n.value + n.c.map(full).join(' ')).trim() : '')
const plain = (value) =>
  String(value || '')
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
    .trim()
const tree = (title, children = [], body = '', folded = false) => ({
  title,
  children,
  body,
  folded,
})
function fromPlist(n) {
  if (n.name === 'array') return n.c.map(fromPlist)
  if (n.name === 'dict') {
    const obj = Object.create(null)
    for (let i = 0; i < n.c.length; i += 2) obj[n.c[i].value] = fromPlist(n.c[i + 1])
    return obj
  }
  return n.value
}
function drawio(root) {
  const pages = root.name === 'mxfile' ? children(root, 'diagram') : [root]
  return pages.flatMap((page) => {
    let model = page.name === 'diagram' ? page.c[0] : page
    if (!model && page.value) {
      const raw = page.value.trim()
      model = xml(
        raw.startsWith('<')
          ? raw
          : decodeURIComponent(
              inflateRawSync(Buffer.from(raw, 'base64'), { maxOutputLength: max }).toString('utf8'),
            ),
      )
    }
    const cells = one(model, 'root')?.c || []
    const items = new Map(),
      links = [],
      parents = new Set()
    for (const entry of cells) {
      const c = entry.name === 'mxcell' ? entry : one(entry, 'mxcell')
      if (!c) continue
      const { id, value, source, target, edge, vertex } = c.a
      if (edge === '1' && source && target) links.push([source, target])
      if (vertex === '1') items.set(entry.a.id || id, tree(plain(entry.a.label || value)))
    }
    for (const [a, b] of links) {
      if (!items.has(a) || !items.has(b)) continue
      ensure(!parents.has(b), '这份 draw.io 包含多父节点，无法直接转换为树')
      items.get(a).children.push(items.get(b))
      parents.add(b)
    }
    const roots = [...items].filter(([key]) => !parents.has(key)).map(([, n]) => n)
    const seen = new Set(roots)
    for (const n of seen) for (const c of n.children) seen.add(c)
    ensure(seen.size === items.size, '这份 draw.io 包含循环关系')
    return roots
  })
}
export function convert(bytes, ext, title) {
  ensure(bytes.length <= 64 * 1024 * 1024, '导图源文件超过 64 MiB')
  let raw = bytes
  if (bytes[0] === 80 && bytes[1] === 75) {
    let size = 0,
      count = 0
    const files = unzipSync(bytes, {
      filter(f) {
        ensure(++count < 8000, '压缩条目过多')
        if (
          !/(^|\/)(content\.json|content\.xml|document\.xml|mapdata\.xml|contents\.xml)$/i.test(
            f.name,
          )
        )
          return false
        size += f.originalSize
        ensure(size <= max, '导图数据展开后超过 16 MiB')
        return true
      },
    })
    const entry = Object.keys(files)
      .sort((a, b) => Number(b.endsWith('content.json')) - Number(a.endsWith('content.json')))
      .find((k) => !k.startsWith('__MACOSX'))
    ensure(entry, '找不到可读的导图数据，文件可能受密码保护或版本不兼容')
    raw = files[entry]
  }
  ensure(raw.length <= max, '导图数据超过 16 MiB')
  let count = 0
  const guard = (depth) => ensure(++count <= 49000 && depth < 96, '导图过大或层级过深')
  let roots, format
  if (ext === '.mindnode') {
    format = 'MindNode'
    const data =
      Buffer.from(raw).subarray(0, 6).toString() === 'bplist'
        ? plist.parseBuffer(Buffer.from(raw))[0]
        : fromPlist(xml(decode(raw)).c[0])
    const visit = (n, d = 0) => {
      guard(d)
      return tree(
        plain(n.title?.text || n.title),
        (n.subnodes || []).map((c) => visit(c, d + 1)),
        plain(n.note?.text || n.note),
      )
    }
    roots = data.canvas?.mindMaps?.map((m) => visit(m.mainNode))
  } else {
    const text = decode(raw).trim()
    if (/^[\[{]/.test(text)) {
      const obj = JSON.parse(text)
      if (Array.isArray(obj) && obj[0]?.rootTopic) {
        format = 'Xmind'
        const visit = (n, d = 0) => {
          guard(d)
          const kids = [...(n.children?.attached || []), ...(n.children?.detached || [])]
          return tree(
            n.title,
            kids.map((c) => visit(c, d + 1)),
            [n.notes?.plain?.content, n.href].filter(Boolean).join('\n\n'),
            n.branch === 'folded',
          )
        }
        roots = obj.map((s) => visit(s.rootTopic))
      } else {
        const root = obj.root || obj
        ensure(root?.data?.text != null)
        format = ext === '.km' || ext === '.kityminder' ? 'KityMinder' : 'SimpleMindMap'
        const visit = (n, d = 0) => {
          guard(d)
          return tree(
            plain(n.data?.text),
            (n.children || []).map((c) => visit(c, d + 1)),
            plain(n.data?.note),
            n.data?.expand === false || n.data?.expandState === 'collapse',
          )
        }
        roots = [visit(root)]
      }
    } else {
      const doc = xml(text)
      if (doc.name === 'opml') {
        format = 'OPML'
        const visit = (n) =>
          tree(
            n.a.text || n.a.title,
            children(n, 'outline').map(visit),
            n.a._note || n.a.description,
          )
        roots = children(one(doc, 'body'), 'outline').map(visit)
      } else if (doc.name === 'map' && one(doc, 'node')) {
        format = 'FreeMind / Freeplane'
        const visit = (n) => {
          const rich = (type) =>
            full(n.c.find((c) => c.name === 'richcontent' && c.a.TYPE === type))
          return tree(
            n.a.TEXT || rich('NODE'),
            children(n, 'node').map(visit),
            [rich('NOTE'), rich('DETAILS'), n.a.LINK].filter(Boolean).join('\n\n'),
            n.a.FOLDED === 'true',
          )
        }
        roots = children(doc, 'node').map(visit)
      } else if (doc.name === 'xmap-content' || one(doc, 'sheet')) {
        format = 'Xmind XML'
        const visit = (n) =>
          tree(
            full(one(n, 'title')),
            children(one(n, 'children'), 'topics').flatMap((g) => children(g, 'topic').map(visit)),
            full(one(one(n, 'notes'), 'plain')),
            n.a.branch === 'folded',
          )
        roots = children(doc, 'sheet').flatMap((s) => children(s, 'topic').map(visit))
      } else if (doc.name === 'mxfile' || doc.name === 'mxgraphmodel') {
        format = 'draw.io'
        roots = drawio(doc)
      } else if (one(doc, 'onetopic') || one(doc, 'topics')?.c[0]?.a?.OId) {
        format = 'MindManager'
        const visit = (n) =>
          tree(
            one(n, 'text')?.a?.PlainText || full(one(n, 'text')),
            children(one(n, 'subtopics'), 'topic').map(visit),
            full(one(n, 'notes')),
          )
        roots = children(one(doc, 'onetopic') || one(doc, 'topics'), 'topic').map(visit)
      } else {
        format = 'iThoughts'
        const visit = (n) => tree(n.a.text, children(n, 'topic').map(visit), n.a.note)
        roots = children(one(doc, 'topics') || doc, 'topic').map(visit)
      }
    }
  }
  ensure(roots?.length)
  const nodes = [],
    warnings = ['仅转换树形结构和可识别的文字。样式、跨分支关系和内嵌附件请在原件中查看。']
  if (roots.length > 1) warnings.push('多张导图或多个根主题已归到同一根节点下。')
  let total = 0
  function flatten(n, parent, depth) {
    ensure(depth < 97 && nodes.length < 49000, '导图过大或层级过深')
    const id = 'n-' + randomUUID().slice(0, 12)
    const label = String(n.title || '').trim() || '未命名'
    const body = [label.length > 500 ? label : '', n.body].filter(Boolean).join('\n\n')
    total += body.length + label.length
    ensure(total < 9e6 && body.length <= 500000, '导图正文过大')
    nodes.push({
      id,
      parent,
      kind: depth ? 'topic' : 'map',
      title: label.replace(/\s*\n\s*/g, ' ').slice(0, 500),
      body,
      ...(n.folded ? { folded: true } : {}),
    })
    for (const child of n.children) flatten(child, id, depth + 1)
  }
  flatten(roots.length === 1 ? roots[0] : tree(title, roots), 'root', 0)
  return { nodes, format, warnings }
}
const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\n', '&#10;')
export function exportTree(nodes, format) {
  const groups = Map.groupBy(nodes, (n) => n.parent)
  const kids = (n) => groups.get(n.id) || []
  const walk = (n, depth = 0) => {
    const children = kids(n).map((c) => walk(c, depth + 1))
    if (format === 'opml')
      return (
        '<outline text="' +
        escape(n.title) +
        '"' +
        (n.body ? ' _note="' + escape(n.body) + '"' : '') +
        '>' +
        children.join('') +
        '</outline>'
      )
    if (format === 'mm')
      return (
        '<node TEXT="' +
        escape(n.title) +
        '"' +
        (n.folded ? ' FOLDED="true"' : '') +
        '>' +
        (n.body
          ? '<richcontent TYPE="NOTE"><html><body><p>' +
            escape(n.body) +
            '</p></body></html></richcontent>'
          : '') +
        children.join('') +
        '</node>'
      )
    if (format === 'mmd')
      return '  '.repeat(depth + 1) + n.title.replace(/[\r\n]+/g, ' ') + '\n' + children.join('')
    if (format === 'xmind')
      return {
        id: n.id,
        class: 'topic',
        title: n.title,
        ...(n.body ? { notes: { plain: { content: n.body } } } : {}),
        ...(n.folded ? { branch: 'folded' } : {}),
        ...(children.length ? { children: { attached: children } } : {}),
      }
    throw Error('不支持此导出格式')
  }
  const root = nodes[0],
    s = walk(root)
  if (format === 'opml')
    return Buffer.from(
      '<?xml version="1.0" encoding="UTF-8"?><opml version="2.0"><head><title>' +
        escape(root.title) +
        '</title></head><body>' +
        s +
        '</body></opml>',
    )
  if (format === 'mm') return Buffer.from('<map version="1.0.1">' + s + '</map>')
  if (format === 'mmd') return Buffer.from('mindmap\n' + s)
  const sheet = { id: randomUUID(), class: 'sheet', title: root.title, rootTopic: s }
  const file = (obj) => strToU8(JSON.stringify(obj))
  return Buffer.from(
    zipSync({
      'content.json': file([sheet]),
      'metadata.json': file({ creator: { name: 'ThinkShaper' }, activeSheetId: sheet.id }),
      'manifest.json': file({ 'file-entries': { 'content.json': {}, 'metadata.json': {} } }),
    }),
  )
}

export function archive(entries) {
  return zipSync(entries, { level: 1 })
}
