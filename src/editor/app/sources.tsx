import { Reader } from '../resources/reader'
import { useEffect, useState } from 'react'
import { FileCode2, Waypoints, ArrowDownToLine } from 'lucide-react'
import { type Item, type Snapshot, type Patch } from '../../core/types'
import { isMarkdown, isDiagram } from '../../core/outline.mjs'
import { api, previewUpload, type Preview, capabilities, exportFile } from '../../hosts/index'
import { Dialog } from './dialogs'
import type { Action } from '../ui/context'

export type SourceAction = 'markdown' | 'toggle' | 'extract' | 'convert' | 'copy' | 'export'
export type SourceRequest = {
  n: Item
  action: Exclude<SourceAction, 'markdown' | 'toggle'>
  file?: File
}
export type SourceControl = (n: Item, action: SourceAction) => void
export const canMap = (n: Item) =>
  n.kind === 'note' || (capabilities.files && n.kind === 'file' && isMarkdown(n.path))
export const canImport = (n: Item) => capabilities.files && n.kind === 'file' && isDiagram(n.path)
export function sourceActions(n: Item, snapshot: Snapshot, run: SourceControl) {
  const items: Action[] = []
  const add = (label: string, action: SourceAction) =>
    items.push({ label, run: () => run(n, action) })
  const source = snapshot.sources?.[n.id]
  if (canMap(n) || source || n.kind === 'map')
    add(
      source || (n.kind === 'map' && n.view !== 'document') ? '显示为文档' : '显示为导图',
      'toggle',
    )
  if (canMap(n) || n.kind === 'map') add('编辑 Markdown 源码', 'markdown')
  if (canImport(n)) add('转换为导图', 'convert')
  if (capabilities.files) {
    if (n.kind === 'note' || (n.kind === 'map' && source?.kind !== 'file'))
      add('存为独立 .md 文件', 'extract')
    if (n.kind === 'map') add('导出导图', 'export')
    if ((n.kind === 'file' && canMap(n)) || (n.kind === 'map' && source?.kind === 'file'))
      add('创建内嵌副本', 'copy')
  }
  return items
}

