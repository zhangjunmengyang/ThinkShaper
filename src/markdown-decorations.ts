import { syntaxTree } from '@codemirror/language'
import { Decoration, EditorView, ViewPlugin, WidgetType, type ViewUpdate } from '@codemirror/view'
import type { Range } from '@codemirror/state'

class Bullet extends WidgetType {
  toDOM() {
    const span = document.createElement('span')
    span.className = 'md-bullet'
    span.textContent = '•'
    return span
  }
}
const bullet = Decoration.replace({ widget: new Bullet() })
const hidden = Decoration.replace({})
function marks(view: EditorView) {
  const ranges: Range<Decoration>[] = []
  const tree = syntaxTree(view.state)
  for (const visible of view.visibleRanges) {
    tree.iterate({ ...visible, enter(node) {
      if (node.name === 'ListMark') {
        if (/^[-*+]$/.test(view.state.sliceDoc(node.from, node.to)))
          ranges.push(bullet.range(node.from, node.to))
      } else if (['HeaderMark','EmphasisMark','CodeMark','StrikethroughMark'].includes(node.name)) {
        const space = node.name === 'HeaderMark' && view.state.sliceDoc(node.to, node.to + 1) === ' ' ? 1 : 0
        ranges.push(hidden.range(node.from, node.to + space))
      }
    } })
  }
  return Decoration.set(ranges, true)
}
export const liveFormatting = ViewPlugin.fromClass(class {
  decorations
  constructor(view: EditorView) { this.decorations = marks(view) }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state))
      this.decorations = marks(u.view)
  }
}, { decorations: value => value.decorations })
