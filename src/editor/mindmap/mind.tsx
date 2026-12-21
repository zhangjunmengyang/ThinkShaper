import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Plus, Minus } from 'lucide-react'
import { item, uid, type Item, type Snapshot, type Patch } from '../../core/types'
import {
  curve,
  treeLayout,
  treeInView,
  type Tree,
  type Rect,
  type Children,
  type Pending,
} from '../canvas/layout'
import { Dialog, Icon } from '../app/dialogs'

export type MindProps = {
  snapshot: Snapshot
  all: Map<string, Item>
  dirty: (value: boolean) => void
  save: (
    ops: Patch[],
    etag?: string,
    action?: import('../../hosts/index').Mutation,
  ) => Promise<Snapshot>
}
const update = (id: string, set: Partial<Item>, before?: string | null): Patch => ({
  op: 'update',
  id,
  set,
  before,
})
function insertion(at: Item, kind: string, kids: Children, etag: string): Pending {
  if (at.kind === 'map' && kind !== 'rename') kind = 'child'
  if (kind === 'rename') return { at: at.id, target: at, ops: [], etag, rename: true }
  const fresh = item('topic', kind === 'child' ? at.id : at.parent!)
  const ops: Patch[] = [{ op: 'add', node: fresh }]
  if (kind === 'child') {
    if (at.folded) ops.unshift(update(at.id, { folded: false }))
  } else {
    const siblings = kids.get(at.parent)!
    const before = kind === 'parent' ? at : siblings[siblings.indexOf(at) + 1]
    if (before) ops.push(update(fresh.id, {}, before.id))
    if (kind === 'parent') ops.push(update(at.id, { parent: fresh.id }))
  }
  return { at: at.id, target: fresh, ops, etag, rename: false }
}

