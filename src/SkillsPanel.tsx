import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  FolderOpen,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react'
import { ChatMarkdown } from './ChatMarkdown'
import './skills.css'

export type CanvasSkill = {
  name: string
  title: string
  description: string
  builtin: boolean
  group: 'professional' | 'canvas' | 'custom' | 'codex' | 'codexPlugin'
}
const groups = {
  professional: '专业技能',
  canvas: '画布技能',
  custom: '我的技能',
  codex: 'Codex 个人技能',
  codexPlugin: 'Codex 插件技能',
} as const
const fromCodex = (s: CanvasSkill) =>
  s.group === 'codex' || s.group === 'codexPlugin'

export function SkillsPanel({
  onUse,
}: {
  onUse: (skill: CanvasSkill) => void
}) {
  const [items, setItems] = useState<CanvasSkill[]>([]),
    [selected, setSelected] = useState<CanvasSkill | null>(null)
  const [body, setBody] = useState(''),
    [filter, setFilter] = useState(''),
    [error, setError] = useState('')
  const [loading, setLoading] = useState(true),
    [importing, setImporting] = useState(false)
  const [trail, setTrail] = useState<string[]>([])
  const [visibleFiles, setVisibleFiles] = useState(50)
  const file = trail.at(-1) || 'SKILL.md'
  const scroll = useRef<HTMLDivElement>(null)
  function openFile(path: string) {
    if (path === file) return
    setTrail((current) => [...current, path])
  }
  function back() {
    if (trail.length) setTrail((current) => current.slice(0, -1))
    else setSelected(null)
  }
  const [revision, refresh] = useState(0)
  const [codexOnly, setCodexOnly] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [codexError, setCodexError] = useState('')
  const forceRefresh = useRef(false)
  const picker = useRef<HTMLInputElement>(null),
    folder = useRef<HTMLInputElement>(null)
  useEffect(() => {
    scroll.current?.scrollTo(0, 0)
  }, [filter, codexOnly])
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    setError('')
    setBody('')
    setVisibleFiles(50)
    scroll.current?.scrollTo(0, 0)
    async function load() {
      if (selected) {
        const params = new URLSearchParams({ name: selected.name, file })
        const res = await fetch('/api/skills?' + params, { signal })
        if (!res.ok) throw Error('技能文件暂时无法读取，请返回技能库刷新')
        const value = await res.json()
        if (!signal.aborted) setBody(value.body)
        return
      }
      setScanning(true)
      setCodexError('')
      const force = forceRefresh.current
      forceRefresh.current = false
      // Keep local skills usable while Codex loads its plugin catalog.
      const local = await fetch('/api/skills?local=1', { signal })
      if (!local.ok) throw Error('技能库暂时无法读取')
      const { skills } = await local.json()
      if (signal.aborted) return
      setItems((old) => [...skills, ...old.filter(fromCodex)])
      setLoading(false)
      const res = await fetch('/api/skills' + (force ? '?refresh=1' : ''), {
        signal,
      })
      if (!res.ok) throw Error('暂时无法读取 Codex 技能，请稍后刷新')
      const value = await res.json()
      if (signal.aborted) return
      setItems(value.skills)
      setCodexError(value.codexError || '')
    }
    void load()
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!signal.aborted) {
          setLoading(false)
          setScanning(false)
        }
      })
    return () => controller.abort()
  }, [selected, file, revision])
  async function install(files: File[]) {
    if (!files.length) return
    setImporting(true)
    setError('')
    try {
      const contents: Record<string, string> = Object.create(null)
      const markdown = files.filter((f) => f.name.endsWith('.md'))
      if (markdown.reduce((sum, f) => sum + f.size, 0) > 900 * 1024)
        throw Error('技能包最大 900 KB')
      for (const f of markdown) {
        if (f.size > 128 * 1024) throw Error('单个 Markdown 文件最大 128 KB')
        const path = f.webkitRelativePath
          ? f.webkitRelativePath.split('/').slice(1).join('/')
          : 'SKILL.md'
        contents[path] = await f.text()
      }
      if (!contents['SKILL.md'])
        throw Error('选择的文件夹根目录需要有 SKILL.md')
      const res = await fetch('/api/skills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: contents }),
      })
      if (!res.ok) throw Error((await res.json()).error || '导入失败')
      setFilter('')
      setCodexOnly(false)
      refresh((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '导入失败')
    } finally {
      setImporting(false)
    }
  }
  const codexCount = items.filter(fromCodex).length
  const visible = items.filter(
    (s) =>
      (!codexOnly || fromCodex(s)) &&
      [s.name, s.title, s.description, groups[s.group]]
        .join(' ')
        .toLowerCase()
        .includes(filter.toLowerCase().trim()),
  )
  return (
    <main className="skills-panel skills-page" aria-label="技能库">
      {selected && (
        <header>
          <div>
            <button
              className="icon"
              title={trail.length ? '返回上一级' : '返回技能库'}
              onClick={back}
            >
              <ArrowLeft />
            </button>
            <strong>{selected.title}</strong>
          </div>
        </header>
      )}
      {!selected && (
        <div className="skill-toolbar">
          <label className="skill-search">
            <input
              aria-label="搜索技能"
              placeholder="搜索技能"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <Search size={14} />
          </label>
          <div className="catalog-tabs" role="group" aria-label="技能来源">
            <button
              aria-pressed={!codexOnly}
              onClick={() => setCodexOnly(false)}
            >
              全部
            </button>
            <button
              aria-label="Codex"
              aria-pressed={codexOnly}
              onClick={() => setCodexOnly(true)}
            >
              Codex{codexCount > 0 && <span>{codexCount}</span>}
            </button>
          </div>
          <button
            className="icon"
            title="刷新 Codex 技能"
            disabled={scanning || importing}
            onClick={() => {
              forceRefresh.current = true
              refresh((n) => n + 1)
            }}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      )}
      {selected && (
        <div className="skill-files-nav">
          <span title={file}>{file === 'SKILL.md' ? '技能说明' : file}</span>
          <button title="浏览技能文件" onClick={() => openFile('./')}>
            <FolderOpen size={15} />
          </button>
        </div>
      )}
      <div className="skill-scroll" ref={scroll}>
        {error && <p role="alert">{error}</p>}
        {!selected && codexError && <p role="status">{codexError}</p>}
        {loading ? (
          <p role="status">正在读取技能…</p>
        ) : selected ? (
          file.endsWith('/') ? (
            <div className="skill-entries">
              {body
                .split('\n')
                .filter(Boolean)
                .slice(0, visibleFiles)
                .map((entry) => (
                  <button
                    key={entry}
                    onClick={() =>
                      openFile((file === './' ? '' : file) + entry)
                    }
                  >
                    {entry.endsWith('/') ? (
                      <FolderOpen size={14} />
                    ) : (
                      <BookOpen size={14} />
                    )}
                    <span>{entry}</span>
                  </button>
                ))}
              {body.split('\n').length > visibleFiles && (
                <button onClick={() => setVisibleFiles((n) => n + 50)}>
                  显示更多文件
                </button>
              )}
            </div>
          ) : file.endsWith('.md') ? (
            <div
              onClick={(event) => {
                const anchor = (event.target as Element).closest('a')
                const href = anchor?.getAttribute('href')
                if (!href || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) return
                event.preventDefault()
                if (href.startsWith('#')) return
                const base = new URL(file, 'https://skill.local/')
                const path = new URL(href, base).pathname.slice(1)
                try {
                  openFile(decodeURIComponent(path))
                } catch {
                  setError('参考文件路径无效')
                }
              }}
            >
              <ChatMarkdown text={body} />
            </div>
          ) : (
            <pre>{body}</pre>
          )
        ) : (
          (Object.entries(groups) as [CanvasSkill['group'], string][]).map(
            ([group, label]) => {
              const rows = visible.filter((item) => item.group === group)
              return (
                rows.length > 0 && (
                  <section key={group} className="skill-group">
                    <h3>
                      {label}
                      <span>{rows.length}</span>
                    </h3>
                    {rows.map((s) => (
                      <button
                        className="skill-row"
                        key={s.name}
                        onClick={() => setSelected(s)}
                      >
                        <span>
                          <strong>{s.title}</strong>
                          <small>{s.description}</small>
                        </span>
                        <ChevronRight size={15} />
                      </button>
                    ))}
                  </section>
                )
              )
            },
          )
        )}
        {!loading && !selected && scanning && (
          <p role="status">正在读取 Codex 技能…</p>
        )}
        {!loading &&
          !scanning &&
          !selected &&
          !visible.length &&
          !error &&
          !codexError && (
            <p>
              {codexOnly && !codexCount
                ? '未发现已启用的 Codex 技能。请确认本机已安装 Codex 后刷新。'
                : '没有匹配的技能'}
            </p>
          )}
      </div>
      <footer>
        {selected ? (
          <div className="skill-use">
            <button disabled={loading || !body} onClick={() => onUse(selected)}>
              在对话中使用
              <ArrowUpRight size={14} />
            </button>
            {fromCodex(selected) && (
              <span>使用本机技能说明，工具和权限由 ThinkShaper 提供。</span>
            )}
          </div>
        ) : (
          <div className="skill-import">
            <button
              disabled={importing}
              onClick={() => picker.current?.click()}
            >
              <Plus size={14} />
              导入技能
            </button>
            <button
              disabled={importing}
              title="导入含 SKILL.md 和参考文档的文件夹"
              onClick={() => folder.current?.click()}
            >
              <FolderOpen size={15} />
            </button>
          </div>
        )}
      </footer>
      <input
        hidden
        type="file"
        accept=".md"
        ref={picker}
        onChange={(e) => {
          void install(Array.from(e.target.files || []))
          e.target.value = ''
        }}
      />
      <input
        hidden
        type="file"
        multiple
        ref={(node) => {
          folder.current = node
          node?.setAttribute('webkitdirectory', '')
        }}
        onChange={(e) => {
          void install(Array.from(e.target.files || []))
          e.target.value = ''
        }}
      />
    </main>
  )
}
