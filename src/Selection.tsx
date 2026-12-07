import { duplicateCanvasObject } from './canvas/context-actions'
import { Focus, Trash2, CopyPlus, Group, FilePenLine } from 'lucide-react'
import type { Editor } from './canvas/canvas-engine'
import { focusShapes } from './canvas-commands'
const colors = [
  ['yellow', '鹅黄', '#f8e9a8'],
  ['green', '草绿', '#d8e9cb'],
  ['light-blue', '雾蓝', '#d2e4f6'],
  ['light-violet', '淡紫', '#e8def4'],
  ['light-red', '浅粉', '#f4d9d6'],
  ['white', '白色', '#fff'],
]
export function Selection({
  editor,
  ids,
  open,
}: {
  editor: Editor
  ids: string[]
  open: (id: string) => void
}) {
  const selected = ids.flatMap((id) => editor.getShape(id) ?? []),
    item = selected.length === 1 ? selected[0] : null
  const notes = selected.filter((s) => s.type === 'note')
  return (
    <div
      className="floating selection-tools"
      role="group"
      aria-label="选中对象"
    >
      <span>
        {item
          ? {
              note: '便签',
              mindmap: '思维导图',
              image: '图片',
              embed: '文件',
              frame: '区域',
            }[item.type] || '已选对象'
          : '已选 ' + ids.length + ' 项'}
      </span>
      {notes.length > 0 && (
        <div className="swatches">
          {colors.map(([key, name, color]) => (
            <button
              key={key}
              title={'便签颜色 · ' + name}
              style={{ background: color }}
              onClick={() =>
                editor.updateShapes(
                  notes.map((s) => ({
                    id: s.id,
                    type: s.type,
                    props: { color: key },
                  })),
                )
              }
            />
          ))}
        </div>
      )}
      {item &&
        ['note', 'text', 'mindmap', 'embed', 'image'].includes(item.type) && (
          <button
            className="icon small"
            title="查看文件内容"
            onClick={() => open(item.id)}
          >
            <FilePenLine />
          </button>
        )}
      {item && !['frame', 'group'].includes(item.type) && (
        <button
          className="icon small"
          title="复制选中对象"
          onClick={() => duplicateCanvasObject(editor, item.id)}
        >
          <CopyPlus />
        </button>
      )}
      {ids.length > 1 && (
        <button
          className="icon small"
          title="将选中对象编组"
          onClick={() => editor.groupShapes(ids, { select: true })}
        >
          <Group />
        </button>
      )}
      <button
        title="定位选中内容"
        className="icon small"
        onClick={() => focusShapes(editor, ids)}
      >
        <Focus />
      </button>
      <button
        title="删除选中内容"
        className="icon small"
        onClick={() => editor.deleteShapes(ids)}
      >
        <Trash2 />
      </button>
    </div>
  )
}
