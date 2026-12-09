import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Bookmark,
  BookOpen,
  Hash,
  Layers3,
  Lightbulb,
  Menu,
} from 'lucide-react'
import { collectionRequest } from './collection'
import {
  allThoughts,
  ThoughtHome,
  type ThoughtActivity,
  type ThoughtFilters,
  type ThoughtPageProps,
} from './ThoughtHome'
import './workspace-shell.css'

type Destination = 'thought' | 'find' | 'overview' | 'skills'
type Section = Destination | 'project' | 'canvas'
type NavProps = { section: Section; navigate: (next: Destination) => void }

export function ProductNavigation({ section, navigate }: NavProps) {
  const selected =
    section === 'canvas' || section === 'project' ? 'overview' : section
  return (
    <nav className="product-nav" aria-label="产品导航">
      {(
        [
          ['thought', '闪念', Lightbulb],
          ['find', '见闻', Bookmark],
          ['overview', '画布', Layers3],
        ] as const
      ).map(([id, label, Icon]) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          aria-current={selected === id ? 'page' : undefined}
          onClick={() => navigate(id)}
        >
          <Icon size={17} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
export function SkillsNavigation({ section, navigate }: NavProps) {
  return (
    <nav className="utility-nav product-nav" aria-label="全局工具">
      <button
        type="button"
        aria-current={section === 'skills' ? 'page' : undefined}
        onClick={() => navigate('skills')}
      >
        <BookOpen size={17} />
        <span>技能</span>
      </button>
    </nav>
  )
}

const emptyActivity: ThoughtActivity = { count: 0, tags: [], days: {} }
export function WorkspaceShell({
  section,
  navigate,
  thought,
  children,
}: NavProps & { thought: ThoughtPageProps; children: ReactNode }) {
  const [drawer, setDrawer] = useState(false)
  const menu = useRef<HTMLButtonElement>(null)
  const [filters, setFilters] = useState(allThoughts)
  const updateFilters = (patch: Partial<ThoughtFilters>) =>
    setFilters((prev) => ({ ...prev, ...patch }))
  const [summary, setSummary] = useState<{
    scope: string
    activity: ThoughtActivity
  }>()
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const reload = () => setRefresh((n) => n + 1)
  const { scope } = thought
  const activity = summary?.scope === scope ? summary.activity : emptyActivity
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    const params = new URLSearchParams({
      kind: 'thought',
      scope,
      view: 'activity',
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
    collectionRequest<ThoughtActivity>('?' + params, {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) setSummary({ scope, activity: data })
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [scope, refresh])
  useEffect(() => {
    setDrawer(false)
  }, [section])
  useEffect(() => {
    if (!drawer) return
    function dismiss(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setDrawer(false)
        menu.current?.focus()
      }
    }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [drawer])
  function open(next: Destination) {
    setDrawer(false)
    if (next === 'thought') setFilters(allThoughts)
    navigate(next)
  }
  function selectTag(name: string) {
    setDrawer(false)
    setFilters(
      section === 'thought'
        ? { ...filters, tag: filters.tag === name ? '' : name }
        : { ...allThoughts, tag: name },
    )
    navigate('thought')
  }
  return (
    <div className="workspace-shell" data-nav-open={drawer || undefined}>
      <div className="workspace-mobile-bar">
        <button
          ref={menu}
          aria-label="打开侧栏"
          aria-expanded={drawer}
          aria-controls="workspace-sidebar"
          onClick={() => setDrawer(true)}
        >
          <Menu size={19} />
        </button>
      </div>
      {drawer && (
        <button
          className="workspace-scrim"
          aria-label="关闭侧栏"
          onClick={() => {
            setDrawer(false)
            menu.current?.focus()
          }}
        />
      )}
      <aside
        className="workspace-sidebar"
        id="workspace-sidebar"
        aria-label="工作空间侧栏"
      >
        <button
          className="workspace-brand"
          aria-label="返回画布总览"
          onClick={() => open('overview')}
        >
          <span className="brand" aria-hidden="true">
            <Layers3 size={18} />
          </span>
          ThinkShaper
        </button>
        <ProductNavigation section={section} navigate={open} />
        {activity.tags.length > 0 && (
          <div className="memo-tags" aria-label="闪念标签">
            <h2>闪念标签</h2>
            {activity.tags.map(([name, n]) => (
              <button
                key={name}
                aria-pressed={section === 'thought' && filters.tag === name}
                onClick={() => selectTag(name)}
              >
                <Hash size={16} />
                <span>{name}</span>
                <small>{n}</small>
              </button>
            ))}
          </div>
        )}
        <SkillsNavigation section={section} navigate={open} />
      </aside>
      <div className="workspace-content">
        {section === 'thought' ? (
          <ThoughtHome
            key={scope}
            {...thought}
            activity={activity}
            statsError={error}
            filters={filters}
            updateFilters={updateFilters}
            refresh={refresh}
            reload={reload}
          />
        ) : (
          children
        )}
      </div>
    </div>
  )
}