type Source = { text: string; tag?: string }
export function SourceDialog({
  request,
  snapshot,
  close,
  save,
  select,
}: {
  request: SourceRequest
  snapshot: Snapshot
  close: () => void
  save: (
    ops: Patch[],
    etag: string,
    action?: import('../../hosts/index').Mutation,
    params?: object,
  ) => Promise<Snapshot>
  select: (id: string) => void
}) {
  const { n, action } = request
  const [rev] = useState(snapshot.etag)
  const [source, load] = useState<Source>()
  const linked = action === 'convert' && !request.file
  const [count, more] = useState(120)
  const [info, review] = useState<Preview>()
  const [busy, lock] = useState(false)
  const [fault, fail] = useState('')
  const [format, choose] = useState('md')
  const name = n.title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 86)
  const [path, setPath] = useState(name + '.md')
  const caption = {
    extract: '存为独立文件',
    convert: '转换为导图',
    export: '导出导图',
    copy: '创建内嵌副本',
  }[action]
  const location =
    n.path || (snapshot.sources?.[n.id] || n.kind === 'note' ? '内嵌于当前画布' : '当前思维导图')
  function hide() {
    if (!busy) close()
  }
  useEffect(() => {
    let live = true
    if (action === 'copy') {
      api('source', { id: n.id })
        .then((r) => {
          if (live) {
            load(r)
          }
        })
        .catch((e) => fail(e.message))
    }
    if (action === 'convert')
      (request.file
        ? previewUpload(request.file)
        : api('convert', { id: n.id, preview: true, outline: true })
      )
        .then((r) => {
          if (live) review(r)
        })
        .catch((e) => fail(e.message))
    return () => {
      live = false
    }
  }, [request])
  const blocked = busy || (action === 'copy' && !source) || (action === 'convert' && !info)
  async function commit() {
    if (blocked) return
    lock(true)
    fail('')
    try {
      if (action === 'export') {
        const url = URL.createObjectURL(await exportFile(n.id, format))
        const a = document.createElement('a')
        a.href = url
        a.download = name + '.' + format
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 5000)
      } else if (action === 'convert') {
        if (info?.nodes && request.file) {
          const [first, ...rest] = info.nodes
          const root = { ...first, parent: n.parent, source: request.file.name }
          await save([{ op: 'tree', nodes: [root, ...rest] }], rev)
          select(root.id)
        } else {
          const next = await save([], rev, 'convert', { id: n.id, tag: info!.tag })
          if (next.converted) select(next.converted)
        }
      } else if (action === 'extract') {
        await save([{ op: 'externalize', id: n.id, path: path.trim() }], rev)
        select(n.id)
      } else if (action === 'copy') {
        const id = 'n-' + crypto.randomUUID().slice(0, 12)
        await save(
          [
            {
              op: 'add',
              node: {
                id,
                kind: 'note',
                parent: n.parent,
                title: n.title,
                body: source!.text,
                source: n.path,
              },
            },
          ],
          rev,
        )
        select(id)
      }
      close()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      lock(false)
    }
  }
  const levels = new Map<string, number>()
  const content = (
    <>
      <div className="source-location">
        <FileCode2 size={16} />
        <span>{location}</span>
      </div>
      {action === 'extract' && (
        <>
          <input
            autoFocus
            aria-label="项目内路径"
            value={path}
            onChange={(e) => setPath(e.target.value)}
          />
          <p className="fine">
            在项目内新建文件，当前卡片改为引用它。撤销会恢复画布，保留已创建的文件。
          </p>
        </>
      )}
      {action === 'copy' && (
        <p className="fine">把当前内容复制到画布。副本独立编辑，原件和原引用都会保留。</p>
      )}
      {action === 'convert' &&
        (info ? (
          <>
            <div className="import-info">
              <div>
                <Waypoints size={20} />
                <strong>{info.title}</strong>
              </div>
              {linked && info.nodes ? (
                <>
                  {info.nodes.slice(1, count).map((row) => {
                    const level = (levels.get(row.parent!) || 0) + 1
                    levels.set(row.id, level)
                    return (
                      <div
                        key={row.id}
                        style={{ paddingInlineStart: Math.min(10, level - 1) * 16 }}
                      >
                        {row.title}
                      </div>
                    )
                  })}
                  {info.nodes.length > count && (
                    <button onClick={() => more(count + 120)}>显示更多分支</button>
                  )}
                </>
              ) : (
                info.sample.map((t, i) => (
                  <div key={i} style={{ paddingInlineStart: (info.depths[i] - 1) * 18 }}>
                    {t}
                  </div>
                ))
              )}
              <small>
                {info.format} · 共 {info.count} 个节点
              </small>
            </div>
            {info.warnings.map((w) => (
              <p key={w} className="fine">
                {w}
              </p>
            ))}
          </>
        ) : (
          !fault && <p>正在读取导图…</p>
        ))}
      {action === 'export' && (
        <>
          <select
            className="export-format"
            aria-label="导出格式"
            value={format}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="md">Markdown (.md)</option>
            <option value="xmind">Xmind (.xmind)</option>
            <option value="opml">OPML (.opml)</option>
            <option value="mm">FreeMind (.mm)</option>
            <option value="mmd">Mermaid mindmap (.mmd)</option>
          </select>
          <p className="fine">
            {format === 'mmd' ? '仅导出标题和层级。' : '导出标题、层级和正文。布局与附件留在原处。'}
          </p>
        </>
      )}
      {rev !== snapshot.etag && (
        <div className="conflict">画布或原件已更新。请先保留草稿，重新打开后再编辑。</div>
      )}
      {fault && (
        <p role="alert" className="fault">
          {fault}
        </p>
      )}
      <div className="actions">
        {!linked && <button onClick={hide}>取消</button>}
        <button
          className="primary"
          disabled={blocked || rev !== snapshot.etag}
          onClick={() => void commit()}
        >
          {action === 'export' ? (
            <>
              <ArrowDownToLine size={16} />
              导出
            </>
          ) : action === 'convert' ? (
            '创建可编辑副本'
          ) : action === 'copy' ? (
            '创建副本'
          ) : (
            '创建并引用'
          )}
        </button>
      </div>
    </>
  )
  return linked ? (
    <Reader n={n} hide={hide}>
      {content}
    </Reader>
  ) : (
    <Dialog label={caption} hide={hide}>
      {content}
    </Dialog>
  )
}
