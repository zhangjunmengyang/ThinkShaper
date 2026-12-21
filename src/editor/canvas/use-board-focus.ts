import { useRef, useLayoutEffect } from 'react'
import { type Item } from '../../core/types'
import { useMind } from '../mindmap/mind'
import { useCamera } from './camera'
import { frame, type Camera, type Rect } from './layout'

import type { Actions, SceneProps } from './types'
type Context = {
  props: SceneProps
  creating: boolean
  view: ReturnType<typeof useCamera>
  mind: ReturnType<typeof useMind>
  act: Actions
  size: { w: number; h: number }
  tick: number
  cards: Item[]
  boxes: Map<string, Rect>
  workingWidth: number
  back: React.RefObject<Camera | null>
  previewFor: (id: string) => unknown
}
export function useBoardFocus({
  props,
  creating,
  act,
  view,
  mind,
  size,
  tick,
  cards,
  boxes,
  workingWidth,
  back,
  previewFor,
}: Context) {
  const { page, selected, childrenByParent: kids, reveal } = props
  const { camera, container, setZoom, setCamera, fly, compact, nativeZoom, temporaryFly } = view
  const { trees } = mind
  function fit(all = false) {
    if (!size.w) return
    const c = frame(boxes, workingWidth, size.h)
    if (c.z < 0.52 && !all) {
      const first = cards.length ? boxes.get(cards[0].id) : undefined
      setCamera({
        x: 40 - Math.min(0, first?.x || 0) * 0.88,
        y: 40 - (first?.y || 0) * 0.88,
        z: 0.88,
      })
    } else if (all) {
      back.current = null
      fly(c)
    } else setCamera(c)
  }
  const { cameras, take } = props.navigation
  const previousSize = useRef(size)
  useLayoutEffect(
    () => () => {
      const { w, h } = previousSize.current
      if (w) cameras.set(page.id, { cam: camera.current, w, h })
    },
    [page.id],
  )
  useLayoutEffect(() => {
    const old = previousSize.current
    previousSize.current = size
    if (!old.w && size.w) {
      const stored = cameras.get(page.id)
      const journey = take(page.id)
      if (journey) {
        const { rect, back } = journey
        const surface = container.current!,
          bounds = surface.getBoundingClientRect()
        const factor = Math.max(0.08, Math.min(0.95, rect.width / size.w))
        const dx = rect.left + rect.width / 2 - bounds.left - size.w / 2,
          dy = rect.top + rect.height / 2 - bounds.top - size.h / 2
        const z = back ? 1 / factor : factor
        const offset = back ? -z : 1
        surface.animate(
          [
            {
              transform:
                'translate3d(' + dx * offset + 'px,' + dy * offset + 'px,0) scale(' + z + ')',
              opacity: 0.28,
            },
            { transform: 'none', opacity: 1 },
          ],
          { duration: back ? 380 : 490, easing: 'cubic-bezier(.2,.77,.2,1)' },
        )
      }
      if (stored) {
        setZoom(true)
        setCamera({
          ...stored.cam,
          x: stored.cam.x + (size.w - stored.w) / 2,
          y: stored.cam.y + (size.h - stored.h) / 2,
        })
        return
      }
    }
    if (props.reading && old.w) return
    if (!nativeZoom && !mind.pending && !creating) fit()
    else if (old.w && size.w && old !== size) {
      const c = camera.current
      setCamera({ ...c, x: c.x + (size.w - old.w) / 2, y: c.y + (size.h - old.h) / 2 })
    }
  }, [size, tick, nativeZoom, cards])
  function locate(id: string): Rect | undefined {
    const root =
      mind.rootOf(id) || (mind.pending?.target.id === id ? mind.rootOf(mind.pending.at) : undefined)
    if (!root || root.view === 'document') return boxes.get(id)
    const box = boxes.get(root.id),
      node = trees.get(root.id)?.byId.get(id)
    if (!box || !node) return
    return { x: box.x + node.x, y: box.y + node.y, w: node.w, h: node.h }
  }
  function focus(n: Item) {
    const b = locate(n.id)
    if (!b || !size.w) return
    const c = camera.current
    back.current ??= c
    // Keep the node, its immediate children and a sliver of the incoming
    // branch in the same shot. Very large subtrees stay locally readable.
    const children = kids.get(n.id)
    let w = b.w,
      h = b.h
    if (children && !n.folded && (n.kind === 'map' || n.kind === 'topic')) {
      for (const child of children) {
        const box = locate(child.id)
        if (!box) continue
        w = Math.max(w, box.x + box.w - b.x)
        h = Math.max(h, 2 * Math.abs(box.y + box.h / 2 - b.y - b.h / 2) + box.h)
      }
    }
    const available = Math.max(100, workingWidth - 40)
    // Keep small targets in the middle of the window. Move a wide tree
    // left only as far as necessary to clear the floating tools.
    const centerX = (width: number) => Math.min(size.w / 2, workingWidth - 20 - width / 2)
    const tree = trees.get(n.id)
    if (tree && tree.rows.length > 1 && tree.w <= available && tree.h <= size.h - 154) {
      const box = boxes.get(n.id)!
      const scale = Math.min(1.85, available / tree.w, (size.h - 154) / tree.h)
      fly({
        z: scale,
        x: centerX(tree.w * scale) - (box.x + tree.w / 2) * scale,
        y: (size.h - 90) / 2 - (box.y + tree.h / 2) * scale,
      })
      return
    }
    const z = Math.min(
      available / b.w,
      Math.max(1.15, Math.min(n.kind === 'map' ? 1.85 : 2.3, available / w, (size.h - 164) / h)),
    )
    const cx = b.x + Math.min(w, available / z) / 2
    fly({
      x: centerX(Math.min(w * z, available)) - cx * z,
      y: (size.h - 90) / 2 - (b.y + b.h / 2) * z,
      z,
    })
  }
  function revealDraft(b: Rect) {
    stop()
    setZoom(true)
    const c = camera.current
    const z = Math.min(c.z < 0.5 ? 1 : c.z, Math.max(0.6, (workingWidth - 28) / b.w))
    const x = Math.max(14, Math.min(c.x + b.x * c.z, workingWidth - 14 - b.w * z)) - b.x * z
    const y = Math.max(14, Math.min(c.y + b.y * c.z, size.h - 90 - b.h * z)) - b.y * z
    if (z !== c.z || Math.abs(c.x - x) > 0.1 || Math.abs(c.y - y) > 0.1)
      return temporaryFly({ x, y, z })
  }
  function ensureVisible(b: Rect, input = false) {
    if (!size.w) return
    const c = camera.current
    const z = input ? Math.max(1.06, Math.min(c.z, (workingWidth - 44) / b.w)) : c.z
    const adjust = (start: number, dim: number, limit: number, offset: number) => {
      const pos = offset + start * c.z
      if (dim * z > limit - 44) return (limit - dim * z) / 2 - start * z
      return Math.max(22, Math.min(pos, limit - 22 - dim * z)) - start * z
    }
    const x = adjust(b.x, b.w, workingWidth, c.x)
    const y = adjust(b.y, b.h, Math.max(90, size.h - 134), c.y)
    if (Math.abs(x - c.x) > 0.1 || Math.abs(y - c.y) > 0.1 || z !== c.z) fly({ x, y, z }, 170)
  }
  useLayoutEffect(() => {
    if (!reveal || !size.w) return
    const n = props.all.get(reveal.id)
    if (!n) return
    if (reveal.command === 'child' || reveal.command === 'rename') {
      mind.begin(n, reveal.command)
      return
    }
    const b = locate(reveal.id)
    if (reveal.command === 'focus' || n.kind === 'topic') {
      if (b) focus(n)
      else act.read(n.id)
    } else if (b) ensureVisible(b)
  }, [reveal, !!size.w])
  const editing = mind.pending?.target.id
  useLayoutEffect(() => {
    if (!mind.graph) return
    const id = editing || selected.at(-1)
    const b = id && locate(id)
    if (!b) return
    setZoom(true)
    if (!editing && selected.length !== 1) return
    if (editing && compact) back.current ??= camera.current
    if (!editing && previewFor(mind.graph.rows[0].n.id)) {
      if (!mind.graph.rows.slice(0, 5).some((row) => row.n.id === id)) focus(props.all.get(id)!)
      return
    }
    ensureVisible(b, !!editing)
  }, [editing, selected])
  return { fit, focus, locate, revealDraft, ensureVisible }
}
