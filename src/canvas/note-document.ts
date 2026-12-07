import { toRichText } from './canvas-geometry.mjs'

// Keep the cover editable by the canvas text tool. Preserve the rest of the
// Markdown verbatim, including blanks and indentation, when the cover changes.
export function noteDocumentParts(value: string) {
  const firstBreak = value.indexOf('\n')
  const line = firstBreak < 0 ? value : value.slice(0, firstBreak)
  const prefix = line.match(/^#\s+/)?.[0] || ''
  return {
    props: { richText: toRichText(line.slice(prefix.length)) },
    meta: {
      noteHeadingPrefix: prefix,
      noteMarkdownTail: firstBreak < 0 ? '' : value.slice(firstBreak),
    },
  }
}
