import type { RootContent } from 'hast'
import { Schema, type Mark, type Node as RichNode, type MarkSpec } from 'prosemirror-model'
function style(tag: string, delimiter: string): MarkSpec {
  return {
    attrs: { open: { default: delimiter }, close: { default: delimiter }, depth: { default: 100 } },
    parseDOM: [{ tag }],
    toDOM: () => [tag, 0],
  }
}
const source = { sid: { default: -1 }, line: { default: null } }
const origin = (n: RichNode) => (n.attrs.line ? { 'data-line': n.attrs.line } : {})
export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      group: 'block',
      content: 'inline*',
      attrs: source,
      parseDOM: [{ tag: 'p' }],
      toDOM: (n) => ['p', origin(n), 0],
    },
    heading: {
      group: 'block',
      content: 'inline*',
      defining: true,
      attrs: { ...source, level: { default: 1 } },
      parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({ tag: 'h' + level, attrs: { level } })),
      toDOM: (n) => ['h' + n.attrs.level, origin(n), 0],
    },
    code_block: {
      group: 'block',
      content: 'text*',
      marks: '',
      code: true,
      defining: true,
      attrs: source,
      parseDOM: [{ tag: 'pre', preserveWhitespace: 'full' }],
      toDOM: (n) => ['pre', origin(n), ['code', 0]],
    },
    quote: {
      group: 'block',
      content: 'block+',
      defining: true,
      attrs: source,
      parseDOM: [{ tag: 'blockquote' }],
      toDOM: (n) => ['blockquote', origin(n), 0],
    },
    ul: {
      group: 'block',
      content: 'li+',
      attrs: source,
      parseDOM: [{ tag: 'ul' }],
      toDOM: (n) => ['ul', origin(n), 0],
    },
    ol: {
      group: 'block',
      content: 'li+',
      attrs: { ...source, start: { default: 1 } },
      parseDOM: [{ tag: 'ol' }],
      toDOM: (n) => ['ol', { ...origin(n), start: n.attrs.start }, 0],
    },
    li: {
      content: 'paragraph block*',
      defining: true,
      attrs: { ...source, checked: { default: null } },
      parseDOM: [{ tag: 'li' }],
      toDOM: (n) => ['li', { ...origin(n), 'data-checked': n.attrs.checked }, 0],
    },
    table: {
      group: 'block',
      content: 'row+',
      attrs: source,
      isolating: true,
      parseDOM: [{ tag: 'table' }],
      toDOM: (n) => ['table', origin(n), ['tbody', 0]],
    },
    row: {
      content: '(th|td)+',
      attrs: source,
      parseDOM: [{ tag: 'tr' }],
      toDOM: (n) => ['tr', origin(n), 0],
    },
    th: {
      content: 'inline*',
      attrs: source,
      isolating: true,
      parseDOM: [{ tag: 'th' }],
      toDOM: () => ['th', 0],
    },
    td: {
      content: 'inline*',
      attrs: source,
      isolating: true,
      parseDOM: [{ tag: 'td' }],
      toDOM: () => ['td', 0],
    },
    rule: {
      group: 'block',
      attrs: source,
      parseDOM: [{ tag: 'hr' }],
      toDOM: (n) => ['hr', origin(n)],
    },
    text: { group: 'inline' },
    br: {
      inline: true,
      group: 'inline',
      attrs: { raw: { default: '  \n' } },
      parseDOM: [{ tag: 'br' }],
      toDOM: () => ['br'],
    },
    source_token: {
      group: 'inline',
      inline: true,
      atom: true,
      selectable: false,
      attrs: { raw: {} },
      toDOM: () => ['span', { hidden: '', contenteditable: 'false' }],
    },
    reference: {
      inline: true,
      group: 'inline',
      atom: true,
      attrs: { raw: {}, label: {} },
      toDOM: (n) => ['em', { contenteditable: 'false' }, n.attrs.label],
    },
  },
  marks: {
    strong: style('strong', '**'),
    em: style('em', '*'),
    del: style('del', '~~'),
    code: { ...style('code', '\x60'), code: true },
    link: {
      attrs: { open: {}, close: {}, depth: {}, href: {}, title: { default: null } },
      inclusive: false,
      toDOM: (mark) =>
        mark.attrs.href
          ? [
              'a',
              {
                href: mark.attrs.href,
                title: mark.attrs.title,
                target: '_blank',
                rel: 'noreferrer',
              },
              0,
            ]
          : ['span', 0],
    },
  },
})

