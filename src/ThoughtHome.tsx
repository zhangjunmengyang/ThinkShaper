import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ListFilter,
  Layers3,
  MoreHorizontal,
  Search,
  X,
} from 'lucide-react'
import {
  capturePath,
  collectionRequest,
  type Capture,
  type CaptureRow,
} from './collection'
import { CaptureDetail } from './CaptureDetail'
import { ThoughtComposer } from './ThoughtComposer'
import { ChatMarkdown } from './ChatMarkdown'
import type { Project } from './CaptureSpace'
import './thought-home.css'

type Memo = CaptureRow & { note: string }
type Feed = { items: Memo[]; next: number | null }
export type ThoughtActivity = {
  count: number
  tags: [string, number][]
  days: Record<string, number>
}
export type ThoughtFilters = { tag: string; day: string; query: string }
export const allThoughts: ThoughtFilters = { tag: '', day: '', query: '' }
function dateKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
function groupByDay(items: Memo[]) {
  const groups = new Map<string, Memo[]>()
  for (const item of items) {
    const key = dateKey(new Date(item.created))
    const group = groups.get(key)
    if (group) group.push(item)
    else groups.set(key, [item])
  }
  return groups
}
function MemoCard({ item, open }: { item: Memo; open: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const [long, setLong] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = body.current
    if (!el) return
    const measure = () => setLong(el.offsetHeight > 143)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [item.note])
  const date = new Date(item.created)
  return (
    <article className="memo-card">
      <div className="memo-card-head">
        <time dateTime={date.toISOString()}>
          {date.toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })}
        </time>
        <button
          title="查看与编辑"
          aria-label={'查看与编辑：' + item.title}
          onClick={open}
        >
          <MoreHorizontal size={16} />
        </button>
      </div>
      <div className="memo-text" data-folded={(long && !expanded) || undefined}>
        <div ref={body}>
          <ChatMarkdown text={item.note} />
        </div>
      </div>
      {long && (
        <button
          className="memo-expand"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? '收起' : '展开'}
        </button>
      )}
      {item.filename && (
        <img
          className="memo-photo"
          src={'/api/collection' + capturePath(item.id, item.scope, 'preview')}
          loading="lazy"
          alt={item.filename}
        />
      )}
    </article>
  )
}

