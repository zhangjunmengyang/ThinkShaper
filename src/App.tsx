import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import {
  Layers3,
  ChevronDown,
  ChevronRight,
  Plus,
  FolderOpen,
  Terminal,
  FileInput,
  MessagesSquare,
  Sparkles,
  Hand,
  X,
  FilePenLine,
  LayoutGrid,
  Copy,
} from 'lucide-react'
import { CaptureSpace, inbox, type Clip } from './CaptureSpace'
import {
  WorkspaceShell,
  ProductNavigation,
  SkillsNavigation,
} from './WorkspaceShell'
import {
  capturePath,
  collectionRequest,
  placeCapture,
  type Capture,
  type CaptureKind,
} from './collection'
import { useLocalAgent } from './use-local-agent'
import { useCanvasAgent } from './use-canvas-agent'
import { ViewControls } from './ViewControls'
import { Canvas } from './Canvas'
import { CanvasBackground, defaultBackground } from './CanvasBackground'
import {
  BoardSession,
  initialBoard,
  newBoard,
  ensureStarterProject,
  listProjects,
  listBoards,
  createEmptyProject,
  saveProject,
  persistNewCanvas,
  projectIdOf,
  type ShapeProject,
  readBoardFile,
  type Board,
} from './boards'
import {
  addMap,
  addNote,
  attachFile,
  focusShapes,
  canvasWorkArea,
} from './canvas-commands'
import { createMindMap } from './canvas/canvas-mind-map'
import type { Editor } from './canvas/canvas-engine'
import { canvasPalette } from './canvas/canvas-palette'
import { prepareCanvasSnapshot } from './canvas/excalidraw-persistence.mjs'
import { cleanDescription, descriptionLimit } from './files'
import { templates } from './Library'
import { ShapeSpace, CanvasPicker, type Catalog } from './ShapeSpace'
import './shape-space.css'
import { SkillsPanel, type CanvasSkill } from './SkillsPanel'
import { LocalAgentPanel } from './LocalAgentPanel'
import { Conversation } from './Conversation'
import { Intake } from './Intake'
import { FilePanel } from './FilePanel'
import { Selection } from './Selection'
import type { DocumentTarget } from './ObjectDocument'
import {
  ComponentRail,
  type PaletteItem,
  type DrawingTool,
} from './ComponentRail'
import { placeDrawing, type Point } from './canvas-commands'
const ObjectDocument = lazy(() =>
  import('./ObjectDocument').then((m) => ({ default: m.ObjectDocument })),
)
type Panel = 'chat' | 'files' | 'terminal' | null
type Modal =
  | 'createProject'
  | 'editProject'
  | 'intake'
  | 'rename'
  | 'create'
  | null
