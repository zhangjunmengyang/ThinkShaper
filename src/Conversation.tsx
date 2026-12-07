import { useEffect, useRef, useState } from 'react'
import {
  Terminal,
  ArrowUp,
  ArrowUpRight,
  AtSign,
  MessagesSquare,
  Minus,
  Square,
  FileText,
  Network,
} from 'lucide-react'
import type { CanvasAgent } from './use-canvas-agent'
import type { BoardSession } from './boards'
import type { Editor } from './canvas/canvas-engine'
import { entries } from './files'
import type { LocalAgent } from './use-local-agent'
import { LocalAgentPanel } from './LocalAgentPanel'
import { ChatModelPicker } from './ChatModelPicker'
import { ChatMarkdown } from './ChatMarkdown'
import './chat.css'
export function Conversation({
  session,
  editor,
  agent,
  localAgent,
  onClose,
  onDocument,
  onNotice,
}: {
  session: BoardSession
  editor: Editor | null
  localAgent: LocalAgent
  agent: CanvasAgent
  onClose: () => void
  onDocument: (id: string) => void
  onNotice: (message: string) => void
}) {
  const [showLocal, setShowLocal] = useState(false)
  const draftKey = 'thinkshaper-draft:' + session.board.id
  const [draft, setDraft] = useState(
      () => sessionStorage.getItem(draftKey) || '',
    ),
    [refs, setRefs] = useState(false),
    [refId, setRefId] = useState('')
  const messages = useRef<HTMLDivElement>(null),
    following = useRef(true),
    input = useRef<HTMLTextAreaElement>(null)
  const items = editor && (refs || refId) ? entries(editor) : [],
    mention = items.find((i) => i.id === refId)
  useEffect(() => {
    if (draft) sessionStorage.setItem(draftKey, draft)
    else sessionStorage.removeItem(draftKey)
  }, [draft, draftKey])
  const history = session.board.messages
  useEffect(() => {
    const el = messages.current
    if (following.current && el) el.scrollTop = el.scrollHeight
  }, [history.length, agent.answer, agent.status])
  function send(text = draft) {
    if (!agent.send(text.trim(), mention)) return
    following.current = true
    if (text === draft) setDraft('')
    setRefId('')
    setRefs(false)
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
        <div>
          {window.thinkshaperDesktopKey && (
            <button
              className="icon"
              aria-pressed={showLocal}
              title="在本机 Agent 中继续"
              onClick={() => {
                setShowLocal(!showLocal)
                if (!showLocal) void localAgent.refresh()
              }}
            >
              <Terminal />
            </button>
          )}
          <button className="icon" title="收起对话" onClick={onClose}>
            <Minus />
          </button>
        </div>
      </header>
      {showLocal && (
        <LocalAgentPanel agent={localAgent} close={() => setShowLocal(false)} />
      )}
      <div className="messages" ref={messages}
        onScroll={(e) => {
          const el = e.currentTarget
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
        }}
        onClick={(e) => {
          const link = (e.target as Element).closest('a')
          const href = link?.getAttribute('href')
          if (!href || /^(https?:\/\/|mailto:)/i.test(href)) return
          e.preventDefault()
          if (!editor) return
          let path = href.replace(/^\.\//, '')
          try { path = decodeURIComponent(path) } catch { /* Some filenames contain literal percent signs. */ }
          const item = entries(editor).find((f) => f.path === path || f.id === path)
          if (item) onDocument(item.id)
          else onNotice('当前画布找不到这份文件')
        }}>
        {!history.length ? (
          <div className="chat-empty">
            <div className="chat-symbol">
              <MessagesSquare size={25} strokeWidth={1.5} />
            </div>
            <h2>围绕画布对话</h2>
            <p>可以提问、记便签，也可以把资料整理成导图。</p>
            <button
              disabled={!editor}
              onClick={() => send('请查看画布中的思维导图，概括当前大纲。')}
            >
              <Network size={14} />
              查看当前大纲
              <ArrowUpRight size={13} />
            </button>
            <button disabled={!editor} onClick={() => {
              if (!draft.trim()) setDraft('请把这份资料整理成一张思维导图。')
              setRefs(true)
              input.current?.focus()
            }}>
              <FileText size={14} />
              整理一份资料
              <ArrowUpRight size={13} />
            </button>
          </div>
        ) : (
          history.map((m, i) => (
            <div className={'message ' + m.role} key={i}>
              {m.role === 'assistant' && (
                <span className="message-byline">{m.model || '画布助手 · 本地'}</span>
              )}
              <ChatMarkdown text={m.text} />
            </div>
          ))
        )}
        {agent.status && (
          <div className="message assistant" role="status">
            <span className="message-byline">{agent.status}</span>
            {agent.answer && <ChatMarkdown text={agent.answer} />}
          </div>
        )}
        {agent.error && (
          <p className="chat-error" role="alert">
            {agent.error}
          </p>
        )}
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
          placeholder="问问题，或说说想在画布上做什么…"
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
          {agent.models.length > 0 && (
            <ChatModelPicker agent={agent} />
          )}
          {agent.status ? (
            <button className="send" title="停止回复" onClick={agent.cancel}>
              <Square size={13} />
            </button>
          ) : (
            <button
              className="send"
              title="发送"
              disabled={!editor || !draft.trim()}
              onClick={() => send()}
            >
              <ArrowUp size={17} />
            </button>
          )}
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
