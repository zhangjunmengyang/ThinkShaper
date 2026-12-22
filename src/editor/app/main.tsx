import { ProjectMenus } from './menus'
import { useProject, usePanelSelection } from './use-project'
import { cardRect, reduced, isLive, type Reading, type Passage } from '../resources/reader'
import { nativeMarkdown } from '../../core/outline.mjs'
import { useState, useRef, useEffect, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronDown,
  Undo2,
  Redo2,
  Search,
  Ellipsis,
  ArrowLeft,
  FileText,
  CodeXml,
  Copy,
  X,
  Plus,
  ArrowUpRight,
  MoveRight,
  Scan,
} from 'lucide-react'
import { item, type Item, type Kind } from '../../core/types'
import { isDiagramUpload, diagramUploadExtensions } from '../../core/outline.mjs'
import { capabilities } from '../../hosts/index'
import { FilePicker, Focus, Finder, Dialog } from './dialogs'
import { Titles, Title, type Naming } from '../ui/title'
import { SourceDialog, canMap, canImport, type SourceRequest, type SourceControl } from './sources'
import { fileItem, type Insertion } from '../canvas/insert'
import { Scene } from '../canvas/scene'
import type { WireSelection } from '../canvas/wires'
import '../styles/index.css'

import { TransferDialog, type Transfer } from './transfer'
import { createNavigation } from '../canvas/navigation'
function App() {
  const navigation = useMemo(
    () => createNavigation((id) => cardRect(id)?.getBoundingClientRect(), reduced),
    [],
  )
  const [pageId, go] = useState('root'),
    [selected, select] = useState<string[]>([]),
    [wire, pickWire] = useState<WireSelection>()
  const [hand, tool] = useState(false)
  const [menu, show] = useState(''),
    [naming, name] = useState<Naming>(),
    [adding, insert] = useState<Item>(),
    [replacement, replaceAt] = useState<string>(),
    [focus, setReading] = useState<Reading>()
  const [status, message] = useState('')
  const { snap, active, apply, doAction, fault, busy, tags, showDiff } = useProject(pageId, message)
  const [reveal, target] = useState<{ id: string; command?: string }>()
  const all = useMemo(() => new Map(snap?.doc.nodes.map((n) => [n.id, n])), [snap])
  const kids = useMemo(() => Map.groupBy(snap?.doc.nodes || [], (n) => n.parent), [snap])
  const page = all.get(pageId) || all.get('root')
  function read(id?: string) {
    setReading(id ? { id } : undefined)
  }
  const focusNode = focus ? all.get(focus.id) : undefined
  const [passage, cite] = useState<Passage>()
  function quote(p?: Passage) {
    if (p && (selected.length !== 1 || selected[0] !== p.id)) select([p.id])
    if (
      passage?.id !== p?.id ||
      passage?.quote !== p?.quote ||
      passage?.line !== p?.line ||
      passage?.page !== p?.page
    )
      cite(p)
  }
  useEffect(() => {
    if (focus) cite(undefined)
  }, [focus])
  const one = selected.length === 1 ? all.get(selected[0]) : null
  useEffect(() => {
    if (passage && passage.id !== one?.id) cite(undefined)
  }, [one, passage])
  const excerpt = passage && passage.id === one?.id ? passage : undefined
  const locationOf = (n: Item, p?: Passage) =>
    (n.path || n.title) + (p?.line ? '#L' + p.line : p?.page ? '#page=' + p.page : '')
  async function saveQuote() {
    if (!one || !excerpt) return
    const n = {
      ...item('note', pageId),
      anchor: excerpt,
      source: locationOf(one, excerpt).slice(0, 2048),
      title: excerpt.quote.split('\n')[0].slice(0, 45),
      body: excerpt.quote
        .split('\n')
        .map((l) => '> ' + l)
        .join('\n'),
    }
    try {
      await apply([{ op: 'add', node: n }])
      show('')
      locate(n.id)
    } catch {}
  }
  function jump(p: Passage) {
    const n = all.get(p.id)
    if (!n) {
      message('引用的原件已移除')
      return
    }
    find(n, p.line, p)
  }
  const [typing, setTyping] = useState(false)
  const [transfer, exchange] = useState<Transfer>()
  const canvasFile = useRef<HTMLInputElement>(null)
  const upload = useRef<HTMLInputElement>(null)
  const [source, openSource] = useState<SourceRequest>()
  const dirty = !!naming || !!adding || typing || !!source || !!transfer
  const changed = useMemo(
    () => new Set(showDiff ? snap?.changed.map((x) => x.id) : []),
    [showDiff, snap],
  )
  useEffect(() => {
    if (!snap) return
    if (!all.has(pageId)) go('root')
    if (selected.some((id) => !all.has(id))) select((old) => old.filter((id) => all.has(id)))
  }, [snap])
  usePanelSelection(pageId, selected, dirty, snap, excerpt, wire)
  useEffect(() => {
    const t = setTimeout(() => message(''), 3200)
    return () => clearTimeout(t)
  }, [status])
  function setPage(id: string) {
    if (page && id !== page.id && all.has(id)) navigation.visit(page, all.get(id)!)
    go(id)
    pickWire(undefined)
    select([])
    target(undefined)
    read(undefined)
    show('')
    tool(false)
  }
  function create(kind: Kind, parent?: string, pos?: { x: number; y: number }) {
    show('')
    const n = item(kind, parent || pageId)
    if (kind === 'topic' && parent && all.has(parent)) {
      tool(false)
      target({ id: parent, command: 'child' })
      return
    }
    if (pos) Object.assign(n, pos)
    tool(false)
    pickWire(undefined)
    select([])
    replaceAt(undefined)
    insert(n)
  }
  const inserting: Insertion | undefined = adding && {
    node: adding,
    async finish(node, child, blur) {
      // A fresh independent ID can be appended after an unrelated edit. Keep
      // the draft if the canvas changes during the write or the page is gone.
      if (node) {
        if (replacement) {
          const set = node.kind === 'file' ? { path: node.path } : { url: node.url }
          await apply([{ op: 'update', id: node.id, set }], replacement)
        } else await apply([{ op: 'add', node }])
        if (!blur) {
          select([node.id])
          if (child) target({ id: node.id, command: 'child' })
          else if (node.kind === 'file') target({ id: node.id })
        }
      }
      insert((current) => (current === adding ? undefined : current))
    },
  }
  function choose(ids: string[]) {
    if (ids.length > 500) {
      message('每次最多选择 500 项，请缩小范围')
      return
    }
    select(ids)
  }
  function remove(ids: string[]) {
    const roots = ids.filter((id) => {
      let n = all.get(id)
      if (!n || n.id === 'root' || n.id === pageId) return false
      while (n?.parent) {
        if (ids.includes(n.parent)) return false
        n = all.get(n.parent)
      }
      return true
    })
    if (!roots.length) return
    if (
      roots.some((id) => kids.has(id)) &&
      !confirm('同时删除所选对象的全部子项？引用的文件会保留。可撤销。')
    )
      return
    void apply(roots.map((id) => ({ op: 'remove', id, recursive: true })))
      .then(() => select([]))
      .catch(() => {})
  }
  function alter(n: Item) {
    show('')
    read(undefined)
    setReading({ id: n.id, mode: n.kind === 'file' ? 'annotation' : 'body' })
  }
  function rename(node: Item, place: Naming['place'] = 'card') {
    show('')
    name({ node, place, etag: active.current!.etag })
  }
  const titles = useMemo(
    () => ({
      current: naming,
      begin: rename,
      save: apply,
      end: (target: Naming) => name((old) => (old === target ? undefined : old)),
    }),
    [naming],
  )
  function uploadMap(file?: File) {
    if (!file || !capabilities.files) return
    show('')
    openSource({
      action: 'convert',
      n: { ...item('file', pageId), path: file.name, title: file.name },
      file,
    })
  }
  useEffect(() => {
    if (!capabilities.files) return
    function drag(e: DragEvent) {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      if (
        e.type !== 'drop' ||
        document.querySelector('dialog[open],.live-reader[popover]') ||
        dirty
      )
        return
      const files = Array.from(e.dataTransfer.files)
      const f = files[0]
      if (!f) return
      show('')
      if (files.length === 1 && /\.canvas$/i.test(f.name)) exchange({ kind: 'import', file: f })
      else if (files.length === 1 && isDiagramUpload(f.name)) uploadMap(f)
      else exchange({ kind: 'files', paths: files.map((f) => f.name) })
    }
    window.addEventListener('dragover', drag)
    window.addEventListener('drop', drag)
    return () => {
      window.removeEventListener('dragover', drag)
      window.removeEventListener('drop', drag)
    }
  }, [dirty, pageId])
  function locate(id: string, focus = false) {
    select([id])
    target({ id, command: focus ? 'focus' : undefined })
  }
  const sourceAction: SourceControl = (n, action) => {
    show('')
    read(undefined)
    tool(false)
    if (action === 'markdown') {
      setReading({ id: n.id, mode: 'source' })
      return
    }
    if (action === 'toggle') {
      const linked = !!active.current?.sources?.[n.id]
      const document = n.kind === 'map' && n.view !== 'document'
      const view = linked ? null : n.kind === 'map' ? (document ? 'document' : null) : 'map'
      void apply([{ op: 'update', id: n.id, set: { view } }])
        .then(() => {
          locate(n.id, !document && !linked)
          if (view === 'map' && n.kind === 'file') message('编辑分支会同步到 ' + n.path)
        })
        .catch(() => {})
    } else openSource({ n, action })
  }
  function view(n: Item) {
    if (canImport(n)) {
      sourceAction(n, 'convert')
      return
    }
    if (n.view === 'document') {
      read(n.id)
      return
    }
    if (n.kind === 'board') setPage(n.id)
    else if (n.kind === 'map' || n.kind === 'topic') target({ id: n.id, command: 'focus' })
    else read(n.id)
  }
  function find(n: Item, line?: number, anchor?: Passage) {
    let owner: Item | undefined = n
    while (owner?.kind === 'topic') owner = all.get(owner.parent!)
    if (n.kind === 'topic' && owner?.view === 'document') {
      sourceAction(owner, 'markdown')
      return
    }
    if (n.kind === 'board') {
      setPage(n.id)
      return
    }
    let p = all.get(n.parent!)
    while (p && p.kind !== 'board') p = all.get(p.parent!)
    setPage(p?.id || 'root')
    select([n.id])
    target({ id: n.id })
    if (line || anchor) {
      const reading = { id: n.id, line, page: anchor?.page, quote: anchor?.quote }
      setReading(reading)
    }
  }
  function pick(n: Item, multi: boolean) {
    select((s) =>
      n.kind === 'topic' && s.length === 1 && all.get(s[0])?.kind === 'map'
        ? [n.id]
        : multi
          ? s.includes(n.id)
            ? s.filter((id) => id !== n.id)
            : [...s.slice(-499), n.id]
          : s.length === 1 && s[0] === n.id
            ? []
            : [n.id],
    )
  }
  function copy(ids = selected) {
    const value = ids
      .map((k) => {
        const n = all.get(k)
        return n
          ? '[' +
              n.id +
              '] ' +
              n.title +
              (excerpt?.id === n.id
                ? ' (' + locationOf(n, excerpt) + ')\n' + excerpt.quote
                : n.path
                  ? ' (' + n.path + ')'
                  : '')
          : ''
      })
      .join('\n')
    navigator.clipboard
      .writeText(value)
      .then(() => message('已复制选区'))
      .catch(() => message('剪贴板不可用'))
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.isComposing ||
        e.keyCode === 229 ||
        e.defaultPrevented ||
        document.querySelector('.context-menu') ||
        !snap ||
        document.querySelector('dialog[open],.live-reader[popover]') ||
        (e.target as Element)?.closest('input,textarea')
      )
        return
      const cmd = e.metaKey || e.ctrlKey
      if (cmd && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        const act = e.shiftKey ? 'redo' : 'undo'
        if (snap[act]) doAction([], act)
      } else if (cmd && (e.key === 'f' || e.key === 'k')) {
        e.preventDefault()
        show('search')
      } else if (e.key === '?' && !cmd) {
        e.preventDefault()
        show('help')
      } else if (e.key === 'Escape') {
        if (!selected.length && page?.parent && !menu && !hand) {
          setPage(page.parent)
          return
        }
        select([])
        show('')
        tool(false)
      } else if (!(e.target as Element)?.closest('button:not(.branch-name),a')) {
        const k = e.key
        if ((k === 'Backspace' || k === 'Delete') && selected.length) {
          e.preventDefault()
          if (!e.repeat) remove(selected)
          return
        }
        if (k === 'F2' && one) {
          e.preventDefault()
          rename(one)
          return
        }
        if (e.key === 'Enter' && one) {
          e.preventDefault()
          view(one)
        }
        if (e.key === 'n' && !cmd && !e.repeat) {
          e.preventDefault()
          create('note')
        }
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!snap || !page) return <main className="loading">{fault || '正在打开画布…'}</main>
  const acts = {
    source: sourceAction,
    jump,
    choose,
    remove,
    copy,
    clear: () => select([]),
    select: pick,
    edit: alter,
    rename: (n: Item) => rename(n),
    replace: (n: Item) => {
      replaceAt(snap.etag)
      select([])
      insert(n)
    },
    read,
    focus: view,
    add: create,
    apply: doAction,
  }
  let treeRoot = one
  while (treeRoot?.kind === 'topic') treeRoot = all.get(treeRoot.parent!)
  const activeMap = treeRoot?.kind === 'map' && treeRoot.view !== 'document' ? treeRoot : undefined
  const addTo = one && one.view !== 'document' && ['topic', 'map'].includes(one.kind) ? one : null
  return (
    <Titles.Provider value={titles}>
      {capabilities.files && (
        <input
          ref={upload}
          hidden
          type="file"
          aria-label="选择导图文件"
          accept={diagramUploadExtensions.join(',')}
          onChange={(e) => {
            uploadMap(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      )}
      <input
        hidden
        type="file"
        accept=".canvas"
        aria-label="选择 JSON Canvas 文件"
        ref={canvasFile}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) {
            show('')
            exchange({ kind: 'import', file })
          }
          e.target.value = ''
        }}
      />
      {transfer && (
        <TransferDialog
          page={page}
          mode={transfer}
          etag={snap.etag}
          close={() => exchange(undefined)}
          locate={locate}
          apply={apply}
        />
      )}
      <header>
        {page.parent && (
          <button title="上一级" onClick={() => setPage(page.parent!)}>
            <ArrowLeft />
          </button>
        )}
        {naming?.place === 'page' ? (
          <Title place="page" node={page} />
        ) : (
          <button className="crumb" onClick={() => show('boards')} title="切换画布">
            <span>{page.title}</span>
            <ChevronDown size={14} />
          </button>
        )}
        <i />
        {busy && (
          <span role="status" className="saving">
            保存中…
          </span>
        )}
        <div className="undo">
          <button disabled={!snap.undo} title="撤销" onClick={() => doAction([], 'undo')}>
            <Undo2 />
          </button>
          <button disabled={!snap.redo} title="重做" onClick={() => doAction([], 'redo')}>
            <Redo2 />
          </button>
        </div>
        <button title="查找" onClick={() => show('search')}>
          <Search />
        </button>
        <button title="更多" onClick={() => show('more')}>
          <Ellipsis />
        </button>
      </header>
      <Scene
        navigation={navigation}
        key={page.id}
        page={page}
        reading={focus}
        naming={naming?.place === 'card' ? naming.node.id : undefined}
        inserting={adding?.kind === 'file' && capabilities.files ? undefined : inserting}
        snapshot={snap}
        all={all}
        dirty={setTyping}
        save={apply}
        childrenByParent={kids}
        tags={tags}
        hand={hand}
        pan={tool}
        actions={acts}
        notice={message}
        selected={selected}
        wire={wire}
        pickWire={pickWire}
        reveal={reveal}
        changes={changed}
      >
        {(controls) =>
          selected.length > 0 &&
          !naming && (
            <div className="selection glass">
              <button className="selection-text" title="查看选区" onClick={() => show('selection')}>
                <span>{excerpt ? '已选原文' : '已选 ' + selected.length + ' 项'}</span>
              </button>
              {one && (
                <>
                  <button title={addTo ? '聚焦分支' : '展开所选'} onClick={() => view(one)}>
                    {addTo ? <Scan /> : <ArrowUpRight />}
                  </button>
                  {one.kind === 'map' && (
                    <button
                      title="编辑 Markdown 源码"
                      onClick={() => sourceAction(one, 'markdown')}
                    >
                      <CodeXml />
                    </button>
                  )}
                  {activeMap && (
                    <button title="显示为文档" onClick={() => sourceAction(activeMap, 'toggle')}>
                      <FileText />
                    </button>
                  )}
                </>
              )}
              {controls}
              {addTo && (
                <button title="添加子分支" onClick={() => create('topic', addTo.id)}>
                  <Plus />
                </button>
              )}
              <button
                title="移动到其他画布"
                onClick={() => show('move')}
                disabled={selected.some((id) => id === 'root' || all.get(id)?.kind === 'topic')}
              >
                <MoveRight />
              </button>
              <button title="复制选区" onClick={() => copy()}>
                <Copy />
              </button>
              <button title="取消选择" onClick={() => select([])}>
                <X />
              </button>
            </div>
          )
        }
      </Scene>
      {(fault || status) && (
        <div className="toast" role="status">
          {fault || status}
        </div>
      )}
      {source && (
        <SourceDialog
          request={source}
          snapshot={snap}
          save={apply}
          select={(id) => locate(id, source.action === 'convert')}
          close={() => openSource(undefined)}
        />
      )}
      {inserting && inserting.node.kind === 'file' && capabilities.files && (
        <FilePicker
          close={() => insert(undefined)}
          add={(path) => inserting.finish(fileItem(inserting.node, path), false, false)}
        />
      )}
      {focus && focusNode && !isLive(focusNode) && (
        <Focus
          key={focus.id}
          reading={focus}
          quote={quote}
          dirty={setTyping}
          save={apply}
          etag={snap.etag}
          markdown={
            focusNode.kind === 'map' && !snap.sources?.[focusNode.id] && focus.mode !== 'body'
              ? nativeMarkdown(snap.doc, focusNode)
              : undefined
          }
          external={
            (focus.mode !== 'body' && !!snap.sources?.[focusNode.id]) ||
            (focusNode.kind === 'file' && canMap(focusNode))
          }
          n={focusNode}
          showMap={
            canMap(focusNode) || focusNode.view === 'document'
              ? () => sourceAction(focusNode, 'toggle')
              : undefined
          }
          tag={tags[focusNode.id]}
          hide={() => read(undefined)}
        />
      )}
      {['search', 'boards'].includes(menu) && (
        <Finder doc={snap.doc} hide={() => show('')} go={find} boards={menu === 'boards'} />
      )}
      {menu === 'move' && (
        <Finder
          doc={snap.doc}
          hide={() => show('')}
          boards
          go={(dest) => {
            void apply(selected.map((id) => ({ id, op: 'update', set: { parent: dest.id } })))
              .then(() => setPage(dest.id))
              .catch(() => show(''))
          }}
        />
      )}
      {menu === 'selection' && (
        <Dialog label="选区" hide={() => show('')}>
          <div className="results">
            {selected.map((id) => {
              const n = all.get(id)
              return (
                n && (
                  <div className="selection-item" key={id}>
                    <small>{locationOf(n, excerpt)}</small>
                    <p>{excerpt?.quote || n.body.slice(0, 220) || n.title}</p>
                  </div>
                )
              )
            })}
          </div>
          <div className="actions">
            {excerpt && (
              <>
                <button onClick={() => jump(excerpt)}>回到原文</button>
                <button onClick={saveQuote}>存为引用</button>
              </>
            )}
            <button
              className="primary"
              onClick={() => {
                copy()
                show('')
              }}
            >
              复制选区
            </button>
          </div>
        </Dialog>
      )}
      <ProjectMenus
        {...{
          menu,
          show,
          snap,
          all,
          page,
          kids,
          find,
          rename,
          create,
          exchange,
          doAction,
          upload,
          canvasFile,
        }}
      />
    </Titles.Provider>
  )
}
createRoot(document.getElementById('app')!).render(<App />)
