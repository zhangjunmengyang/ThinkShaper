import { useEffect, useRef, useState } from 'react'
import { Group } from 'lucide-react'
import type { Editor } from './canvas/canvas-engine'
import { SelectionAnchor, ExpandButton } from './canvas/ExpandDocument'
const colors = [
  ['yellow', '鹅黄', '#f8e9a8'],
  ['green', '草绿', '#d8e9cb'],
  ['light-blue', '雾蓝', '#d2e4f6'],
  ['light-violet', '淡紫', '#e8def4'],
  ['light-red', '浅粉', '#f4d9d6'],
  ['white', '白色', '#fff'],
]
const kinds: Record<string, string> = {
  note: '便签', mindmap: '思维导图', image: '图片', video: '视频', embed: '文件', frame: '区域',
}
export function Selection({ editor, ids, open }: {
  editor: Editor; ids: string[]; open: (id: string) => void
}) {
  const [palette, setPalette] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const selected = ids.flatMap(id => editor.getShape(id) ?? [])
  const item = selected.length === 1 ? selected[0] : null
  const notes = selected.filter(s => s.type === 'note' && !s.isLocked)
  const current = notes[0]?.props.color ?? 'yellow'
  const mixed = notes.some(s => (s.props.color ?? 'yellow') !== current)
  const swatch = colors.find(([key]) => key === current) ?? colors[0]
  useEffect(() => {
    if (!palette) return
    const dismiss = (e: PointerEvent) => {
      if (!bar.current?.contains(e.target as Node)) setPalette(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      setPalette(false)
      trigger.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', dismiss, true)
    window.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss, true)
      window.removeEventListener('keydown', escape, true)
    }
  }, [palette])
  return <SelectionAnchor editor={editor} ids={ids}>
    <div ref={bar} className="floating selection-tools" role="group" aria-label="选中对象">
      <span className="selection-kind">{item ? kinds[item.type] || '已选对象' : '已选 ' + ids.length + ' 项'}</span>
      {item && <ExpandButton id={item.id} action={() => open(item.id)} />}
      {notes.length > 0 && !editor.getInstanceState().isReadonly && <>
        <button ref={trigger} className="icon" title="便签颜色" aria-expanded={palette} onClick={() => setPalette(!palette)}>
          <i className="color-chip" style={{ background: mixed ? undefined : swatch[2] }} />
        </button>
        {palette && <div className="floating selection-palette" role="group" aria-label="选择便签颜色">
          {colors.map(([key, name, color]) => <button key={key} className="icon" title={'便签颜色 · ' + name}
            aria-pressed={!mixed && current === key} onClick={() => {
              editor.updateShapes(notes.map(s => ({ id: s.id, type: s.type, props: { color: key } })))
              setPalette(false)
              trigger.current?.focus({ preventScroll: true })
            }}><i className="color-chip" style={{ background: color }} /></button>)}
        </div>}
      </>}
      {ids.length > 1 && <button className="icon" title="将选中对象编组"
        onClick={() => editor.groupShapes(ids, { select: true })}><Group /></button>}
    </div>
  </SelectionAnchor>
}
