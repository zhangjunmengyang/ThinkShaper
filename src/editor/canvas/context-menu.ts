import { indexCards } from './spatial-index'
import { incoming } from '../../core/document.mjs'
import { isLive } from '../resources/reader'
import { type Item } from '../../core/types'
import { useMind } from '../mindmap/mind'
import { type AreaEdit } from './insert'
import { useCamera } from './camera'
import { canImport, sourceActions } from '../app/sources'

import { layerActions, type Popup, type Action } from '../ui/context'
import type { Actions, SceneProps } from './types'
type Context = {
  props: SceneProps
  view: ReturnType<typeof useCamera>
  mind: ReturnType<typeof useMind>
  act: Actions
  layout: ReturnType<typeof indexCards>
  cards: Item[]
  chosen: Set<string>
  focus: (n: Item) => void
  focusSelection: (ids: string[]) => void
  fit: (all?: boolean) => void
  group: (vals: Omit<AreaEdit, 'etag'>) => void
  alignmentActions: (ids: string[]) => Action[]
  duplicate: (ids: string[]) => Promise<void>
  connect: (id: string) => void
  inspect: (n: Item) => void
  menu: (p: Popup) => void
}
export function contextMenu({
  props,
  act,
  view,
  layout,
  mind,
  cards,
  chosen,
  focus,
  focusSelection,
  fit,
  group,
  alignmentActions,
  duplicate,
  connect,
  inspect,
  menu,
}: Context) {
  const { page, selected, pickWire, childrenByParent: kids } = props
  const { camera, container, setZoom } = view
  function branchActions(n: Item): Action[] {
    const ops: Action[] = [
      { label: '聚焦分支', key: '⇧ 2', run: () => focus(n) },
      { label: '新增子分支', key: 'Tab', run: () => mind.begin(n, 'child') },
    ]
    if (n.kind === 'topic')
      ops.push(
        { label: '新增同级分支', key: 'Enter', run: () => mind.begin(n, 'sibling') },
        { label: '插入父分支', key: '⇧ Tab', run: () => mind.begin(n, 'parent') },
      )
    ops.push(
      { label: '重命名', key: 'F2', divider: true, run: () => mind.begin(n, 'rename') },
      { label: '编辑正文', run: () => act.edit(n) },
    )
    if (kids.has(n.id))
      ops.push({ label: n.folded ? '展开分支' : '收起分支', key: '⌘ .', run: () => mind.toggle(n) })
    if (n.kind === 'topic')
      ops.push({ label: '复制分支', key: '⌘ D', run: () => mind.duplicate(n) })
    ops.push({ label: '导图快捷键', key: '?', run: mind.help })
    return ops
  }
  function context(e: React.MouseEvent) {
    if ((e.target as Element).closest('input,textarea,a,video,audio')) return
    e.preventDefault()
    pickWire(undefined)
    const el = e.target as HTMLElement
    const id = el.closest<HTMLElement>('[data-id]')?.dataset.id
    const topic = el.closest<HTMLElement>('[data-branch]')?.dataset.branch
    const areaName = el.closest<HTMLElement>('[data-area]')?.dataset.area
    const hit = cards.find((n) => n.id === id)
    const region = areaName && layout.areas.get(areaName)
    const items: Action[] = []
    const b = container.current!.getBoundingClientRect(),
      c = camera.current
    const point = {
      x: Math.round((e.clientX - b.left - c.x) / c.z),
      y: Math.round((e.clientY - b.top - c.y) / c.z),
    }
    if (region) {
      const ids = region.items.map((n) => n.id)
      act.choose(ids)
      items.push(
        { label: '选中区域内对象', run: () => act.choose(ids) },
        { label: '重命名区域', run: () => group({ items: region.items, name: areaName }) },
        {
          label: '解散区域',
          run: () => act.apply(ids.map((id) => ({ op: 'update', id, set: { area: null } }))),
        },
      )
    } else if (hit && topic && topic !== id) {
      const n = props.all.get(topic)
      if (!n) return
      act.choose([n.id])
      items.push(
        ...branchActions(n),
        { label: '复制选区', divider: true, run: () => act.copy([n.id]) },
        { label: '删除分支', danger: true, run: () => act.remove([n.id]) },
      )
    } else if (hit) {
      const chosenCards = chosen.has(hit.id) ? cards.filter((n) => chosen.has(n.id)) : [hit]
      const ids = chosenCards.map((n) => n.id)
      act.choose(ids)
      if (ids.length === 1) {
        if (hit.kind === 'map' && hit.view !== 'document') items.push(...branchActions(hit))
        else
          items.push(
            { label: hit.kind === 'board' ? '进入子画布' : '展开查看', run: () => act.focus(hit) },
            { label: '重命名', key: 'F2', run: () => act.rename(hit) },
          )
        if (!isLive(hit) && !canImport(hit) && hit.kind !== 'map')
          items.push({
            label: hit.kind === 'file' ? '编辑备注' : '编辑正文',
            run: () => act.edit(hit),
          })
        if (hit.kind === 'file' || hit.kind === 'link')
          items.push({
            label: hit.kind === 'link' ? '修改网址' : '替换文件',
            run: () => act.replace(hit),
          })
        items.unshift(...sourceActions(hit, props.snapshot, act.source))
        if (cards.length > 1)
          items.push({ label: '连接到另一张卡片', divider: true, run: () => connect(hit.id) })
        const inputs = incoming(hit)
        const outgoing = cards.filter(
          (n) => n.from === hit.id || n.links?.some((l) => l.from === hit.id),
        )
        if (inputs.length || outgoing.length)
          items.push({ label: '查看关联', run: () => inspect(hit) })
        if (inputs.length === 1)
          items.push({
            label: '断开来线',
            run: () => act.apply([{ op: 'disconnect', id: hit.id, from: inputs[0].from }]),
          })
        if (outgoing.length === 1)
          items.push({
            label: '断开出线',
            run: () => act.apply([{ op: 'disconnect', id: outgoing[0].id, from: hit.id }]),
          })
        items.push({ label: '图层', group: layerActions(hit, cards, act.apply) })
      } else if (ids.length === 2) {
        const [a, b] = selected.filter((id) => ids.includes(id))
        items.push({
          label: '按选择顺序连接',
          run: () => act.apply([{ op: 'connect', id: b, from: a }]),
        })
      }
      if (ids.length > 1) {
        items.push({ label: '聚焦选区', key: '⇧ 2', run: () => focusSelection(ids) })
        items.push({ label: '对齐与分布', group: alignmentActions(ids) })
      }
      items.push({ label: '创建副本', key: '⌘ D', run: () => void duplicate(ids) })
      items.push({ label: '放入区域', divider: true, run: () => group({ items: chosenCards }) })
      if (chosenCards.some((n) => n.area))
        items.push({
          label: '移出区域',
          run: () => act.apply(ids.map((id) => ({ op: 'update', id, set: { area: null } }))),
        })
      if (hit.area)
        items.push({
          label: '选中区域内对象',
          run: () => act.choose(cards.filter((n) => n.area === hit.area).map((n) => n.id)),
        })
      items.push(
        { label: '复制选区', divider: true, run: () => act.copy(ids) },
        {
          label: ids.length === 1 ? '删除' : '删除选中项',
          key: '⌫',
          danger: true,
          run: () => act.remove(ids),
        },
      )
    } else {
      act.clear()
      for (const [kind, label] of [
        ['note', '文字'],
        ['map', '思维导图'],
        ['file', '添加文件'],
        ['link', '网页链接'],
        ['board', '新建子画布'],
      ] as const)
        items.push({
          label,
          run: () => {
            if (point) setZoom(true)
            act.add(kind, page.id, point)
          },
        })
      items.push({ label: '适应画布', divider: true, run: () => fit(true) })
    }
    menu({ items, x: e.clientX, y: e.clientY })
  }
  return context
}
