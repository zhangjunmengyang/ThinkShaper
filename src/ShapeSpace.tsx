import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  ChevronRight,
  FilePenLine,
  Folder,
  LayoutDashboard,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { projectIdOf, type BoardSummary, type ShapeProject } from './boards'

export type Catalog = { projects: ShapeProject[]; boards: BoardSummary[] }
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const recent = (time: number) => dateFormat.format(time)
const matches = (value: string, query: string) =>
  value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())

function CanvasRows({
  boards,
  projects,
  onOpen,
  showParent,
}: {
  boards: BoardSummary[]
  projects: ShapeProject[]
  onOpen: (id: string) => void
  showParent?: boolean
}) {
  return (
    <div className="canvas-rows">
      {boards.map((b) => (
        <button key={b.id} className="canvas-row" onClick={() => onOpen(b.id)}>
          <span className="canvas-glyph">
            <LayoutDashboard size={19} />
          </span>
          <span className="canvas-names">
            <strong>{b.title}</strong>
            {showParent && (
              <small>
                {projects.find((p) => p.id === projectIdOf(b))?.title}
              </small>
            )}
          </span>
          <time dateTime={new Date(b.updated).toISOString()}>
            {recent(b.updated)}
          </time>
          <ChevronRight size={15} />
        </button>
      ))}
    </div>
  )
}

export function ShapeSpace({
  catalog,
  project,
  openProject,
  openCanvas,
  overview,
  createProject,
  createCanvas,
  editProject,
  showFinds,
}: {
  catalog: Catalog
  project?: ShapeProject
  openProject: (p: ShapeProject) => void
  openCanvas: (id: string) => void
  overview: () => void
  createProject: () => void
  createCanvas: () => void
  editProject: () => void
  showFinds: () => void
}) {
  const [query, search] = useState('')
  const [view, setView] = useState<'projects' | 'recent'>('projects')
  const { projects, boards } = catalog
  const inScope = project
    ? boards.filter((b) => projectIdOf(b) === project.id)
    : boards
  const foundCanvases = inScope.filter((b) => matches(b.title, query))
  const foundProjects = projects.filter((p) => matches(p.title, query))
  const searchAll = !project && Boolean(query.trim())
  const showProjects = !project && (view === 'projects' || searchAll)
  const showBoards = project || view === 'recent' || searchAll
  return (
    <main
      className="shape-space"
      aria-label={project ? '画布详情' : '画布总览'}
    >
      <div className="shape-sheet">
        {project && (
          <div className="shape-path">
            <button onClick={overview}>
              <ArrowLeft size={14} />
              画布总览
            </button>
          </div>
        )}
        {project && (
          <header className="shape-heading">
            <div>
              <h1>{project.title}</h1>
              {project.description && <p>{project.description}</p>}
            </div>
            <button className="solid" onClick={createCanvas}>
              <Plus size={16} />
              新建画布页
            </button>
          </header>
        )}
        {project && (
          <div className="project-actions">
            <button onClick={showFinds}>
              <Bookmark size={15} />
              画布见闻
              <ArrowUpRight size={13} />
            </button>
            <button onClick={editProject}>
              <FilePenLine size={15} />
              画布信息
            </button>
          </div>
        )}
        <div className="shape-controls">
          {project ? (
            <h2>
              画布页 <small>{inScope.length}</small>
            </h2>
          ) : (
            <div className="catalog-tabs" aria-label="浏览方式">
              {(
                [
                  ['projects', '我的画布'],
                  ['recent', '最近编辑'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  aria-pressed={view === key}
                  onClick={() => {
                    setView(key)
                    search('')
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <label className="catalog-search">
            <Search size={15} />
            <input
              aria-label={project ? '搜索画布页' : '搜索画布或页面'}
              placeholder={project ? '搜索画布页' : '搜索画布或页面'}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {!project && (
            <button className="solid catalog-create" onClick={createProject}>
              <Plus size={15} />
              新建画布
            </button>
          )}
        </div>
        {showProjects && foundProjects.length > 0 && (
          <>
            {searchAll && <h2 className="catalog-subtitle">画布</h2>}
            <div className="project-grid">
              {foundProjects.map((p) => {
                const canvases = boards.filter((b) => projectIdOf(b) === p.id)
                return (
                  <article className="project-card" key={p.id}>
                    <button
                      className="project-card-open"
                      onClick={() => openProject(p)}
                    >
                      <span className="project-glyph">
                        <Folder size={22} />
                      </span>
                      <ChevronRight className="project-arrow" size={15} />
                      <strong>{p.title}</strong>
                      {p.description && (
                        <span className="project-description">
                          {p.description}
                        </span>
                      )}
                      <span className="project-meta">
                        {canvases.length} 页<span>·</span>
                        {recent(canvases[0]?.updated || p.created)}
                      </span>
                    </button>
                    {canvases.length > 0 && (
                      <div
                        className="project-preview"
                        aria-label="最近编辑的画布页"
                      >
                        {canvases.slice(0, 2).map((b) => (
                          <button
                            key={b.id}
                            onClick={() => openCanvas(b.id)}
                            title={'打开画布页 · ' + b.title}
                          >
                            <LayoutDashboard size={14} />
                            <span>{b.title}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          </>
        )}
        {showBoards && foundCanvases.length > 0 && (
          <>
            {searchAll && <h2 className="catalog-subtitle">画布页</h2>}
            <CanvasRows
              boards={foundCanvases}
              projects={projects}
              onOpen={openCanvas}
              showParent={!project}
            />
          </>
        )}
        {!(showProjects && foundProjects.length) &&
          !(showBoards && foundCanvases.length) && (
            <p className="catalog-empty">
              {query ? '没有匹配结果' : project ? '还没有画布页' : '还没有画布'}
            </p>
          )}
      </div>
    </main>
  )
}

export function CanvasPicker({
  catalog,
  owner,
  title,
  onPick,
  onClose,
}: {
  catalog: Catalog
  owner?: string
  title: string
  onPick: (id: string) => void
  onClose: () => void
}) {
  const [query, search] = useState('')
  useEffect(() => {
    const esc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  const projects = catalog.projects.filter((p) => !owner || owner === p.id)
  const boards = catalog.boards.filter(
    (b) =>
      (!owner || projectIdOf(b) === owner) &&
      (matches(b.title, query) ||
        matches(
          projects.find((p) => p.id === projectIdOf(b))?.title || '',
          query,
        )),
  )
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section
        className="destination-dialog dialog floating"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <strong>{title}</strong>
          <button className="icon" title="取消" onClick={onClose}>
            <X />
          </button>
        </header>
        <label className="catalog-search">
          <Search size={15} />
          <input
            autoFocus
            placeholder="搜索画布页"
            aria-label="搜索目标画布页"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div className="destination-scroll">
          {projects.map((p) => {
            const items = boards.filter((b) => projectIdOf(b) === p.id)
            return (
              items.length > 0 && (
                <section key={p.id}>
                  <h3>
                    <Folder size={14} />
                    {p.title}
                  </h3>
                  <CanvasRows projects={[p]} boards={items} onOpen={onPick} />
                </section>
              )
            )
          })}
          {!boards.length && <p className="catalog-empty">没有匹配的画布页</p>}
        </div>
      </section>
    </div>
  )
}
