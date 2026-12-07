import { CaptureUpdateAction } from '@excalidraw/excalidraw'
import { createShapeId } from './canvas-geometry.mjs'
import { ExcalidrawViewport } from './excalidraw-viewport.mjs'

export class ExcalidrawTransactions extends ExcalidrawViewport {
  finishHistory() {
    if (this.historyPending || this.historyBase) {
      this.historyPending = false
      this.commit(CaptureUpdateAction.IMMEDIATELY)
    }
  }
  markHistoryStoppingPoint(label) {
    if (/complete$|takeover/.test(label)) {
      this.historyPending = false
      this.commit(CaptureUpdateAction.IMMEDIATELY)
    } else {
      this.historyPending = true
      this.historyBase ||= structuredClone(this.elements)
    }
    const id = createShapeId()
    this.marks.set(id, {
      elements: structuredClone(this.elements),
      groups: structuredClone(this.groups),
      records: structuredClone(this.records)
    })
    if (this.marks.size > 64) {
      this.marks.delete(this.marks.keys().next().value)
    }
    return id
  }
  bailToMark(id) {
    const mark = this.marks.get(id)
    if (!mark) {
      throw new Error('Canvas transaction expired')
    }
    Object.assign(this, mark)
    this.historyBase = null
    this.historyPending = false
    this.commit(CaptureUpdateAction.NEVER)
    this.marks.delete(id)
  }
  squashToMark(id) {
    this.historyPending = false
    this.marks.delete(id)
    this.commit(CaptureUpdateAction.IMMEDIATELY)
  }
}
