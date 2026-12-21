import { blank, validate, markdown, diff } from '../core/document.mjs'
import { projectViews, sourceOf, embeddedChange } from '../core/views.mjs'
import { merge } from './merge.ts'
import type { Board, Patch } from '../core/types'
import type { Action, Transport } from './protocol'
type Session = {
  value: Board
  readOnly: boolean
  onReplace: (fn: (doc: Board) => void) => void
  change: (doc: Board) => void
  flush: () => Promise<void>
}

export type OrcaDocument = { session: (options: object) => Promise<Session> }

export function createOrca(orca: OrcaDocument): Transport {
  const observers = new Set<() => void>()
  const past: Board[] = [],
    future: Board[] = []
  let version = 0
  async function connect() {
    const session = await orca.session({
      decode: ({ text }: { text: string }) =>
        text.trim() ? validate(JSON.parse(text)) : blank('新项目'),
      encode: (doc: Board) => ({ kind: 'text', text: JSON.stringify(doc, null, 2) + '\n' }),
      merge,
    })
    session.onReplace(() => {
      version++
      past.length = 0
      future.length = 0
      for (const notify of observers) notify()
    })
    return session
  }
  let ready: Promise<Session> | undefined
  async function send(action: Action, args: { etag?: string; ops?: Patch[]; id?: string }) {
    const session = await (ready ??= connect())
    const before = session.value
    let remap
    if (action === 'index') return before
    if (action === 'source')
      return sourceOf(
        before,
        before.nodes.find((n) => n.id === args.id),
        undefined,
      )
    if (action === 'panel') return {}
    if (action === 'files') return []
    if (action === 'export') return { text: markdown(before) }
    if (action === 'poll' && args.etag === String(version)) return {}
    if (['undo', 'redo', 'apply'].includes(action)) {
      if (session.readOnly) throw Error('文件只读')
      if (args.etag !== String(version)) throw Error('内容已改变，请重新读取')
      if ((action === 'undo' && !past.length) || (action === 'redo' && !future.length))
        throw Error('没有可恢复的更改')
      const plan = action === 'apply' ? embeddedChange(before, args.ops) : undefined
      remap = plan?.remap
      const next = plan
        ? plan.doc
        : { ...(action === 'undo' ? past : future).at(-1), revision: before.revision + 1 }
      session.change(next)
      await session.flush()
      if (action === 'undo') {
        past.pop()
        future.push(before)
      } else {
        past.push(before)
        if (past.length > 40) past.shift()
        if (action === 'redo') future.pop()
        else future.length = 0
      }
      version++
    } else if (action !== 'poll') throw Error('Orca 原生编辑器不支持此操作：' + action)
    const view = projectViews(session.value, undefined)
    return {
      doc: view.doc,
      sources: view.sources,
      remap,
      etag: String(version),
      undo: past.length > 0,
      redo: future.length > 0,
      changed: diff(before, session.value),
    }
  }

  return {
    send,
    selection: false,
    listen(signal, notify) {
      if (signal.aborted) return
      observers.add(notify)
      signal.addEventListener('abort', () => observers.delete(notify), { once: true })
    },
  }
}
