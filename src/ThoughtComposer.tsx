import { flushSync } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import {
  Bold,
  Hash,
  ImagePlus,
  List,
  ListOrdered,
  CornerDownLeft,
  X,
} from 'lucide-react'
import { saveCapture } from './collection'

export function ThoughtComposer({
  scope,
  saved,
}: {
  scope: string
  saved: () => void
}) {
  const key = 'thinkshaper:draft:thought:' + scope
  const [note, setNote] = useState(() => sessionStorage.getItem(key) || '')
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const sending = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    try {
      if (note) sessionStorage.setItem(key, note)
      else sessionStorage.removeItem(key)
    } catch {
      /* The editor still works when draft storage is full. */
    }
  }, [key, note])
  useEffect(() => {
    if (!file) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  function attach(image?: File) {
    if (!image) return
    if (
      !/^image\/(png|jpeg|webp|gif|avif)$/.test(image.type) ||
      image.size > 32 * 1024 * 1024
    ) {
      setError('请选择 32 MB 以内的 PNG、JPEG、GIF、WebP 或 AVIF 图片')
      return
    }
    setFile(image)
    setError('')
  }
  async function submit() {
    if (sending.current || !(note.trim() || file)) return
    sending.current = true
    setBusy(true)
    setError('')
    try {
      await saveCapture(
        'thought',
        scope,
        { note, title: note.trim().split('\n')[0] || file?.name },
        file,
      )
      if (sessionStorage.getItem(key) === note) sessionStorage.removeItem(key)
      if (!mounted.current) return
      setNote('')
      setFile(undefined)
      saved()
      requestAnimationFrame(() => input.current?.focus())
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : '保存失败')
    } finally {
      sending.current = false
      if (mounted.current) setBusy(false)
    }
  }
  function insert(kind: 'tag' | 'bold' | 'bullet' | 'number') {
    const box = input.current
    if (!box) return
    let start = box.selectionStart
    const end = box.selectionEnd
    let replacement = ''
    let inner = false
    if (kind === 'tag')
      replacement =
        (start && !/\s/.test(note[start - 1]) ? ' #' : '#') +
        note.slice(start, end)
    else if (kind === 'bold') {
      replacement = '**' + note.slice(start, end) + '**'
      inner = true
    } else {
      start = note.slice(0, start).lastIndexOf('\n') + 1
      replacement = note
        .slice(start, end)
        .split('\n')
        .map((line, i) => (kind === 'bullet' ? '- ' : i + 1 + '. ') + line)
        .join('\n')
    }
    const next = note.slice(0, start) + replacement + note.slice(end)
    if (next.length > 30000) return
    flushSync(() => setNote(next))
    box.focus()
    const tail = start + replacement.length
    box.setSelectionRange(inner ? start + 2 : tail, inner ? tail - 2 : tail)
  }
  return (
    <form
      className="memo-composer"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <textarea
        ref={input}
        disabled={busy}
        aria-label="闪念内容"
        placeholder="记下此刻的想法…"
        maxLength={30000}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onPaste={(e) => {
          const image = Array.from(e.clipboardData.files).find((f) =>
            f.type.startsWith('image/'),
          )
          if (image) {
            e.preventDefault()
            attach(image)
          }
        }}
        onKeyDown={(e) => {
          if (
            !e.nativeEvent.isComposing &&
            (e.metaKey || e.ctrlKey) &&
            e.key === 'Enter'
          ) {
            e.preventDefault()
            void submit()
          }
        }}
      />
      {preview && (
        <div className="memo-attachment">
          <img src={preview} alt={file?.name} />
          <button
            type="button"
            disabled={busy}
            aria-label="移除图片"
            onClick={() => setFile(undefined)}
          >
            <X size={13} />
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="memo-tools">
        <fieldset disabled={busy} aria-label="闪念格式">
          <button
            type="button"
            title="插入标签"
            aria-label="插入标签"
            onClick={() => insert('tag')}
          >
            <Hash />
          </button>
          <button
            type="button"
            title="添加图片"
            aria-label="添加图片"
            onClick={() => picker.current?.click()}
          >
            <ImagePlus />
          </button>
          <i aria-hidden="true" />
          <button
            type="button"
            title="粗体"
            aria-label="粗体"
            onClick={() => insert('bold')}
          >
            <Bold />
          </button>
          <button
            type="button"
            title="无序列表"
            aria-label="无序列表"
            onClick={() => insert('bullet')}
          >
            <List />
          </button>
          <button
            type="button"
            title="有序列表"
            aria-label="有序列表"
            onClick={() => insert('number')}
          >
            <ListOrdered />
          </button>
        </fieldset>
        <input
          hidden
          type="file"
          ref={picker}
          aria-label="选择闪念图片"
          accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
          onChange={(e) => {
            attach(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <button
          className="memo-send"
          type="submit"
          aria-label="记下闪念"
          title="记下闪念（⌘ / Ctrl + Enter）"
          disabled={busy || !(file || note.trim())}
        >
          记下 <CornerDownLeft size={13} />
        </button>
      </div>
    </form>
  )
}
