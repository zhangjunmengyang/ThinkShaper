import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { Compartment, EditorState, Transaction } from '@codemirror/state'
import { EditorView, keymap, placeholder } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown, markdownKeymap, markdownLanguage } from '@codemirror/lang-markdown'
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { topicListEditing } from './topic-list-editor'
import { needsMarkdownSource } from './markdown-source'
import { liveFormatting } from './markdown-decorations'

const RichMarkdownDocument = lazy(() => import('./RichMarkdownDocument').then(module => ({ default:module.RichMarkdownDocument })))

export type DocumentInput = {
  value: string
  onChange: (value: string) => void
  label?: string
  hint?: string
  note?: boolean
  bullets?: boolean
  writable?: boolean
}

function access(writable: boolean) {
  return [EditorState.readOnly.of(!writable), EditorView.editable.of(writable)]
}

// The outline and the source editor share native cursor mapping and history.
// Focus only places a caret. The editor is mounted for the lifetime of the document.
function SourceDocument({ value, onChange, bullets, writable = true, label = 'Markdown 正文', hint = '写下正文…', note }: DocumentInput) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const permissions = useRef(new Compartment())
  const latest = useRef({ value, onChange, writable })
  latest.current = { value, onChange, writable }
  useLayoutEffect(() => {
    const view = new EditorView({ parent: host.current!, state: EditorState.create({
      doc: latest.current.value,
      extensions: [
        permissions.current.of(access(latest.current.writable)), history(), EditorView.lineWrapping, placeholder(hint),
        bullets ? topicListEditing : [markdown({ base: markdownLanguage }), syntaxHighlighting(defaultHighlightStyle), liveFormatting],
        EditorView.contentAttributes.of({ 'aria-label': label, 'aria-multiline': 'true', spellcheck: 'true' }),
        keymap.of([...(bullets ? [] : markdownKeymap), ...historyKeymap, ...defaultKeymap]),
        EditorView.updateListener.of(update => {
          if (update.docChanged && !update.transactions.some(tr => tr.annotation(Transaction.remote)))
            latest.current.onChange(update.state.doc.toString())
        }),
      ],
    }) })
    editor.current = view
    return () => { view.destroy(); editor.current = null }
  }, [bullets, hint, label])
  useLayoutEffect(() => {
    const view = editor.current
    if (view && view.state.readOnly === writable)
      view.dispatch({ effects: permissions.current.reconfigure(access(writable)) })
  }, [writable])
  useLayoutEffect(() => {
    const view = editor.current
    if (!view || view.state.doc.toString() === value) return
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: [Transaction.remote.of(true), Transaction.addToHistory.of(false)] })
  }, [value])
  return <div ref={host} role={bullets ? 'list' : undefined}
    className={'markdown-surface markdown-input' + (bullets ? ' topic-list-surface' : note ? ' note-surface' : '')} />
}

export function MarkdownSurface(props: DocumentInput) {
  const [source, setSource] = useState(() => !props.bullets && needsMarkdownSource(props.value))
  if (props.bullets || source) return <SourceDocument {...props} />
  return <Suspense fallback={null}><RichMarkdownDocument {...props} onSourceRequired={() => setSource(true)} /></Suspense>
}
