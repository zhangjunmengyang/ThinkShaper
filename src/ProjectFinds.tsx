import { useEffect, useState } from 'react'
import { Bookmark, ChevronRight, FileText, Plus } from 'lucide-react'
import { collectionRequest, type CaptureRow } from './collection'

export function ProjectFinds({
  scope,
  query,
  version,
  selected,
  onRead,
  onCollect,
}: {
  scope: string
  query: string
  version: number
  selected: string | null
  onRead: (id: string) => void
  onCollect: () => void
}) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<CaptureRow[]>([]),
    [next, setNext] = useState<number | null>(null)
  const [error, setError] = useState(''),
    [pages, setPages] = useState(1)
  const visible = open || !!query.trim()
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (!visible) return
    const reload = () => setRefresh(n => n + 1)
    window.addEventListener('focus', reload)
    return () => window.removeEventListener('focus', reload)
  }, [visible])
  useEffect(() => {
    if (!visible) return
    const ctl = new AbortController()
    async function load() {
      const rows: CaptureRow[] = []
      let before: number | null = null
      for (let page = 0; page < pages; page++) {
        const params = new URLSearchParams({ kind: 'find', scope, q: query })
        if (before) params.set('before', String(before))
        const result: { items: CaptureRow[]; next: number | null } =
          await collectionRequest('?' + params, { signal: ctl.signal })
        rows.push(...result.items)
        before = result.next
        if (!before) break
      }
      if (!ctl.signal.aborted) {
        setItems(rows)
        setNext(before)
      }
    }
    setError('')
    const timer = setTimeout(
      () =>
        void load().catch((e) => {
          if (!ctl.signal.aborted) setError(e.message)
        }),
      query ? 140 : 0,
    )
    return () => {
      ctl.abort()
      clearTimeout(timer)
    }
  }, [scope, visible, query, version, pages, refresh])
  return (
    <div className="project-finds">
      <button
        className="find-folder"
        aria-expanded={visible}
        onClick={() => {
          setPages(1)
          setOpen(!open)
        }}
      >
        <ChevronRight size={13} />
        <Bookmark size={15} />
        画布见闻
      </button>
      {visible && (
        <div className="find-folder-rows">
          {items.map((i) => (
            <button
              key={i.id}
              aria-current={selected === i.id ? 'true' : undefined}
              onClick={() => onRead(i.id)}
            >
              <FileText size={14} />
              <span>{i.title}</span>
            </button>
          ))}
          {next && (
            <button onClick={() => setPages((p) => p + 1)}>显示更多</button>
          )}
          {error && <p role="alert">{error}</p>}
          <button onClick={onCollect}>
            <Plus size={13} />
            收录见闻
          </button>
        </div>
      )}
    </div>
  )
}
