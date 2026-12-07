import type { KeyboardEvent } from 'react'
import { createShapeId } from './canvas-geometry.mjs'
import { branchIds, moveTopics, type MapLayout, type Relation, type Topic } from './canvas-mind-map'

type TopicCommands = {
  topics: Topic[]
  layout: MapLayout
  selected: string[]
  editing: string | null
  activate: (key: string) => void
  edit: (key: string) => void
  add: (at: Topic, relation: Relation) => void
  fold: (at: Topic) => void
  commit: (next: Topic[]) => void
  setSelected: (keys: string[]) => void
  escape: () => void
  removeMap: () => void
}
export function handleTopicKey(
  event: KeyboardEvent<SVGSVGElement>,
  {
    topics,
    layout,
    selected,
    editing,
    activate,
    edit,
    add,
    fold,
    commit,
    setSelected,
    escape,
    removeMap
  }: TopicCommands
) {
  const current = layout.byId.get(selected.at(-1) ?? '')?.topic
  const root = layout.boxes[0]
  if (event.nativeEvent.isComposing || event.keyCode === 229) {
    event.stopPropagation()
    return
  }
  const mod = navigator.userAgent.includes('Mac') ? event.metaKey : event.ctrlKey
  const key = event.key
  const handled = () => {
    event.preventDefault()
    event.stopPropagation()
  }
  if (!current) {
    return
  }
  if (key === 'Escape') {
    handled()
    escape()
    return
  }
  if (!mod && !event.altKey && (key === 'Tab' || (key === 'Enter' && !event.shiftKey))) {
    handled()
    if (!event.repeat) {
      add(current, key === 'Enter' ? 'sibling' : event.shiftKey ? 'parent' : 'child')
    }
    return
  }
  if (editing) {
    event.stopPropagation()
    return
  }
  if (!mod && !event.altKey && (key === ' ' || key === 'F2')) {
    handled()
    if (!event.repeat) {
      edit(current.id)
    }
  } else if ((key === '.' || event.code === 'Period') && (mod || event.altKey)) {
    handled()
    if (event.repeat) {
      return
    }
    if (!event.shiftKey) {
      fold(current)
      return
    }
    const all = mod && event.altKey
    const peers = topics.filter(
      (node) => (all || node.parent === current.parent) && layout.byId.get(node.id)?.count
    )
    const collapse = peers.some((node) => !node.folded)
    const ids = new Set(peers.map((node) => node.id))
    commit(topics.map((node) => (ids.has(node.id) ? { ...node, folded: collapse } : node)))
    activate(all && collapse ? root.topic.id : current.id)
  } else if (mod && event.altKey && ['1', '2', '3'].includes(key)) {
    handled()
    commit(
      topics.map((node) => ({ ...node, folded: layout.byId.get(node.id)!.depth >= Number(key) }))
    )
    activate(root.topic.id)
  } else if (mod && key.toLowerCase() === 'a') {
    handled()
    setSelected(layout.boxes.filter((b) => !b.hidden).map((b) => b.topic.id))
  } else if (mod && key.toLowerCase() === 'd') {
    handled()
    if (!current.parent || event.repeat) {
      return
    }
    const branch = branchIds(topics, [current.id])
    const ids = new Map([...branch].map((key) => [key, createShapeId()]))
    const clones = topics
      .filter((node) => branch.has(node.id))
      .map((node) => ({
        ...node,
        id: ids.get(node.id)!,
        parent: ids.get(node.parent!) ?? node.parent
      }))
    const next = [...topics]
    next.splice(topics.indexOf(current) + 1, 0, ...clones)
    commit(next)
    activate(ids.get(current.id)!)
  } else if (key === 'Delete' || key === 'Backspace') {
    handled()
    if (event.repeat) {
      return
    }
    const removed = branchIds(topics, selected)
    if (removed.has(root.topic.id)) {
      removeMap()
      return
    }
    commit(topics.filter((node) => !removed.has(node.id)))
    let parent = current.parent
    while (parent && removed.has(parent)) {
      parent = layout.byId.get(parent)?.topic.parent ?? null
    }
    activate(parent ?? root.topic.id)
  } else if (key.startsWith('Arrow')) {
    handled()
    const vertical = key === 'ArrowUp' || key === 'ArrowDown'
    if (vertical && mod && event.shiftKey) {
      const peers = topics.filter((node) => node.parent === current.parent)
      const peer = peers[peers.indexOf(current) + (key === 'ArrowUp' ? -1 : 1)]
      if (peer) {
        commit(moveTopics(topics, [current.id], peer, key === 'ArrowUp' ? 'before' : 'after'))
      }
      return
    }
    const visible = layout.boxes.filter((box) => !box.hidden)
    const next = vertical
      ? visible[
          visible.findIndex((box) => box.topic.id === current.id) + (key === 'ArrowUp' ? -1 : 1)
        ]?.topic.id
      : key === 'ArrowLeft'
        ? current.parent
        : topics.find((node) => node.parent === current.id)?.id
    if (key === 'ArrowRight' && current.folded) {
      fold(current)
    } else if (next) {
      if (event.shiftKey && vertical) {
        const anchor = visible.findIndex((box) => box.topic.id === selected[0])
        const end = visible.findIndex((box) => box.topic.id === next)
        const range = visible
          .slice(Math.min(anchor, end), Math.max(anchor, end) + 1)
          .map((box) => box.topic.id)
        setSelected(end < anchor ? range.toReversed() : range)
      } else {
        setSelected([next])
      }
    }
  }
}
