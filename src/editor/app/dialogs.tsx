import { Reader, type Passage, type Reading } from '../resources/reader'
import { useEffect, useState, useRef, useMemo, type ReactNode } from 'react'
import {
  ChevronRight,
  X,
  Search,
  File,
  ArrowUpRight,
  PanelTop,
  FileText,
  Layers,
  NotebookPen,
  Globe2,
  PanelsTopLeft,
  Link,
  GitBranch,
  Waypoints,
} from 'lucide-react'
import { type Item, type Patch, type Board } from '../../core/types'
import { api, request, capabilities } from '../../hosts/index'
import { FileContent } from '../resources/asset'
import { Writing } from '../markdown/writing'
import { type Finish, type Save } from '../ui/title'
export function Icon({ n, size = 21 }: { n: Item; size?: number }) {
  const I =
    n.kind === 'file'
      ? /\.html?$/i.test(n.path || '')
        ? Globe2
        : FileText
      : { note: NotebookPen, topic: GitBranch, link: Link, map: Layers, board: PanelsTopLeft }[
          n.kind
        ]
  return <I size={size} strokeWidth={1.7} />
}
export function Dialog({
  label,
  hide,
  children,
  wide = false,
}: {
  label: string
  hide: () => void
  children: ReactNode
  wide?: boolean
}) {
  const el = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = el.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>('.find input')?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={el}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        hide()
      }}
      className={wide ? 'wide' : ''}
    >
      <div className="dialog-top">
        <strong>{label}</strong>
        <button title="关闭" onClick={hide}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export type Apply = (
  ops: Patch[],
  expected?: string,
  action?: import('../../hosts/index').Mutation,
) => Promise<SnapshotResult>
type SnapshotResult = { doc: Board; etag: string }

export function FilePicker({
  add,
  close,
}: {
  add: (path: string) => Promise<void>
  close: () => void
}) {
  const [query, search] = useState('')
  const [paths, list] = useState<string[]>([])
  const [active, highlight] = useState(0)
  const [busy, lock] = useState(false)
  const [pending, load] = useState(true)
  const [fault, error] = useState('')
  const results = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let alive = true
    const t = setTimeout(
      () =>
        void api('files', { q: query.trim() })
          .then((files) => {
            if (alive) {
              list(files)
              load(false)
            }
          })
          .catch((e) => {
            if (alive) {
              error(e.message)
              load(false)
            }
          }),
      query ? 80 : 0,
    )
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [query])
  useEffect(() => {
    results.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])
  async function pick(path: string) {
    if (!path || busy || pending) return
    lock(true)
    try {
      await add(path)
    } catch (e) {
      error((e as Error).message)
      lock(false)
    }
  }
  return (
    <Dialog label="添加文件" hide={close}>
      <div className="find">
        <Search size={17} />
        <input
          aria-label="搜索文件"
          placeholder="文件名或路径"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            highlight(0)
            load(true)
            error('')
            list([])
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !paths.length) return
            if (e.key === 'Enter') {
              e.preventDefault()
              void pick(paths[active])
            }
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              highlight((active + (e.key === 'ArrowUp' ? -1 : 1) + paths.length) % paths.length)
            }
          }}
        />
      </div>
      <div ref={results} className="results files file-picker">
        {paths.map((path, i) => (
          <button
            key={path}
            disabled={busy}
            data-current={i === active}
            onClick={() => void pick(path)}
          >
            <File size={17} />
            <span>
              {path.split('/').at(-1)}
              {path.includes('/') && <small>{path.slice(0, path.lastIndexOf('/'))}</small>}
            </span>
          </button>
        ))}
        {fault ? (
          <p className="fault" role="alert">
            {fault}
          </p>
        ) : (
          !paths.length && !pending && <small>没有找到文件</small>
        )}
      </div>
    </Dialog>
  )
}

