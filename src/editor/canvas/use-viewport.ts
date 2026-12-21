import { indexCards, indexEdges, visibleRows } from './spatial-index'
import { useRef, useLayoutEffect } from 'react'
import { useMind } from '../mindmap/mind'
import { useCamera, overscan } from './camera'
import { canImport } from '../app/sources'

import type { SceneProps } from './types'
import { isWebPage as dataType } from '../../core/resources.mjs'
type Context = {
  props: SceneProps
  view: ReturnType<typeof useCamera>
  mind: ReturnType<typeof useMind>
  size: { w: number; h: number }
  layout: ReturnType<typeof indexCards>
  chosen: Set<string>
  edges: ReturnType<typeof indexEdges>
  active: string
}
export function useViewport({ props, view, mind, layout, chosen, size, edges, active }: Context) {
  const { cam, denseRef } = view
  const { boxes, list, longest } = layout
  const top = -cam.y / cam.z,
    bottom = top + size.h / cam.z
  const left = -cam.x / cam.z,
    right = left + size.w / cam.z
  const buffer = overscan(size.w) / cam.z
  const bounds = { left, top, right, bottom }
  const visible = visibleRows(list, longest, bounds, buffer)
  // At a very small scale render an overview on a single surface. Even a dense
  // grid of 10k overlapping boxes must not mount 10k React trees or previews.
  const dense = visible.length > 140
  denseRef.current = dense
  const overview = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    if (!dense || !overview.current) return
    const ctx = overview.current.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)
    ctx.setTransform(cam.z, 0, 0, cam.z, cam.x, cam.y)
    for (const { b, n } of visible) {
      ctx.fillStyle = chosen.has(n.id) ? '#4773ee' : n.kind === 'file' ? '#bcc9eb' : '#d5dced'
      ctx.fillRect(b.x, b.y, b.w, b.h)
    }
  })
  const mounted = dense ? visible.slice(-32).filter((r) => chosen.has(r.n.id)) : visible
  if (mind.pending) {
    const root = mind.rootOf(mind.pending.at)
    if (root && !mounted.some((r) => r.n === root))
      mounted.push({ n: root, b: boxes.get(root.id)! })
  }
  // Panning a card off-screen must not unmount the active title or reader.
  const readingId = props.reading?.id
  for (const id of [readingId, props.naming]) {
    const node = id && props.all.get(id)
    if (node && boxes.has(node.id) && !mounted.some((r) => r.n.id === node.id))
      mounted.push({ n: node, b: boxes.get(node.id)! })
  }
  const lines = new Set<{ from: string; id: string; label?: string }>()
  // Include an outgoing line when its far end just left the viewport, but
  // don't expand thousands of off-screen connections from a single hub.
  if (edges.attached.size)
    for (const { n } of mounted) {
      const local = edges.attached.get(n.id)
      if (local)
        for (const edge of local) if (edge.id === n.id || local.length <= 140) lines.add(edge)
    }
  const key = mounted.map((row) => row.n.id).join(',')
  const files = mounted.filter(({ n }) => n.kind === 'file' && !canImport(n))
  const priority = ({ n, b }: (typeof files)[number]) =>
    n.id === readingId
      ? 3
      : n.id === active
        ? 2
        : Number(b.y + b.h >= top && b.y <= bottom && b.x + b.w >= left && b.x <= right)
  const live = new Set<string>()
  let html = 0
  for (const { n } of files.sort((a, b) => priority(b) - priority(a))) {
    if (dataType(n) && ++html > 2) continue
    live.add(n.id)
    if (live.size === 8) break
  }
  return { bounds, buffer, dense, overview, mounted, lines, key, live, readingId }
}
