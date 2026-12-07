import { frameContainsElement } from './canvas-frame-clip.mjs'

// Only a manual placement changes the folder relationship. Merely opening an
// existing canvas must preserve intentional folders, even across their edges.
export function enclosingRegion(elements, target) {
  let best
  const frames = new Map()
  for (const frame of elements) {
    if (frame.type !== 'frame' || frame.isDeleted || frame.opacity === 0) continue
    frames.set(frame.id, frame)
  }
  for (const frame of frames.values()) {
    if (frame.id === target.id || frame.width * frame.height <= target.width * target.height ||
        (best && frame.width * frame.height > best.width * best.height) ||
        !frameContainsElement(frame, target)) continue
    let ancestor = frame
    while (ancestor && ancestor.id !== target.id) ancestor = frames.get(ancestor.frameId)
    if (!ancestor) best = frame
  }
  return best
}

export function includeRegionDescendants(scene, gesture, selected, moving) {
  // Membership settles on drop. Index it once per drag and resolve current
  // elements by ID so moving a large folder doesn't scan the canvas each frame.
  const children = gesture.regionChildren ??= Map.groupBy(scene.getNonDeletedElements(), el => el.frameId)
  const live = scene.getNonDeletedElementsMap()
  const pending = new Set(selected)
  for (const id of pending) {
    for (const child of children.get(id) ?? []) {
      const element = live.get(child.id)
      if (!element) continue
      moving.add(element)
      if (child.type === 'frame') pending.add(child.id)
    }
  }
}

export function regionsBackToFront(frames) {
  if (!frames.some(frame => frame.frameId)) return frames
  const byId = new Map(frames.map(frame => [frame.id, frame]))
  const ordered = [], seen = new Set()
  function add(frame) {
    if (seen.has(frame.id)) return
    seen.add(frame.id)
    const parent = byId.get(frame.frameId)
    if (parent) add(parent)
    ordered.push(frame)
  }
  frames.forEach(add)
  return ordered
}
