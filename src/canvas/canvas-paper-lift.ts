import type { AppState } from '@excalidraw/excalidraw/types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { isPaperNote } from './canvas-paper-material.mjs'

export function draggingPaperIds(
  elements: readonly ExcalidrawElement[],
  state: AppState
): Set<string> {
  if (!state.selectedElementsAreBeingDragged || state.activeTool.type !== 'selection') {
    return new Set()
  }
  return new Set<string>(
    elements
      .filter(isPaperNote)
      .filter(
        (element: ExcalidrawElement) =>
          state.selectedElementIds[element.id] ||
          (element.frameId && state.selectedElementIds[element.frameId]) ||
          element.groupIds.some((id) => state.selectedGroupIds[id])
      )
      .map((element: ExcalidrawElement) => element.id)
  )
}

const pickupMs = 65
const dropMs = 55
const contactMs = 25

export class PaperLift {
  private entries = new Map<string, { from: number; to: number; start: number }>()

  private value(entry: { from: number; to: number; start: number }, now: number): number {
    const elapsed = Math.max(0, now - entry.start)
    if (entry.to === 1) {
      const remaining = 1 - Math.min(1, elapsed / pickupMs)
      return 1 - (1 - entry.from) * remaining * remaining
    }
    if (elapsed < dropMs) {
      const t = elapsed / dropMs
      return entry.from * (1 - t * (0.35 + 0.65 * t))
    }
    // A negative height compresses the seated cap without lifting the paper again.
    const contact = Math.min(1, (elapsed - dropMs) / contactMs)
    return -0.12 * Math.max(0, entry.from) * 4 * contact * (1 - contact)
  }

  target(ids: Set<string>, now: number, reduced: boolean): void {
    for (const id of new Set([...this.entries.keys(), ...ids])) {
      const old = this.entries.get(id)
      const to = ids.has(id) ? 1 : 0
      if (old?.to === to) {
        continue
      }
      this.entries.set(id, { from: reduced ? to : old ? this.value(old, now) : 0, to, start: now })
    }
  }

  sample(now: number): { values: Map<string, number>; moving: boolean } {
    const values = new Map<string, number>()
    let moving = false
    for (const [id, entry] of this.entries) {
      const finished =
        entry.from === entry.to || now - entry.start >= (entry.to ? pickupMs : dropMs + contactMs)
      if (finished && entry.to === 0) {
        this.entries.delete(id)
      } else {
        values.set(id, finished ? entry.to : this.value(entry, now))
      }
      moving ||= !finished
    }
    return { values, moving }
  }
}
