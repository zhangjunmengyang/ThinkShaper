import { toRichText } from './canvas-geometry.mjs'
import { fileCoverTitle } from './canvas-document-title'
import type { TLShape } from './canvas-record-types'

// Only the quote immediately below the title describes the note. Quotes later in
// the Markdown belong to the body, including any subsequent quoted paragraphs.
export function noteFields(value: string, legacyDescription: unknown = '') {
  const first = /^([^\r\n]*)(?:\r?\n|$)/.exec(value)!
  const title = first[1].replace(/^#(?:[ \t]+|$)/, '')
  const tail = value.slice(first[0].length)
  const content = tail.replace(/^(?:[ \t]*\r?\n)+/, '')
  const quote = /^ {0,3}>[ \t]?([^\r\n]*)(?:\r?\n {0,3}>[ \t]*[^ \t\r\n][^\r\n]*)*/.exec(content)
  const description = quote ? quote[0].split(/\r?\n/).map(line => line.replace(/^ {0,3}>[ \t]?/, '')).join('\n')
    : typeof legacyDescription === 'string' ? legacyDescription : ''
  const body = quote ? content.slice(quote[0].length).replace(/^(?:[ \t]*\r?\n)+/, '') : content
  return { title, description, body, eol: first[0].endsWith('\r\n') ? '\r\n' : '\n' }
}

export function formatNote({ title, description, body, eol = '\n' }: ReturnType<typeof noteFields>) {
  const quote = description.split(/\r?\n/).map(line => line ? '> ' + line : '>').join(eol)
  return '# ' + title + eol + eol + quote + (body ? eol + eol + body : '')
}

function storedParts(value: string) {
  const first = /^[^\r\n]*/.exec(value)![0]
  const prefix = first.match(/^#[ \t]+/)?.[0] ?? ''
  return { props: { richText: toRichText(first.slice(prefix.length)) },
    meta: { noteHeadingPrefix: prefix, noteMarkdownTail: value.slice(first.length) } }
}

export function noteDocumentParts(value: string, description?: string, legacyDescription?: unknown) {
  const fields = noteFields(value, legacyDescription)
  if (description !== undefined) fields.description = description
  const stored = storedParts(formatNote(fields))
  return { props: stored.props, meta: { ...stored.meta, workspaceDescription: fields.description.replace(/\s+/g, ' ').trim() } }
}

export function noteCoverDescription(meta: Record<string, unknown>) {
  const tail = typeof meta.noteMarkdownTail === 'string' ? meta.noteMarkdownTail : ''
  return noteFields(tail, meta.workspaceDescription).description.replace(/\s+/g, ' ').trim()
}

// Only authored cards have markdownFile. Imported .md files retain their original bytes.
export function migrateMarkdownCard(shape: TLShape): TLShape {
  if (shape.type !== 'embed' || !shape.meta.markdownFile) return shape
  const { attachment, documentCard, documentCardLayout, markdownFile, ...meta } = shape.meta
  const file = attachment as { text?: string } | undefined
  const content = file?.text ?? String(meta.documentPreview ?? '')
  const note = storedParts(content)
  const title = fileCoverTitle(shape.meta)
  // Preserve a filename independent of the first line (including renamed or empty files).
  if (!meta.workspaceName && title !== content.split('\n', 1)[0].replace(/^#\s+/, '')) {
    meta.workspaceName = title + '.md'
  }
  return {
    ...shape,
    type: 'note',
    props: { ...shape.props, color: 'yellow', font: 'sans', size: 's', ...note.props },
    meta: { ...meta, ...note.meta },
  }
}
