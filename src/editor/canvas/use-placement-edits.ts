import { useLayoutEffect, useRef } from 'react'
import type { Patch, Snapshot } from '../../core/types'
import type { Placement } from './selection'
import type { SceneProps } from './types'

type Compute = (rows: Placement[]) => Patch[]
type Pending = { result: Promise<Snapshot>; settled: boolean }

// Each gesture has its own undo entry. A second gesture can start before
// the host acknowledges the first, or before React paints its new positions.
export function usePlacementEdits({ snapshot, save, notice }: SceneProps) {
  const tail = useRef<Pending | undefined>(undefined)
  useLayoutEffect(() => {
    if (tail.current?.settled) tail.current = undefined
  }, [snapshot])

  // Capture the predecessor at key-down. A long press can span a re-render.
  return function begin(rows: Placement[]) {
    const previous = tail.current
    return function commit(compute: Compute) {
      async function run() {
        if (!previous) {
          const ops = compute(rows)
          return ops.length ? save(ops, snapshot.etag) : snapshot
        }
        // Only follow our own acknowledged placement. An external write
        // still has to pass the store's version check.
        const base = await previous.result
        const byId = new Map(base.doc.nodes.map((n) => [n.id, n]))
        const updated = rows.map((row) => {
          const node = byId.get(row.id)
          if (!node) throw Error('选中的卡片已被移除')
          return { ...row, x: node.x ?? row.x, y: node.y ?? row.y }
        })
        const ops = compute(updated)
        return ops.length ? save(ops, base.etag) : base
      }
      const entry = { result: run(), settled: false }
      tail.current = entry
      void entry.result.then(
        (base) => {
          entry.settled = true
          if (tail.current === entry && base.etag === snapshot.etag) tail.current = undefined
        },
        (error: Error) => {
          if (tail.current !== entry) return
          tail.current = undefined
          notice(error.message)
        },
      )
    }
  }
}
