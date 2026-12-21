import { unified } from 'unified'
import remarkParse from 'remark-parse'
import gfm from 'remark-gfm'
import rehype from 'remark-rehype'
import type { RootContent, Element } from 'hast'
import type { Node as RichNode } from 'prosemirror-model'
import { schema, inlineDocument } from './inline-markdown.ts'

// Preserve the position of inline HTML, never pass the HTML itself to the DOM.
const parser = unified()
  .use(remarkParse)
  .use(gfm)
  .use(rehype, {
    handlers: {
      html: (_, node) => ({
        type: 'element',
        tagName: 'source-token',
        properties: {},
        children: [],
        position: node.position,
      }),
    },
  })
type Span = {
  index?: number
  separator?: string
  start: number
  end: number
  original: RichNode
  write?: (node: RichNode) => string
}
const startOf = (n: RootContent) => n.position!.start.offset!
const endOf = (n: RootContent) => n.position!.end.offset!
const elements = (children: RootContent[]) =>
  children.filter((c): c is Element => c.type === 'element')

// Generated outlines and plain prose need no inline tokenizer. Bail out for
// Markdown constructs, including GFM autolinks and continuation lines.
function simpleBlocks(text: string) {
  if (text.length < 8000) return
  const blocks: { start: number; end: number; line: number; level: number; body: string }[] = []
  let start = 0,
    line = 1,
    paragraph = false
  for (const row of text.split(/\r\n?|\n/)) {
    const end = start + row.length
    if (row) {
      const level = row.match(/^(#{1,6}) /)?.[1].length || 0
      const body = level ? row.slice(level + 1) : row
      if (
        (!level && paragraph) ||
        !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ,，。！？、；（）-]*$/u.test(body) ||
        body.endsWith(' ')
      )
        return
      blocks.push({ start, end, line, level, body })
      paragraph = !level
    } else paragraph = false
    line++
    start = end + (text[end] === '\r' && text[end + 1] === '\n' ? 2 : 1)
  }
  return blocks
}

// A single ProseMirror document owns selection and history. Source spans are
// used only when saving, so a normal edit retains untouched Markdown bytes.
export function markdownDocument(input: string) {
  const bom = input.startsWith('\ufeff') ? '\ufeff' : ''
  const raw = input.slice(bom.length)
  const eol = raw.match(/\r\n?|\n/)?.[0] || '\n'
  const spans: Span[] = []
  const source = (n: RichNode): Span | undefined => spans[n.attrs.sid]
  const original = (s: Span) => raw.slice(s.start, s.end)
  function remember(
    type: string,
    start: number,
    end: number,
    line: number,
    attrs: object,
    children: RichNode[],
    write?: Span['write'],
  ) {
    const node = schema.node(type, { sid: spans.length, line, ...attrs }, children)
    spans.push({ start, end, original: node, write })
    return node
  }
  function textBlock(n: Element, tag = n.tagName) {
    const { children } = n,
      level = /^h[1-6]$/.test(tag) ? Number(tag[1]) : 0
    const type = level ? 'heading' : tag === 'p' ? 'paragraph' : tag === 'pre' ? 'code_block' : tag
    const start = startOf(n),
      end = endOf(n)
    const positioned = children.filter((c) => c.position)
    const cell = tag === 'td' || tag === 'th'
    const empty = raw.slice(start, end)
    let from = positioned.length ? startOf(positioned[0]) : end
    if (!positioned.length && cell)
      from = start + (empty.startsWith('|') ? 1 : 0) + (/[ \t]/.test(empty) ? 1 : 0)
    const to = positioned.length ? endOf(positioned.at(-1)!) : from
    const inline = inlineDocument(children, raw.slice(from, to), from, tag === 'pre', cell)
    const parts = Array.from(inline.doc.content.content)
    return remember(type, start, end, n.position!.start.line, { level }, parts, (node) => {
      const updated = inline.write(node)
      return raw.slice(start, from) + updated.replace(/(?<!\r)\n/g, eol) + raw.slice(to, end)
    })
  }
  function blocks(children: RootContent[]): RichNode[] {
    const result: RichNode[] = []
    for (const n of elements(children)) {
      const tag = n.tagName
      if (!n.position) continue
      if (/^(p|h[1-6]|pre|td|th)$/.test(tag)) {
        result.push(textBlock(n))
        continue
      }
      const container = (type: string, parts: RichNode[], attrs: object = {}) =>
        remember(type, startOf(n), endOf(n), n.position!.start.line, attrs, parts)
      if (tag === 'hr') result.push(container('rule', []))
      if (tag === 'blockquote' || tag === 'ul' || tag === 'ol') {
        const rows = blocks(n.children)
        if (rows.length)
          result.push(
            container(tag === 'blockquote' ? 'quote' : tag, rows, {
              start: n.properties.start || 1,
            }),
          )
      }
      if (tag === 'li') {
        const split = n.children.findIndex(
          (c) => c.type === 'element' && /^(ul|ol|p|pre|table|blockquote|hr)$/.test(c.tagName),
        )
        const head = n.children.slice(0, split < 0 ? undefined : split).filter((c) => c.position)
        const rest = split < 0 ? [] : blocks(n.children.slice(split))
        const checkbox = elements(n.children).find((c) => c.tagName === 'input')
        if (head.length) {
          const position = { start: head[0].position!.start, end: head.at(-1)!.position!.end }
          rest.unshift(textBlock({ ...n, position, children: head }, 'p'))
        }
        if (rest[0]?.type !== schema.nodes.paragraph) rest.unshift(schema.node('paragraph'))
        result.push(
          container('li', rest, { checked: checkbox ? !!checkbox.properties.checked : null }),
        )
      }
      if (tag === 'table') {
        const rows = elements(n.children).flatMap((section) => blocks(section.children))
        if (rows.length) result.push(container('table', rows))
      }
      if (tag === 'tr') {
        const cells = blocks(n.children)
        if (cells.length) result.push(container('row', cells))
      }
    }
    return result
  }
  const simple = simpleBlocks(raw)
  const top = simple
    ? simple.map(({ start, end, line, level, body }) =>
        remember(level ? 'heading' : 'paragraph', start, end, line, { level }, [schema.text(body)]),
      )
    : blocks(parser.runSync(parser.parse(raw)).children)
  // Definitions, HTML blocks and comments have no editable paragraph. Store
  // them independently of the two visible neighbors, either of which may
  // disappear on a join. A split can also give two rows the same source ID.
  const retained: { before: number; text: string }[] = []
  top.forEach((node, index) => {
    const span = source(node)!
    span.index = index
    if (!index) return
    const gap = raw.slice(source(top[index - 1])!.end, span.start)
    if (gap.trim()) retained.push({ before: index, text: gap })
    else span.separator = gap
  })
  if (!top.length) top.push(schema.node('paragraph'))
  const doc = schema.node('doc', null, top)
  const plain = inlineDocument([], '', 0, false, false)
  const prefix = raw.slice(0, source(top[0])?.start ?? raw.length)
  const suffix = raw.slice(source(top.at(-1)!)?.end ?? raw.length)
  function serialize(n: RichNode): string {
    const ref = source(n)
    if (ref && n.eq(ref.original)) return original(ref)
    if (ref?.original.type === n.type && ref.write) return ref.write(n)
    const children = n.content.content
    if (n.isTextblock) {
      if (n.type.spec.code) return ['\x60\x60\x60', n.textContent, '\x60\x60\x60'].join(eol)
      return (
        (n.type === schema.nodes.heading ? '#'.repeat(n.attrs.level) + ' ' : '') +
        plain.write(n).replace(/\n/g, eol)
      )
    }
    // Preserve list markers, table separators, blank lines and nested quotes
    // whenever the original containers are still present in the same order.
    if (
      ref &&
      ref.original.type === n.type &&
      children.length === ref.original.childCount &&
      children.every(
        (child, i) => source(child) && child.attrs.sid === ref.original.child(i).attrs.sid,
      )
    ) {
      let at = ref.start,
        out = ''
      for (const child of children) {
        const span = source(child)!
        out += raw.slice(at, span.start) + serialize(child)
        at = span.end
      }
      return out + raw.slice(at, ref.end)
    }
    switch (n.type.name) {
      case 'ul':
      case 'ol':
        return children
          .map((item, i) => {
            const marker = n.type === schema.nodes.ol ? n.attrs.start + i + '. ' : '- '
            const check = item.attrs.checked == null ? '' : item.attrs.checked ? '[x] ' : '[ ] '
            return (
              marker +
              check +
              item.content.content
                .map(serialize)
                .join(eol)
                .split(/\r\n?|\n/)
                .join(eol + ' '.repeat(marker.length))
            )
          })
          .join(eol)
      case 'quote':
        return children
          .map(serialize)
          .join(eol + eol)
          .split(/\r\n?|\n/)
          .map((line) => '> ' + line)
          .join(eol)
      case 'rule':
        return '---'
      case 'table': {
        const rows = children.map(
          (row) =>
            '| ' +
            row.content.content.map((cell) => plain.write(cell).replace(/\|/g, '\\|')).join(' | ') +
            ' |',
        )
        rows.splice(1, 0, '|' + ' --- |'.repeat(n.firstChild?.childCount || 1))
        return rows.join(eol)
      }
      default:
        return children.map(serialize).join(eol + eol)
    }
  }
  function write(next: RichNode) {
    if (next.eq(doc)) return input
    let text = prefix
    let pending = 0
    const rows = next.content.content
    for (let i = 0; i < rows.length; i++) {
      const current = source(rows[i])
      const before = pending
      while (current?.index != null && retained[pending]?.before <= current.index) {
        text += retained[pending++].text
      }
      if (i && before === pending) {
        const prev = source(rows[i - 1])
        text +=
          prev?.index != null && current?.index === prev.index + 1
            ? (current.separator ?? eol + eol)
            : eol + eol
      }
      text += serialize(rows[i])
    }
    while (pending < retained.length) text += retained[pending++].text
    return bom + text + suffix
  }
  return { doc, write }
}
