import { useState, useEffect, useRef } from 'react'
import {
  ArrowUp,
  ChevronRight,
  Bookmark,
  FileText,
  FolderOpen,
  Globe2,
  Link2,
  Plus,
  Search,
  Paperclip,
} from 'lucide-react'
import {
  collectionRequest,
  findType,
  saveCapture,
  type CaptureRow,
} from './collection'
import { listProjects, createEmptyProject } from './boards'
import { CaptureDetail } from './CaptureDetail'
import './capture.css'

export const inbox = 'inbox'
export type Clip = { url: string; title: string }
function Composer({
  scope,
  clip,
  saved,
}: {
  scope: string
  clip?: Clip
  saved: (r: CaptureRow) => void
}) {
  const key = 'thinkshaper:draft:find:' + scope
  const [mode, setMode] = useState<'link' | 'text' | 'file'>(() => {
    const t = sessionStorage.getItem(key + ':mode')
    return !clip && (t === 'text' || t === 'file') ? t : 'link'
  })
  const [note, setNote] = useState(() =>
      clip ? '' : sessionStorage.getItem(key) || '',
    ),
    [url, setURL] = useState(
      () => clip?.url || sessionStorage.getItem(key + ':url') || '',
    )
  const [text, setText] = useState(
      () => sessionStorage.getItem(key + ':text') || '',
    ),
    [title, setTitle] = useState(() =>
      clip ? clip.title : sessionStorage.getItem(key + ':title') || '',
    )
  const [file, setFile] = useState<File>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [expanded, expand] = useState(false)
  const form = useRef<HTMLFormElement>(null),
    input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    try {
      for (const [suffix, val] of [
        ['', note],
        [':url', url],
        [':text', text],
        [':title', title],
        [':mode', mode],
      ])
        sessionStorage.setItem(key + suffix, val)
    } catch {}
  }, [key, note, url, text, title, mode])
  const valid =
    mode === 'link' ? url.trim() : mode === 'file' ? file : text.trim()
  async function submit() {
    if (!valid || busy) return
    setBusy(true)
    setError('')
    try {
      const value = await saveCapture(
        'find',
        scope,
        {
          note,
          title,
          url: mode === 'link' ? url.trim() : '',
          originalText: mode === 'text' ? text : '',
        },
        mode === 'file' ? file : undefined,
      )
      setNote('')
      setURL('')
      setText('')
      setTitle('')
      setFile(undefined)
      expand(false)
      saved(value)
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="capture-composer"
      ref={form}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
      onKeyDown={(e) => {
        if (
          (e.metaKey || e.ctrlKey) &&
          e.key === 'Enter' &&
          !e.nativeEvent.isComposing
        ) {
          e.preventDefault()
          form.current?.requestSubmit()
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files[0]) {
          e.preventDefault()
          setMode('file')
          setFile(e.dataTransfer.files[0])
          expand(true)
        }
      }}
    >
      <div className="capture-modes">
        {(
          [
            ['link', '链接', Link2],
            ['text', '文章', FileText],
            ['file', '文件', Paperclip],
          ] as const
        ).map(([m, label, Icon]) => (
          <button
            type="button"
            key={m}
            aria-pressed={mode === m}
            onClick={() => {
              setMode(m)
              setError('')
            }}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>
      {mode === 'link' ? (
        <input
          className="capture-link-input"
          type="url"
          required
          aria-label="资料链接"
          value={url}
          placeholder="粘贴网页或 GitHub 链接"
          onChange={(e) => setURL(e.target.value)}
        />
      ) : mode === 'text' ? (
        <textarea
          aria-label="文章原文"
          placeholder="把值得留下的原文粘贴在这里…"
          value={text}
          maxLength={1000000}
          onChange={(e) => setText(e.target.value)}
        />
      ) : (
        <button
          type="button"
          className="capture-drop"
          onClick={() => input.current?.click()}
        >
          <FolderOpen size={20} />
          {file?.name || '选择或拖入原件'}
          <small>
            {file
              ? Math.ceil(file.size / 1024) + ' KB'
              : '图片、文档、音频、视频'}
          </small>
        </button>
      )}
      <input
        hidden
        ref={input}
        type="file"
        aria-label="选择见闻原件"
        onChange={(e) => {
          setFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {(expanded || title || note) && (
        <div className="find-annotation">
          <input
            aria-label="见闻标题"
            placeholder="标题（可选）"
            maxLength={240}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <input
            aria-label="收藏时的想法"
            placeholder="为什么留下它？（可选）"
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button
          type="button"
          className="capture-subtle"
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          <Plus size={14} />
          标题与想法
        </button>
        <button className="capture-primary" disabled={!valid || busy}>
          收藏见闻
          <ArrowUp size={14} />
        </button>
      </footer>
    </form>
  )
}
function WebClipper() {
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    const address = new URL('/', location.href)
    const code =
      'window.open(' +
      JSON.stringify(address.href + '?clip=') +
      "+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title),'_blank','noopener,noreferrer')"
    link.current?.setAttribute('href', 'javascript:void(' + code + ')')
  }, [])
  return (
    <details className="clip-tools">
      <summary>安装剪藏扩展</summary>
      <div className="clip-help">
        <a href="/downloads/thinkshaper-clipper.zip" download>下载 ThinkShaper 网页剪藏</a>
        <p>解压下载的文件，在 Dia 地址栏输入 <code>dia://extensions</code>。Chrome 用户打开 <code>chrome://extensions</code>。</p>
        <p>开启开发者模式，点「加载已解压的扩展程序」（Load unpacked），选择解压后的文件夹。</p>
        {!window.thinkshaperDesktopKey && <>
        <a ref={link} draggable onClick={(e) => e.preventDefault()}>
          <Bookmark size={14} />
          快速收藏链接
        </a>
        <p>把上面的链接拖到书签栏。在网页上点击书签，选择保存位置即可收录。</p>
        </>}
      </div>
    </details>
  )
}
export type Project = { id: string; title: string }
export function CaptureSpace({
  scope,
  setScope,
  current,
  detail,
  setDetail,
  clip,
  placed,
  clearClip,
}: {
  scope: string
  setScope: (s: string) => void
  current: Project
  detail: string | null
  setDetail: (id: string | null) => void
  clip?: Clip
  clearClip: () => void
  placed: (item: import('./collection').Capture) => Promise<void>
}) {
  const [projects, setProjects] = useState<Project[]>([current])
  const [rows, setRows] = useState<CaptureRow[]>([]),
    [query, search] = useState(''),
    [refresh, reload] = useState(0)
  const [next, setNext] = useState<number | null>(null),
    [loading, load] = useState(true),
    [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [creating, setCreating] = useState(false),
    [projectName, setProjectName] = useState(''),
    [savingProject, saveProject] = useState(false)
  useEffect(() => {
    const refreshFinds = () => reload(n => n + 1)
    window.addEventListener('focus', refreshFinds)
    return () => window.removeEventListener('focus', refreshFinds)
  }, [])
  async function newProject() {
    if (savingProject || !projectName.trim()) return
    saveProject(true)
    try {
      const project = await createEmptyProject(projectName)
      setProjects((p) => [...p, project])
      choose(project.id)
      setProjectName('')
      setCreating(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建画布失败')
    } finally {
      saveProject(false)
    }
  }
  const sequence = useRef(0)
  useEffect(() => {
    let alive = true
    void listProjects()
      .then((list) => {
        if (alive)
          setProjects([current, ...list.filter((p) => p.id !== current.id)])
      })
      .catch(() => {
        if (alive) setError('无法读取画布列表')
      })
    return () => {
      alive = false
    }
  }, [current.id, current.title])
  const location =
    scope === inbox
      ? '未分类'
      : projects.find((p) => p.id === scope)?.title || current.title
  useEffect(() => {
    const ctl = new AbortController()
    const seq = ++sequence.current
    load(true)
    setError('')
    setRows([])
    setNext(null)
    const timer = setTimeout(
      () => {
        void collectionRequest<{ items: CaptureRow[]; next: number | null }>(
          '?' + new URLSearchParams({ kind: 'find', scope, q: query }),
          { signal: ctl.signal },
        )
          .then((p) => {
            if (seq === sequence.current) {
              setRows(p.items)
              setNext(p.next)
            }
          })
          .catch((e) => {
            if (!ctl.signal.aborted) setError(e.message)
          })
          .finally(() => {
            if (!ctl.signal.aborted) load(false)
          })
      },
      query ? 140 : 0,
    )
    return () => {
      ctl.abort()
      clearTimeout(timer)
    }
  }, [scope, query, refresh])
  async function more() {
    if (!next || loading) return
    const seq = sequence.current
    load(true)
    try {
      const p = await collectionRequest<{
        items: CaptureRow[]
        next: number | null
      }>(
        '?' +
          new URLSearchParams({
            kind: 'find',
            scope,
            q: query,
            before: String(next),
          }),
      )
      if (seq === sequence.current) {
        setRows((r) => [...r, ...p.items])
        setNext(p.next)
      }
    } catch (e) {
      if (seq === sequence.current) setError(String(e))
    } finally {
      if (seq === sequence.current) load(false)
    }
  }
  const choose = (value: string) => {
    setScope(value)
    search('')
    setSaved('')
    setDetail(null)
  }
  return (
    <main className="capture-space" aria-label="见闻工作区">
      <div className="capture-sheet">
        {detail ? (
          <CaptureDetail
            key={detail}
            id={detail}
            scope={scope}
            projects={projects}
            back={() => setDetail(null)}
            placed={placed}
            moved={(s) => {
              choose(s)
              reload((v) => v + 1)
            }}
            onChange={() => reload((v) => v + 1)}
          />
        ) : (
          <>
            <div className="capture-toolbar">
              <label className="capture-location">
                <span>保存到</span>
                <select
                  aria-label="保存位置"
                  value={scope}
                  onChange={(e) => {
                    if (e.target.value === 'new') setCreating(true)
                    else {
                      setCreating(false)
                      choose(e.target.value)
                    }
                  }}
                >
                  <option value={inbox}>未分类</option>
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
              <WebClipper />
            </div>
            <div className="capture-card">
              {creating && (
                <form
                  className="capture-new-project"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void newProject()
                  }}
                >
                  <input
                    autoFocus
                    aria-label="新画布名称"
                    placeholder="画布名称"
                    maxLength={96}
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                  />
                  <button disabled={!projectName.trim() || savingProject}>
                    创建
                  </button>
                  <button
                    disabled={savingProject}
                    type="button"
                    onClick={() => setCreating(false)}
                  >
                    取消
                  </button>
                </form>
              )}
              <fieldset className="capture-fields" disabled={creating}>
                <Composer
                  scope={scope}
                  clip={clip}
                  saved={() => {
                    clearClip()
                    search('')
                    reload((v) => v + 1)
                    setSaved('已保存到「' + location + '」')
                  }}
                />
              </fieldset>
            </div>
            <div className="capture-list-tools">
              <h2>
                {location}
                <ChevronRight size={13} />
                见闻
              </h2>
              <label>
                <Search size={14} />
                <input
                  aria-label="搜索见闻"
                  placeholder="搜索"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
            </div>
            {saved && (
              <small className="capture-status" role="status">
                {saved}
              </small>
            )}
            {error && <p role="alert">{error}</p>}
            {!loading && !rows.length && !error && (
              <div className="capture-empty">
                {query ? '这个位置没有匹配的记录' : '这里还没有收录见闻。'}
              </div>
            )}
            <div className="capture-list find-list">
              {rows.map((row) => (
                <div key={row.id}>
                  <button
                    className="capture-row-open"
                    onClick={() => {
                      setSaved('')
                      setDetail(row.id)
                    }}
                  >
                    <span
                      className={'find-mark ' + (row.url ? 'web' : 'paper')}
                    >
                      {row.url ? (
                        <Globe2 size={18} />
                      ) : row.filename ? (
                        <Paperclip size={18} />
                      ) : (
                        <FileText size={18} />
                      )}
                    </span>
                    <span className="capture-row-text">
                      <small>
                        {findType(row)}
                        {row.url ? ' · ' + new URL(row.url).hostname : ''}
                      </small>
                      <b>{row.title}</b>
                      {row.excerpt && <em>{row.excerpt}</em>}
                    </span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              ))}
            </div>
            {loading && <p role="status">读取中…</p>}
            {next && (
              <button
                className="capture-more"
                disabled={loading}
                onClick={() => void more()}
              >
                显示更多
              </button>
            )}
          </>
        )}
      </div>
    </main>
  )
}
