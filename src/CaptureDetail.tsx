import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Download,
  FileText,
  Layers3,
  Pencil,
  Sparkles,
  Trash2,
} from 'lucide-react'
import type { Project } from './CaptureSpace'
import { ClipArticle } from './ClipArticle'
import { ChatMarkdown } from './ChatMarkdown'
import { extractText } from './extract'
import { mediaKind, processMedia } from './knowledge'
import {
  collectionRequest,
  capturePath,
  findType,
  jsonRequest,
  originalFile,
  type Capture,
} from './collection'

export function CaptureDetail({
  id,
  scope,
  back,
  projects,
  placed,
  moved,
  onChange,
}: {
  id: string
  scope: string
  back: () => void
  projects: Project[]
  placed: (item: Capture) => Promise<void>
  moved: (scope: string) => void
  onChange: () => void
}) {
  const [item, setItem] = useState<Capture>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(''),
    [editing, edit] = useState(false),
    [confirm, ask] = useState(false)
  const [note, setNote] = useState(''),
    [title, setTitle] = useState(''),
    [preview, setPreview] = useState('')
  const path = capturePath(id, scope),
    downloadURL = '/api/collection' + capturePath(id, scope, 'original')
  const job = useRef<AbortController | null>(null)
  useEffect(() => {
    const ctl = new AbortController()
    collectionRequest<Capture>(path, { signal: ctl.signal })
      .then(setItem)
      .catch((e) => {
        if (!ctl.signal.aborted) setError(e.message)
      })
    return () => {
      ctl.abort()
      job.current?.abort()
    }
  }, [path])
  const mime = item?.mime,
    filename = item?.filename
  useEffect(() => {
    if (!filename || !mime?.match(/^(image|video|audio)\//)) return
    const ctl = new AbortController()
    let object = ''
    void fetch(downloadURL, { signal: ctl.signal })
      .then(async (r) => {
        if (!r.ok) return
        const blob = await r.blob()
        if (!ctl.signal.aborted) {
          object = URL.createObjectURL(blob.slice(0, blob.size, mime))
          setPreview(object)
        }
      })
      .catch(() => {})
    return () => {
      ctl.abort()
      if (object) URL.revokeObjectURL(object)
    }
  }, [downloadURL, filename, mime])
  async function act(
    label: string,
    work: (i: Capture, signal: AbortSignal) => Promise<Capture | void>,
  ) {
    if (!item || job.current) return
    const ctl = new AbortController()
    job.current = ctl
    setBusy(label)
    setError('')
    try {
      const next = await work(item, ctl.signal)
      if (!ctl.signal.aborted && next) {
        setItem(next)
        onChange()
        edit(false)
      }
    } catch (e) {
      if (!ctl.signal.aborted)
        setError(e instanceof Error ? e.message : '操作失败')
    } finally {
      job.current = null
      setBusy('')
    }
  }
  const patch = (i: Capture, data: Partial<Capture>, signal?: AbortSignal) =>
    collectionRequest<Capture>(path, {
      ...jsonRequest('PATCH', { ...data, revision: i.revision }),
      signal,
    })
  const recognize = (compile = false) =>
    act(compile ? '正在编译视频' : '正在提取正文', async (i, signal) => {
      if (i.url)
        return collectionRequest<Capture>(capturePath(id, scope, 'read-link'), {
          ...jsonRequest('POST', { revision: i.revision }),
          signal,
        })
      const f = await originalFile(i)
      const result = mediaKind(f.type, f.name)
        ? await processMedia(f, f.name, compile ? 'compile' : 'extract', signal)
        : { text: await extractText(f) }
      if (!result.text.trim())
        throw Error('这个原件暂无可提取的文字，可以直接放到画布页。')
      return patch(
        i,
        {
          knowledge: result.text,
          ...('bundle' in result && result.bundle
            ? { bundle: result.bundle }
            : {}),
        },
        signal,
      )
    })
  const images = item?.clip?.images ?? []
  const archived = images.filter(i => i.local).length
  const thought = item?.kind === 'thought'
  return (
    <div className="capture-detail">
      <button className="capture-back" onClick={back}>
        <ArrowLeft size={15} />
        返回列表
      </button>
      {error && <p role="alert">{error}</p>}
      {item && (
        <>
          <div className="capture-heading">
            <div>
              <span className="capture-kicker">
                {thought ? '闪念' : findType(item)} ·{' '}
                {new Date(item.created).toLocaleDateString('zh-CN')}
              </span>
              <h1>{thought ? '闪念' : item.title}</h1>
            </div>
            {item.scope !== 'inbox' && (
              <button
                className="capture-primary"
                disabled={!!busy}
                onClick={() => void act('放入画布页', (i) => placed(i))}
              >
                <Layers3 size={15} />
                放到画布页
              </button>
            )}
          </div>
          <label className="capture-location">
            <Layers3 size={15} />
            归属
            <select
              aria-label="移动到"
              value={item.scope}
              disabled={!!busy || editing}
              onChange={(e) => {
                const scope = e.target.value
                void act('正在移动', async (i) => {
                  await patch(i, { scope })
                  moved(scope)
                })
              }}
            >
              <option value="inbox">未分类</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
          {editing ? (
            <form
              className="capture-edit"
              onSubmit={(e) => {
                e.preventDefault()
                void act('保存中', (i, signal) =>
                  patch(i, { title, note }, signal),
                )
              }}
            >
              {!thought && (
                <label>
                  标题
                  <input
                    value={title}
                    maxLength={240}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
              )}
              <label>
                {thought ? '内容' : '收藏时的想法'}
                <textarea
                  autoFocus
                  value={note}
                  maxLength={30000}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className="capture-actions">
                <button type="button" onClick={() => edit(false)}>
                  取消
                </button>
                <button
                  className="capture-primary"
                  disabled={
                    !!busy || (thought && !item.filename && !note.trim())
                  }
                >
                  保存修改
                </button>
              </div>
            </form>
          ) : (
            <div className="capture-detail-note">
              {item.note && <p>{item.note}</p>}
              {thought && preview && (
                <img
                  className="memo-detail-image"
                  src={preview}
                  alt={item.filename}
                />
              )}
              <button
                onClick={() => {
                  setTitle(item.title)
                  setNote(item.note)
                  edit(true)
                }}
                disabled={!!busy}
              >
                <Pencil size={13} />
                {thought
                  ? '编辑闪念'
                  : item.note
                    ? '编辑标题与想法'
                    : '编辑标题或补充想法'}
              </button>
            </div>
          )}
          {!thought && (
            <section className="capture-source">
              {item.clip ? <header className="clip-byline">
                <a href={item.url} target="_blank" rel="noreferrer">{item.clip.site || new URL(item.url).hostname}<ArrowUpRight size={13} /></a>
                {item.clip.author && <span>{item.clip.author}</span>}
                {item.clip.published && <span>{item.clip.published.slice(0, 10)}</span>}
                {images.length > 0 && <span title="已保存在本机，离线也能查看">{archived}/{images.length} 张图片已存本机</span>}
              </header> : <h2>原始资料</h2>}
              {!item.clip && item.url && (
                <a href={item.url} target="_blank" rel="noreferrer">
                  {item.url}
                  <ArrowUpRight size={16} />
                </a>
              )}
              {item.filename && (
                <a href={downloadURL} download={item.filename}>
                  <FileText size={17} />
                  {item.filename}
                  <Download size={15} />
                </a>
              )}
              {preview && item.mime.startsWith('image/') && (
                <img src={preview} alt={item.filename} />
              )}
              {preview && item.mime.startsWith('video/') && (
                <video src={preview} controls preload="metadata" />
              )}
              {preview && item.mime.startsWith('audio/') && (
                <audio src={preview} controls preload="metadata" />
              )}
              {item.originalText && (item.clip ? <ClipArticle item={item} /> : <ChatMarkdown text={item.originalText} />)}
              {item.clip && (
                <a href={downloadURL} download="web-capture.json"><Download size={15} />下载网页素材包</a>
              )}

            </section>
          )}
          {!thought && (!item.clip || item.knowledge || !item.originalText) && (item.url || item.filename) && (
            <section className="capture-knowledge">
              <div className="capture-section-title">
                <h2>
                  <Sparkles size={16} />
                  Anything2Knowledge
                </h2>
              </div>
              {item.knowledge && (
                <div className="capture-extracted">
                  <ChatMarkdown text={item.knowledge} />
                </div>
              )}
              <div className="capture-actions">
                {busy ? (
                  <span role="status">{busy}…</span>
                ) : (
                  <button onClick={() => void recognize()}>
                    {item.knowledge
                      ? '重新提取'
                      : item.url
                        ? findType(item) === 'GitHub'
                          ? '读取仓库资料'
                          : '提取网页正文'
                        : item.mime.startsWith('image/')
                          ? '识别图片文字'
                          : /^(video|audio)/.test(item.mime)
                            ? '提取带时码的文字'
                            : '提取文件正文'}
                  </button>
                )}
                {busy.startsWith('正在') && (
                  <button onClick={() => job.current?.abort()}>取消</button>
                )}
                {mediaKind(item.mime, item.filename) === 'video' && !busy && (
                  <button onClick={() => void recognize(true)}>
                    编译视频知识包
                  </button>
                )}
                {item.bundle && (
                  <a
                    href={'/api/knowledge/bundles/' + item.bundle + '.zip'}
                    download
                  >
                    下载知识包
                  </a>
                )}
              </div>
            </section>
          )}
          <div className="capture-delete">
            {confirm ? (
              <>
                <span>从{thought ? '闪念' : '见闻'}中移除？</span>
                <button onClick={() => ask(false)}>取消</button>
                <button
                  disabled={!!busy}
                  onClick={() =>
                    void act('移除中', async (i) => {
                      await collectionRequest(
                        path,
                        jsonRequest('DELETE', { revision: i.revision }),
                      )
                      onChange()
                      back()
                    })
                  }
                >
                  确认移除
                </button>
              </>
            ) : (
              <button disabled={!!busy} onClick={() => ask(true)}>
                <Trash2 size={13} />
                移除
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
