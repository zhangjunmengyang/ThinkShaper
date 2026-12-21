import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, TextSelection } from 'prosemirror-state'
import { joinBackward, splitBlock } from 'prosemirror-commands'
import { markdownDocument } from '../../src/editor/markdown/document-model.ts'

function edit(raw, position) {
  const { doc, write } = markdownDocument(raw)
  let state = EditorState.create({ doc, selection: TextSelection.create(doc, position) })
  const apply = (tr) => {
    state = state.apply(tr)
  }
  return {
    run: (command) => assert.ok(command(state, apply)),
    insert: (text) => apply(state.tr.insertText(text)),
    save: () => write(state.doc),
  }
}

const gap = '\r\n\r\n[docs]: https://example.org "原始标题"\r\n\r\n<!-- 编辑备注 -->\r\n\r\n'
const raw = '\ufeff甲乙' + gap + '丙丁\r\n\r\n[链接][docs]\r\n'

test('splitting a paragraph keeps interleaved definitions and comments exactly once', () => {
  for (const pos of [2, 3]) {
    const editor = edit(raw, pos)
    editor.run(splitBlock)
    editor.insert('新')
    assert.equal(editor.save(), raw.slice(0, pos) + '\r\n\r\n新' + raw.slice(pos))
  }
})

test('joining over an invisible block retains it before the next surviving paragraph', () => {
  const editor = edit(raw, 5)
  editor.run(joinBackward)
  assert.equal(editor.save(), '\ufeff甲乙丙丁' + gap + '[链接][docs]\r\n')
})

test('a hidden block survives even when its last visible neighbor disappears', () => {
  const editor = edit('甲乙' + gap + '丙丁\r\n', 5)
  editor.run(joinBackward)
  assert.equal(editor.save().trimEnd(), ('甲乙丙丁' + gap).trimEnd())
})

test('editing around inline HTML preserves the literal source without rendering it', () => {
  const raw = '甲乙<!-- 审阅 --><span>丙丁</span>。'
  const editor = edit(raw, 2)
  editor.insert('新')
  assert.equal(editor.save(), raw.replace('甲乙', '甲新乙'))
})
