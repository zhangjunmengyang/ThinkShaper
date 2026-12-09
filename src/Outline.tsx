import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { ChevronRight, Circle, FileText, Film, Folder, FolderOpen, Image, Info, Network, Search, Square } from 'lucide-react'
import type { Editor } from './canvas/canvas-engine'
import type { Topic } from './canvas/canvas-mind-map'
import type { Entry } from './files'

type Row = { key: string; parent?: string; name: string; entry: Entry; topic?: Topic }
const icons = { note: FileText, file: FileText, folder: Folder, map: Network, image: Image, video: Film, shape: Square }

function buildTree(items: Entry[], editor: Editor) {
  const rows = new Map<string, Row>(), children = new Map<string | undefined, Row[]>()
  const paths = new Map(items.map(e => [e.path,e.id]))
  function add(row: Row) {
    rows.set(row.key, row)
    const siblings = children.get(row.parent)
    if (siblings) siblings.push(row)
    else children.set(row.parent,[row])
  }
  for (const entry of items) {
    const parentPath = entry.path.slice(0,Math.max(0,entry.path.lastIndexOf('/')))
    add({key:entry.id, parent:paths.get(parentPath), name:entry.name, entry})
    if (entry.kind !== 'map') continue
    const topics = editor.getShape(entry.id)?.props.topics as Topic[] | undefined
    const root = topics?.find(t => !t.parent)
    for (const topic of topics ?? []) {
      if (!topic.parent) continue
      add({key:entry.id+'/'+topic.id, parent:topic.parent === root?.id ? entry.id : entry.id+'/'+topic.parent,
        name:topic.title, entry, topic})
    }
  }
  // Canvas z-order changes on pickup. Keep directory order stable while leaving
  // sibling topics in the author's outline order.
  for (const siblings of children.values()) {
    if (!siblings[0].topic) siblings.sort((a,b) =>
      Number(b.entry.kind === 'folder') - Number(a.entry.kind === 'folder') || a.name.localeCompare(b.name,'zh'))
  }
  return { rows, children }
}

export function Outline({ items, editor, boardId, selected, onRead, onInfo, onMenu, sources }: {
  sources?:(query:string)=>React.ReactNode
  items: Entry[]; editor: Editor; boardId: string; selected: string | null
  onRead: (id: string, topic?: string) => void; onInfo: (entry: Entry) => void
  onMenu: (entry: Entry, event: MouseEvent) => void
}) {
  const tree = useMemo(() => buildTree(items,editor),[items,editor])
  const storageKey = 'thinkshaper:file-tree:' + boardId
  const [expanded,setExpanded] = useState<Record<string,boolean>>(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey) || '{}') ?? {} } catch { return {} }
  })
  const [query,setQuery] = useState(''), [searchFolds,setSearchFolds] = useState<Record<string,boolean>>({})
  useEffect(() => {
    try { sessionStorage.setItem(storageKey, JSON.stringify(expanded)) } catch { /* In-memory view state still works. */ }
  },[expanded,storageKey])
  const matches = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    if (!term) return
    const keep = new Set<string>()
    for (const item of tree.rows.values()) {
      if (![item.name, ...(item.topic ? [] : [item.entry.path,item.entry.description])].some(s => s.toLocaleLowerCase().includes(term))) continue
      let row: Row | undefined = item
      while (row && !keep.has(row.key)) {
        keep.add(row.key)
        row = row.parent ? tree.rows.get(row.parent) : undefined
      }
    }
    return keep
  },[query,tree])
  function branch(parent: string | undefined, depth: number): React.ReactNode {
    return tree.children.get(parent)?.map(row => {
      if (matches && !matches.has(row.key)) return null
      const folder = row.entry.kind === 'folder'
      const hasChildren = Boolean(tree.children.get(row.key)?.length)
      const current = selected === row.key
      const open = matches ? (searchFolds[row.key] ?? true) : (expanded[row.key] ?? (!row.topic && row.entry.kind === 'map'))
      const setOpen = (value: boolean) => (matches ? setSearchFolds : setExpanded)(state => ({...state,[row.key]:value}))
      const Icon = row.topic ? Circle : folder && open ? FolderOpen : icons[row.entry.kind]
      return <li key={row.key}>
        <div className={'outline-file-row' + (current ? ' current' : '')}
          style={{paddingInlineStart: Math.min(depth,12) * 14}}
          onContextMenu={event => { if (!row.topic) onMenu(row.entry,event) }}>
          {hasChildren ? <button className="tree-fold" aria-expanded={open} aria-label={(open ? '折叠 ' : '展开 ') + row.name} onClick={() => setOpen(!open)}>
            <ChevronRight size={13} /></button> : <i className="tree-fold" />}
          <button className="tree-name" aria-current={current ? 'page' : undefined} aria-expanded={hasChildren ? open : undefined} onClick={() => {
            if (hasChildren) setOpen(!open)
            if (!current) onRead(row.entry.id,row.topic?.id)
          }}>
            <Icon size={row.topic ? 6 : 15} className={row.topic ? 'topic-dot' : ''} /><span>{row.name}</span>
          </button>
          {!row.topic && <button className="tree-info" aria-label={'文件信息 '+row.name} title="文件信息" onClick={() => onInfo(row.entry)}><Info size={14}/></button>}
        </div>
        {hasChildren && open && <ul>{branch(row.key,depth+1)}</ul>}
      </li>
    })
  }
  return <>
    <label className="file-search"><Search size={15}/><input aria-label="搜索文件或主题" placeholder="搜索文件"
      value={query} onChange={e => {setQuery(e.target.value);setSearchFolds({})}} /></label>
    <div className="file-outline-scroll">{sources?.(query)}<ul className="file-list file-outline" aria-label="文件与主题">{branch(undefined,0)}</ul>
      {(!items.length || matches?.size === 0) && <p className="minor">{matches ? '没有匹配的文件或主题' : '画布中还没有文件'}</p>}
    </div>
  </>
}
