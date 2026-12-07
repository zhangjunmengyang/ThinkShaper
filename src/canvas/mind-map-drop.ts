import type { Editor } from './canvas-engine'
import {
  branchIds,
  layoutMindMap,
  moveTopics,
  mindMapUpdate,
  type Topic,
  type DropPosition,
  type TopicBox,
} from './canvas-mind-map'
import { createShapeId } from './canvas-engine'

export type Drop = { mapId: string; id: string; position: DropPosition }
type Target = {
  mapId: string
  inverse: DOMMatrix
  scaleX: number
  scaleY: number
  boxes: TopicBox[]
}
export function dropTargets(
  editor: Editor,
  source: string,
  excluded: Set<string>,
): Target[] {
  const result: Target[] = []
  for (const svg of editor
    .getContainer()
    .querySelectorAll<SVGSVGElement>('svg[data-mind-map][data-interactive]')) {
    const mapId = svg.dataset.mindMap!,
      shape = editor.getShape(mapId),
      matrix = svg.getScreenCTM()
    if (!shape || !matrix || shape.isLocked) continue
    const boxes = layoutMindMap(shape.props.topics as Topic[]).boxes.filter(
      (b) => !b.hidden && !(mapId === source && excluded.has(b.topic.id)),
    )
    result.push({
      mapId,
      inverse: matrix.inverse(),
      scaleX: Math.hypot(matrix.a, matrix.b),
      scaleY: Math.hypot(matrix.c, matrix.d),
      boxes,
    })
  }
  return result
}
export function findDrop(
  targets: Target[],
  point: DOMPoint,
  previous: Drop | null,
): Drop | null {
  let best: Drop | null = null,
    score = Infinity
  for (const t of targets) {
    const p = point.matrixTransform(t.inverse)
    for (const box of t.boxes) {
      const dx = Math.max(box.x - p.x, 0, p.x - box.x - box.w) * t.scaleX
      const dy = (p.y - box.y) * t.scaleY,
        half = (box.h * t.scaleY) / 2
      const outsideY = Math.max(0, Math.abs(dy) - half)
      if (dx > 24 || outsideY > 28) continue
      const edge = Math.max(half * 0.5, half - 8)
      const position: DropPosition =
        !box.topic.parent || Math.abs(dy) < edge
          ? 'inside'
          : dy < 0
            ? 'before'
            : 'after'
      const same =
        previous?.mapId === t.mapId &&
        previous.id === box.topic.id &&
        previous.position === position
      const distance =
        Math.hypot(dx, outsideY) + Math.abs(dy) * 0.012 - (same ? 2 : 0)
      if (distance <= score) {
        score = distance
        best = { mapId: t.mapId, id: box.topic.id, position }
      }
    }
  }
  return best
}

export function dropBranches(
  editor: Editor,
  sourceId: string,
  ids: string[],
  drop: Drop,
) {
  const source = editor.getShape(sourceId),
    target = editor.getShape(drop.mapId)
  if (
    !source ||
    !target ||
    source.type !== 'mindmap' ||
    target.type !== 'mindmap' ||
    source.isLocked ||
    target.isLocked ||
    editor.getInstanceState().isReadonly
  )
    return
  const from = source.props.topics as Topic[],
    to = target.props.topics as Topic[],
    at = to.find((n) => n.id === drop.id)
  if (!at || (!at.parent && drop.position !== 'inside')) return
  if (source.id === target.id) {
    const next = moveTopics(from, ids, at, drop.position)
    if (next !== from)
      editor.updateShape(mindMapUpdate(source, next, layoutMindMap(from)))
    return
  }
  const moving = branchIds(from, ids),
    branch = from.filter((n) => moving.has(n.id))
  if (!branch.length || branch.some((n) => !n.parent)) return
  const used = new Set(to.map((n) => n.id)),
    keys = new Map(
      branch.map((n) => [n.id, used.has(n.id) ? createShapeId() : n.id]),
    )
  const parent = drop.position === 'inside' ? at.id : at.parent
  const insert = branch.map((n) => ({
    ...n,
    id: keys.get(n.id)!,
    parent: keys.get(n.parent!) ?? parent,
  }))
  const next = to.map((n) =>
    n.id === at.id && drop.position === 'inside' && n.folded
      ? { ...n, folded: false }
      : n,
  )
  next.splice(
    drop.position === 'inside'
      ? next.length
      : next.findIndex((n) => n.id === at.id) +
          Number(drop.position === 'after'),
    0,
    ...insert,
  )
  const changes = [
    mindMapUpdate(
      source,
      from.filter((n) => !moving.has(n.id)),
      layoutMindMap(from),
    ),
    mindMapUpdate(target, next, layoutMindMap(to)),
  ]
  // Validate both sides before mutating the shared scene. One update is one undo step.
  for (const change of changes) {
    const previous = editor.getShape(change.id)!
    editor.store.schema.types.shape.validate({
      ...previous,
      ...change,
      props: { ...previous.props, ...change.props },
    })
  }
  editor.updateShapes(changes)
}
