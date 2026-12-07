import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Layers3,
  ChevronDown,
  Plus,
  FolderOpen,
  FileInput,
  MessagesSquare,
  Sparkles,
  Hand,
  ListTree,
  X,
  FilePenLine,
  LayoutGrid,
  Copy,
} from 'lucide-react'
import { useLocalAgent } from './use-local-agent'
import { useCanvasAgent } from './use-canvas-agent'
import { ViewControls } from './ViewControls'
import { Canvas } from './Canvas'
import {
  BoardSession,
  initialBoard,
  newBoard,
  getBoard,
  readBoardFile,
  type Board,
} from './boards'
import {
  addMap,
  addMarkdownFile,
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
import { Library, templates } from './Library'
import { Conversation } from './Conversation'
import { Intake } from './Intake'
import { FilePanel } from './FilePanel'
import { Outline } from './Outline'
import { Selection } from './Selection'
import { ObjectDocument, type DocumentTarget } from './ObjectDocument'
import {
  ComponentRail,
  type PaletteItem,
  type DrawingTool,
} from './ComponentRail'
import { placeDrawing, type Point } from './canvas-commands'
type Panel = 'chat' | 'files' | 'outline' | null
type Modal = 'library' | 'intake' | 'rename' | 'create' | null
type Tool = DrawingTool | 'selection' | 'hand'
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
    [menu, setMenu] = useState<'board' | null>(null),
    [documentId, setDocumentId] = useState<string | null>(null)
  const [tool, setTool] = useState<Tool>('selection'),
    [zoom, setZoom] = useState(100),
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
    setReading({ id: id.startsWith('shape:') ? id : 'shape:' + id, topic, canvas: true })
  }, [])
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
    void initialBoard()
      .then((b) => {
        setFatal('')
        setExample(!b.snapshot)
        setSession(new BoardSession(b))
      })
      .catch(() =>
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
    let lastTool = '',
      lastZoom = 0
    const view = () => {
      const value = Math.round(editor.getZoomLevel() * 100)
      const active = editor.api.getAppState().activeTool.type
      if (lastZoom !== value) {
        lastZoom = value
        setZoom(value)
      }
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
    if (!session) return
    await session.flush()
    seed.current = i
    setEditor(null)
    setExample(false)
    setReading(null)
    setDocumentId(null)
    closeOverlays()
    setSession(new BoardSession(b))
  }
  const run = (work: () => void | Promise<void>) => {
    void Promise.resolve()
      .then(work)
      .catch((e) => notify(e instanceof Error ? e.message : '操作失败'))
  }
  function createDialog(i?: number) {
    setTemplateIndex(i)
    setRename(i === undefined ? '未命名画布' : templates[i].name)
    setPurpose(i === undefined ? '' : templates[i].description)
    setMenu(null)
    setModal('create')
  }
  function openLibrary() {
    setMenu(null)
    if (session)
      run(async () => {
        await session.flush()
        setModal('library')
      })
  }
  function openPanel(next: Panel, id: string | null = null) {
    setDocumentId(id)
    setPanel((current) => (current === next && !id ? null : next))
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
    if (!editor || !files.length) return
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
    prepareCanvasSnapshot(b.snapshot as any, canvasPalette(editor, 'light'))
    await switchBoard(b)
    notify('画布已导入')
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
      case 'document':
        addMarkdownFile(editor, at ?? point())
        break
      case 'file':
        fileAt.current = at
        filesInput.current?.click()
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
    setDocumentId(id.startsWith('shape:') ? id : 'shape:' + id)
    setPanel('files')
    setMenu(null)
    setModal(null)
  }, [])
  return (
    <div
      className={'workspace' + (focus ? ' focus-mode' : '')}
      onDragOver={(e) => {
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
        if (!e.dataTransfer.files.length) return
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
          example={example}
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
      {!editor && !fatal && (
        <div className="boot" role="status">
          正在打开画布…
        </div>
      )}
      <div className="top-left" data-popover>
        <button
          className="board-title floating"
          aria-expanded={menu === 'board'}
          onClick={() => setMenu(menu === 'board' ? null : 'board')}
        >
          <span className="brand" aria-hidden="true">
            <Layers3 />
          </span>
          <span className="wordmark">ThinkShaper</span>
          <i />
          <b>{session?.board.title || '画布'}</b>
          <ChevronDown size={13} />
        </button>
        {menu === 'board' && session && (
          <div className="menu floating">
            <small>当前画布</small>
            <button onClick={openLibrary}>
              <LayoutGrid />
              我的画布
            </button>
            <button onClick={() => createDialog()}>
              <Plus />
              新建空白画布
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
                  switchBoard({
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
            <button onClick={() => boardInput.current?.click()}>
              <FileInput />
              导入画布文件
            </button>
          </div>
        )}
      </div>
      <div className="top-right">
        {!!session?.board.conflicts?.length && (
          <button
            className="compact-action"
            onClick={() => {
              setDocumentId(null)
              setPanel('files')
            }}
          >
            {session.board.conflicts.length} 处冲突
          </button>
        )}
      </div>
      {!focus && (
        <nav className="workspace-nav floating" aria-label="工作区导航">
          <IconButton label="我的画布" icon={LayoutGrid} action={openLibrary} />
          <hr />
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
          <IconButton
            label="画布大纲"
            icon={ListTree}
            active={panel === 'outline'}
            action={() => openPanel('outline')}
          />
        </nav>
      )}
      {!focus && <ComponentRail active={tool} onUse={useItem} />}
      {!focus && chosen.length > 0 && editor && !menu && (
        <Selection
          editor={editor}
          ids={chosen}
          open={readObject}
        />
      )}
      <ViewControls
        editor={editor}
        zoom={zoom}
        scale={scale}
        focus={focus}
        toggleFocus={() => {
          setFocus(!focus)
          closeOverlays()
        }}
      />
      {panel === 'chat' && session && !focus && (
        <Conversation
          localAgent={localAgent}
          key={'chat-' + session.board.id}
          session={session}
          editor={editor}
          agent={agent}
          onClose={() => setPanel(null)}
          onIntake={showIntake}
        />
      )}
      {panel === 'outline' && editor && !focus && (
        <Outline
          editor={editor}
          onClose={() => setPanel(null)}
          onAdd={newMap}
        />
      )}
      {panel === 'files' && editor && session && !focus && (
        <FilePanel
          session={session}
          restore={(b) => run(() => switchBoard(b))}
          key={session?.board.id + String(documentId)}
          editor={editor}
          initialId={documentId}
          onRead={(id) => setReading({id})}
          onClose={() => setPanel(null)}
          onNotice={notify}
        />
      )}
      {reading && editor && session && <ObjectDocument key={JSON.stringify(reading)}
        editor={editor} session={session} target={reading} onNavigate={(target) => setReading({...target, canvas: reading.canvas, nested: true})}
        onReturn={() => {
          setReading(null)
          if (!reading.canvas) return
          const shape = editor.getShape(reading.id)
          if (!shape) return
          const svg = editor.getContainer().querySelector<SVGSVGElement>('[data-mind-map="' + CSS.escape(shape.id) + '"]')
          if (svg) requestAnimationFrame(() => svg.dispatchEvent(new CustomEvent('thinkshaper:reveal-topic', { detail: reading.topic })))
          else editor.select(shape.id)
        }} />}
      {editor && count === 0 && panel !== 'files' && !focus && (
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
      {modal === 'library' && session && (
        <Library
          active={session.board.id}
          onClose={closeOverlays}
          onCreate={createDialog}
          onOpen={(id) =>
            run(async () => {
              if (id === session.board.id) {
                closeOverlays()
                return
              }
              const board = await getBoard(id)
              if (board) await switchBoard(board)
            })
          }
          onImport={() => boardInput.current?.click()}
        />
      )}
      {modal === 'intake' && editor && (
        <Intake
          at={intakeAt}
          editor={editor}
          onClose={closeOverlays}
          onNotice={notify}
        />
      )}
      {(modal === 'rename' || modal === 'create') && session && (
        <div className="veil">
          <form
            className="dialog floating metadata-dialog"
            role="dialog"
            aria-label={modal === 'create' ? '新建画布' : '画布信息'}
            onSubmit={(e) => {
              e.preventDefault()
              if (rename.trim()) {
                if (modal === 'create')
                  run(() =>
                    switchBoard(
                      newBoard(rename.trim(), purpose),
                      templateIndex,
                    ),
                  )
                else {
                  session.change({
                    title: rename.trim(),
                    description: cleanDescription(purpose),
                  })
                  closeOverlays()
                }
              }
            }}
          >
            <header>
              <strong>{modal === 'create' ? '新建画布' : '画布信息'}</strong>
              <button
                type="button"
                className="icon"
                onClick={closeOverlays}
                title="关闭"
              >
                <X />
              </button>
            </header>
            <label htmlFor="board-name">名称</label>
            <input
              id="board-name"
              autoFocus
              aria-label="画布名称"
              value={rename}
              maxLength={96}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setRename(e.target.value)}
            />
            <label htmlFor="board-purpose">描述</label>
            <textarea
              id="board-purpose"
              aria-label="画布描述"
              placeholder="这张画布用来做什么？留空时按内容生成。"
              maxLength={descriptionLimit}
              rows={2}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
            />
            <button className="solid" disabled={!rename.trim()}>
              {modal === 'create' ? '创建画布' : '保存'}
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
