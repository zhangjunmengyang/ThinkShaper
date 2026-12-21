import { type PointerEvent as PE } from 'react'
import { type Item } from '../../core/types'
import { type AreaEdit } from './insert'
import { useCamera } from './camera'
import { dragSnap, type Motion, position, type Placement } from './selection'
import { type Camera, type Rect } from './layout'

import type { Actions, SceneProps } from './types'

import type { Row, Bounds } from './spatial-index'
export type Drop = { ids: Set<string>; x: number; y: number; etag: string }
export type Gesture = {
  id?: string
  clientX: number
  clientY: number
  cam: Camera
  offsetX: number
  offsetY: number
  moved: boolean
  multi: boolean
  marquee?: boolean
  areaIds?: string[]
  snap?: ReturnType<typeof dragSnap>
  etag: string
  item?: Item
  isTitle?: boolean
}

type PointerContext = {
  props: SceneProps
  act: Actions
  gesture: React.RefObject<Gesture | null>
  view: ReturnType<typeof useCamera>
  linking?: string
  framing: boolean
  drawFrame: (next: boolean) => void
  marquee: (box?: Rect) => void
  group: (values: Omit<AreaEdit, 'etag'>) => void
  space: boolean
  chosen: Set<string>
  placements: (ids: string[]) => Placement[]
  boxes: Map<string, Rect>
  list: Row[]
  mounted: Row[]
  bounds: Bounds
  dense: boolean
  move: (motion: Motion | null) => void
  settle: React.Dispatch<React.SetStateAction<Drop | undefined>>
}
export function pointerHandlers(ctx: PointerContext) {
  const {
    props,
    act,
    gesture,
    view,
    linking,
    framing,
    drawFrame,
    marquee,
    group,
    space,
    chosen,
    placements,
    boxes,
    list,
    mounted,
    bounds,
    dense,
    move,
    settle,
  } = ctx
  const { hand, page, selected } = props
  const { stop, camera, setCamera, setZoom, container } = view
  const { top, left, right, bottom } = bounds
  function start(e: PE, n?: Item, areaIds?: string[]) {
    if (
      linking ||
      e.button > 1 ||
      gesture.current ||
      (!framing &&
        (e.target as Element).closest('button:not(.branch-name),input,a,iframe,video,audio'))
    )
      return
    stop()
    const item = hand || space || e.button === 1 ? undefined : n
    const id = item && item.id !== page.id ? item.id : undefined
    gesture.current = {
      item,
      id,
      areaIds,
      isTitle: !!(e.target as Element).closest('.card-title strong') && e.button === 0,
      marquee: !n && !hand && !space && e.button === 0,
      clientX: e.clientX,
      clientY: e.clientY,
      cam: camera.current,
      etag: props.snapshot.etag,
      offsetX: 0,
      offsetY: 0,
      moved: false,
      multi: e.metaKey || e.shiftKey || e.ctrlKey,
    }
    const capture = (e.target as Element).closest('.branch-name') || e.currentTarget
    capture.setPointerCapture(e.pointerId)
  }
  function drag(e: PE) {
    const g = gesture.current
    if (!g) return
    const x = e.clientX - g.clientX,
      y = e.clientY - g.clientY
    if (!g.moved && Math.hypot(x, y) < 4) return
    setZoom(true)
    g.moved = true
    if (g.marquee) {
      const b = container.current!.getBoundingClientRect()
      marquee({
        x: Math.min(e.clientX, g.clientX) - b.left,
        y: Math.min(e.clientY, g.clientY) - b.top,
        w: Math.abs(x),
        h: Math.abs(y),
      })
    } else if (g.id) {
      if (!g.snap) {
        const ids = new Set(g.areaIds ?? (chosen.has(g.id) ? selected : [g.id]))
        const rows = placements([...ids].filter((id) => boxes.has(id)))
        const rest = dense
          ? []
          : placements(
              mounted
                .filter(
                  ({ n, b }) =>
                    !ids.has(n.id) &&
                    b.x < right &&
                    b.y < bottom &&
                    b.x + b.w > left &&
                    b.y + b.h > top,
                )
                .map(({ n }) => n.id),
            )
        g.snap = dragSnap(rows, rest, g.cam.z)
      }
      const delta = g.snap(x / g.cam.z, y / g.cam.z, e.altKey)
      g.offsetX = delta.x
      g.offsetY = delta.y
      move(delta)
    } else setCamera({ ...g.cam, x: g.cam.x + x, y: g.cam.y + y })
  }
  function finish(e: PE) {
    const g = gesture.current
    gesture.current = null
    move(null)
    if (!g) return
    if (g.moved && g.marquee) {
      marquee(undefined)
      const b = container.current!.getBoundingClientRect(),
        c = g.cam
      const l = (Math.min(e.clientX, g.clientX) - b.left - c.x) / c.z,
        r = l + Math.abs(e.clientX - g.clientX) / c.z
      const t = (Math.min(e.clientY, g.clientY) - b.top - c.y) / c.z,
        d = t + Math.abs(e.clientY - g.clientY) / c.z
      const hits = list
        .filter(({ b }) => b.x + b.w > l && b.x < r && b.y + b.h > t && b.y < d)
        .map(({ n }) => n.id)
      if (framing) {
        drawFrame(false)
        if (hits.length > 500) {
          props.notice('每次最多选择 500 项，请缩小范围')
          return
        }
        if (hits.length) group({ items: hits.map((id) => props.all.get(id)!) })
        else props.notice('请框选要放入区域的卡片')
      }
      act.choose([...new Set([...(g.multi ? selected : []), ...hits])])
    } else if (g.moved && g.id) {
      const ids = g.areaIds ?? (chosen.has(g.id) ? selected : [g.id])
      const ops = ids
        .filter((id) => boxes.has(id) && id !== page.id)
        .map((id) => {
          const b = boxes.get(id)!
          return position(
            id,
            Math.round((b.x + g.offsetX) * 100) / 100,
            Math.round((b.y + g.offsetY) * 100) / 100,
          )
        })
      if (ops.length && (g.offsetX || g.offsetY)) {
        const last = { ids: new Set(ids), x: g.offsetX, y: g.offsetY, etag: g.etag }
        settle(last)
        void props
          .save(ops, g.etag)
          .catch(() => {})
          .finally(() => settle((prev) => (prev === last ? undefined : prev)))
      }
    } else if (g.areaIds) act.choose(g.areaIds)
    else if (!g.moved && g.item && e.detail < 2) {
      if (g.isTitle && !g.multi) {
        act.choose([g.item.id])
        act.rename(g.item)
      } else if (g.item.kind === 'map' && !g.multi) act.choose([g.item.id])
      else act.select(g.item, g.multi)
    } else if (!g.moved && !g.item && !hand && !space) act.clear()
  }

  return { start, drag, finish }
}
