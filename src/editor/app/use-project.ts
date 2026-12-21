import { type Passage } from '../resources/reader'
import { useState, useRef, useEffect, useCallback } from 'react'
import { type Snapshot, type Patch } from '../../core/types'
import { api, client, leave, listen, capabilities, type Mutation, mutate } from '../../hosts/index'
import type { WireSelection } from '../canvas/wires'

// Host updates race with user edits. Ignore responses from older requests
// and deliver at most one queued refresh after each active poll.
export function useProject(pageId: string, message: (value: string) => void) {
  const [snap, set] = useState<Snapshot>(),
    active = useRef<Snapshot | undefined>(undefined)
  const [fault, error] = useState(''),
    [busy, save] = useState(false)
  const [tags, versions] = useState<Record<string, string>>({})
  const [showDiff, toggleDiff] = useState(false)
  const [retry, refresh] = useState(0)
  const working = useRef(false),
    seq = useRef(0)
  const accept = useCallback((state: Snapshot) => {
    active.current = state
    set(state)
    error('')
  }, [])
  useEffect(() => {
    let mounted = true,
      loading = false,
      pending = false
    async function pull() {
      if (!mounted || working.current || document.hidden) return
      if (loading) {
        pending = true
        return
      }
      loading = true
      const version = seq.current
      try {
        const visible = [...document.querySelectorAll<HTMLElement>('.file[data-id]')].map(
          (el) => el.dataset.id,
        )
        const result = await api('poll', {
          etag: active.current?.etag,
          page: pageId,
          visible,
        })
        if (!mounted || version !== seq.current || working.current) return
        if (result.doc) {
          if (active.current) {
            message('画布已更新')
            toggleDiff(true)
          }
          accept(result)
        }
        if (result.tags)
          versions((last) => {
            const keys = Object.keys(result.tags!)
            return keys.every((k) => last[k] === result.tags![k]) &&
              keys.length === Object.keys(last).length
              ? last
              : result.tags!
          })
        error('')
      } catch (e) {
        if (mounted) error((e as Error).message)
      } finally {
        loading = false
        if (pending) {
          pending = false
          void pull()
        }
      }
    }
    void pull()
    const abort = new AbortController()
    void listen(abort.signal, pull)
    const tick = setInterval(pull, 1250)
    document.addEventListener('visibilitychange', pull)
    return () => {
      mounted = false
      abort.abort()
      clearInterval(tick)
      document.removeEventListener('visibilitychange', pull)
    }
  }, [pageId, retry, accept])
  async function apply(
    ops: Patch[],
    expected?: string,
    action: Mutation = 'apply',
    params?: object,
  ) {
    if (working.current) throw Error('正在保存，请稍后再试')
    working.current = true
    save(true)
    seq.current++
    try {
      const next = await mutate(action, {
        ...params,
        ops,
        etag: expected || active.current?.etag,
      })
      accept(next)
      toggleDiff(false)
      return next
    } catch (e) {
      message((e as Error).message)
      refresh((v) => v + 1)
      throw e
    } finally {
      save(false)
      working.current = false
    }
  }
  const doAction = (ops: Patch[], action: Mutation = 'apply') => {
    void apply(ops, undefined, action).catch(() => {})
  }

  return { snap, active, apply, doAction, fault, busy, tags, showDiff }
}

export function usePanelSelection(
  pageId: string,
  selected: string[],
  dirty: boolean,
  snap: Snapshot | undefined,
  excerpt: Passage | undefined,
  wire: WireSelection | undefined,
) {
  useEffect(() => {
    if (!snap || !capabilities.selection) return
    let cancelled = false
    const send = () => {
      if (!cancelled && !document.hidden)
        void api('panel', {
          client,
          page: pageId,
          selected,
          edge: wire && !selected.length ? { from: wire.from, id: wire.id } : undefined,
          passage: excerpt,
          editing: dirty,
          etag: snap.etag,
        }).catch(() => {})
    }
    send()
    const t = setInterval(send, 14000)
    document.addEventListener('visibilitychange', send)
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', send)
    return () => {
      cancelled = true
      clearInterval(t)
      document.removeEventListener('visibilitychange', send)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', send)
    }
  }, [pageId, selected, dirty, snap, excerpt, wire])
}
