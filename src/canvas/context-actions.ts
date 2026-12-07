import type { Editor } from './canvas-engine'
import { createShapeId } from './canvas-engine'
import type { Topic } from './canvas-mind-map'
export type MenuAction = {
  id: string
  label: string
  shortcut?: string
  run?: () => void | Promise<void>
  children?: MenuAction[]
  divider?: boolean
  checked?: boolean
}
export type MenuRequest = { x: number; y: number; items: MenuAction[] }
export const topicMenuEvent = 'thinkshaper:topic-menu'
export function duplicateCanvasObject(editor: Editor, id: string) {
  const item = editor.getShape(id)
  if (!item || item.type === 'group' || item.type === 'frame') return
  const clone = {
    ...structuredClone(item),
    id: createShapeId(),
    x: item.x + 28,
    y: item.y + 28,
  }
  if (clone.type === 'mindmap') {
    const topics = clone.props.topics as Topic[],
      ids = new Map(topics.map((t) => [t.id, createShapeId()]))
    clone.props.topics = topics.map((t) => ({
      ...t,
      id: ids.get(t.id)!,
      parent: t.parent ? ids.get(t.parent)! : null,
    }))
  }
  editor.createShape(clone)
  editor.select(clone.id)
}
