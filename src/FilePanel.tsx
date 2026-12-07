import { useEffect, useMemo, useState } from 'react'
import {
  Folder,
  FolderOpen,
  FileText,
  Network,
  Image,
  Square,
  Search,
  X,
  ArrowUpRight,
  Copy,
  Download,
  Check,
  FilePenLine,
  ChevronRight,
  List,
  LayoutGrid,
} from 'lucide-react'
import { download, type BoardSession, type Board } from './boards'
import { Versions } from './Versions'
import type { Editor } from './canvas/canvas-engine'
import { entries, editEntry, type Entry } from './files'
import { focusShapes } from './canvas-commands'
export function FilePanel({
  editor,
  session,
  restore,
  initialId,
  onClose,
  onNotice,
}: {
  editor: Editor
  session: BoardSession
  restore: (b: Board) => void
  initialId: string | null
  onClose: () => void
  onNotice: (m: string) => void
}) {
  const [history, setHistory] = useState(false)
  const [version, setVersion] = useState(0),
    [selected, setSelected] = useState(initialId),
    [query, setQuery] = useState(''),
    [grid, setGrid] = useState(false),
    [editing, setEditing] = useState(false),
    [draft, setDraft] = useState(''),
    [folder, setFolder] = useState('')
  useEffect(
    () =>
      editor.store.listen(() => setVersion((v) => v + 1), {
        scope: 'document',
      }),
    [editor],
  )
  const items = useMemo(() => entries(editor), [editor, version])
  const item = items.find((i) => i.id === selected)
  const source =
    item && items.find((i) => i.id === editor.getShape(item.id)?.meta.sourceId)
  const list = items.filter((i) =>
    query
      ? i.path.toLowerCase().includes(query.toLowerCase())
      : i.path.slice(0, Math.max(0, i.path.lastIndexOf('/') + 1)) === folder,
  )
  function choose(e: Entry) {
    setSelected(e.id)
    setEditing(false)
    if (e.kind === 'folder') {
      setFolder(e.path + '/')
      setQuery('')
    }
  }
  const icon = {
    note: FileText,
    map: Network,
    file: FileText,
    image: Image,
    shape: Square,
    folder: Folder,
  }
  const kind = {
    note: '便签',
    map: '思维导图',
    file: '原件',
    image: '图片',
    shape: '画布对象',
    folder: '文件夹',
  }
  async function getOriginal() {
    if (!item) return
    try {
      if (item.data) {
        const res = await fetch(item.data)
        download(await res.blob(), item.name)
      } else
        download(
          new Blob([item.text], { type: 'text/plain;charset=utf-8' }),
          item.name,
        )
    } catch {
      onNotice('无法读取原件')
    }
  }
  return (
    <section className="file-panel floating" aria-label="画布文件夹">
      <header>
        <div>
          <FolderOpen size={18} />
          <button
            className={'file-tab ' + (!history ? 'on' : '')}
            onClick={() => setHistory(false)}
          >
            画布文件夹
          </button>
          <button
            className={'file-tab ' + (history ? 'on' : '')}
            onClick={() => setHistory(true)}
          >
            版本历史
          </button>
        </div>
        <button className="icon" title="关闭文件夹" onClick={onClose}>
          <X />
        </button>
      </header>
      {history ? (
        <Versions session={session} onRestore={restore} onNotice={onNotice} />
      ) : (
        <div className="files-split">
          <aside>
            <div className="file-search">
              <Search size={15} />
              <input
                placeholder="搜索文件"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button
                className="icon small"
                title="切换列表视图"
                onClick={() => setGrid(!grid)}
              >
                {grid ? <List /> : <LayoutGrid />}
              </button>
            </div>
            <div className="crumb">
              <button
                onClick={() => {
                  setFolder('')
                  setSelected(null)
                }}
              >
                画布
              </button>
              {folder && (
                <>
                  <ChevronRight size={12} />
                  {folder.replace(/\/$/, '')}
                </>
              )}
            </div>
            <div className={grid ? 'file-list grid' : 'file-list'}>
              {list.map((e) => {
                const Icon = icon[e.kind]
                return (
                  <button
                    key={e.id}
                    className={selected === e.id ? 'current' : ''}
                    onClick={() => choose(e)}
                  >
                    <Icon size={16} />
                    <span>{e.name}</span>
                  </button>
                )
              })}
              {!list.length && <p className="minor">这里还没有文件</p>}
            </div>
          </aside>
          <article>
            {item && item.kind !== 'folder' ? (
              <>
                <div className="file-path">
                  <code title={item.path}>{item.path}</code>
                  <button
                    className="icon small"
                    title="复制路径"
                    onClick={() =>
                      void navigator.clipboard.writeText(item.path).then(
                        () => onNotice('路径已复制'),
                        () => onNotice('无法访问剪贴板'),
                      )
                    }
                  >
                    <Copy />
                  </button>
                </div>
                <h2>{item.name}</h2>
                <span className="minor">{kind[item.kind]}</span>
                {source && (
                  <button
                    className="source-link"
                    onClick={() => choose(source)}
                  >
                    查看原始资料 · {source.name} <ArrowUpRight size={12} />
                  </button>
                )}
                {editing ? (
                  <textarea
                    className="file-body edit"
                    aria-label="文件内容"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                ) : item.kind === 'image' && item.data ? (
                  <img className="file-image" src={item.data} alt={item.name} />
                ) : item.data?.startsWith('data:audio/') ? (
                  <audio className="media-preview" controls src={item.data} />
                ) : item.data?.startsWith('data:video/') ? (
                  <video className="media-preview" controls src={item.data} />
                ) : item.data?.startsWith('data:application/pdf') ? (
                  <object
                    className="pdf-preview"
                    type="application/pdf"
                    data={item.data}
                  >
                    <p>可下载原件查看 PDF。</p>
                  </object>
                ) : (
                  <pre className="file-body">
                    {item.text || '原件已保存在画布中。'}
                  </pre>
                )}
                <div className="file-actions">
                  {(item.kind === 'map' ||
                    item.kind === 'note' ||
                    (item.kind === 'file' && item.text)) && (
                    <button
                      onClick={() => {
                        if (editing) {
                          try {
                            editEntry(editor, item, draft)
                            setEditing(false)
                          } catch (e) {
                            onNotice(String(e))
                          }
                        } else {
                          setDraft(item.text)
                          setEditing(true)
                        }
                      }}
                    >
                      {editing ? <Check /> : <FilePenLine />}
                      {editing ? '保存' : '编辑'}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      editor.select(item.id)
                      onClose()
                      focusShapes(editor, [item.id])
                    }}
                  >
                    <ArrowUpRight />
                    定位
                  </button>
                  <button onClick={() => void getOriginal()}>
                    <Download />
                    下载
                  </button>
                </div>
              </>
            ) : (
              <div className="file-empty">
                <FolderOpen />
                <span>选择文件查看内容</span>
              </div>
            )}
          </article>
        </div>
      )}
    </section>
  )
}
