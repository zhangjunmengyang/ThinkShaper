import { useEffect, useRef, useState } from 'react'

type Draft = { base: string; text: string; etag?: string }

export function useMarkdownDraft(key: string, source: string, read: () => Promise<{ text: string; etag: string }>,
  write: (text: string, etag: string) => Promise<void>, bulletList = false) {
  const [draft, renderDraft] = useState<Draft | null>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || 'null')
      return typeof saved?.text === 'string' && typeof saved?.base === 'string' ? saved : null
    } catch { return null }
  })
  const [error, setError] = useState('')
  const composing = useRef(false)
  const current = useRef(draft), pending = useRef<Promise<boolean> | null>(null)
  const latest = useRef({ read, write, source })
  latest.current = { read, write, source }
  function replace(d: Draft | null) {
    current.current = d
    renderDraft(d)
    try {
      if (d) sessionStorage.setItem(key, JSON.stringify(d))
      else sessionStorage.removeItem(key)
    } catch { /* The in-memory draft is still available for saving. */ }
  }
  function change(text: string) {
    const previous = current.current || { base: latest.current.source }
    replace({ ...previous, text })
  }
  function flush() {
    if (pending.current) return pending.current
    const task = async () => {
      try {
        while (current.current) {
          const d = current.current
          if (d.text === d.base) { replace(null); break }
          const head = await latest.current.read()
          if (head.text !== d.base || (d.etag && head.etag !== d.etag))
            throw Error('文件已变化，请保留草稿或查看最新内容')
          await latest.current.write(d.text, head.etag)
          if (current.current === d) replace(null)
          else if (current.current) replace({ base: d.text, text: current.current.text })
        }
        setError('')
        return true
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        return false
      }
    }
    pending.current = task().finally(() => { pending.current = null })
    return pending.current
  }
  const save = useRef(flush)
  save.current = flush
  useEffect(() => {
    if (!draft || error || (bulletList && /^\s*[-*+]\s*$/m.test(draft.text))) return
    let t: ReturnType<typeof setTimeout>
    const afterPause = () => {
      if (composing.current) t = setTimeout(afterPause, 350)
      else void save.current()
    }
    t = setTimeout(afterPause, 850)
    return () => clearTimeout(t)
  }, [draft, error, bulletList])
  return { draft, error, change, flush, composing, discard: () => { replace(null); setError('') } }
}
