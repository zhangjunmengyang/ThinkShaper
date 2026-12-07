import { newElementWith, redrawTextBoundingBox } from '@excalidraw/excalidraw'
import { noteDocumentParts, noteFields, formatNote } from './note-document'

export function noteCovers(elements) {
  // originalText has authored line breaks. The rendered text may instead wrap a
  // single long title to fit the card, which must never become document body.
  const labels = elements.filter(
    (e) =>
      e.containerId && !e.isDeleted && /\n|^#\s/.test(e.originalText ?? e.text),
  )
  if (!labels.length) return elements
  const byId = new Map(elements.map((e) => [e.id, e]))
  const changed = new Map()
  for (const label of labels) {
    const card = byId.get(label.containerId)
    const saved = card?.customData?.rightoo
    if (card?.isDeleted || saved?.shape.type !== 'note') continue
    const source = label.originalText ?? label.text
    const previous = saved.shape.meta
    if (!source.includes('\n') && previous.noteHeadingPrefix) continue
    const old = noteFields(previous.noteMarkdownTail || '', previous.workspaceDescription)
    const pasted = noteFields(source, old.description)
    const title = pasted.title
    const body = [pasted.body, old.body].filter(Boolean).join(pasted.eol + pasted.eol)
    const note = noteDocumentParts(formatNote({ ...pasted, body }))
    const shape = { ...saved.shape, props: { ...saved.shape.props, ...note.props },
      meta: { ...previous, ...note.meta } }
    const face = newElementWith(card, {
      customData: { ...card.customData, rightoo: { ...saved, shape } },
    })
    const ink = newElementWith(label, { originalText: title, text: title })
    byId.set(card.id, face)
    byId.set(label.id, ink)
    redrawTextBoundingBox(ink, face, byId, false)
    changed.set(card.id, face)
    changed.set(label.id, ink)
  }
  return changed.size ? elements.map((e) => changed.get(e.id) || e) : elements
}