function codeBlock(raw: string, body: string) {
  const lines = raw.split('\n')
  const fence = lines[0].match(/^(\s*)(\x60{3,}|~{3,})/)
  if (!fence) {
    const indent = raw.match(/^[ \t]*/)?.[0] || ''
    return (text: string) =>
      text === body
        ? raw
        : text
            .split('\n')
            .map((line) => indent + line)
            .join('\n')
  }
  const [, indent, marker] = fence
  const last = lines.at(-1)!
  const closed =
    lines.length > 1 && new RegExp('^\\s*' + marker[0] + '{' + marker.length + ',}\\s*$').test(last)
  return (text: string) => {
    if (text === body) return raw
    const maxRun = (text.match(new RegExp(marker[0] + '+', 'g')) || []).reduce(
      (m, run) => Math.max(m, run.length),
      0,
    )
    const next = marker[0].repeat(Math.max(maxRun + 1, marker.length))
    const open = lines[0].replace(marker, next)
    const close = closed ? '\n' + last.replace(new RegExp(marker[0] + '+'), next) : ''
    return (
      open +
      '\n' +
      text
        .split('\n')
        .map((line) => indent + line)
        .join('\n') +
      close
    )
  }
}

// Keep the unedited prefix and suffix of a text run verbatim, including
// entities, escapes and the indentation of soft-wrapped Markdown lines.
function sourceOffset(source: string, text: string, at: number) {
  if (source === text) return at
  if (at === text.length) return source.length
  let cursor = 0
  for (let i = 0; i < at; i++) {
    const c = source[cursor]
    if (c === '\\' && source[cursor + 1] === text[i] && /[!-/:-@[-\x60{-~]/.test(text[i]))
      cursor += 2
    else if ((c === '\n' || c === '\r') && text[i] === ' ') {
      if (c === '\r' && source[cursor + 1] === '\n') cursor++
      cursor++
      while (
        cursor < source.length &&
        /[ \t>]/.test(source[cursor]) &&
        source[cursor] !== text[i + 1]
      )
        cursor++
    } else if (
      c === '&' &&
      /^&(?:#\d+|#x[\da-f]+|[a-z]\w+);/i.test(source.slice(cursor, cursor + 40))
    ) {
      cursor = source.indexOf(';', cursor) + 1
      if (text.codePointAt(i)! > 65535) i++
    } else if (c === text[i]) cursor++
    else return undefined
  }
  return cursor
}

export function inlineDocument(
  children: RootContent[],
  raw: string,
  from: number,
  pre: boolean,
  table: boolean,
) {
  const parts: RichNode[] = []
  const originals = new Map<RichNode, RootContent>()
  const left = (n: RootContent) => (n.position?.start.offset ?? from) - from
  const right = (n: RootContent) => (n.position?.end.offset ?? from) - from
  const slice = (n: RootContent) => raw.slice(left(n), right(n))
  function addText(text: string, source: RootContent, marks: Mark[]) {
    if (!text) return
    const n = schema.text(text, marks)
    parts.push(n)
    originals.set(n, source)
  }
  function read(children: RootContent[], marks: Mark[]) {
    for (const n of children) {
      if (!n.position) continue
      const source = slice(n)
      if (n.type === 'text') {
        addText(n.value.replace(/\r\n?|\n/g, ' '), n, marks)
        continue
      }
      if (n.type !== 'element') continue
      const tag = n.tagName
      if (tag === 'source-token') {
        parts.push(schema.node('source_token', { raw: source }, undefined, marks))
        continue
      }
      if (tag === 'br') {
        parts.push(schema.node('br', { raw: source }, undefined, marks))
        continue
      }
      const type = schema.marks[tag === 'a' ? 'link' : tag]
      if (!type || !n.children.length) {
        parts.push(
          schema.node(
            'reference',
            { raw: source, label: String(n.properties.alt || '图片引用') },
            undefined,
            marks,
          ),
        )
        continue
      }
      const depth = marks.length
      if (tag === 'code') {
        const text = n.children[0]
        const quote = source.match(/^\x60+/)?.[0] || '\x60'
        if (text.type === 'text')
          addText(text.value, n, [...marks, type.create({ depth, open: quote, close: quote })])
        continue
      }
      const first = n.children[0],
        last = n.children.at(-1)!
      const open = raw.slice(left(n), left(first)),
        close = raw.slice(right(last), right(n))
      const href = String(n.properties.href || '')
      const mark = type.create({
        open,
        close,
        depth,
        href: /^https?:\/\//.test(href) ? href : '',
        title: n.properties.title,
      })
      read(n.children, [...marks, mark])
    }
  }
  if (pre) {
    const code = children[0]
    const content = code?.type === 'element' ? code.children[0] : undefined
    const text = content?.type === 'text' ? content.value.replace(/\n$/, '') : raw
    if (text) parts.push(schema.text(text))
    const eol = raw.match(/\r\n?|\n/)?.[0] || '\n'
    const fenced = codeBlock(raw.replace(/\r\n?/g, '\n'), text)
    const write = (s: string) => (s === text ? raw : fenced(s).replace(/\n/g, eol))
    return {
      doc: schema.node('paragraph', null, parts),
      write: (doc: RichNode) => write(doc.textContent),
      pre: true,
      table: false,
    }
  }
  read(children, [])
  const doc = schema.node('paragraph', null, parts)
  function escapeText(text: string, first: boolean) {
    let escaped = text.replace(/[\\\x60*_[\]~<>]/g, '\\$&').replace(/&(?=#?\w+;)/g, '&amp;')
    if (first)
      escaped = escaped.replace(
        /^(\s*)(#|[-+] |[0-9]+[.)] )/,
        (_, space, marker) => space + marker.replace(/\D/, '\\$&'),
      )
    return table ? escaped.replace(/\|/g, '\\|') : escaped
  }
  function patchText(next: RichNode) {
    if (next.childCount !== doc.childCount) return
    let pos = 0,
      result = ''
    for (let i = 0; i < next.childCount; i++) {
      const a = doc.child(i),
        b = next.child(i)
      if (a.eq(b)) continue
      const leaf = originals.get(a)
      if (!a.isText || !a.sameMarkup(b) || leaf?.type !== 'text') return
      const before = a.text!,
        after = b.text!,
        source = slice(leaf)
      let head = 0,
        tail = 0
      const len = Math.min(before.length, after.length)
      while (head < len && before[head] === after[head]) head++
      while (tail < len - head && before.at(-1 - tail) === after.at(-1 - tail)) tail++
      const start = sourceOffset(source, before, head),
        end = sourceOffset(source, before, before.length - tail)
      if (start == null || end == null) return
      const at = left(leaf) + start
      result += raw.slice(pos, at) + escapeText(after.slice(head, after.length - tail), !at)
      pos = left(leaf) + end
    }
    return result + raw.slice(pos)
  }
  function write(next: RichNode) {
    if (doc.content.eq(next.content)) return raw
    const patched = patchText(next)
    if (patched !== undefined) return patched
    let result = ''
    let active: readonly Mark[] = []
    function transition(marks: readonly Mark[]) {
      let common = 0
      while (common < active.length && common < marks.length && active[common].eq(marks[common]))
        common++
      for (let i = active.length - 1; i >= common; i--) result += active[i].attrs.close
      for (let i = common; i < marks.length; i++) result += marks[i].attrs.open
      active = marks
    }
    next.forEach((n) => {
      const marks = [...n.marks].sort((a, b) => a.attrs.depth - b.attrs.depth)
      const code = marks.find((m) => m.type === schema.marks.code)
      transition(marks.filter((m) => m !== code))
      if (!n.isText) {
        result += n.attrs.raw
        return
      }
      const text = n.text!
      const original = originals.get(n)
      if (original) result += slice(original)
      else if (code) {
        const max = (text.match(/\x60+/g) || []).reduce((m, v) => Math.max(m, v.length), 0)
        const quote = '\x60'.repeat(Math.max(max + 1, code.attrs.open.length))
        const pad = /^\x60|\x60$/.test(text) || (/^ .* $/.test(text) && text.trim()) ? ' ' : ''
        result += quote + pad + (table ? text.replace(/\|/g, '\\|') : text) + pad + quote
      } else result += escapeText(text, !result)
    })
    transition([])
    return result
  }
  return { doc, write, pre: false, table }
}
