import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { createPortal } from 'react-dom'
import { FileText } from 'lucide-react'

import { canvasWorkArea } from '../canvas-commands'
import type { Editor } from './canvas-engine'
import { handleTopicKey } from './mind-map-keyboard'
import {
  branchPath,
  branchIds,
  freshMindMaps,
  insertTopic,
  layoutMindMap,
  mindMapBranches,
  mindMapFont,
  saveMindMap,
  type Relation,
  type Topic,
} from './canvas-mind-map'
import type { Drop } from './mind-map-drop'
import { useMindMapDrag } from './use-mind-map-drag'

import { topicMenuEvent, type MenuAction } from './context-actions'

export const CanvasMindMap = memo(function CanvasMindMap({
  editor,
  element,
  boxed,
  clearBox,
  removeBox,
  interactive,
  hint,
  onHint,
  onRead,
}: {
  editor: Editor
  element: ExcalidrawElement
  boxed?: string[]
  clearBox: () => void
  removeBox: () => boolean
  interactive: boolean
  hint: Drop | null
  onHint: (hint: Drop | null) => void
  onRead: (id: string, topic?: string) => void
}) {
  const id = element.id.startsWith('shape:')
    ? element.id
    : `shape:${element.id}`
  const topics: Topic[] = element.customData!.rightoo.shape.props.topics
  const layout = useMemo(() => layoutMindMap(topics), [topics])
  const root = layout.boxes[0]
  const svg = useRef<SVGSVGElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [localSelection, setSelected] = useState<string[]>([])
  const selected = boxed ?? localSelection
  const selection = useMemo(() => new Set(selected), [selected])
  const [editing, setEditing] = useState<string | null>(null)
  const editingRef = useRef<string | null>(null)
  const editable = () =>
    interactive &&
    !editor.getInstanceState().isReadonly &&
    !editor.getShape(id)?.isLocked
  const commit = (next: Topic[]) => {
    if (editable() && next !== topics) {
      saveMindMap(editor, id, next, layout)
    }
  }
  const focus = () => svg.current?.focus({ preventScroll: true })
  const edit = (topic: string | null) => {
    editingRef.current = topic
    setEditing(topic)
  }
  const activate = (topic: string, write = false) => {
    clearBox()
    focus()
    setSelected([topic])
    edit(write ? topic : null)
  }
  useLayoutEffect(() => {
    if (root && freshMindMaps.get(editor) === id) {
      freshMindMaps.delete(editor)
      setSelected([root.topic.id])
      editingRef.current = root.topic.id
      setEditing(root.topic.id)
    }
  }, [editor, id, root])
  useLayoutEffect(() => {
    if (editing && input.current) {
      input.current.focus({ preventScroll: true })
      input.current.select()
    }
  }, [editing])
  const revealSelection = useRef(false)
  useLayoutEffect(() => {
    const el = svg.current
    const reveal = (event: Event) => {
      const key = (event as CustomEvent<string>).detail || root.topic.id
      if (!layout.byId.has(key)) return
      const ancestors = new Set<string>()
      let parent = layout.byId.get(key)?.topic.parent
      while (parent) { ancestors.add(parent); parent = layout.byId.get(parent)?.topic.parent }
      if (topics.some(t => t.folded && ancestors.has(t.id)) && editable())
        commit(topics.map(t => ancestors.has(t.id) ? { ...t, folded: false } : t))
      revealSelection.current = true
      activate(key)
    }
    el?.addEventListener('thinkshaper:reveal-topic', reveal)
    return () => el?.removeEventListener('thinkshaper:reveal-topic', reveal)
  }, [layout, editor, interactive, root])
  const activeId = selected.at(-1)
  useLayoutEffect(() => {
    const box = activeId && layout.byId.get(activeId)
    const matrix = svg.current?.getScreenCTM()
    if (boxed || !revealSelection.current || !box || box.hidden || !matrix) {
      return
    }
    const { y, h } = editor.getViewportScreenBounds()
    const area = canvasWorkArea(editor)
    const a = new DOMPoint(box.x, box.y - box.h / 2).matrixTransform(matrix)
    const b = new DOMPoint(box.x + box.w, box.y + box.h / 2).matrixTransform(
      matrix,
    )
    const dx = a.x < area.left ? area.left - a.x : Math.min(0, area.right - b.x)
    const dy = a.y < y + 64 ? y + 64 - a.y : Math.min(0, y + h - 80 - b.y)
    if (dx || dy) {
      const camera = editor.getCamera()
      editor.setCamera({
        ...camera,
        x: camera.x + dx / camera.z,
        y: camera.y + dy / camera.z,
      })
    }
  }, [activeId, editor, layout, boxed])
  function finishText(cancel = false) {
    const key = editingRef.current
    if (!key) {
      return topics
    }
    const value = input.current?.value.trim()
    edit(null)
    if (cancel || !value || value === layout.byId.get(key)?.topic.title) {
      return topics
    }
    return topics.map((topic) =>
      topic.id === key ? { ...topic, title: value } : topic,
    )
  }
  function add(at: Topic, relation: Relation) {
    const next = insertTopic(finishText(), at, relation, '新主题')
    commit(next.topics)
    activate(next.id, true)
  }
  function fold(at: Topic) {
    if (!layout.byId.get(at.id)?.count) {
      return
    }
    const base = finishText()
    commit(
      base.map((topic) =>
        topic.id === at.id ? { ...topic, folded: !topic.folded } : topic,
      ),
    )
    activate(at.id)
  }
  const gesture = useMindMapDrag(editor, id, topics, element.angle, onHint)
  const position = (key: string) => {
    const box = layout.byId.get(key)!
    const delta = gesture.drag?.ids.has(key) ? gesture.drag : null
    return { x: box.x + (delta?.dx ?? 0), y: box.y + (delta?.dy ?? 0) }
  }
  function keyDown(event: KeyboardEvent<SVGSVGElement>) {
    if (!editable()) {
      return
    }
    if (
      !editing &&
      (event.metaKey || event.ctrlKey) &&
      ['BracketLeft', 'BracketRight'].includes(event.code)
    ) {
      event.preventDefault()
      event.stopPropagation()
      const front = event.code === 'BracketRight',
        end = event.altKey || event.shiftKey
      editor.arrangeShape(
        id,
        front
          ? end
            ? 'bringToFront'
            : 'bringForward'
          : end
            ? 'sendToBack'
            : 'sendBackward',
      )
      return
    }
    revealSelection.current = true
    handleTopicKey(event, {
      topics,
      layout,
      selected,
      editing,
      activate,
      edit,
      add,
      fold,
      commit,
      setSelected,
      removeMap: () => editor.deleteShapes([id]),
      escape: () => {
        gesture.cancel()
        if (editing) {
          finishText(true)
          focus()
        } else {
          setSelected([])
          editor
            .getContainer()
            .querySelector<HTMLElement>('.excalidraw')
            ?.focus()
        }
      },
    })
  }
  return (
    <svg
      ref={svg}
      data-mind-map={id}
      data-interactive={interactive || undefined}
      role="tree"
      aria-multiselectable="true"
      aria-activedescendant={activeId ? id + activeId : undefined}
      aria-label={root?.topic.title}
      tabIndex={interactive ? 0 : -1}
      viewBox={`0 ${layout.top} ${layout.w} ${layout.h}`}
      preserveAspectRatio="none"
      onFocus={(e) => {
        if (
          e.target === svg.current &&
          !selected.length &&
          root &&
          e.relatedTarget === null
        ) {
          setSelected([root.topic.id])
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          commit(finishText())
          setSelected([])
        }
      }}
      onKeyDownCapture={keyDown}
      onPointerMove={gesture.move}
      onPointerUp={gesture.end}
      onPointerCancel={gesture.cancel}
      onLostPointerCapture={gesture.cancel}
    >
      {interactive && !editing && !gesture.drag && !boxed && selected.length === 1 &&
        createPortal(<div className="floating selection-tools topic-document-action">
          <button onPointerDown={e => e.preventDefault()} onClick={() => onRead(id, selected[0])}>
            <FileText size={15} />文档视图</button></div>, editor.getContainer())}
      {layout.boxes.map((box) => {
        const parent = box.topic.parent && layout.byId.get(box.topic.parent)
        if (!parent) {
          return null
        }
        const p = position(parent.topic.id),
          end = position(box.topic.id)
        const x = parent.hidden ? p.x : p.x + parent.w
        return (
          <path
            key={box.topic.id}
            className="mind-map-link"
            data-moving={gesture.drag?.ids.has(box.topic.id) || undefined}
            stroke={`var(--canvas-paper-ink-${mindMapBranches[box.branch % 4]}-light)`}
            fill="none"
            d={branchPath(x, p.y, end.x, end.y)}
            style={
              {
                '--start-path': `path("${branchPath(x, p.y, x, p.y)}")`,
                opacity: box.hidden ? 0 : 1,
              } as CSSProperties
            }
          />
        )
      })}
      {layout.boxes.map((box) => {
        const { topic, w, h, depth, hidden } = box
        const active = selection.has(topic.id) && interactive && !hidden
        const p = position(topic.id)
        const parent = topic.parent && layout.byId.get(topic.parent)
        const startX = parent ? parent.x + parent.w : p.x,
          startY = parent ? parent.y : p.y
        const drop = hint?.id === topic.id ? hint.position : undefined
        return (
          <g
            key={topic.id}
            role="treeitem"
            id={id + topic.id}
            aria-label={topic.title}
            aria-selected={active}
            aria-expanded={box.count ? !topic.folded : undefined}
            aria-level={depth + 1}
            aria-hidden={hidden || undefined}
            data-topic={topic.id}
            data-root={!depth || undefined}
            data-hidden={hidden || undefined}
            data-selected={active || undefined}
            data-drop={drop}
            data-moving={gesture.drag?.ids.has(topic.id) || undefined}
            className="mind-map-topic"
            style={
              {
                transform: `translate(${p.x}px,${p.y}px) scale(${hidden ? 0.82 : 1})`,
                '--start-transform': `translate(${startX}px,${startY}px) scale(.82)`,
                '--branch': `var(--canvas-paper-ink-${mindMapBranches[box.branch % 4]}-light)`,
              } as CSSProperties
            }
            onContextMenu={(event) => {
              if (event.target instanceof HTMLInputElement || !editable())
                return
              event.preventDefault()
              event.stopPropagation()
              commit(finishText())
              const keepBox = boxed?.includes(topic.id)
              if (!keepBox) activate(topic.id)
              const items: MenuAction[] = [
                { id: 'open', label: '打开节点文档', run: () => onRead(id, topic.id) },
                {
                  id: 'edit',
                  label: '编辑主题',
                  shortcut: '空格',
                  run: () => activate(topic.id, true),
                },
                {
                  id: 'child',
                  label: '添加子主题',
                  shortcut: 'Tab',
                  run: () => add(topic, 'child'),
                },
                ...(topic.parent
                  ? [
                      {
                        id: 'sibling',
                        label: '添加同级主题',
                        shortcut: '↵',
                        run: () => add(topic, 'sibling'),
                      },
                    ]
                  : []),
                {
                  id: 'parent',
                  label: '插入父主题',
                  shortcut: '⇧Tab',
                  run: () => add(topic, 'parent'),
                },
              ]
              if (box.count)
                items.push({
                  id: 'fold',
                  label: topic.folded ? '展开分支' : '折叠分支',
                  shortcut: '⌥.',
                  run: () => fold(topic),
                })
              if (keepBox)
                items.push({
                  id: 'deleteSelectedElements',
                  label: selection.has(root.topic.id) ? '删除选中内容' : '删除选中分支',
                  run: () => {
                    removeBox()
                  },
                })
              else if (topic.parent)
                items.push({
                  id: 'deleteSelectedElements',
                  label: '删除分支',
                  run: () => {
                    const ids = branchIds(topics, [topic.id])
                    commit(topics.filter((t) => !ids.has(t.id)))
                    activate(topic.parent!)
                  },
                })
              editor.getContainer().dispatchEvent(
                new CustomEvent(topicMenuEvent, {
                  detail: {
                    shapeId: id,
                    x: event.clientX,
                    y: event.clientY,
                    items,
                  },
                }),
              )
            }}
            onPointerDown={(e) => {
              if (
                !editable() ||
                e.button !== 0 ||
                e.target instanceof HTMLInputElement
              ) {
                return
              }
              e.preventDefault()
              e.stopPropagation()
              revealSelection.current = false
              commit(finishText())
              editor.select()
              if (e.shiftKey) {
                clearBox()
                setSelected(
                  selected.includes(topic.id)
                    ? selected.filter((x) => x !== topic.id)
                    : [...selected, topic.id],
                )
                focus()
                return
              }
              const moving =
                active && selected.length > 1 ? selected : [topic.id]
              if (boxed && moving === selected) {
                setSelected([...moving])
                clearBox()
              }
              if (moving !== selected) {
                activate(topic.id)
              } else {
                focus()
              }
              gesture.start(e, moving)
            }}
            onDoubleClick={(e) => {
              if (editable()) {
                e.stopPropagation()
                activate(topic.id, true)
              }
            }}
          >
            <rect
              className="mind-map-face"
              y={-h / 2}
              width={w}
              height={h}
              rx={depth ? 8 : 12}
            />
            <g
              className="mind-map-text"
              textAnchor="middle"
              fontFamily={mindMapFont}
            >
              {box.lines.map((line, index) => (
                <text
                  key={index}
                  x={w / 2}
                  y={box.firstBaseline + index * box.lineHeight}
                  dominantBaseline="alphabetic"
                >
                  {line}
                </text>
              ))}
            </g>
            {drop && drop !== 'inside' ? (
              <line
                className="mind-map-insert"
                y1={drop === 'before' ? -h / 2 - 4 : h / 2 + 4}
                y2={drop === 'before' ? -h / 2 - 4 : h / 2 + 4}
                x2={w}
              />
            ) : null}
            {interactive && active && editing === topic.id ? (
              <foreignObject x={3} y={-h / 2 + 2} width={w - 6} height={h - 4}>
                <input
                  key={topic.id}
                  ref={input}
                  className="mind-map-input"
                  style={{ fontFamily: mindMapFont }}
                  aria-label={'主题名称'}
                  defaultValue={topic.title}
                  onPointerDown={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                />
              </foreignObject>
            ) : null}
            {interactive &&
            !hidden &&
            (!gesture.drag || !gesture.drag.ids.has(topic.id)) ? (
              <g className="mind-map-handles">
                {box.count ? (
                  <g
                    role="button"
                    aria-label={topic.folded ? '展开分支' : '收起分支'}
                    className="mind-map-handle"
                    data-folded={topic.folded || undefined}
                    transform={`translate(${w + 12},0)`}
                    onPointerDown={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                    }}
                    onDoubleClick={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation()
                      fold(topic)
                    }}
                  >
                    <circle className="mind-map-hit" r="13" />
                    <circle r="9" />
                    <text dominantBaseline="central" textAnchor="middle">
                      {topic.folded ? box.count : '−'}
                    </text>
                  </g>
                ) : null}
                <g
                  role="button"
                  aria-label={'添加子主题'}
                  className="mind-map-handle"
                  transform={`translate(${w + (box.count ? 35 : 12)},0)`}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    add(topic, 'child')
                  }}
                >
                  <circle className="mind-map-hit" r="13" />
                  <circle r="9" />
                  <path d="M -3 0 H 3 M 0 -3 V 3" />
                </g>
              </g>
            ) : null}
          </g>
        )
      })}
    </svg>
  )
})
