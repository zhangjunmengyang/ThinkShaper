import { useEffect, useState } from 'react'
import {
  ListTree,
  X,
  ChevronDown,
  ChevronRight,
  LocateFixed,
  Plus,
  Check,
} from 'lucide-react'
import type { Editor } from './canvas/canvas-engine'
import {
  layoutMindMap,
  saveMindMap,
  type Topic,
} from './canvas/canvas-mind-map'
import { focusShapes } from './canvas-commands'
export function Outline({
  editor,
  onClose,
  onAdd,
}: {
  editor: Editor
  onClose: () => void
  onAdd: () => void
}) {
  const [, refresh] = useState(0),
    [edit, setEdit] = useState(''),
    [draft, setDraft] = useState('')
  useEffect(
    () =>
      editor.store.listen(() => refresh((n) => n + 1), { scope: 'document' }),
    [editor],
  )
  const maps = editor.getCurrentPageShapes().filter((s) => s.type === 'mindmap')
  return (
    <section className="outline floating" aria-label="画布大纲">
      <header>
        <div>
          <ListTree />
          <strong>画布大纲</strong>
        </div>
        <button title="关闭大纲" className="icon" onClick={onClose}>
          <X />
        </button>
      </header>
      <div className="outline-body">
        {maps.map((s) => {
          const topics = s.props.topics as Topic[],
            layout = layoutMindMap(topics)
          const change = (topic: Topic, patch: Partial<Topic>) =>
            saveMindMap(
              editor,
              s.id,
              topics.map((t) => (t.id === topic.id ? { ...t, ...patch } : t)),
              layout,
            )
          const save = (topic: Topic) => {
            if (draft.trim()) change(topic, { title: draft.trim() })
            setEdit('')
          }
          return (
            <section key={s.id}>
              {layout.boxes
                .filter((b) => !b.hidden)
                .map((b) => (
                  <div
                    className={'outline-row ' + (!b.depth ? 'root' : '')}
                    key={b.topic.id}
                    style={{ paddingLeft: 6 + Math.min(b.depth, 12) * 15 }}
                  >
                    {b.count ? (
                      <button
                        className="icon tiny"
                        title={b.topic.folded ? '展开' : '折叠'}
                        onClick={() =>
                          change(b.topic, { folded: !b.topic.folded })
                        }
                      >
                        {b.topic.folded ? <ChevronRight /> : <ChevronDown />}
                      </button>
                    ) : (
                      <i />
                    )}
                    {edit === b.topic.id ? (
                      <input
                        autoFocus
                        aria-label="大纲主题名称"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing) return
                          if (e.key === 'Enter') save(b.topic)
                          if (e.key === 'Escape') setEdit('')
                        }}
                      />
                    ) : (
                      <button
                        className="topic-title"
                        title="编辑主题"
                        onClick={() => {
                          setEdit(b.topic.id)
                          setDraft(b.topic.title)
                        }}
                      >
                        {b.topic.title}
                      </button>
                    )}
                    {edit === b.topic.id ? (
                      <button
                        className="icon tiny"
                        title="保存主题"
                        onClick={() => save(b.topic)}
                      >
                        <Check />
                      </button>
                    ) : (
                      !b.depth && (
                        <button
                          className="icon tiny"
                          title="定位思维导图"
                          onClick={() => {
                            onClose()
                            focusShapes(editor, [s.id])
                          }}
                        >
                          <LocateFixed />
                        </button>
                      )
                    )}
                  </div>
                ))}
            </section>
          )
        })}
        {!maps.length && (
          <p className="minor">创建思维导图后，可以在这里查看和编辑层级。</p>
        )}
      </div>
      <button className="outline-add" onClick={onAdd}>
        <Plus size={16} />
        新建思维导图
      </button>
    </section>
  )
}
