import { useLayoutEffect, useRef, type RefObject } from 'react'
import { MarkdownSurface, type DocumentInput } from './MarkdownSurface'
import { formatNote, noteFields } from './canvas/note-document'

function HeaderField({ field, text, label, hint, writable, change, next }: {
  field: RefObject<HTMLSpanElement | null>; text: string; label: string; hint: string
  writable: boolean; change: (text: string) => void; next: () => void
}) {
  useLayoutEffect(() => {
    if (field.current && field.current.textContent !== text) field.current.textContent = text
  }, [field, text])
  return <span ref={field} role="textbox" aria-label={label} aria-readonly={!writable}
    contentEditable={writable ? 'plaintext-only' : false} suppressContentEditableWarning
    data-placeholder={hint} onInput={event => change(event.currentTarget.textContent ?? '')}
    onPaste={event => {
      const paste = event.clipboardData.getData('text/plain')
      if (/[\r\n]/.test(paste)) {
        event.preventDefault()
        document.execCommand('insertText', false, paste.replace(/\s*[\r\n]+\s*/g, ' '))
      }
    }} onKeyDown={event => {
      if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
        event.preventDefault()
        next()
      }
    }} />
}

// The cover fields are always present, including on an empty note. The body
// keeps its own Markdown editor so tables, quotes and lists remain editable.
export function NoteDocumentSurface({ value, onChange, writable = true, legacyDescription }: DocumentInput & { legacyDescription?: unknown }) {
  const note = noteFields(value, legacyDescription)
  const title = useRef<HTMLSpanElement>(null), summary = useRef<HTMLSpanElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const change = (field: 'title' | 'description' | 'body', text: string) => onChange(formatNote({ ...note, [field]: text }))
  return <div className="note-document">
    <h1><HeaderField field={title} text={note.title} label="便签标题" hint="写下标题…" writable={writable}
      change={text => change('title', text)} next={() => summary.current?.focus()} /></h1>
    <blockquote><HeaderField field={summary} text={note.description} label="便签摘要" hint="添加摘要…" writable={writable}
      change={text => change('description', text)} next={() => body.current?.querySelector<HTMLElement>('[contenteditable=true]')?.focus()} /></blockquote>
    <div ref={body}><MarkdownSurface value={note.body} writable={writable} onChange={text => change('body', text)} /></div>
  </div>
}
