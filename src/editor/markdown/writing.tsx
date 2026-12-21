import { useState, useRef, useEffect, useLayoutEffect, type KeyboardEvent } from 'react'
import { startFormatted } from './formatted'
import { type Item, type Patch } from '../../core/types'
import { api } from '../../hosts/index'
import type { Reading } from '../resources/reader'
import type { Guard, Save } from '../ui/title'

type Source = { text: string; tag?: string }
type Options = {
  node: Item
  reading: Reading
  etag: string
  save: Save
  guard: Guard
  dirty: (value: boolean) => void
  source?: string
  fileTag?: string
  external?: boolean
  annotation?: boolean
  editOnOpen?: boolean
}

export function Writing(props: Options) {
  const { node: n, external, source, annotation, reading } = props
  const [file, loaded] = useState<Source>()
  const [error, fail] = useState('')
  const [refresh, reload] = useState(0)
  const [showSource, setSource] = useState(!annotation && reading.mode === 'source')
  const displayed = external ? file : { text: source ?? n.body }
  useEffect(() => {
    if (!external) return
    let alive = true
    api('source', { id: n.id }).then(
      (data) => {
        if (!alive) return
        loaded(data)
        fail('')
      },
      (e) => {
        if (alive) fail(e.message)
      },
    )
    return () => {
      alive = false
    }
  }, [external, n.id, n.path, props.fileTag, refresh])
  return (
    <div className="writing">
      {error && (
        <p className="fault" role="alert">
          {error}
        </p>
      )}
      {displayed ? (
        <DocumentInput
          {...props}
          key={n.id + ':' + showSource + ':' + refresh}
          initial={displayed}
          showSource={showSource}
          showFormatted={() => setSource(false)}
          discard={() => reload((v) => v + 1)}
          onSave={external ? loaded : undefined}
        />
      ) : (
        !error && <p>读取中…</p>
      )}
    </div>
  )
}