export function useMind(
  { snapshot, all, dirty, save }: MindProps,
  cards: Item[],
  kids: Children,
  selected: string[],
  select: (ids: string[]) => void,
) {
  const [pending, draft] = useState<Pending>()
  const text = useRef('')
  const saving = useRef(false)
  const [help, explain] = useState(false)
  const [error, fail] = useState('')
  const [busy, lock] = useState(false)
  const stable = pending?.etag === snapshot.etag ? pending : undefined
  function rootOf(id?: string) {
    let n = id ? all.get(id) : undefined
    while (n?.kind === 'topic') n = all.get(n.parent!)
    return n?.kind === 'map' ? n : undefined
  }
  const trees = useMemo(() => {
    const result = new Map<string, Tree>()
    const editing = rootOf(stable?.at)
    for (const n of cards)
      if (n.kind === 'map' && n.view !== 'document')
        result.set(n.id, treeLayout(n, kids, n === editing ? stable : undefined))
    return result
  }, [cards, kids, stable])
  const active = selected.at(-1)
  const root = rootOf(stable?.at || active)
  const graph = root && trees.get(root.id)
  const current = active && graph?.byId.get(active)?.n
  useEffect(() => {
    dirty(!!pending)
    return () => dirty(false)
  }, [!!pending, dirty])
  useLayoutEffect(() => {
    if (!stable) return
    const input = document.querySelector<HTMLInputElement>('.branch input')
    input?.focus({ preventScroll: true })
    input?.select()
  }, [stable])
  useEffect(() => {
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  function begin(at: Item, op: string) {
    if (busy || pending) return
    const next = insertion(at, op, kids, snapshot.etag)
    fail('')
    text.current = next.target.title
    draft(next)
  }
  function cancel() {
    draft(undefined)
    fail('')
  }
  async function transact(
    ops: Patch[],
    ids?: string[],
    action: import('../../hosts/protocol').Mutation = 'apply',
  ) {
    if (busy || pending) return
    lock(true)
    fail('')
    try {
      const next = await save(ops, snapshot.etag, action)
      if (ids) select(ids.map((id) => next.remap?.[id] || id))
      else if (root && !next.doc.nodes.some((n) => n.id === active)) select([root.id])
    } catch (e) {
      fail((e as Error).message)
    } finally {
      lock(false)
    }
  }
  async function submit(next?: string, blur = false) {
    if (!pending || !stable || busy || saving.current) return
    if (!text.current.trim()) {
      cancel()
      return
    }
    saving.current = true
    const target = { ...pending.target, title: text.current.trim() }
    const ops = pending.rename
      ? [update(target.id, { title: target.title })]
      : pending.ops.map((op) => (op.op === 'add' ? { ...op, node: target } : op))
    lock(true)
    try {
      const saved = await save(ops, pending.etag)
      const savedId = saved.remap?.[target.id] || target.id
      if (!blur) select([savedId])
      cancel()
      if (next) {
        const index = Map.groupBy(saved.doc.nodes, (n) => n.parent)
        const follow = insertion(
          saved.doc.nodes.find((n) => n.id === savedId)!,
          next,
          index,
          saved.etag,
        )
        text.current = ''
        draft(follow)
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      saving.current = false
      lock(false)
    }
  }
  function toggle(n: Item) {
    if (kids.has(n.id)) void transact([update(n.id, { folded: !n.folded })], [n.id])
  }
  function remove(ids: string[]) {
    if (!root) return
    const top = ids.filter((id) => {
      if (id === root.id) return false
      let p = all.get(id)?.parent
      while (p && p !== root.id) {
        if (ids.includes(p)) return false
        p = all.get(p)?.parent
      }
      return true
    })
    if (!top.length) return
    if (top.some((id) => kids.has(id)) && !confirm('同时删除所选分支下的全部内容？可撤销。')) return
    void transact(
      top.map((id) => ({ op: 'remove', id, recursive: true })),
      [all.get(top[0])?.parent || root.id],
    )
  }
  function duplicate(n: Item) {
    if (n.kind !== 'topic') return
    const ops: Patch[] = []
    function copy(at: Item, parent: string) {
      const id = uid()
      ops.push({ op: 'add', node: { ...at, parent, id } })
      for (const c of kids.get(at.id) || []) copy(c, id)
      return id
    }
    const id = copy(n, n.parent!)
    const peers = kids.get(n.parent!)!,
      next = peers[peers.indexOf(n) + 1]
    if (next) ops.push(update(id, {}, next.id))
    void transact(ops, [id])
  }
  // Disk persistence can finish before the browser receives the updated tree.
  // Resolve queued commands against the new selection, one render at a time.
  const commands = useRef<KeyboardEvent[]>([])
  const [, flush] = useState(0)
  useLayoutEffect(() => {
    if (busy || !commands.current.length) return
    if (error) {
      commands.current = []
      return
    }
    const event = commands.current.shift()!
    key(event)
    if (commands.current.length) flush((i) => i + 1)
  })
  function key(e: KeyboardEvent) {
    if (
      e.isComposing ||
      e.keyCode === 229 ||
      help ||
      document.querySelector('dialog[open],.live-reader[popover], .context-menu')
    )
      return
    if (!pending && !busy && (!graph || !selected.every((id) => graph.byId.has(id)))) return
    if ((e.target as Element)?.closest('input:not(.branch input),textarea,[contenteditable=true]'))
      return
    const k = e.key,
      cmd = e.ctrlKey || e.metaKey
    if (busy) {
      if (
        !e.repeat &&
        !['Shift', 'Alt', 'Meta', 'Control'].includes(k) &&
        commands.current.length < 32
      )
        commands.current.push(e)
      e.preventDefault()
      return
    }
    if (pending) {
      if (['Enter', 'Tab', 'Escape'].includes(k)) {
        e.preventDefault()
        if (k === 'Escape') cancel()
        else if (!e.repeat) void submit(k === 'Tab' ? (e.shiftKey ? 'parent' : 'child') : undefined)
      }
      return
    }
    if (!graph || !current || (e.target as Element)?.closest('header,nav,.selection,.zoom')) return
    const { rows, byId } = graph
    const n = current
    let next: Item | undefined
    if (e.repeat && !k.startsWith('Arrow')) {
      e.preventDefault()
      return
    }
    if (cmd && k.toLowerCase() === 'z') {
      const op = e.shiftKey ? 'redo' : 'undo'
      if (snapshot[op]) void transact([], undefined, op)
    } else if (cmd && k.toLowerCase() === 'd' && n.kind === 'topic') duplicate(n)
    else if (cmd && k.toLowerCase() === 'a') select(rows.slice(0, 500).map((row) => row.n.id))
    else if ((cmd || e.altKey) && e.code === 'Period') toggle(n)
    else if (k === 'Tab') begin(n, e.shiftKey ? 'parent' : 'child')
    else if (k === 'Enter' && !cmd) begin(n, 'sibling')
    else if (k === 'F2' || k === ' ') begin(n, 'rename')
    else if (k === 'Delete' || k === 'Backspace') {
      if (selected.includes(root!.id)) return
      remove(selected)
    } else if (k === 'ArrowLeft') next = byId.get(n.parent!)?.n
    else if (k === 'ArrowRight') {
      if (n.folded) toggle(n)
      else next = kids.get(n.id)?.[0]
    } else if (k === 'ArrowDown' || k === 'ArrowUp') {
      const dir = k === 'ArrowUp' ? -1 : 1
      if (cmd && e.shiftKey && n.kind === 'topic') {
        const peers = kids.get(n.parent!)!,
          at = peers.indexOf(n)
        if (peers[at + dir])
          void transact([update(n.id, {}, peers[dir < 0 ? at - 1 : at + 2]?.id ?? null)])
      } else {
        const at = rows.findIndex((b) => b.n.id === n.id)
        next = rows[at + dir]?.n
        if (e.shiftKey && next) {
          const anchor = rows.findIndex((b) => b.n.id === selected[0])
          const end = at + dir
          const range = rows
            .slice(Math.min(anchor, end), Math.max(anchor, end) + 1)
            .map((b) => b.n.id)
          select((anchor > end ? range.reverse() : range).slice(-500))
          next = undefined
        }
      }
    } else if (k === '?') explain(true)
    else return
    e.preventDefault()
    if (next) select([next.id])
  }

  const overlay = (
    <>
      {error && (
        <div className="toast" role="alert" onClick={() => fail('')}>
          {error}
        </div>
      )}
      {pending && !stable && !busy && (
        <div className="toast stale-draft">
          <span>画布已更新，草稿未保存</span>
          <input aria-label="保留的草稿" value={text.current} readOnly />
          <button onClick={cancel}>取消</button>
        </div>
      )}
      {help && (
        <Dialog label="导图快捷键" hide={() => explain(false)}>
          <div className="keys">
            {Object.entries({
              新增子分支: 'Tab',
              新增同级分支: 'Enter',
              插入父分支: 'Shift Tab',
              编辑标题: '空格 / F2',
              导航: '↑ ↓ ← →',
              连续选择: 'Shift ↑ ↓',
              调整同级顺序: '⌘ Shift ↑ ↓',
              折叠或展开: '⌘ .',
              复制分支: '⌘ D',
              删除分支: '⌫',
              '撤销 / 重做': '⌘ Z / ⌘ Shift Z',
              聚焦分支: '双击 / Shift 2',
              恢复镜头: 'Esc',
              适应画布: 'Shift 1',
            }).map(([name, k]) => (
              <div key={name}>
                {name}
                <kbd>{k}</kbd>
              </div>
            ))}
            <small>Windows 和 Linux 用 Ctrl 代替 ⌘</small>
          </div>
        </Dialog>
      )}
    </>
  )
  return {
    overlay,
    rootOf,
    trees,
    graph,
    pending: stable,
    busy,
    text,
    submit,
    begin,
    toggle,
    duplicate,
    remove,
    transact,
    help: () => explain(true),
  }
}

export function InlineTree({
  graph,
  compact,
  mind,
  kids,
  chosen,
  changed,
  view,
  pick,
  focus,
  pan,
}: {
  graph: Tree
  compact: boolean
  mind: ReturnType<typeof useMind>
  kids: Children
  chosen: Set<string>
  changed: Set<string>
  view: Rect
  pick: (n: Item, multi: boolean) => void
  focus: (n: Item) => void
  pan: boolean
}) {
  const { pending, text, submit, toggle, transact } = mind
  const [over, drop] = useState('')
  const miniature = compact && graph.preview
  const previewRows = miniature ? graph.rows.slice(0, 5) : []
  if (miniature && chosen.size === 1) {
    const [id] = chosen
    const active = graph.byId.get(id)
    if (active && !previewRows.includes(active)) previewRows[4] = active
  }
  const visible = miniature
    ? previewRows.map(({ n, depth }, i) => ({
        n,
        depth,
        x: 8,
        y: i ? 53 + (i - 1) * 34 : 8,
        w: miniature.w - 16,
        h: i ? 34 : 41,
      }))
    : treeInView(graph, view, pending?.target.id)
  const layer = useRef<HTMLDivElement>(null)
  // The visible tree is sorted by Y, the preview by reading order. Match
  // stable IDs so every shared row travels from its own previous position.
  const previous = useRef({ compact, visible })
  useLayoutEffect(() => {
    const prior = previous.current
    previous.current = { compact, visible }
    if (prior.compact === compact || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const frame = layer.current!
    const positions = new Map(prior.visible.map((row) => [row.n.id, row]))
    const options = { duration: 165, easing: 'ease-out' }
    frame.querySelector('.wires')?.animate([{ opacity: 0 }, { opacity: 1 }], options)
    const nodes = frame.querySelectorAll<HTMLElement>('.branch')
    for (const [index, row] of visible.entries()) {
      const from = positions.get(row.n.id)
      if (!from) continue
      const dx = from.x - row.x,
        dy = from.y - row.y
      nodes[index].animate(
        [
          { transform: 'translate(' + dx + 'px,' + dy + 'px)', opacity: 0.45 },
          { transform: 'none', opacity: 1 },
        ],
        options,
      )
    }
  })
  return (
    <div
      ref={layer}
      className={miniature ? 'tree-preview' : 'tree-branches'}
      style={miniature ? { width: miniature.w, height: miniature.h } : undefined}
    >
      {!miniature && (
        <svg className="wires" aria-hidden="true">
          {visible.map((b) => {
            const a = graph.byId.get(b.n.parent!)
            if (!a) return null
            const hub = { ...a, w: a.w + 19 }
            const c = curve(hub, b)
            return (
              <path key={b.n.id} d={'M' + (a.x + a.w) + ',' + c.y + ' H' + c.start + ' ' + c.d} />
            )
          })}
        </svg>
      )}
      {visible.map(({ n, x, y, w, h, depth }) => (
        <div
          data-branch={n.id}
          key={n.id}
          style={{
            width: w,
            height: h,
            left: x,
            top: y,
            paddingLeft: miniature && depth ? Math.min(74, (depth - 1) * 12) : 0,
          }}
          className={
            'branch' +
            (over === n.id ? ' drop' : '') +
            (!depth ? ' central' : '') +
            (chosen.has(n.id) || pending?.target.id === n.id ? ' current' : '')
          }
          draggable={!!depth && !pending && !pan}
          onDragStart={(e) => {
            e.dataTransfer.setData('application/x-thinkshaper-topic', n.id)
            e.dataTransfer.effectAllowed = 'move'
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-thinkshaper-topic')) {
              e.preventDefault()
              drop(n.id)
            }
          }}
          onDragLeave={() => drop('')}
          onDragEnd={() => drop('')}
          onDrop={(e) => {
            e.preventDefault()
            drop('')
            const id = e.dataTransfer.getData('application/x-thinkshaper-topic')
            if (id && id !== n.id && graph.byId.has(id))
              void transact([update(id, { parent: n.id }), update(n.id, { folded: false })], [id])
          }}
        >
          {miniature && !depth && (
            <>
              <Icon n={n} size={23} />
              {graph.rows.length > 5 && (
                <span className="more-branches">+{graph.rows.length - 5}</span>
              )}
            </>
          )}
          {pending?.target.id === n.id ? (
            <input
              aria-label="分支标题"
              placeholder="分支标题"
              maxLength={500}
              defaultValue={text.current}
              readOnly={mind.busy}
              onChange={(e) => {
                text.current = e.target.value
              }}
              onBlur={() => {
                if (document.hasFocus()) void submit(undefined, true)
              }}
            />
          ) : (
            <button
              className="branch-name"
              title={n.title}
              aria-pressed={chosen.has(n.id)}
              onDoubleClick={(e) => {
                e.stopPropagation()
                if (!pan) focus(n)
              }}
              onClick={(e) => {
                if (depth && !pan) pick(n, e.metaKey || e.ctrlKey || e.shiftKey)
              }}
            >
              {n.title}
            </button>
          )}
          {changed.has(n.id) && <span className="change" title="上轮更新" />}
          {!miniature && kids.has(n.id) && !pending && (
            <button
              className="fold"
              aria-expanded={!n.folded}
              title={n.folded ? '展开分支' : '收起分支'}
              onClick={() => toggle(n)}
            >
              {n.folded ? <Plus size={13} /> : <Minus size={13} />}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
