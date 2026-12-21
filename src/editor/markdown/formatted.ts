import { Fragment, Slice } from 'prosemirror-model'
import { schema } from './inline-markdown'
import type { Node as RichNode } from 'prosemirror-model'
import { EditorState, TextSelection, type Command } from 'prosemirror-state'
import type { Reading } from '../resources/reader'
import { EditorView, Decoration, DecorationSet } from 'prosemirror-view'
import { baseKeymap, toggleMark } from 'prosemirror-commands'
import { history, undo, redo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'

import { splitListItem, liftListItem, sinkListItem } from 'prosemirror-schema-list'
import { markdownDocument } from './document-model'

export function startFormatted(
  el: HTMLElement,
  raw: string,
  changed: () => void,
  reading?: Reading,
) {
  const { doc, write } = markdownDocument(raw)
  const highlight = () => {
    const line = reading?.line
    if (!line) return DecorationSet.empty
    let at = -1,
      size = 0,
      exact = false
    doc.descendants((node, pos) => {
      if (exact || !node.attrs.line) return
      const matches =
        !!reading?.quote && node.isTextblock && node.textContent.includes(reading.quote)
      if (matches || at < 0 || node.attrs.line <= line) {
        at = pos
        size = node.nodeSize
        exact = matches
      }
    })
    return at < 0
      ? DecorationSet.empty
      : DecorationSet.create(doc, [Decoration.node(at, at + size, { class: 'located' })])
  }
  const located = highlight()
  const cell = (n: RichNode) => n.type === schema.nodes.th || n.type === schema.nodes.td
  const stepCell =
    (back = false): Command =>
    (state, dispatch) => {
      const { $from } = state.selection
      if (!cell($from.parent)) return false
      const at = back ? $from.before() : $from.after()
      dispatch?.(
        state.tr
          .setSelection(TextSelection.near(state.doc.resolve(at), back ? -1 : 1))
          .scrollIntoView(),
      )
      return true
    }
  const soft: Command = (s, d) => {
    if (cell(s.selection.$from.parent)) return true
    d?.(
      (s.selection.$from.parent.type.spec.code
        ? s.tr.insertText('\n')
        : s.tr.replaceSelectionWith(schema.node('br'))
      ).scrollIntoView(),
    )
    return true
  }
  const edge =
    (end: boolean, extend = false): Command =>
    (state, dispatch) => {
      const { $head, anchor } = state.selection
      if (!$head.parent.isTextblock) return false
      const at = end ? $head.end() : $head.start()
      dispatch?.(
        state.tr
          .setSelection(TextSelection.create(state.doc, extend ? anchor : at, at))
          .scrollIntoView(),
      )
      return true
    }
  const commands: Record<string, Command> = {
    'Mod-z': undo,
    'Mod-y': redo,
    'Shift-Mod-z': redo,
    'Mod-b': toggleMark(schema.marks.strong),
    'Mod-i': toggleMark(schema.marks.em),
    'Mod-\x60': toggleMark(schema.marks.code),
    'Mod-Shift-x': toggleMark(schema.marks.del),
    'Shift-Enter': soft,
    Enter: stepCell(),
    Home: edge(false),
    End: edge(true),
    'Shift-Home': edge(false, true),
    'Shift-End': edge(true, true),
    Tab: stepCell(),
    'Shift-Tab': stepCell(true),
  }
  const li = schema.nodes.li
  const state = EditorState.create({
    doc,
    plugins: [
      history(),
      keymap(commands),
      keymap({ Enter: splitListItem(li), Tab: sinkListItem(li), 'Shift-Tab': liftListItem(li) }),
      keymap(baseKeymap),
    ],
  })
  const view = new EditorView(
    { mount: el },
    {
      state,
      decorations: (s) => (s.doc === doc ? located : DecorationSet.empty),
      attributes: ({ doc }) => ({
        role: 'textbox',
        'aria-multiline': 'true',
        spellcheck: 'true',
        'data-empty': String(
          doc.childCount === 1 &&
            doc.firstChild?.type === schema.nodes.paragraph &&
            !doc.firstChild.content.size,
        ),
      }),
      dispatchTransaction(tr) {
        view.updateState(view.state.apply(tr))
        if (tr.docChanged) changed()
      },
      handleDOMEvents: {
        click: (_, event) => {
          if ((event.target as Element).closest('a') && !event.metaKey && !event.ctrlKey)
            event.preventDefault()
          return false
        },
      },
      handlePaste(view, event) {
        const text = event.clipboardData?.getData('text/plain')
        if (!text) return true
        const { tr, selection } = view.state
        const p = selection.$from.parent
        if (p.type.spec.code || cell(p) || !text.includes('\n'))
          tr.insertText(cell(p) ? text.replace(/\r?\n/g, ' ') : text)
        else {
          const lines = text
            .split(/\r\n?|\n/)
            .map((line) => schema.node('paragraph', null, line ? schema.text(line) : undefined))
          tr.replaceSelection(new Slice(Fragment.fromArray(lines), 1, 1))
        }
        view.dispatch(tr.scrollIntoView())
        return true
      },
    },
  )
  let lastDoc = doc,
    text = raw
  return {
    value: () => {
      if (view.state.doc !== lastDoc) {
        text = write(view.state.doc)
        lastDoc = view.state.doc
      }
      return text
    },
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  }
}
