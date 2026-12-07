import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  FolderOpen,
  ChevronRight,
  Minus,
  Plus,
  Search,
} from 'lucide-react'
import { ChatMarkdown } from './ChatMarkdown'
import './skills.css'

export type CanvasSkill = {
  name: string
  title: string
  description: string
  builtin: boolean
  group: 'professional' | 'canvas' | 'custom'
}
const groups = {
  professional: '专业技能',
  canvas: '画布技能',
  custom: '我的技能',
} as const
export function SkillsPanel({
  onUse,
  onClose,
}: {
  onUse: (skill: CanvasSkill) => void
  onClose: () => void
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
  const picker = useRef<HTMLInputElement>(null),
    folder = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    const url = selected
      ? '/api/skills?' + new URLSearchParams({ name: selected.name, file })
      : '/api/skills'
    setLoading(true)
    setError('')
    setBody('')
    setVisibleFiles(50)
    scroll.current?.scrollTo(0, 0)
    void fetch(url, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error('技能库暂时无法读取')
        const value = await res.json()
        if (selected) setBody(value.body)
        else setItems(value.skills)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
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
      refresh((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '导入失败')
    } finally {
      setImporting(false)
    }
  }
  const visible = items.filter((s) =>
    (s.name + s.title + s.description)
      .toLowerCase()
      .includes(filter.toLowerCase().trim()),
  )
  return (
    <aside className="skills-panel floating conversation" aria-label="画布技能">
      <header>
        <div>
          {selected ? (
            <button
              className="icon"
              title={trail.length ? '返回上一级' : '返回技能库'}
              onClick={back}
            >
              <ArrowLeft />
            </button>
          ) : (
            <BookOpen size={16} />
          )}
          <strong>{selected?.title || '技能'}</strong>
        </div>
        <button className="icon" title="收起技能" onClick={onClose}>
          <Minus />
        </button>
      </header>
      {!selected && (
        <label className="skill-search">
          <Search size={14} />
          <input
            aria-label="搜索技能"
            placeholder="搜索技能"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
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
        {!loading && !selected && !visible.length && !error && (
          <p>没有匹配的技能</p>
        )}
      </div>
      <footer>
        {selected ? (
          <button disabled={loading || !body} onClick={() => onUse(selected)}>
            在对话中使用
            <ArrowUpRight size={14} />
          </button>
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
    </aside>
  )
}