type Tool = DrawingTool | 'selection' | 'hand'
type Section = 'overview' | 'project' | 'canvas' | 'skills' | CaptureKind
function readRoute(): { section: Section; id?: string } {
  const [page, id] = location.hash.slice(1).split('/')
  if (page === 'canvas') return { section: 'canvas', id }
  if (page === 'shape')
    return id ? { section: 'project', id } : { section: 'overview' }
  if (page === 'thought' || page === 'find' || page === 'skills')
    return { section: page }
  return { section: 'thought' }
}
async function catalogData(): Promise<Catalog> {
  const [projects, boards] = await Promise.all([listProjects(), listBoards()])
  if (!projects.length) {
    await ensureStarterProject()
    return catalogData()
  }
  const recent = new Map<string, number>()
  for (const b of boards)
    if (!recent.has(projectIdOf(b))) recent.set(projectIdOf(b), b.updated)
  return {
    projects: projects.sort(
      (a, b) =>
        (recent.get(b.id) || b.created) - (recent.get(a.id) || a.created),
    ),
    boards,
  }
}
function IconButton({
  label,
  active,
  icon: Icon,
  action,
}: {
  label: string
  active?: boolean
  icon: typeof Hand
  action: () => void
}) {
  return (
    <button
      type="button"
      className={'icon' + (active ? ' active' : '')}
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={action}
    >
      <Icon />
    </button>
  )
}
export function App() {
  const [session, setSession] = useState<BoardSession | null>(null),
    [editor, setEditor] = useState<Editor | null>(null),
    [example, setExample] = useState(false)
  const [panel, setPanel] = useState<Panel>(() =>
      window.innerWidth > 950 ? 'chat' : null,
    ),
    [modal, setModal] = useState<Modal>(null),
    [menu, setMenu] = useState<'board' | null>(null)
  const [clip, setClip] = useState<Clip | undefined>(() => {
    const params = new URLSearchParams(window.location.search)
    const url = params.get('clip')
    if (!url || !/^https?:\/\//i.test(url)) return
    return { url, title: params.get('title')?.slice(0, 240) || '' }
  })
  const [section, updateSection] = useState<Section>(() =>
    clip ? 'find' : readRoute().section,
  )
  const [projectId, selectProject] = useState(() =>
    readRoute().section === 'project' ? readRoute().id : undefined,
  )
  const [catalog, setCatalog] = useState<Catalog>({ projects: [], boards: [] })
  const [destination, setDestination] = useState<{
    title: string
    owner?: string
    catalog: Catalog
    done: (id?: string) => void
  } | null>(null)
  const owner =
    session && catalog.projects.find((p) => p.id === projectIdOf(session.board))
  const defaultProject = owner || catalog.projects[0]
  const project = catalog.projects.find((p) => p.id === projectId)
  function setSection(next: Section, id?: string, replace = false) {
    if (next === 'project') selectProject(id)
    updateSection(next)
    const page =
      next === 'overview'
        ? 'shape'
        : next === 'project'
          ? 'shape/' + id
          : next === 'canvas'
            ? 'canvas/' + (id || activeSession.current?.board.id || '')
            : next
    if (next === 'thought' && !location.hash) return
    if (location.hash !== '#' + page)
      history[replace ? 'replaceState' : 'pushState'](null, '', '#' + page)
  }
  const [scope, setScope] = useState(() =>
    clip ? inbox : sessionStorage.getItem('thinkshaper-scope') || inbox,
  )
  const [thoughtScope, setThoughtScope] = useState(
    () =>
      sessionStorage.getItem('thinkshaper-thought-scope') ||
      (readRoute().section === 'thought'
        ? sessionStorage.getItem('thinkshaper-scope')
        : null) ||
      inbox,
  )
  useEffect(() => {
    sessionStorage.setItem('thinkshaper-thought-scope', thoughtScope)
  }, [thoughtScope])
  const [captureId, setCaptureId] = useState<string | null>(null)
  const mounted = useRef<((ed: Editor) => void) | null>(null)
  const activeSession = useRef(session)
  activeSession.current = session
  const isCanvas = section === 'canvas'
  useEffect(() => {
    sessionStorage.setItem('thinkshaper-scope', scope)
  }, [section, scope])
  useEffect(() => {
    if (!clip) return
    const url = new URL(location.href)
    url.searchParams.delete('clip')
    url.searchParams.delete('title')
    url.hash = 'find'
    history.replaceState(null, '', url)
  }, [clip])
  const [tool, setTool] = useState<Tool>('selection'),
    [count, setCount] = useState(0),
    [chosen, setChosen] = useState<string[]>([]),
    [focus, setFocus] = useState(false),
    [rename, setRename] = useState(''),
    [purpose, setPurpose] = useState(''),
    [templateIndex, setTemplateIndex] = useState<number>(),
    [notice, setNotice] = useState(''),
    [fatal, setFatal] = useState(''),
    [dragging, setDragging] = useState(false),
    [, refresh] = useState(0)
  const [reading, setReading] = useState<DocumentTarget | null>(null)
  const readObject = useCallback((id: string, topic?: string) => {
    setReading({
      id: id.startsWith('shape:') ? id : 'shape:' + id,
      topic,
      canvas: true,
    })
  }, [])
  const [skillChoice, setSkillChoice] = useState<{
    board: string
    conversation: string
    skill: CanvasSkill
  } | null>(null)
  const agent = useCanvasAgent(editor, session)
  const localAgent = useLocalAgent(editor, session)
  const fileAt = useRef<Point | undefined>(undefined)
  const [intakeAt, setIntakeAt] = useState<Point>()
  const filesInput = useRef<HTMLInputElement>(null),
    boardInput = useRef<HTMLInputElement>(null),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    seed = useRef<number | undefined>(undefined)
  const filesVisible = useRef(false)
  filesVisible.current = panel === 'files'
  const notify = useCallback((s: string) => {
    setNotice(s)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setNotice(''), 3600)
  }, [])
  useEffect(() => {
    const blocked = () =>
      setFatal('另一个窗口仍打开着旧版画布。刷新那个窗口即可继续。')
    window.addEventListener('thinkshaper-storage-blocked', blocked)
    const route = readRoute()
    async function boot() {
      const entries = await catalogData()
      setCatalog(entries)
      setFatal('')
      if (
        route.section === 'project' &&
        !entries.projects.some((p) => p.id === route.id)
      )
        setSection('overview', undefined, true)
      if (!clip && route.section === 'canvas') {
        if (
          route.id &&
          !entries.boards.some((b) => b.id === route.id) &&
          !sessionStorage.getItem('thinkshaper-recovery:' + route.id)
        ) {
          setSection('overview', undefined, true)
          notify('此设备上找不到这一页')
          return
        }
        const b = await initialBoard(route.id)
        setExample(!b.snapshot && !!b.sample)
        setSession(new BoardSession(b))
        setSection('canvas', b.id, true)
      }
    }
    void boot().catch(() =>
      setFatal('无法打开浏览器存储。请允许此站点使用本地存储后重新加载。'),
    )
    return () => {
      window.removeEventListener('thinkshaper-storage-blocked', blocked)
      clearTimeout(timer.current)
    }
  }, [])
  useEffect(() => {
    if (!session) return
    sessionStorage.setItem('thinkshaper-active', session.board.id)
    localStorage.setItem('thinkshaper-active', session.board.id)
    session.notify = (change) => {
      if (change !== 'revision' || filesVisible.current) refresh((n) => n + 1)
    }
    session.reportError = notify
    const save = (event: Event) => {
      if (
        event.type === 'visibilitychange' &&
        document.visibilityState !== 'hidden'
      )
        return
      const editing = document.activeElement
      if (
        editing instanceof HTMLElement &&
        editing.closest('.canvas-engine') &&
        editing.matches('input,textarea,[contenteditable=true]')
      )
        editing.blur()
      void session.checkpoint().catch((e) => notify(String(e)))
    }
    const stop = session.listen()
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', save)
    return () => {
      stop()
      session.notify = () => {}
      session.reportError = () => {}
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', save)
    }
  }, [session, notify])
  const ready = useCallback((ed: Editor | null) => {
    setEditor(ed)
    if (ed && mounted.current) {
      mounted.current(ed)
      mounted.current = null
    }
    if (ed && seed.current !== undefined) {
      const tpl = templates[seed.current]
      seed.current = undefined
      const p = ed.getViewportPageBounds().center
      const id = addMap(ed, p, tpl.name, tpl.branches)
      focusShapes(ed, [id])
    }
  }, [])
  useEffect(() => {
    if (!editor) return
    let lastTool = ''
    const view = () => {
      const active = editor.api.getAppState().activeTool.type
      if (lastTool !== active) {
        lastTool = active
        setTool(active as Tool)
      }
    }
    const objects = () => setCount(editor.getCurrentPageShapes().length)
    const selection = () => {
      const ids = editor.getSelectedShapeIds()
      setChosen((prev) =>
        prev.length === ids.length && ids.every((id, i) => id === prev[i])
          ? prev
          : ids,
      )
    }
    view()
    objects()
    selection()
    const stopView = editor.api.onChange(view)
    const stopObjects = editor.store.listen(objects, { scope: 'document' })
    const stopSelection = editor.store.listen(selection, { scope: 'session' })
    return () => {
      stopView()
      stopObjects()
      stopSelection()
    }
  }, [editor])
  const fileShortcut = useRef(() => {})
  fileShortcut.current = () =>
    run(async () => {
      await switchBoard(session?.board || (await initialBoard()))
    })
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        setMenu(null)
        setModal(null)
        setFocus(false)
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === 'f'
      ) {
        e.preventDefault()
        fileShortcut.current()
        setPanel('files')
        setMenu(null)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => {
      if (!(e.target as Element).closest('[data-popover]')) setMenu(null)
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [menu])
  function closeOverlays() {
    setModal(null)
    setMenu(null)
  }
  async function switchBoard(b: Board, i?: number) {
    await session?.flush()
    if (!catalog.projects.some((p) => p.id === projectIdOf(b)))
      setCatalog(await catalogData())
    const next = b.id === session?.board.id ? session : new BoardSession(b)
    if (next !== session) {
      seed.current = i
      setEditor(null)
      setExample(!b.snapshot && !!b.sample)
      activeSession.current = next
      setSession(next)
    }
    setReading(null)
    setFocus(false)
    closeOverlays()
    setSection('canvas', b.id)
    return next
  }
  async function openCanvas(id: string) {
    const board =
      session?.board.id === id ? session.board : await initialBoard(id)
    return switchBoard(board)
  }
  async function copyCanvas(board: Board) {
    if (!owner) return
    await switchBoard(await persistNewCanvas(board, owner.id))
  }
  function navigate(next: Section, id?: string) {
    closeOverlays()
    setReading(null)
    setFocus(false)
    setDragging(false)
    setCaptureId(null)
    setClip(undefined)
    if (next === 'find' && (isCanvas || section === 'project'))
      setScope((isCanvas ? owner : project)?.id || inbox)
    if (next === 'overview' || next === 'project') {
      run(async () => {
        await session?.flush()
        setCatalog(await catalogData())
      })
    }
    setSection(next, id)
  }
  const followLocation = useRef(() => {})
  followLocation.current = () => {
    const route = readRoute()
    destination?.done()
    setDestination(null)
    if (route.section === 'canvas')
      run(async () => {
        if (route.id) await openCanvas(route.id)
        else await switchBoard(await initialBoard())
      })
    else navigate(route.section, route.id)
  }
  useEffect(() => {
    const back = () => followLocation.current()
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    if (section !== 'overview' && section !== 'project') return
    const reload = () => {
      void catalogData()
        .then(setCatalog)
        .catch(() => notify('读取画布列表失败'))
    }
    window.addEventListener('focus', reload)
    return () => window.removeEventListener('focus', reload)
  }, [section, notify])
  async function chooseDestination(title: string, ownerId?: string) {
    const entries = await catalogData()
    const choices = entries.boards.filter(
      (b) => !ownerId || ownerId === projectIdOf(b),
    )
    if (!choices.length) throw Error('请先在这张画布中新建画布页')
    if (choices.length === 1) return choices[0].id
    return new Promise<string | undefined>((resolve) =>
      setDestination({
        title,
        owner: ownerId,
        catalog: entries,
        done: resolve,
      }),
    )
  }
  function finishDestination(id?: string) {
    destination?.done(id)
    setDestination(null)
  }
  async function useSkill(skill: CanvasSkill) {
    const id = await chooseDestination('选择使用技能的画布页')
    if (!id) return
    const next = await openCanvas(id)
    setSkillChoice({ board: id, conversation: next.activeConversation, skill })
    setPanel('chat')
  }
  async function putOnCanvas(item: Capture) {
    if (item.scope === inbox) throw Error('请先选择所属画布')
    const target =
      isCanvas && session && item.scope === owner?.id
        ? session.board.id
        : await chooseDestination('选择目标画布页', item.scope)
    if (!target) return
    item = await collectionRequest<Capture>(capturePath(item.id, item.scope))
    const board = await initialBoard(target)
    if (!board || projectIdOf(board) !== item.scope)
      throw Error('没有找到目标画布页')
    let ed = editor
    if (!ed || target !== session?.board.id) {
      const ready = new Promise<Editor>((resolve, reject) => {
        const timeout = setTimeout(() => {
          mounted.current = null
          reject(Error('打开画布页超时，请重试'))
        }, 10000)
        mounted.current = (e) => {
          clearTimeout(timeout)
          resolve(e)
        }
      })
      await switchBoard(board)
      ed = await ready
    } else setSection('canvas', target)
    if (ed.getInstanceState().isReadonly) throw Error('当前画布页只读')
    const bounds = ed.getCurrentPageBounds(),
      center = ed.getViewportPageBounds().center
    const id = await placeCapture(
      ed,
      item,
      bounds ? { x: bounds.maxX + 150, y: center.y } : center,
    )
    const targetSession = activeSession.current
    if (targetSession?.board.id !== target)
      throw Error('当前画布页已切换，请重试')
    targetSession.change({ snapshot: ed.snapshot() })
    await targetSession.flush()
    setReading(null)
    setPanel(null)
    setCaptureId(null)
    setClip(undefined)
    requestAnimationFrame(() => {
      ed.select(id)
      focusShapes(ed, [id])
    })
  }
  function openSource(id: string) {
    if (!session) return
    const project = projectIdOf(session.board)
    run(async () => {
      const source = await collectionRequest<Capture>(capturePath(id, project))
      if (
        !activeSession.current ||
        projectIdOf(activeSession.current.board) !== project
      )
        return
      navigate(source.kind)
      if (source.kind === 'thought') setThoughtScope(project)
      else setScope(project)
      setCaptureId(id)
    })
  }
  function showProjectFinds() {
    if (!session) return
    navigate('find')
    setScope(projectIdOf(session.board))
    setCaptureId(null)
  }
  const run = (work: () => void | Promise<void>) => {
    void Promise.resolve()
      .then(work)
      .catch((e) => notify(e instanceof Error ? e.message : '操作失败'))
  }
  function createDialog(i?: number) {
    setTemplateIndex(i)
    setRename(i === undefined ? '未命名画布页' : templates[i].name)
    setPurpose(i === undefined ? '' : templates[i].description)
    setMenu(null)
    setModal('create')
  }
  function projectDialog(edit = false) {
    setRename(edit ? project?.title || '' : '')
    setPurpose(edit ? project?.description || '' : '')
    setModal(edit ? 'editProject' : 'createProject')
  }
  const [submitting, setSubmitting] = useState(false)
  const projectForm = modal === 'createProject' || modal === 'editProject'
  async function submitMetadata() {
    if (submitting) return
    setSubmitting(true)
    try {
      await storeMetadata()
    } finally {
      setSubmitting(false)
    }
  }
  async function storeMetadata() {
    const title = rename.trim(),
      description = cleanDescription(purpose)
    if (!title) return
    if (projectForm) {
      const next =
        modal === 'editProject' && project
          ? { ...project, title, description }
          : await createEmptyProject(title, description)
      if (modal === 'editProject') await saveProject(next)
      setCatalog(await catalogData())
      navigate('project', next.id)
    } else if (modal === 'create') {
      const id = (section === 'project' ? project : owner)?.id
      if (!id) throw Error('请先选择画布')
      const board = await persistNewCanvas(newBoard(title, description), id)
      await switchBoard(board, templateIndex)
    } else if (session) {
      session.change({ title, description })
      await session.flush()
      closeOverlays()
    }
  }
  function openPanel(next: Panel) {
    setPanel((current) => (current === next ? null : next))
    closeOverlays()
  }
  function selectTool(next: Tool) {
    if (!editor) return
    setPanel((current) => (current === 'files' ? null : current))
    editor.api.setActiveTool({ type: next })
    setTool(next)
    editor
      .getContainer()
      .querySelector<HTMLElement>('.excalidraw')
      ?.focus({ preventScroll: true })
  }
  function point() {
    const v = editor!.getViewportScreenBounds()
    return editor!.screenToPage({
      x: canvasWorkArea(editor!).centerX,
      y: v.center.y,
    })
  }
  function newMap() {
    if (!editor) return
    setPanel((p) => (p === 'chat' ? p : null))
    createMindMap(editor, '中心主题', point())
  }

  function scale(f: number) {
    if (!editor) return
    const b = editor.getViewportScreenBounds(),
      c = editor.getCamera(),
      z = Math.max(0.15, Math.min(4, c.z * f))
    editor.setCamera({
      x: c.x + (b.w / 2) * (1 / z - 1 / c.z),
      y: c.y + (b.h / 2) * (1 / z - 1 / c.z),
      z,
    })
  }
  async function attach(files: File[], at?: { x: number; y: number }) {
    if (!editor || editor.getInstanceState().isReadonly || !files.length) return
    setPanel((current) => (current === 'files' ? null : current))
    const center = at || point(),
      before = new Set(editor.getCurrentPageShapes().map((s) => s.id))
    for (const [i, f] of files.entries())
      await attachFile(editor, f, {
        x: center.x + i * 32,
        y: center.y + i * 36,
      })
    const ids = editor
      .getCurrentPageShapes()
      .filter((s) => !before.has(s.id))
      .map((s) => s.id)
    editor.select(...ids)
    notify('已添加 ' + files.length + ' 份文件')
  }
  async function openFile(file: File) {
    if (!editor) return
    const b = readBoardFile(await file.text(), file.name)
    const prepared = prepareCanvasSnapshot(
      b.snapshot as any,
      canvasPalette(editor, 'light'),
    )
    b.snapshot = {
      excalidraw: {
        version: 1,
        pageId: prepared.pageId,
        pages: prepared.pages,
        scenes: prepared.pageScenes,
        files: prepared.files,
      },
      ...(prepared.legacySnapshot
        ? { legacySnapshot: prepared.legacySnapshot }
        : {}),
    }
    await copyCanvas(b)
    notify('画布页已导入')
  }
  const showIntake = () => {
    setIntakeAt(undefined)
    closeOverlays()
    setModal('intake')
  }
  function useItem(item: PaletteItem, client?: Point) {
    if (!editor) return
    const at = client && editor.screenToPage(client)
    if (at)
      editor
        .getContainer()
        .querySelector<HTMLElement>('.excalidraw')
        ?.focus({ preventScroll: true })
    setMenu(null)
    setPanel((current) => (current === 'files' ? null : current))
    switch (item) {
      case 'note':
        addNote(editor, at ?? point())
        break
      case 'map':
        createMindMap(editor, '中心主题', at ?? point(), !at)
        break
      case 'image':
      case 'video':
      case 'file':
        fileAt.current = at
        if (filesInput.current) {
          filesInput.current.accept =
            item === 'image'
              ? 'image/*'
              : item === 'video'
                ? 'video/*,.mov,.m4v'
                : ''
          filesInput.current.click()
        }
        break
      case 'intake':
        setIntakeAt(at)
        setModal('intake')
        break
      default:
        if (
          at &&
          (item === 'rectangle' ||
            item === 'frame' ||
            item === 'arrow' ||
            item === 'text')
        )
          placeDrawing(editor, item, at)
        else selectTool(item)
    }
  }
  const openDocument = useCallback((id: string) => {
    setReading({ id: id.startsWith('shape:') ? id : 'shape:' + id })
    setMenu(null)
    setModal(null)
  }, [])
  return (
    <div
      data-section={section}
      className={'workspace' + (focus ? ' focus-mode' : '')}
      onPasteCapture={(e) => {
        if (
          !isCanvas ||
          !editor ||
          reading ||
          modal ||
          !(e.target instanceof Element) ||
          !e.target.closest('.canvas-engine,.empty-board') ||
          e.target.closest('input,textarea,[contenteditable=true]')
        )
          return
        const media = Array.from(e.clipboardData.files).filter((file) =>
          /^(image|video)\//.test(file.type),
        )
        if (!media.length) return
        e.preventDefault()
        e.stopPropagation()
        run(() => attach(media))
      }}
      onDragOver={(e) => {
        if (!isCanvas || reading || modal) return
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node))
          setDragging(false)
      }}
      onDropCapture={(e) => {
        if (!isCanvas || reading || modal || !e.dataTransfer.files.length)
          return
        e.preventDefault()
        e.stopPropagation()
        setDragging(false)
        const files = Array.from(e.dataTransfer.files)
        if (!editor) return
        const at = editor.screenToPage({ x: e.clientX, y: e.clientY })
        run(() =>
          files.length === 1 && files[0].name.endsWith('.thinkshaper')
            ? openFile(files[0])
            : attach(files, at),
        )
      }}
    >
      {session && (
        <Canvas
          key={session.board.id}
          session={session}
          backgroundColor={session.board.backgroundColor ?? defaultBackground}
          example={example}
          inactive={!isCanvas}
          onReady={ready}
          onDocument={openDocument}
          onRead={readObject}
          onError={notify}
        />
      )}
      {fatal && (
        <div className="boot" role="alert">
          {fatal}
        </div>
      )}
      {(!catalog.projects.length || (isCanvas && !editor)) && !fatal && (
        <div className="boot" role="status">
          {isCanvas ? '正在打开画布页…' : '正在打开工作空间…'}
        </div>
      )}
      {!isCanvas && defaultProject && (
        <WorkspaceShell
          section={section}
          navigate={navigate}
          thought={{
            projects: catalog.projects,
            scope: thoughtScope,
            setScope: setThoughtScope,
            detail: captureId,
            setDetail: setCaptureId,
            placed: putOnCanvas,
            onCreateProject: async (name) => {
              const created = await createEmptyProject(name)
              setCatalog(await catalogData())
              return created.id
            },
          }}
        >
          {section === 'find' && defaultProject && (
            <CaptureSpace
              key={section}
              scope={scope}
              setScope={setScope}
              current={defaultProject}
              detail={captureId}
              setDetail={setCaptureId}
              clip={clip}
              clearClip={() => setClip(undefined)}
              placed={putOnCanvas}
            />
          )}
          {catalog.projects.length > 0 &&
            (section === 'overview' || (section === 'project' && project)) && (
              <ShapeSpace
                key={section === 'project' ? project?.id : 'overview'}
                catalog={catalog}
                project={section === 'project' ? project : undefined}
                overview={() => navigate('overview')}
                openProject={(p) => navigate('project', p.id)}
                openCanvas={(id) =>
                  run(async () => {
                    await openCanvas(id)
                  })
                }
                createProject={() => projectDialog()}
                createCanvas={() => createDialog()}
                editProject={() => projectDialog(true)}
                showFinds={() => navigate('find')}
              />
            )}
          {section === 'skills' && (
            <SkillsPanel onUse={(skill) => run(() => useSkill(skill))} />
          )}
        </WorkspaceShell>
      )}
      {isCanvas && (
        <div className="top-left" data-popover>
          <div className="board-title floating">
            <button
              className="brand-link"
              aria-label="返回画布总览"
              onClick={() => navigate('overview')}
            >
              <span className="brand" aria-hidden="true">
                <Layers3 />
              </span>
              <span className="wordmark">ThinkShaper</span>
            </button>
            <i />
            <button
              className="parent-crumb"
              onClick={() => owner && navigate('project', owner.id)}
              title="查看所属画布"
            >
              {owner?.title}
            </button>
            <ChevronRight size={13} />
            <button
              className="canvas-menu-trigger"
              aria-label="画布页菜单"
              aria-expanded={menu === 'board'}
              onClick={() => setMenu(menu === 'board' ? null : 'board')}
            >
              <b>{session?.board.title}</b>
              <ChevronDown size={13} />
            </button>
          </div>
          {menu === 'board' && session && (
            <div className="menu floating">
              <small>当前画布页</small>
              <button onClick={() => owner && navigate('project', owner.id)}>
                <LayoutGrid />
                查看全部画布页
              </button>
              <button onClick={() => createDialog()}>
                <Plus />
                新建画布页
              </button>
              <button
                onClick={() => {
                  setRename(session.board.title)
                  setPurpose(session.board.description || '')
                  setModal('rename')
                  setMenu(null)
                }}
              >
                <FilePenLine />
                名称与描述
              </button>
              <button
                onClick={() =>
                  run(() =>
                    copyCanvas({
                      ...session.board,
                      id: newBoard().id,
                      title: session.board.title + ' 副本',
                      revision: 0,
                      snapshot: editor?.snapshot(),
                    }),
                  )
                }
              >
                <Copy />
                创建副本
              </button>
              <hr />
              <CanvasBackground session={session} />
              <hr />
              {window.thinkshaperDesktopKey && (
                <button
                  title="在本机 Agent 中继续"
                  onClick={() => {
                    openPanel('terminal')
                    void localAgent.refresh()
                  }}
                >
                  <Terminal />
                  连接外部终端
                </button>
              )}
              <button onClick={() => boardInput.current?.click()}>
                <FileInput />
                导入为画布页
              </button>
            </div>
          )}
        </div>
      )}
      <div className="top-right">
        {isCanvas && !!session?.board.conflicts?.length && (
          <button
            className="compact-action"
            onClick={() => {
              setPanel('files')
            }}
          >
            {session.board.conflicts.length} 处冲突
          </button>
        )}
      </div>
      {isCanvas && !focus && (
        <div className="workspace-nav product-rail floating">
          <ProductNavigation section={section} navigate={navigate} />
          <hr />
          <nav className="shape-nav" aria-label="工作区导航">
            <IconButton
              label="画布对话"
              icon={MessagesSquare}
              active={panel === 'chat'}
              action={() => openPanel('chat')}
            />
            <IconButton
              label="画布文件夹"
              icon={FolderOpen}
              active={panel === 'files'}
              action={() => openPanel('files')}
            />
          </nav>
          <hr className="utility-divider" />
          <SkillsNavigation section={section} navigate={navigate} />
        </div>
      )}
      {isCanvas && !focus && <ComponentRail active={tool} onUse={useItem} />}
      {isCanvas && !focus && chosen.length > 0 && editor && !menu && (
        <Selection
          key={JSON.stringify(chosen)}
          editor={editor}
          ids={chosen}
          open={readObject}
        />
      )}
      {isCanvas && (
        <ViewControls
          editor={editor}
          scale={scale}
          focus={focus}
          toggleFocus={() => {
            setFocus(!focus)
            closeOverlays()
          }}
        />
      )}
      {isCanvas && panel === 'terminal' && !focus && (
        <aside
          className="conversation floating terminal-panel"
          aria-label="外部终端"
        >
          <LocalAgentPanel agent={localAgent} close={() => setPanel(null)} />
        </aside>
      )}
      {destination && (
        <CanvasPicker
          catalog={destination.catalog}
          owner={destination.owner}
          title={destination.title}
          onPick={finishDestination}
          onClose={() => finishDestination()}
        />
      )}
      {isCanvas && panel === 'chat' && session && !focus && (
        <Conversation
          selectedSkill={
            skillChoice?.board === session.board.id &&
            skillChoice.conversation === session.activeConversation
              ? skillChoice.skill
              : null
          }
          clearSkill={() => setSkillChoice(null)}
          key={'chat-' + session.board.id + ':' + session.activeConversation}
          session={session}
          editor={editor}
          agent={agent}
          onClose={() => setPanel(null)}
          onDocument={openDocument}
          onNotice={notify}
        />
      )}
      {isCanvas && panel === 'files' && editor && session && !focus && (
        <FilePanel
          session={session}
          restore={(b) => run(() => copyCanvas(b))}
          key={'files-' + session.board.id}
          editor={editor}
          onAdd={newMap}
          onFinds={showProjectFinds}
          onPlace={putOnCanvas}
          onSource={openSource}
          onClose={() => setPanel(null)}
          onNotice={notify}
        />
      )}
      {isCanvas && reading && editor && session && (
        <Suspense fallback={null}>
          <ObjectDocument
            key={JSON.stringify(reading)}
            editor={editor}
            session={session}
            target={reading}
            onSource={openSource}
            onNavigate={(target) =>
              setReading({ ...target, canvas: reading.canvas, nested: true })
            }
            onReturn={() => {
              setReading(null)
              if (!reading.canvas) return
              const shape = editor.getShape(reading.id)
              if (!shape) return
              const svg = editor
                .getContainer()
                .querySelector<SVGSVGElement>(
                  '[data-mind-map="' + CSS.escape(shape.id) + '"]',
                )
              if (svg)
                requestAnimationFrame(() =>
                  svg.dispatchEvent(
                    new CustomEvent('thinkshaper:reveal-topic', {
                      detail: reading.topic,
                    }),
                  ),
                )
              else editor.select(shape.id)
            }}
          />
        </Suspense>
      )}
      {isCanvas && editor && count === 0 && panel !== 'files' && !focus && (
        <div className="empty-board">
          <span className="empty-glyph">
            <Layers3 />
          </span>
          <h1>从一个想法开始</h1>
          <p>双击添加便签，或将资料拖入画布。</p>
          <button onClick={showIntake}>
            <Sparkles size={15} />
            整理已有资料
          </button>
        </div>
      )}
      <input
        hidden
        ref={filesInput}
        type="file"
        multiple
        onChange={(e) => {
          const fs = Array.from(e.target.files || [])
          e.target.value = ''
          const at = fileAt.current
          fileAt.current = undefined
          run(() => attach(fs, at))
        }}
      />
      <input
        hidden
        ref={boardInput}
        type="file"
        accept=".thinkshaper,.json"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) run(() => openFile(f))
        }}
      />
      {modal === 'intake' && editor && owner && (
        <Intake
          at={intakeAt}
          project={owner}
          editor={editor}
          onClose={closeOverlays}
          onNotice={notify}
        />
      )}
      {(projectForm || modal === 'rename' || modal === 'create') && (
        <div className="veil">
          <form
            className="dialog floating metadata-dialog"
            role="dialog"
            aria-label={
              projectForm
                ? modal === 'createProject'
                  ? '新建画布'
                  : '画布信息'
                : modal === 'create'
                  ? '新建画布页'
                  : '画布页信息'
            }
            onSubmit={(e) => {
              e.preventDefault()
              run(submitMetadata)
            }}
          >
            <header>
              <strong>
                {projectForm
                  ? modal === 'createProject'
                    ? '新建画布'
                    : '画布信息'
                  : modal === 'create'
                    ? '新建画布页'
                    : '画布页信息'}
              </strong>
              <button
                type="button"
                className="icon"
                onClick={closeOverlays}
                title="关闭"
              >
                <X />
              </button>
            </header>
            {modal === 'create' && (
              <label className="template-option">
                从模板开始
                <select
                  aria-label="画布页模板"
                  value={templateIndex ?? ''}
                  onChange={(e) => {
                    const index =
                      e.target.value === '' ? undefined : Number(e.target.value)
                    const old =
                      templateIndex === undefined
                        ? undefined
                        : templates[templateIndex]
                    const next =
                      index === undefined ? undefined : templates[index]
                    if (rename === (old?.name || '未命名画布页'))
                      setRename(next?.name || '未命名画布页')
                    if (purpose === (old?.description || ''))
                      setPurpose(next?.description || '')
                    setTemplateIndex(index)
                  }}
                >
                  <option value="">空白画布页</option>
                  {templates.map((t, i) => (
                    <option value={i} key={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label htmlFor="board-name">名称</label>
            <input
              id="board-name"
              autoFocus
              aria-label={projectForm ? '画布名称' : '画布页名称'}
              value={rename}
              maxLength={96}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setRename(e.target.value)}
            />
            <label htmlFor="board-purpose">描述</label>
            <textarea
              id="board-purpose"
              aria-label={projectForm ? '画布描述' : '画布页描述'}
              placeholder={
                projectForm ? '这张画布用来整理什么？' : '这一页用来做什么？'
              }
              maxLength={descriptionLimit}
              rows={2}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
            />
            <button className="solid" disabled={!rename.trim() || submitting}>
              {modal === 'createProject'
                ? '创建画布'
                : modal === 'create'
                  ? '创建画布页'
                  : '保存'}
            </button>
          </form>
        </div>
      )}
      {dragging && (
        <div className="drop-hint">
          <FileInput />
          松开放入画布
        </div>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button title="关闭提示" onClick={() => setNotice('')}>
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  )
}
