import { saveCapture, collectionRequest, capturePath, jsonRequest, type Capture } from './collection'
import { mediaKind, processMedia } from './knowledge'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Clipboard,
  Image,
  FileText,
  AudioLines,
  ArrowRight,
  ChevronLeft,
  X,
  Network,
  Upload,
  Sparkles,
  FileCheck,
  History,
  Layers3,
} from 'lucide-react'
import type { Editor } from './canvas/canvas-engine'
import { createShapeId } from './canvas/canvas-engine'
import {
  parseOutline,
  outlineText,
  entries,
  cleanDescription,
  descriptionLimit,
} from './files'
import { attachFile, focusShapes } from './canvas-commands'
import { layoutMindMap } from './canvas/canvas-mind-map'
import { extractText } from './extract'
const kinds = [
  {
    id: 'text',
    title: '粘贴文字',
    hint: '文章、聊天、笔记',
    icon: Clipboard,
    accept: '.txt,.md',
  },
  {
    id: 'image',
    title: '上传图片',
    hint: '截图、拍书、白板',
    icon: Image,
    accept: 'image/*',
  },
  {
    id: 'doc',
    title: '上传文档',
    hint: 'PDF、Word、PPT',
    icon: FileText,
    accept: '.pdf,.docx,.pptx,.md,.txt,.json,.jsonl',
  },
  {
    id: 'media',
    title: '上传音视频',
    hint: '会议、课程、播客',
    icon: AudioLines,
    accept: 'audio/*,video/*',
  },
] as const
const example =
  '## 访谈前\n- 明确想验证的问题\n- 选择有相关经历的人\n## 访谈中\n- 询问最近一次经历\n- 追问具体细节\n## 访谈后\n- 整理原话\n- 提炼待验证的发现'
