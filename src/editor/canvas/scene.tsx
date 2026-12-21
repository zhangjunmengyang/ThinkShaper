import { usePlacementEdits } from './use-placement-edits'
import { contextMenu } from './context-menu'
import { useBoardFocus } from './use-board-focus'
import { useViewport } from './use-viewport'
import { useShortcuts } from './use-shortcuts'
import { indexCards, indexEdges } from './spatial-index'
import { incoming } from '../../core/document.mjs'
import { rememberPinch } from '../resources/reader'
import { useState, useRef, useEffect, useLayoutEffect, useMemo, type CSSProperties } from 'react'
import { Plus, Minus, LocateFixed, AlignHorizontalJustifyStart, Scan } from 'lucide-react'
import { type Item } from '../../core/types'
import { Dialog } from '../app/dialogs'
import { useMind, InlineTree } from '../mindmap/mind'
import { InlineDraft, type AreaEdit } from './insert'
import { Rail, type Tool } from '../ui/rail'
import { Port, Wire, WireTools } from './wires'
import { useCamera } from './camera'
import {
  align,
  alignments,
  duplicateCards,
  type Motion,
  position,
  type Arrangement,
} from './selection'
import { frame, connection, type Camera, type Rect } from './layout'

import { ContextMenu, type Popup, type Action } from '../ui/context'
import type { Actions, SceneProps } from './types'
import { Card } from './card'
import { pointerHandlers, type Gesture, type Drop } from './pointer'
const empty: Item[] = []
export function Scene(props: SceneProps) {
  const { page, childrenByParent: kids, selected, tags, hand, actions, changes } = props
  const [size, resize] = useState({ w: 0, h: 0 }),
    [tick, measure] = useState(0)
  const sizes = useRef(new Map<string, number>()),
    gesture = useRef<Gesture | null>(null)
  const view = useCamera(size, (id, start) => {
    const n = props.all.get(id)
    if (!n || props.reading || gesture.current) return
    if (n.kind === 'board') camera.current = start
    else rememberPinch(id, () => setCamera(start))
    actions.focus(n)
  })
  const {
    container,
    world,
    cam,
    camera,
    setCamera,
    fly,
    stop,
    percent,
    zoom,
    setZoom,

    compact,
  } = view
  const [moving, move] = useState<Motion | null>(null)
  const [settling, settle] = useState<Drop>()
  const [popup, menu] = useState<Popup>()
  const [area, setArea] = useState<AreaEdit>()
  function group(values: Omit<AreaEdit, 'etag'>) {
    setArea({ ...values, etag: props.snapshot.etag })
  }
  useEffect(() => {
    if (!area) return
    props.dirty(true)
    return () => props.dirty(false)
  }, [area, props.dirty])
  const { inserting } = props
  const [relations, inspect] = useState<Item>()
  const [linking, connect] = useState<string>()
  const [framing, drawFrame] = useState(false)
  const selectingSource = '@'
  function chooseTool(mode: Tool) {
    props.pan(mode === 'hand')
    pickWire(undefined)
    connect(undefined)
    drawFrame(false)
    if (mode === 'wire') {
      if (cards.length < 2) {
        props.notice('需要两张卡片才能连线')
        return
      }
      if (cardSelection && selected.length === 2) {
        createWire(selected[0], selected[1])
        return
      }
      connect(cardSelection && selected.length === 1 ? selected[0] : selectingSource)
    }
    if (mode === 'area') {
      if (cardSelection) group({ items: selected.map((id) => props.all.get(id)!) })
      else drawFrame(true)
    }
  }
  const { wire, pickWire } = props
  const [band, marquee] = useState<Rect>()
  const [active, run] = useState('')
  const [space, setSpace] = useState(false)

  const cards = kids.get(page.id) || empty
  const refs = useRef(actions)
  refs.current = actions
  const act = useMemo<Actions>(
    () => ({
      jump: (p) => refs.current.jump(p),
      source: (n, a) => refs.current.source(n, a),
      choose: (ids) => refs.current.choose(ids),
      remove: (ids) => refs.current.remove(ids),
      copy: (ids) => refs.current.copy(ids),
      clear: () => refs.current.clear(),
      select: (...args) => refs.current.select(...args),
      read: (id) => refs.current.read(id),
      focus: (n) => refs.current.focus(n),
      edit: (n) => refs.current.edit(n),
      rename: (n) => refs.current.rename(n),
      replace: (n) => refs.current.replace(n),
      add: (...args) => refs.current.add(...args),
      apply: (ops) => refs.current.apply(ops),
    }),
    [],
  )
  const mind = useMind(props, cards, kids, selected, act.choose)
  useLayoutEffect(() => {
    if (props.reading) {
      stop()
      setZoom(true)
      run(props.reading.id)
    }
  }, [props.reading])
  const { trees } = mind
  function previewFor(id: string) {
    const graph = trees.get(id)
    if (!compact || !graph?.preview || (mind.pending && mind.graph === graph)) return
    // When a single tree still extends well beyond the viewport, keep its
    // visible branches in place rather than collapsing them off screen.
    if (graph.w * cam.z > size.w * 1.25 || graph.h * cam.z > size.h * 1.25) return
    return graph.preview
  }
  const chosen = useMemo(() => new Set(selected), [selected])
  useLayoutEffect(() => {
    const box = container.current!
    const observer = new ResizeObserver(() => resize({ w: box.clientWidth, h: box.clientHeight }))
    observer.observe(box)
    const down = (e: KeyboardEvent) => {
      if (
        !e.defaultPrevented &&
        e.code === 'Space' &&
        !(e.target as HTMLElement)?.closest('dialog,input,textarea,button,.wire')
      ) {
        e.preventDefault()
        setSpace(true)
      }
    }
    const up = () => setSpace(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', up)
    return () => {
      observer.disconnect()
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', up)
    }
  }, [])
  const edges = useMemo(() => indexEdges(cards), [cards])
  const layout = useMemo(
    () => indexCards(page, cards, sizes.current, trees),
    [cards, page, tick, trees],
  )
  const { boxes, list } = layout
  useEffect(() => {
    if (
      wire &&
      (selected.length ||
        props.reading ||
        !boxes.has(wire.id) ||
        !boxes.has(wire.from) ||
        (wire.etag !== props.snapshot.etag &&
          !incoming(props.all.get(wire.id)!).some((l: { from: string }) => l.from === wire.from)))
    )
      pickWire(undefined)
    if (linking && ((linking !== selectingSource && !boxes.has(linking)) || props.reading || hand))
      connect(undefined)
  }, [selected, props.reading, cards, hand, wire, linking])
  const workingWidth = Math.max(1, size.w - (size.w < 520 ? 48 : 58))
  const back = useRef<Camera | null>(null)
  const cardSelection = !!selected.length && selected.every((id) => boxes.has(id))
  const placements = (ids: string[]) =>
    ids.map((id) => ({ id, ...boxes.get(id)!, ...previewFor(id) }))
  function focusSelection(ids: string[]) {
    const targets = new Map<string, Rect>()
    for (const id of ids) {
      const b = boxes.get(id) || locate(id)
      if (b) targets.set(id, b)
    }
    if (!targets.size) return
    back.current ??= camera.current
    fly(frame(targets, workingWidth, size.h - 64, 2))
  }
  const beginPlacement = usePlacementEdits(props)
  function alignmentActions(ids: string[]): Action[] {
    return (Object.keys(alignments) as Arrangement[])
      .filter((mode) => ids.length >= 3 || (mode !== 'across' && mode !== 'down'))
      .map((mode) => ({
        label: alignments[mode],
        divider: mode === 'top' || mode === 'across',
        run: () => {
          setZoom(true)
          beginPlacement(placements(ids))((rows) => align(rows, mode))
        },
      }))
  }
  async function duplicate(ids: string[]) {
    try {
      const { ops, selected: newIds } = await duplicateCards(placements(ids), props.snapshot)
      setZoom(true)
      await props.save(ops, props.snapshot.etag)
      act.choose(newIds)
    } catch (e) {
      props.notice((e as Error).message)
    }
  }
  const [shift, setShift] = useState<{
    dx: number
    dy: number
    commit: ReturnType<typeof beginPlacement>
  }>()
  const nudge = useRef<typeof shift>(undefined)
  function finishNudge(cancel = false) {
    const current = nudge.current
    if (!current) return
    nudge.current = undefined
    setShift(undefined)
    const { dx, dy, commit } = current
    if (!cancel && (dx || dy)) commit((rows) => rows.map((r) => position(r.id, r.x + dx, r.y + dy)))
  }
  const { fit, focus, locate, revealDraft, ensureVisible } = useBoardFocus({
    props,
    creating: !!area || !!inserting,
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
  })
  const { bounds, buffer, dense, overview, mounted, lines, key, live, readingId } = useViewport({
    props,
    view,
    mind,
    layout,
    chosen,
    size,
    edges,
    active,
  })
  const { left, top, right, bottom } = bounds
  useLayoutEffect(() => {
    const observer = new ResizeObserver((entries) => {
      let changed = false
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.id!
        const h = Math.ceil(entry.borderBoxSize[0].blockSize)
        if (h && sizes.current.get(id) !== h) {
          sizes.current.set(id, h)
          changed = true
        }
      }
      if (changed) measure((t) => t + 1)
    })
    container.current!.querySelectorAll('.paper[data-id]').forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [key])
  useShortcuts({
    escape(e) {
      if (wire && e.key === 'Escape') {
        e.preventDefault()
        pickWire(undefined)
        return
      }
      if (e.key === 'Escape') {
        if (nudge.current) {
          e.preventDefault()
          finishNudge(true)
          return
        }
        if (linking || framing || band || gesture.current) e.preventDefault()
        if (framing) {
          drawFrame(false)
          marquee(undefined)
          gesture.current = null
          return
        }
        if (!linking && !band && !gesture.current && back.current) {
          e.preventDefault()
          fly(back.current)
          back.current = null
        }
        connect(undefined)
        marquee(undefined)
        gesture.current = null
        move(null)
        return
      }
    },
    selectAll: () => act.choose(cards.map((n) => n.id)),
    cardSelection,
    hasSelection: !!selected.length,
    duplicate: () => void duplicate(selected),
    dragging: () => !!gesture.current,
    nudge(key, step) {
      const prior = nudge.current || {
        dx: 0,
        dy: 0,
        commit: beginPlacement(placements(selected)),
      }
      const dx = prior.dx + (key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0)
      const dy = prior.dy + (key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0)
      setZoom(true)
      nudge.current = { ...prior, dx, dy }
      setShift(nudge.current)
    },
    finishNudge,
    zoom,
    fit: () => fit(true),
    focusSelection() {
      if (selected.length > 1) return focusSelection(selected)
      const n = props.all.get(selected[0])
      if (!n) return
      if (trees.has(n.id) || n.kind === 'topic') focus(n)
      else act.focus(n)
    },
  })
  const context = contextMenu({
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
  })
  const { start, drag, finish } = pointerHandlers({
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
  })
  function rect(n: Item, b: Rect) {
    if (settling?.etag === props.snapshot.etag && settling.ids.has(n.id))
      return { ...b, x: b.x + settling.x, y: b.y + settling.y }
    if (shift && chosen.has(n.id)) return { ...b, x: b.x + shift.dx, y: b.y + shift.dy }
    const id = gesture.current?.id
    if (
      !moving ||
      !id ||
      n.id === page.id ||
      !(id === n.id || (chosen.has(id) && chosen.has(n.id)))
    )
      return b
    return { ...b, x: b.x + moving.x, y: b.y + moving.y }
  }
  const portId =
    cardSelection &&
    selected.length === 1 &&
    cards.length > 1 &&
    !moving &&
    !framing &&
    !shift &&
    !linking &&
    !hand &&
    !space &&
    !mind.pending &&
    !props.reading
      ? selected[0]
      : undefined
  const portBox =
    portId && boxes.has(portId)
      ? previewFor(portId)
        ? { ...boxes.get(portId)!, ...previewFor(portId) }
        : trees.has(portId)
          ? locate(portId)
          : boxes.get(portId)
      : undefined
  function createWire(from: string, id: string) {
    const destination = props.all.get(id)
    if (!destination || id === from || !boxes.has(id)) return
    if (!edges.directed.has(from + '|' + id)) act.apply([{ op: 'connect', from, id }])
    else props.notice('这两张卡片已按此方向连接')
    act.clear()
    pickWire({ from, id, edit: false, etag: props.snapshot.etag })
  }
  const dest = wire && props.all.get(wire.id),
    source = wire && props.all.get(wire.from)
  const selectedLine =
    wire && dest && incoming(dest).find((edge: { from: string }) => edge.from === wire.from)
  return (
    <>
      <div
        ref={container}
        data-testid="scene"
        data-draw={framing ? 'area' : linking ? 'wire' : undefined}
        onContextMenu={context}
        onClickCapture={(e) => {
          if (!linking) return
          e.stopPropagation()
          e.preventDefault()
          const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id
          if (id && linking === selectingSource) {
            act.choose([id])
            connect(id)
            return
          }
          if (id && id !== linking && id !== page.id && linking !== selectingSource)
            createWire(linking, id)
          connect(undefined)
        }}
        className={'scene spatial' + (hand || space ? ' hand' : '') + (moving ? ' moving' : '')}
        onPointerDownCapture={(e) => {
          if (!(e.target as Element).closest('.wire') && wire) pickWire(undefined)
          if (framing && e.button === 0) {
            e.stopPropagation()
            start(e)
          }
        }}
        onPointerDown={(e) => {
          if (!hand && !space && e.button === 0 && (e.target as Element).closest('.wire')) return
          start(e)
        }}
        onPointerMove={drag}
        onPointerUp={finish}
        onPointerCancel={() => {
          gesture.current = null
          marquee(undefined)
          move(null)
        }}
        onDoubleClick={(e) => {
          if ((e.target as Element).closest('[data-id]') || hand) return
          const b = container.current!.getBoundingClientRect()
          if (dense) {
            zoom(2.5, e.clientX - b.left, e.clientY - b.top)
            return
          }
          const cam = camera.current
          act.add('note', page.id, {
            x: (e.clientX - b.left - cam.x) / cam.z,
            y: (e.clientY - b.top - cam.y) / cam.z,
          })
        }}
      >
        {band && (
          <div
            className="marquee"
            style={{ top: band.y, left: band.x, width: band.w, height: band.h }}
          />
        )}
        {!cards.length && !inserting && (
          <div className="empty-board">
            <strong>{page.title}</strong>
            <span>双击写字，或拖入文件</span>
          </div>
        )}
        {dense && (
          <canvas
            ref={overview}
            width={size.w}
            height={size.h}
            style={{ position: 'absolute', pointerEvents: 'none' }}
          />
        )}
        <div className="world" ref={world}>
          {inserting && size.w > 0 && (
            <InlineDraft
              key={inserting.node.id}
              add={inserting}
              boxes={boxes}
              camera={camera.current}
              width={workingWidth}
              height={size.h}
              reveal={revealDraft}
              cancel={() => void inserting.finish(undefined, false, false)}
            />
          )}
          {area && (
            <InlineDraft
              area={area}
              names={Array.from(layout.areas.keys())}
              boxes={boxes}
              camera={camera.current}
              width={workingWidth}
              height={size.h}
              reveal={revealDraft}
              cancel={() => setArea(undefined)}
              finishArea={async (name) => {
                if (name !== area.name)
                  await props.save(
                    area.items.map((n) => ({ op: 'update', id: n.id, set: { area: name } })),
                    area.etag,
                  )
                setArea(undefined)
              }}
            />
          )}
          {!dense &&
            [...layout.areas].map(([name, g]) => {
              if (
                g.r < left - buffer ||
                g.x > right + buffer ||
                g.b < top - buffer ||
                g.y > bottom + buffer
              )
                return null
              const offset = gesture.current?.areaIds?.includes(g.items[0].id) ? moving : null
              return (
                <div
                  className="area"
                  key={name}
                  style={{
                    transform:
                      'translate(' +
                      (g.x + (offset?.x || 0)) +
                      'px,' +
                      (g.y + (offset?.y || 0)) +
                      'px)',
                    width: g.r - g.x,
                    height: g.b - g.y,
                  }}
                >
                  <div
                    className="area-label"
                    data-area={name}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      group({ items: g.items, name })
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      if (e.button !== 0) return
                      const ids = g.items.map((n) => n.id)
                      act.choose(ids)
                      start(e, g.items[0], ids)
                    }}
                  >
                    {name}
                  </div>
                </div>
              )
            })}
          {moving?.guides.map(({ axis, at, start, end }) => (
            <div
              key={axis}
              className="snap-guide"
              aria-hidden="true"
              style={
                axis === 'x'
                  ? { left: at, top: start, width: 1 / cam.z, height: end - start }
                  : { top: at, left: start, height: 1 / cam.z, width: end - start }
              }
            />
          ))}
          <svg className="wires connections" aria-label="卡片连线">
            {[...lines].map(({ id, from, label }) => {
              const n = props.all.get(id)
              const b = boxes.get(id)
              if (!n || !b || !boxes.has(from)) return null
              const a = rect({ id: from } as Item, boxes.get(from)!)
              const dest = rect(n, b)
              const first = previewFor(from),
                second = previewFor(n.id)
              const c = connection(
                first ? { ...a, ...first } : a,
                second ? { ...dest, ...second } : dest,
                first ? undefined : trees.get(from),
                second ? undefined : trees.get(n.id),
              )
              return (
                <Wire
                  key={n.id + '|' + from}
                  source={props.all.get(from)!}
                  dest={n}
                  route={c}
                  paired={edges.directed.has(n.id + '|' + from)}
                  label={label}
                  hot={chosen.has(n.id) || chosen.has(from)}
                  selected={wire?.from === from && wire.id === n.id}
                  pick={(edit) => {
                    if (hand || space || linking) return
                    act.clear()
                    pickWire({ id: n.id, from, edit, label, etag: props.snapshot.etag })
                  }}
                  zoom={cam.z}
                />
              )
            })}
          </svg>
          {portId && portBox && !dense && (
            <Port
              key={portId}
              source={portId}
              box={portBox}
              zoom={cam.z}
              left={
                (!!trees.get(portId) && !previewFor(portId)) ||
                (portBox.x + portBox.w) * cam.z + cam.x > workingWidth - 8
              }
              onArm={() => connect(portId)}
              onLink={(id) => createWire(portId, id)}
            />
          )}
          {mounted.map(({ n, b }) => {
            const box = rect(n, b)
            const style: CSSProperties = {
              width: box.w,
              zIndex: layout.ranks.get(n.id),
              transform: 'translate(' + box.x + 'px,' + box.y + 'px)',
            }
            const graph = trees.get(n.id)
            if (graph)
              return (
                <section
                  data-id={n.id}
                  key={n.id}
                  className="tree"
                  onDoubleClick={(e) => {
                    if ((e.target as Element).matches('.tree-preview')) focus(n)
                  }}
                  style={{ ...style, height: box.h }}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    if (
                      hand ||
                      space ||
                      e.button === 1 ||
                      (e.target as Element).closest('.central') ||
                      (e.target as Element).matches('.tree-preview')
                    )
                      start(e, n)
                  }}
                >
                  <InlineTree
                    graph={graph}
                    compact={!!previewFor(n.id)}
                    mind={mind}
                    kids={kids}
                    chosen={chosen}
                    changed={changes}
                    focus={focus}
                    pick={(n, multi) => (multi ? act.select(n, true) : act.choose([n.id]))}
                    pan={hand || space}
                    view={{
                      x: left - box.x - buffer,
                      y: top - box.y - buffer,
                      w: right - left + 2 * buffer,
                      h: bottom - top + 2 * buffer,
                    }}
                  />
                </section>
              )
            return (
              <section
                data-id={n.id}
                key={n.id}
                className={'paper ' + n.kind + (chosen.has(n.id) ? ' chosen' : '')}
                style={style}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  start(e, n)
                }}
                onDoubleClick={(e) => {
                  if (!(e.target as Element).closest('button,a,iframe,video,audio')) act.focus(n)
                }}
              >
                <Card
                  n={n}
                  act={act}
                  tag={tags[n.id]}
                  kids={kids}
                  changed={changes}
                  reading={readingId === n.id}
                  embed={live.has(n.id)}
                  run={run}
                />
              </section>
            )
          })}
        </div>
      </div>
      {!mind.pending &&
        !area &&
        props.children(
          selected.length > 1 && (
            <>
              <button title="聚焦选区" onClick={() => focusSelection(selected)}>
                <Scan />
              </button>
              {cardSelection && (
                <button
                  title="对齐与分布"
                  aria-haspopup="menu"
                  onClick={(e) => {
                    const b = e.currentTarget.getBoundingClientRect()
                    menu({
                      items: alignmentActions(selected),
                      x: b.left - 84,
                      y: b.top - 6,
                      above: true,
                    })
                  }}
                >
                  <AlignHorizontalJustifyStart />
                </button>
              )}
            </>
          ),
        )}
      {wire && !selected.length && dest && source && selectedLine && (
        <WireTools
          key={wire.from + '|' + wire.id}
          wire={
            wire.edit ? wire : { ...wire, label: selectedLine.label, etag: props.snapshot.etag }
          }
          source={source}
          dest={dest}
          edit={() =>
            pickWire({ ...wire, edit: true, label: selectedLine.label, etag: props.snapshot.etag })
          }
          close={() => pickWire(undefined)}
          save={props.save}
          dirty={props.dirty}
        />
      )}
      {mind.overlay}
      {popup && (
        <ContextMenu key={popup.x + ',' + popup.y} popup={popup} close={() => menu(undefined)} />
      )}
      {relations && (
        <Dialog label={'关联 · ' + relations.title} hide={() => inspect(undefined)}>
          <div className="results">
            {cards.flatMap((n) =>
              incoming(n).map(({ from, label }: { from: string; label?: string }) => {
                if (n.id !== relations.id && from !== relations.id) return null
                const related = n.id === relations.id ? from : n.id
                const id = n.id
                return (
                  <form
                    key={from + '|' + id}
                    className="relation"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const label = String(new FormData(e.currentTarget).get('label'))
                      act.apply([{ op: 'connect', id, from, label }])
                      inspect(undefined)
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        inspect(undefined)
                        act.choose([related])
                        const b = boxes.get(related)
                        if (b) ensureVisible(b)
                      }}
                    >
                      {n.id === relations.id ? '← ' : '→ '}
                      {props.all.get(related)?.title}
                    </button>
                    <input
                      name="label"
                      aria-label="连线名称"
                      placeholder="连线名称"
                      defaultValue={label}
                      maxLength={80}
                    />
                    <button type="submit">保存</button>
                    <button
                      type="button"
                      onClick={() => {
                        act.apply([{ op: 'disconnect', id, from }])
                        inspect(undefined)
                      }}
                    >
                      断开
                    </button>
                  </form>
                )
              }),
            )}
          </div>
        </Dialog>
      )}
      {linking && (
        <div className="toast">
          {linking === selectingSource ? '先点起点，再点终点' : '点击目标卡片连线 · Esc 取消'}
        </div>
      )}
      {framing && <div className="toast">框选卡片创建区域</div>}
      <Rail
        active={hand ? 'hand' : linking ? 'wire' : framing ? 'area' : 'select'}
        tool={chooseTool}
        add={(kind, x, y) => {
          chooseTool('select')
          if (x == null || y == null) {
            act.add(kind, page.id)
            return
          }
          stop()
          setZoom(true)
          const b = container.current!.getBoundingClientRect(),
            c = camera.current
          act.add(kind, page.id, {
            x: Math.round((x - b.left - c.x) / c.z),
            y: Math.round((y - b.top - c.y) / c.z),
          })
        }}
      />

      <div className="zoom glass" role="group" aria-label="视图控制">
        <button title="缩小" onClick={() => zoom(1 / 1.18)}>
          <Minus />
        </button>
        <button title="实际大小" ref={percent} onClick={() => zoom(0)}>
          100%
        </button>
        <button title="放大" onClick={() => zoom(1.18)}>
          <Plus />
        </button>
        <button
          title="适应画布"
          onClick={() => {
            setZoom(true)
            fit(true)
          }}
        >
          <LocateFixed />
        </button>
      </div>
    </>
  )
}
