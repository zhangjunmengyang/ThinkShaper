import type { Editor } from './canvas-engine'
import { enclosingRegion } from './nested-regions.mjs'
import { nativeId } from './canvas-geometry.mjs'

export function centeredPlacement(editor: Editor, point: { x: number; y: number }, w: number, h: number, fitRegion = false) {
  const frame = enclosingRegion(editor.elements, { ...point, width: 0, height: 0 })
  const parent = frame && editor.getShape(nativeId(frame.id))
  const center = parent ? editor.getPointInShapeSpace(parent, point) : point
  if (parent && fitRegion) {
    w = Math.min(w, frame.width * 0.72)
    h = Math.min(h, frame.height * 0.72)
    center.x = Math.max(w / 2, Math.min(frame.width - w / 2, center.x))
    center.y = Math.max(h / 2, Math.min(frame.height - h / 2, center.y))
  }
  return { parentId: parent?.id ?? editor.getCurrentPageId(), x: center.x - w / 2, y: center.y - h / 2, w, h }
}
