import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type ViewUpdate } from '@codemirror/view'

const indentation = (text: string) => text.match(/^[ \t]*/)![0].replace(/\t/g, '  ').length

function nextItem(view: EditorView) {
  const { state } = view
  if (state.readOnly) return false
  const { from, to } = state.selection.main, line = state.doc.lineAt(from)
  const depth = indentation(line.text)
  const prefix = '\n' + ' '.repeat(line.number === 1 ? 2 : depth) + '- '
  let start = from, end = to
  if (line.number > 1 && from === to && from === line.to) {
    let n = line.number
    while (n < state.doc.lines && indentation(state.doc.line(n + 1).text) > depth) n++
    start = end = state.doc.line(n).to
  }
  view.dispatch({ changes: { from:start, to:end, insert:prefix }, selection:{anchor:start+prefix.length}, scrollIntoView:true, userEvent:'input' })
  return true
}

function nest(view: EditorView, out: boolean) {
  if (view.state.readOnly) return false
  const { doc, selection } = view.state
  const { from, to } = selection.main
  const first = doc.lineAt(from)
  if (first.number === 1) return true
  const depth = indentation(first.text)
  if (out ? depth <= 2 : indentation(doc.line(first.number-1).text) < depth) return true
  let last = doc.lineAt(to > from && doc.lineAt(to).from === to ? to - 1 : to).number
  while (last < doc.lines && indentation(doc.line(last+1).text) > depth) last++
  const rows: string[] = []
  for (let i=first.number; i<=last; i++) {
    const line = doc.line(i).text
    if (indentation(line) < depth) return true
    rows.push(out ? line.slice(2) : '  ' + line)
  }
  // On outdent, leave following siblings with their original parent.
  let end = last
  if (out) while (end < doc.lines && indentation(doc.line(end+1).text) >= depth) end++
  const siblings = end === last ? '' : doc.sliceString(doc.line(last+1).from, doc.line(end).to) + '\n'
  const shift = out ? -2 : 2
  const anchor = first.from + siblings.length + Math.max(0, from-first.from+shift)
  const adjustedEnd = to - first.from + shift * (doc.lineAt(to).number - first.number + 1)
  const head = first.from + siblings.length + Math.min(rows.join('\n').length, Math.max(0, adjustedEnd))
  view.dispatch({ changes:{ from:first.from, to:doc.line(end).to, insert:siblings+rows.join('\n') },
    selection:{ anchor, head }, scrollIntoView:true, userEvent:'input.indent' })
  return true
}
class TopicBullet extends WidgetType {
  eq() { return true }
  toDOM() {
    const marker = document.createElement('span')
    marker.className = 'topic-marker'
    marker.textContent = '•'
    return marker
  }
}
const bullet = new TopicBullet()
function markers(view: EditorView) {
  const ranges = [], prefixes = []
  for (const { from, to } of view.visibleRanges) {
    const first = view.state.doc.lineAt(from).number, last = view.state.doc.lineAt(to).number
    for (let n = first; n <= last; n++) {
      const line = view.state.doc.line(n), prefix = /^([ \t]*)[-*+] /.exec(line.text)
      const depth = Math.floor(indentation(line.text) / 2)
      ranges.push(Decoration.line({ attributes: {
        role: 'listitem', 'aria-level': String(depth + 1),
        style: '--topic-indent:' + (1.25 + 1.6 * depth) + 'em',
      } }).range(line.from))
      if (prefix) {
        const titleStart = line.from + prefix[0].length
        const marker = Decoration.replace({ widget: bullet }).range(line.from, titleStart)
        ranges.push(marker)
        prefixes.push(marker)
        if (titleStart < line.to) ranges.push(Decoration.mark({ class: 'topic-title' }).range(titleStart, line.to))
      }
    }
  }
  return { decorations: Decoration.set(ranges, true), prefixes: Decoration.set(prefixes, true) }
}
const topicMarkers = ViewPlugin.fromClass(class {
  marks
  constructor(view: EditorView) { this.marks = markers(view) }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) this.marks = markers(update.view)
  }
}, { decorations: value => value.marks.decorations,
  provide: plugin => EditorView.atomicRanges.of(view => view.plugin(plugin)?.marks.prefixes ?? Decoration.none) })

export const topicListEditing = [topicMarkers, keymap.of([
  {key:'Enter', run:nextItem},
  {key:'Tab', run:view=>nest(view,false)},
  {key:'Shift-Tab', run:view=>nest(view,true)},
])]
