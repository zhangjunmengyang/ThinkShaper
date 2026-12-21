import type { Item } from '../../core/types'
import type { Camera } from './layout'

// Page navigation belongs to this app, never a shared module-level cache.
export function createNavigation(
  getAnchor: (id: string) => DOMRect | undefined,
  reduced: () => boolean,
) {
  const cameras = new Map<string, { cam: Camera; w: number; h: number }>()
  const anchors = new Map<string, DOMRect>()
  let journey: { id: string; rect: DOMRect; back: boolean } | undefined
  function visit(current: Item, next: Item) {
    journey = undefined
    const back = next.id === current.parent
    const rect = back ? anchors.get(current.id) : getAnchor(next.id)
    if (!rect?.width || reduced()) return
    if (!back) anchors.set(next.id, rect)
    journey = { id: next.id, rect, back }
  }

  function take(id: string) {
    if (journey?.id !== id) return
    const next = journey
    journey = undefined
    return next
  }
  return { cameras, visit, take }
}