export type ThoughtPageProps = {
  projects: Project[]
  scope: string
  setScope: (s: string) => void
  detail: string | null
  setDetail: (s: string | null) => void
  placed: (item: Capture) => Promise<void>
  onCreateProject: (name: string) => Promise<string>
}
export function ThoughtHome({
  projects,
  scope,
  setScope,
  detail,
  setDetail,
  placed,
  onCreateProject,
  activity,
  statsError,
  refresh,
  reload,
  filters,
  updateFilters,
}: ThoughtPageProps & {
  activity: ThoughtActivity
  statsError: string
  refresh: number
  reload: () => void
  filters: ThoughtFilters
  updateFilters: (patch: Partial<ThoughtFilters>) => void
}) {
  const { tag, day, query } = filters
  const [feed, setFeed] = useState<Feed>({ items: [], next: null })
  const [busy, setBusy] = useState(true),
    [moreBusy, setMoreBusy] = useState(false)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [projectName, setProjectName] = useState(''),
    [newBusy, setNewBusy] = useState(false)
  const searchBox = useRef<HTMLInputElement>(null),
    main = useRef<HTMLElement>(null)
  useEffect(() => {
    main.current?.scrollTo(0, 0)
  }, [tag, day])
  const pending = useRef<AbortController | null>(null)
  const clear = () => {
    updateFilters(allThoughts)
    setDetail(null)
    main.current?.scrollTo(0, 0)
  }
  const choose = (s: string) => {
    setScope(s)
    clear()
    setCreating(false)
    setProjectName('')
  }
  const params = new URLSearchParams({
    kind: 'thought',
    scope,
    view: 'timeline',
    q: query,
    tag,
  })
  if (day) {
    const begin = new Date(day + 'T00:00:00')
    params.set('start', String(+begin))
    begin.setDate(begin.getDate() + 1)
    params.set('end', String(+begin))
  }
  const url = '?' + params
  useEffect(() => {
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    setMoreBusy(false)
    const timer = window.setTimeout(
      () => {
        collectionRequest<Feed>(url, { signal: controller.signal })
          .then((data) => {
            if (!controller.signal.aborted) setFeed(data)
          })
          .catch((e) => {
            if (!controller.signal.aborted) setError(e.message)
          })
          .finally(() => {
            if (!controller.signal.aborted) setBusy(false)
          })
      },
      query ? 110 : 0,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [url, refresh, query])
  async function more() {
    const signal = pending.current?.signal
    if (!feed.next || moreBusy || busy || signal?.aborted) return
    setMoreBusy(true)
    try {
      const result = await collectionRequest<Feed>(
        url + '&before=' + feed.next,
        { signal },
      )
      if (!signal?.aborted)
        setFeed((f) => ({
          items: [...f.items, ...result.items],
          next: result.next,
        }))
    } catch (e) {
      if (!signal?.aborted) setError(String(e))
    } finally {
      if (!signal?.aborted) setMoreBusy(false)
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setDetail(null)
        requestAnimationFrame(() => {
          searchBox.current?.focus()
          searchBox.current?.select()
        })
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [setDetail])
  async function create() {
    if (!projectName.trim() || newBusy) return
    setNewBusy(true)
    try {
      choose(await onCreateProject(projectName.trim()))
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建画布失败')
    } finally {
      setNewBusy(false)
    }
  }
  return (
    <main className="memo-main" ref={main} aria-label="闪念工作区">
      <div className="memo-heading">
        <label className="memo-location" title="查看与记录的位置">
          <span>{projects.find((p) => p.id === scope)?.title || '未分类'}</span>
          <ChevronDown size={13} />
          <select
            aria-label="保存位置"
            value={scope}
            onChange={(e) => {
              if (e.target.value === 'new') {
                setCreating(true)
                setDetail(null)
              } else choose(e.target.value)
            }}
          >
            <option value="inbox">未分类</option>
            <optgroup label="画布">
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </optgroup>
            <option value="new">新建画布…</option>
          </select>
        </label>
        <label className="memo-search">
          <Search size={17} />
          <input
            ref={searchBox}
            aria-label="搜索闪念"
            maxLength={200}
            placeholder="搜索闪念"
            value={query}
            onChange={(e) => {
              updateFilters({ query: e.target.value })
              setDetail(null)
            }}
          />
          {query ? (
            <button
              aria-label="清除搜索"
              onClick={() => {
                updateFilters({ query: '' })
                searchBox.current?.focus()
              }}
            >
              <X size={14} />
            </button>
          ) : (
            <kbd>
              {/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K
            </kbd>
          )}
        </label>
      </div>
      {creating && (
        <form
          className="memo-create"
          onSubmit={(e) => {
            e.preventDefault()
            void create()
          }}
        >
          <Layers3 size={16} />
          <input
            autoFocus
            maxLength={96}
            aria-label="新画布名称"
            placeholder="画布名称"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
          />
          <button disabled={newBusy || !projectName.trim()} aria-label="创建">
            <Check size={17} />
          </button>
          <button
            type="button"
            disabled={newBusy}
            aria-label="取消创建"
            onClick={() => setCreating(false)}
          >
            <X size={16} />
          </button>
        </form>
      )}
      {detail ? (
        <div className="memo-detail">
          <CaptureDetail
            key={detail}
            id={detail}
            scope={scope}
            projects={projects}
            placed={placed}
            onChange={reload}
            back={() => setDetail(null)}
            moved={(s) => {
              choose(s)
              reload()
            }}
          />
        </div>
      ) : (
        <>
          <ThoughtComposer
            key={scope}
            scope={scope}
            saved={() => {
              clear()
              reload()
            }}
          />
          <div className="memo-feed-tools">
            <span className="memo-record-count">{activity.count} 条记录</span>
            {tag && (
              <button
                className="memo-filter-chip"
                onClick={() => updateFilters({ tag: '' })}
                aria-label={'清除标签 ' + tag}
              >
                #{tag}
                <X size={12} />
              </button>
            )}
            <label className="memo-date-filter">
              <ListFilter size={14} />
              <span>{day || '所有日期'}</span>
              <ChevronDown size={12} />
              <select
                aria-label="筛选记录日期"
                value={day}
                onChange={(e) => updateFilters({ day: e.target.value })}
              >
                <option value="">所有日期</option>
                {Object.keys(activity.days)
                  .sort()
                  .reverse()
                  .map((d) => (
                    <option key={d} value={d}>
                      {d}（{activity.days[d]} 条）
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <div className="memo-feed" aria-label="闪念列表" aria-busy={busy}>
            {!busy &&
              Array.from(groupByDay(feed.items), ([key, items]) => {
                const date = new Date(items[0].created)
                const today = key === dateKey(new Date())
                return (
                  <section className="memo-day-group" key={key}>
                    <h2>
                      <time dateTime={key}>
                        {date.toLocaleDateString('zh-CN', {
                          year:
                            date.getFullYear() === new Date().getFullYear()
                              ? undefined
                              : 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })}
                      </time>
                      <span>
                        {today
                          ? '今天'
                          : date.toLocaleDateString('zh-CN', {
                              weekday: 'long',
                            })}
                      </span>
                    </h2>
                    {items.map((item) => (
                      <MemoCard
                        key={item.id}
                        item={item}
                        open={() => setDetail(item.id)}
                      />
                    ))}
                  </section>
                )
              })}
            {!busy && !error && !feed.items.length && (
              <p className="memo-empty">
                {query || tag || day
                  ? '没有找到匹配的闪念'
                  : '写下第一条闪念，它会出现在这里。'}
              </p>
            )}
            {!busy && feed.next && (
              <button
                className="memo-more"
                disabled={moreBusy}
                onClick={() => void more()}
              >
                {moreBusy ? '读取中…' : '显示更多'}
              </button>
            )}
          </div>
        </>
      )}
      {(error || statsError) && (
        <p role="alert" className="memo-error">
          {error || statsError} <button onClick={reload}>重试</button>
        </p>
      )}
    </main>
  )
}