function DocumentInput({
  node,
  reading,
  initial,
  external,
  guard,
  dirty,
  source,
  annotation,
  etag,
  save,
  showSource,
  showFormatted,
  editOnOpen,
  discard,
  onSave,
}: Options & {
  initial: Source
  showSource: boolean
  showFormatted: () => void
  discard: () => void
  onSave?: (source: Source) => void
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  const rich = useRef<HTMLDivElement>(null)
  const editor = useRef<ReturnType<typeof startFormatted> | undefined>(undefined)
  const [fault, fail] = useState('')
  const revision = useRef(etag)
  const base = useRef(initial)
  const composing = useRef(false)
  const alive = useRef(true)
  const timer = useRef(0)
  const pending = useRef<Promise<boolean> | undefined>(undefined)
  const active = useRef(false)
  const modified = useRef(false)
  const markdown = !annotation && (external || source !== undefined || node.kind === 'note')
  function valueNow() {
    if (editor.current) return editor.current.value()
    const value = field.current!.value
    const old = base.current.text
    return old.replace(/\r\n?/g, '\n') === value
      ? old
      : value.replace(/\n/g, old.match(/\r\n?|\n/)?.[0] || '\n')
  }
  function resize() {
    const el = field.current!
    el.style.height = '0px'
    el.style.height = el.scrollHeight + 'px'
  }
  function release() {
    clearTimeout(timer.current)
    if (guard.current === finishRef.current) guard.current = undefined
    if (active.current) dirty(false)
    active.current = false
  }
  function flush(): Promise<boolean> {
    clearTimeout(timer.current)
    if (composing.current) return Promise.resolve(false)
    if (pending.current) return pending.current
    const run = async () => {
      try {
        while (alive.current && modified.current) {
          if (composing.current) return false
          const text = valueNow()
          if (text === base.current.text) {
            modified.current = false
            fail('')
            break
          }
          let tag: string | undefined
          if (external) {
            const head = await api('source', { id: node.id })
            if (
              head.text !== base.current.text ||
              (base.current.tag && head.tag !== base.current.tag)
            )
              throw Error('原文件已更新，草稿保留在这里。')
            tag = head.tag
          }
          const op: Patch = markdown
            ? { op: 'markdown', id: node.id, text, tag }
            : { op: 'update', id: node.id, set: { body: text } }
          const saved = await save([op], revision.current)
          revision.current = saved.etag
          base.current = { text }
          onSave?.(base.current)
          modified.current = valueNow() !== text
          fail('')
        }
        return true
      } catch (e) {
        fail((e as Error).message)
        return false
      }
    }
    pending.current = run().finally(() => {
      pending.current = undefined
    })
    return pending.current
  }
  async function finish() {
    if (!alive.current) return true
    if (!(await flush())) return false
    if (!modified.current) release()
    return !modified.current
  }
  const finishRef = useRef(finish)
  function changed() {
    if (!active.current) {
      active.current = true
      guard.current = finishRef.current
      dirty(true)
    }
    modified.current = true
    clearTimeout(timer.current)
    if (!composing.current) timer.current = window.setTimeout(() => void flush(), 850)
  }
  function install(text: string) {
    if (showSource) {
      field.current!.value = text
      resize()
    } else {
      editor.current?.destroy()
      editor.current = startFormatted(
        rich.current!,
        text,
        changed,
        annotation ? undefined : reading,
      )
    }
  }
  useLayoutEffect(() => {
    install(initial.text)
    const frame = editOnOpen
      ? requestAnimationFrame(() => {
          // Selection or IME input may already have started since mount.
          if (modified.current || composing.current) return
          if (showSource) {
            const input = field.current
            if (!input || document.activeElement === input) return
            input.focus({ preventScroll: true })
            input.setSelectionRange(0, 0)
          } else if (!rich.current?.contains(document.activeElement)) editor.current?.focus()
        })
      : 0
    const protect = (e: BeforeUnloadEvent) => {
      if (modified.current) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', protect)
    return () => {
      alive.current = false
      cancelAnimationFrame(frame)
      window.removeEventListener('beforeunload', protect)
      release()
      editor.current?.destroy()
    }
  }, [])
  // Local saves advance the source version without remounting the editor or
  // replacing its undo history. Only a distinct external text needs a new view.
  useLayoutEffect(() => {
    if (modified.current || pending.current) return
    revision.current = etag
    if (initial.text !== base.current.text) install(initial.text)
    base.current = initial
  }, [initial.text, initial.tag, etag])
  const events = {
    onCompositionStart: () => {
      composing.current = true
      clearTimeout(timer.current)
    },
    onCompositionEnd: () => {
      composing.current = false
      if (modified.current) changed()
    },
    onBlur: () => {
      if (document.hasFocus() && active.current && !composing.current) void finish()
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.nativeEvent.isComposing || e.keyCode === 229 || !(e.ctrlKey || e.metaKey)) return
      if (e.key === 'Enter') {
        e.preventDefault()
        void finish().then((ok) => {
          if (ok) {
            if (showSource) showFormatted()
            else rich.current?.blur()
          }
        })
      }
      if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        void flush()
      }
    },
  }
  return (
    <>
      {showSource ? (
        <textarea
          className="whole-source"
          ref={field}
          rows={1}
          aria-label="Markdown 原文"
          spellCheck={false}
          {...events}
          onInput={() => {
            resize()
            changed()
          }}
        />
      ) : (
        <div
          ref={rich}
          className="formatted prose"
          aria-label={annotation ? '画布备注' : '正文'}
          data-hint={annotation ? '添加备注' : '写点什么…'}
          {...events}
        />
      )}
      {fault && (
        <span className="write-conflict" role="alert" data-locked>
          {fault}
          <button
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const link = document.createElement('a')
              link.href = URL.createObjectURL(new Blob([valueNow()]))
              link.download = node.title + '-草稿.md'
              link.click()
              setTimeout(() => URL.revokeObjectURL(link.href), 5000)
            }}
          >
            下载草稿
          </button>
          <button onMouseDown={(e) => e.preventDefault()} onClick={discard}>
            放弃草稿，查看最新内容
          </button>
        </span>
      )}
    </>
  )
}