type Kind = (typeof kinds)[number]['id'] | 'idea'
const prompts = ['核心问题', '已知信息', '下一步验证']
export function Intake({
  at,project,
  editor,
  onClose,
  onNotice,
}: {
  project:{id:string;title:string}
  at?: { x: number; y: number }
  editor: Editor
  onClose: () => void
  onNotice: (s: string) => void
}) {
  const [mode, setMode] = useState<Kind | null>(null),
    [step, setStep] = useState<'input' | 'preview' | 'history'>('input'),
    [source, setSource] = useState(''),
    [outline, setOutline] = useState(''),
    [title, setTitle] = useState(''),
    [description, setDescription] = useState(''),
    [file, setFile] = useState<File | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [borrowed, setBorrowed] = useState(''),
    [using, setUsing] = useState(false)
  const savedOriginal=useRef<{input:File|string;result:Capture}|null>(null)
  const processing = useRef<AbortController | null>(null)
  const [operation,setOperation] = useState('')
  const [bundle,setBundle] = useState('')
  const input = useRef<HTMLInputElement>(null),
    job = useRef(0),
    alive = useRef(true),
    known = useMemo(() => entries(editor), [editor])
  useEffect(
    () => {
      alive.current = true
      return () => {
      processing.current?.abort()
      alive.current = false
      job.current++
      }
    },
    [],
  )
  const kind = kinds.find((k) => k.id === mode),
    past = editor
      .getCurrentPageShapes()
      .filter((s) => s.type === 'mindmap' && s.meta.sourceName)
      .reverse()
  function reset() {
    processing.current?.abort()
    setOperation(''); setBundle('')
    job.current++
    setMode(null)
    setStep('input')
    setSource('')
    setOutline('')
    setTitle('')
    setDescription('')
    setFile(null)
    setBusy(false)
    setError('')
    setBorrowed('')
    setUsing(false)
  }
  async function pick(f: File) {
    processing.current?.abort()
    setBundle(''); setOperation('')
    const n = ++job.current
    setError('')
    setSource('')
    setFile(null)
    setTitle(f.name.replace(/\.[^.]+$/, ''))
    setBusy(true)
    try {
      if (f.size > 32 * 1024 * 1024) throw Error('单个原件最大 32 MB')
      const text = await extractText(f)
      if (alive.current && n === job.current) {
        setFile(f)
        setSource(text)
      }
    } catch (e) {
      if (alive.current && n === job.current)
        setError(e instanceof Error ? e.message : '无法读取文件')
    } finally {
      if (alive.current && n === job.current) setBusy(false)
    }
  }
  async function recognize(method: 'extract' | 'compile') {
    if (!file || busy) return
    const n = ++job.current
    const controller = new AbortController()
    processing.current = controller
    setBusy(true); setError('')
    setOperation(method === 'compile' ? '正在编译视频知识…' : '正在提取文字…')
    try {
      const result = await processMedia(file,file.name,method,controller.signal)
      if (alive.current && job.current === n) {setSource(result.text); setBundle(result.bundle || '')}
    } catch (e) {
      if (!controller.signal.aborted && alive.current && job.current === n) setError(e instanceof Error ? e.message : '资料处理失败')
    } finally {
      if (alive.current && job.current === n) {setBusy(false); setOperation('')}
    }
  }
  function preview() {
    try {
      let content = source
      if (mode === 'idea') content = prompts.map((p) => '## ' + p).join('\n')
      const topics = parseOutline(content, title.trim() || undefined)
      setOutline(outlineText(topics))
      setStep('preview')
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法生成大纲')
    }
  }
  async function submit(originalOnly = false) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const topics = originalOnly ? null : parseOutline(outline),
        l = topics ? layoutMindMap(topics) : null
      const p = at ?? editor.getViewportPageBounds().center,
        rect = editor.getCurrentPageBounds(),
        x = at ? at.x - (l?.boxes[0].w ?? 0) / 2 : rect ? rect.maxX + 175 : p.x
      let sourceId = borrowed
      const sourceName =
        file?.name ||
        known.find((i) => i.id === borrowed)?.name ||
        (mode === 'idea' ? '主题起草' : '粘贴文字')
      const original =
        file ??
        (!borrowed && mode === 'text'
          ? new File([source], (title.trim() || '粘贴文字') + ' · 原文.txt', {
              type: 'text/plain',
            })
          : null)
      let capture:Capture|undefined
      if(original) {
        const input=file || source
        capture=savedOriginal.current?.input===input ? savedOriginal.current.result :
          await saveCapture('find',project.id,{title:title || undefined, originalText:file ? undefined : source},file ?? undefined)
        savedOriginal.current={input,result:capture}
        if(file && (source || bundle) && (capture.knowledge!==source || capture.bundle!==bundle)) {
          capture=await collectionRequest<Capture>(capturePath(capture.id,project.id),jsonRequest('PATCH',{revision:capture.revision,knowledge:source,bundle}))
          savedOriginal.current={input,result:capture}
        }
      }
      if (original)
        sourceId = await attachFile(editor, original, {
          x: originalOnly && at ? at.x : x - 150,
          y: originalOnly && at ? at.y : p.y - 60,
        })
      if (sourceId && capture) {
        const shape = editor.getShape(sourceId)
        if (shape) editor.updateShape({id:sourceId,type:shape.type,meta:{...shape.meta, collectionId:capture.id,collectionKind:capture.kind,knowledgeText:source, ...(bundle ? {knowledgeBundle:bundle} : {})}})
      }
      if (!topics || !l) {
        if (sourceId && !at) focusShapes(editor, [sourceId])
        onNotice('原件已放入画布页')
        onClose()
        return
      }
      const id = createShapeId()
      editor.run(() => {
        editor.createShape({
          id,
          type: 'mindmap',
          x,
          y: p.y + l.top,
          props: { topics, w: l.w, h: l.h },
          meta: {
            ...(capture ? {originCaptureId:capture.id} : {}),
            sourceName: original?.name || sourceName,
            sourceId,
            workspaceDescription: cleanDescription(description),
            createdAt: Date.now(),
          },
        })
      })
      onClose()
      if (!at) requestAnimationFrame(() => focusShapes(editor, [id]))
      onNotice('大纲和思维导图已放入画布页')
    } catch (e) {
      setError(e instanceof Error ? e.message : '整理失败')
      setBusy(false)
    }
  }
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <section className="intake floating" role="dialog" aria-label="整理资料">
        <header>
          <div>
            <Sparkles size={17} />
            <strong>整理资料</strong>
          </div>
          <div>
            <button
              title="整理记录"
              className="icon"
              disabled={busy}
              onClick={() => {
                reset()
                setStep('history')
              }}
            >
              <History />
            </button>
            <button
              disabled={busy}
              onClick={onClose}
              className="icon"
              title="关闭"
            >
              <X />
            </button>
          </div>
        </header>
        {step === 'history' ? (
          <div className="intake-form">
            <button className="sample-link" onClick={reset}>
              <ChevronLeft size={14} />
              返回整理资料
            </button>
            <h2>整理记录</h2>
            {!past.length && (
              <p className="minor">完成整理后，可在这里找回来源和导图。</p>
            )}
            {past.map((s) => (
              <button
                className="intake-record"
                key={s.id}
                onClick={() => {
                  onClose()
                  focusShapes(editor, [s.id])
                }}
              >
                <Network />
                <span>
                  <b>
                    {String((s.props.topics as { title: string }[])[0].title)}
                  </b>
                  <small>
                    {String(s.meta.sourceName)}
                    {s.meta.createdAt
                      ? ' · ' +
                        new Date(Number(s.meta.createdAt)).toLocaleDateString(
                          'zh-CN',
                        )
                      : ''}
                  </small>
                </span>
                <ArrowRight />
              </button>
            ))}
          </div>
        ) : step === 'preview' ? (
          <div className="intake-form">
            <button className="sample-link" onClick={() => setStep('input')}>
              <ChevronLeft size={14} />
              返回资料
            </button>
            <h2>预览大纲</h2>
            <label>
              可以调整标题、内容和缩进
              <textarea
                className="preview-outline"
                aria-label="大纲草稿"
                value={outline}
                onChange={(e) => setOutline(e.target.value)}
              />
            </label>
            <label>
              导图描述
              <input
                value={description}
                maxLength={descriptionLimit}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="留空时从主要分支生成"
              />
            </label>
            <div className="preview-destination">
              <Layers3 size={15} />
              保存到 {project.title}
            </div>
            {error && <p role="alert">{error}</p>}
            <button
              className="solid"
              disabled={busy || !outline.trim()}
              onClick={() => void submit()}
            >
              <Network size={15} />
              生成大纲和导图
            </button>
          </div>
        ) : !mode ? (
          <div className="intake-start">
            <h1>整理画布资料</h1>
            <p>原件收录到「{project.title}」的见闻，生成的大纲放入当前页。</p>
            <div className="kind-grid">
              {kinds.map((k) => (
                <button key={k.id} onClick={() => setMode(k.id)}>
                  <k.icon />
                  <b>{k.title}</b>
                  <span>{k.hint}</span>
                </button>
              ))}
            </div>
            <div className="intake-links">
              <button
                className="sample-link"
                onClick={() => {
                  setMode('text')
                  setTitle('一次好的访谈')
                  setSource(example)
                }}
              >
                用一份示例试试 <ArrowRight size={14} />
              </button>
              <button className="sample-link" onClick={() => setMode('idea')}>
                从主题起草 <ArrowRight size={14} />
              </button>
            </div>
            {known.some((i) => i.text && i.kind !== 'shape') && (
              <div className="reuse">
                <button
                  className="text-button"
                  onClick={() => setUsing(!using)}
                >
                  <Layers3 size={14} />
                  选用画布中的资料
                </button>
                {using && (
                  <div>
                    {known
                      .filter((i) => i.text && i.kind !== 'shape')
                      .map((i) => (
                        <button
                          key={i.id}
                          onClick={() => {
                            setBorrowed(i.id)
                            setTitle(i.name.replace(/\.[^.]+$/, ''))
                            setSource(i.text)
                            setMode('text')
                          }}
                        >
                          <FileText size={14} />
                          {i.name}
                        </button>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="intake-form">
            <button className="sample-link" disabled={busy} onClick={reset}>
              <ChevronLeft size={14} />
              选择资料类型
            </button>
            <h2>{kind?.title || '从主题起草'}</h2>
            <input
              ref={input}
              hidden
              type="file"
              accept={kind?.accept}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void pick(f)
                e.target.value = ''
              }}
            />
            {mode !== 'text' && mode !== 'idea' && (
              <button
                className="upload-zone"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                {file ? <FileCheck /> : <Upload />}
                {busy ? '正在读取原件…' : file?.name || '选择原件'}
              </button>
            )}
            {file && (mode === 'media' || mode === 'image') && <div className="knowledge-actions">
              {bundle && <a href={'/api/knowledge/bundles/'+bundle+'.zip'} download>下载知识包</a>}
              {operation ? <><span role="status">{operation}</span><button onClick={()=>processing.current?.abort()}>取消</button></> : <>
                <button disabled={busy} onClick={()=>void recognize('extract')}>{mode === 'image' ? '识别图片文字' : '提取带时码的文字'}</button>
                {mediaKind(file.type,file.name) === 'video' && <button disabled={busy} onClick={()=>void recognize('compile')}>用视觉模型编译视频</button>}
              </>}
            </div>}
            <label>
              主题
              <input
                value={title}
                placeholder={
                  mode === 'idea' ? '你想梳理什么？' : '可选，默认使用首行'
                }
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            {mode !== 'idea' && (
              <label>
                {mode === 'media'
                  ? '转写文字'
                  : mode === 'image'
                    ? '识别文字'
                    : '内容'}
                <textarea
                  value={source}
                  placeholder={
                    mode === 'media'
                      ? '可粘贴转写或会议记录'
                      : mode === 'image'
                        ? '可粘贴 OCR 结果或手动输入'
                        : '粘贴文字，可用标题、列表或缩进组织层级'
                  }
                  onChange={(e) => setSource(e.target.value)}
                />
              </label>
            )}
            <p className="minor">
              {mode === 'media' || mode === 'image'
                ? '可识别原件或粘贴已有文字。编译视频时，视觉模型会读取采样画面及对应转写。'
                : mode === 'idea'
                  ? '从核心问题、已知信息和下一步验证三个分支起草。'
                  : '本地按标题、列表和段落生成层级。'}
            </p>
            {error && <p role="alert">{error}</p>}
            {file && source.trim() && <button className="text-button" disabled={busy} onClick={()=>void submit(true)}>保存原件与文字</button>}
            <button
              className="solid"
              disabled={
                busy ||
                (mode === 'idea' ? !title.trim() : !source.trim() && !file)
              }
              onClick={() =>
                mode === 'idea' || source.trim() ? preview() : void submit(true)
              }
            >
              {source.trim() || mode === 'idea' ? '预览大纲' : '只放入原件'}
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