export function Focus({
  n,
  tag,
  hide,
  showMap,
  reading,
  quote,
  markdown,
  external,
  save,
  etag,
  dirty,
}: {
  showMap?: () => void
  n: Item
  tag?: string
  hide: () => void
  reading: Reading
  quote: (p?: Passage) => void
  markdown?: string
  external: boolean
  save: Save
  etag: string
  dirty: (v: boolean) => void
}) {
  const guard = useRef<Finish | undefined>(undefined)
  const common = { node: n, reading, etag, save, dirty, guard }
  const attachment = n.kind === 'file'
  const body = (
    <Writing
      {...common}
      external={external}
      source={markdown}
      fileTag={tag}
      editOnOpen={reading.mode === 'source' || reading.mode === 'body'}
    />
  )
  return (
    <Reader
      n={n}
      hide={hide}
      guard={guard}
      reading={reading}
      quote={quote}
      tools={
        showMap && (
          <button
            title="显示为导图"
            aria-label="显示为导图"
            onClick={async () => {
              if (!guard.current || (await guard.current())) showMap()
            }}
          >
            <Waypoints size={17} />
          </button>
        )
      }
    >
      {attachment ? (
        external ? (
          <div className="resource full">{body}</div>
        ) : (
          <FileContent n={n} tag={tag} full reading={reading} />
        )
      ) : (
        <>
          {n.kind === 'link' && (
            <a className="open-url" target="_blank" rel="noreferrer" href={n.url}>
              {n.url}
              <ArrowUpRight size={16} />
            </a>
          )}
          {body}
        </>
      )}
      {attachment && (n.body || reading.mode === 'annotation') && (
        <div className="annotation">
          <small>画布备注</small>
          <Writing {...common} annotation editOnOpen={reading.mode === 'annotation'} />
        </div>
      )}
      {n.source && <div className="source">来源　{n.source}</div>}
    </Reader>
  )
}
export function Finder({
  doc,
  go,
  hide,
  boards,
}: {
  doc: Board
  go: (n: Item, line?: number) => void
  hide: () => void
  boards: boolean
}) {
  const [q, set] = useState('')
  const index = useMemo(() => new Map(doc.nodes.map((n) => [n.id, n])), [doc])
  const [limit, more] = useState(60)
  type Hits = {
    hits: { id: string; line: number; excerpt: string; heading?: string }[]
    truncated?: boolean
    skipped?: number
  }
  const [found, results] = useState<Hits>()
  const [pending, wait] = useState(false)
  useEffect(() => {
    results(undefined)
    wait(false)
    if (!capabilities.files || boards || !q.trim() || q.length > 200) return
    const controller = new AbortController(),
      signal = controller.signal
    wait(true)
    const timer = setTimeout(() => {
      void request('search', { q }, signal)
        .then((r) => r.json())
        .then((v) => {
          if (!signal.aborted) results(v)
        })
        .catch(() => {})
        .finally(() => {
          if (!signal.aborted) wait(false)
        })
    }, 150)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [q, doc, boards])
  const needle = q.trim().toLowerCase()
  const rows = doc.nodes.filter(
    (n) =>
      (!boards || n.kind === 'board') &&
      (!needle ||
        [n.title, n.path, n.body, n.source, n.url].some((value) =>
          value?.toLowerCase().includes(needle),
        )),
  )
  return (
    <Dialog label={boards ? '项目画布' : '查找内容'} hide={hide}>
      <div className="find">
        <Search size={18} />
        <input
          placeholder={boards ? '查找画布' : '搜索标题、正文、路径或来源'}
          autoFocus
          value={q}
          onChange={(e) => {
            set(e.target.value)
            more(60)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            const first = e.currentTarget
              .closest('dialog')
              ?.querySelector<HTMLButtonElement>('.results button')
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              first?.focus()
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              first?.click()
            }
          }}
        />
      </div>
      <div
        className="results"
        onKeyDown={(e) => {
          if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return
          const items = [...e.currentTarget.querySelectorAll('button')]
          const pos = items.indexOf(e.target as HTMLButtonElement)
          if (pos < 0) return
          e.preventDefault()
          if (pos === 0 && e.key === 'ArrowUp')
            e.currentTarget.closest('dialog')?.querySelector('input')?.focus()
          else items[pos + (e.key === 'ArrowUp' ? -1 : 1)]?.focus()
        }}
      >
        {found?.hits.map(({ id, line, excerpt, heading }) => {
          const n = index.get(id)
          return (
            n && (
              <button key={'hit|' + id + ':' + line} onClick={() => go(n, line)}>
                <FileText size={16} />
                <span>
                  {excerpt}
                  <small>
                    {n.path || n.title}　·　第 {line} 行 {heading && ' · ' + heading}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            )
          )
        })}
        {rows.slice(0, limit).map((n) => (
          <button key={n.id} onClick={() => go(n)}>
            {n.kind === 'board' ? <PanelTop size={16} /> : <Icon n={n} size={16} />}
            <span>
              {n.title}
              <small>{n.path || index.get(n.parent!)?.title}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
        {rows.length > limit && (
          <button onClick={() => more(limit + 60)}>显示更多 · 共 {rows.length} 项</button>
        )}
        {pending ? (
          <small>正在查找原文…</small>
        ) : (
          !rows.length && !found?.hits.length && <p>没有匹配内容</p>
        )}
        {found?.truncated && <small>已显示部分匹配，请缩小范围</small>}
        {!!found?.skipped && <small>有 {found.skipped} 份原件过大或无法读取</small>}
      </div>
    </Dialog>
  )
}
