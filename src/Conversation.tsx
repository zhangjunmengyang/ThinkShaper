import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  ArrowUpRight,
  AtSign,
  MessagesSquare,
  Minus,
  FileText,
  Network,
  ChevronDown,
} from 'lucide-react'
import type { BoardSession, Message } from './boards'
import type { Editor } from './canvas/canvas-engine'
import { entries } from './files'
import { createWorkspaceTools } from './workspace-tools'
import { addNote } from './canvas-commands'
export function Conversation({
  session,
  editor,
  onClose,
  onIntake,
}: {
  session: BoardSession
  editor: Editor | null
  onClose: () => void
  onIntake: () => void
}) {
  const draftKey = 'thinkshaper-draft:' + session.board.id
  const [draft, setDraft] = useState(
      () => sessionStorage.getItem(draftKey) || '',
    ),
    [refs, setRefs] = useState(false),
    [refId, setRefId] = useState(''),
    [, render] = useState(0)
  const [mode, setMode] = useState<'notes' | 'chat'>('chat')
  const bottom = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null)
  const tools = useMemo(
    () => (editor ? createWorkspaceTools(editor, session, '画布助手') : null),
    [editor, session],
  )
  const sending = useRef(false)
  const items = editor ? entries(editor) : [],
    mention = items.find((i) => i.id === refId)
  useEffect(() => {
    if (draft) sessionStorage.setItem(draftKey, draft)
    else sessionStorage.removeItem(draftKey)
  }, [draft, draftKey])
  const history = session.board.messages
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [history.length])
  async function send(text = draft) {
    if (!editor || !tools || !text.trim() || sending.current) return
    sending.current = true
    try {
      const value = text.trim(),
        files = entries(editor),
        chosen = files.find((f) => f.id === refId)
      let answer = ''
      if (mode === 'notes') {
        addNote(
          editor,
          editor.getViewportPageBounds().center,
          value,
          'yellow',
          false,
        )
        answer = '已作为便签放入画布。'
      } else if (chosen) {
        const result = await tools.read({ path: chosen.id })
        answer =
          chosen.name +
          '\n' +
          ('content' in result && result.content
            ? result.content + (result.nextOffset !== null ? '…' : '')
            : '可在画布文件夹中打开原件。')
      } else if (/文件|资料清单/.test(value)) {
        const result = await tools.list()
        answer =
          result.items.map((f) => '· ' + f.path).join('\n') +
            (result.next ? '\n其余文件可在画布文件夹中展开。' : '') ||
          '当前画布还是空的。'
      } else if (/大纲|有哪些主题/.test(value)) {
        const result = await tools.list({ kind: 'map' })
        const first = result.items[0]
        if (first) {
          const outline = await tools.read({
            path: first.ref,
            scope: 'outline',
          })
          answer =
            first.path +
            '\n' +
            ('items' in outline
              ? outline.items.map((t) => '· ' + t.title).join('\n')
              : '')
        } else answer = '画布中还没有思维导图。'
      } else
        answer =
          '这条问题已保存在当前画布。Pi 尚未接入，暂时可以读取引用文件、查看大纲，或将想法保存为便签。'
      const messages: Message[] = [
        ...session.board.messages,
        {
          role: 'user',
          text: (chosen ? '@' + chosen.name + '  ' : '') + value,
        },
        { role: 'assistant', text: answer },
      ]
      session.change({ messages })
      render((n) => n + 1)
      setDraft('')
      setRefId('')
      setRefs(false)
    } catch (e) {
      session.change({
        messages: [
          ...session.board.messages,
          {
            role: 'assistant',
            text: e instanceof Error ? e.message : '文件读取失败',
          },
        ],
      })
    } finally {
      sending.current = false
    }
  }
  return (
    <aside className="conversation floating" aria-label="画布对话">
      <header>
        <div>
          <span className="assistant-mark">
            <i />
            <i />
          </span>
          <strong>画布对话</strong>
        </div>
        <button className="icon" title="收起对话" onClick={onClose}>
          <Minus />
        </button>
      </header>
      <div className="messages">
        {!history.length ? (
          <div className="chat-empty">
            <div className="chat-symbol">
              <MessagesSquare size={25} strokeWidth={1.5} />
            </div>
            <h2>围绕画布提问</h2>
            <p>引用一份资料，或从当前大纲开始。</p>
            <button
              disabled={!editor}
              onClick={() => send('画布里有哪些主题？')}
            >
              <Network size={14} />
              查看当前大纲
              <ArrowUpRight size={13} />
            </button>
            <button onClick={onIntake}>
              <FileText size={14} />
              整理一份资料
              <ArrowUpRight size={13} />
            </button>
          </div>
        ) : (
          history.map((m, i) => (
            <div className={'message ' + m.role} key={i}>
              {m.role === 'assistant' && <span>画布助手 · 本地</span>}
              <p>{m.text}</p>
            </div>
          ))
        )}
        <div ref={bottom} />
      </div>
      <div className="composer">
        {mention && (
          <button className="ref-chip" onClick={() => setRefId('')}>
            @ {mention.name} ×
          </button>
        )}
        <textarea
          ref={input}
          value={draft}
          placeholder={mode === 'chat' ? '问问这张画布…' : '写下一张便签…'}
          aria-label="画布对话输入"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault()
              send()
            }
          }}
        />
        <div className="composer-tools">
          <button
            className="icon small"
            title="引用画布文件"
            onClick={() => setRefs(!refs)}
          >
            <AtSign />
          </button>
          <button
            className="mode-button"
            title="切换对话或便签"
            onClick={() => setMode(mode === 'chat' ? 'notes' : 'chat')}
          >
            {mode === 'chat' ? '本地预览' : '写便签'}
            <ChevronDown size={11} />
          </button>
          <button
            className="send"
            title="发送"
            disabled={!editor || !draft.trim()}
            onClick={() => send()}
          >
            <ArrowUp size={17} />
          </button>
        </div>
        {refs && (
          <div className="ref-menu floating">
            <strong>引用画布文件</strong>
            {items
              .filter((i) => i.kind !== 'folder')
              .map((i) => (
                <button
                  key={i.id}
                  onClick={() => {
                    setRefId(i.id)
                    setRefs(false)
                    input.current?.focus()
                  }}
                >
                  <AtSign size={13} />
                  {i.name}
                </button>
              ))}
            {!items.length && <span>暂无文件</span>}
          </div>
        )}
      </div>
    </aside>
  )
}
