import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { useAui } from '@assistant-ui/react'
import { History, Minus, Plus, Search, SquarePen, X } from 'lucide-react'
import type { CanvasSkill } from './SkillsPanel'
import type { CanvasAgent } from './use-canvas-agent'
import type { BoardSession } from './boards'
import type { Editor } from './canvas/canvas-engine'
import { entries } from './files'
import { ChatModelPicker } from './ChatModelPicker'
import { AgentThread, AgentDecision } from './AgentThread'
import { chatDraftKey, chatHistory, conversationOf } from './chat-history'
import { TooltipIconButton } from './assistant-ui/tooltip-icon-button'
import { Button } from './assistant-ui/ui/button'
import { Input } from './assistant-ui/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from './assistant-ui/ui/popover'
import { Command, CommandInput, CommandList, CommandItem, CommandEmpty } from './assistant-ui/ui/command'
import './assistant-ui/theme.css'
import './chat.css'

type Props = {
  session: BoardSession
  editor: Editor | null
  selectedSkill: CanvasSkill | null
  clearSkill: () => void
  agent: CanvasAgent
  onClose: () => void
  onDocument: (id: string) => void
  onNotice: (message: string) => void
}
type CanvasTools = Pick<Props, 'agent' | 'editor' | 'selectedSkill' | 'clearSkill'> & {
  refs: boolean
  setRefs: (open: boolean) => void
  mention?: { id: string; name: string }
  setRefId: (id: string) => void
}
const CanvasContext = createContext<CanvasTools | null>(null)
function useCanvasTools() {
  const data = useContext(CanvasContext)
  if (!data) throw Error('Missing canvas context')
  return data
}
const chatDate = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' })
function focusInput() {
  requestAnimationFrame(() =>
    document.querySelector<HTMLTextAreaElement>('.conversation .aui-composer-input')?.focus(),
  )
}

// Adapt the registry thread list to the active board, which owns thread IDs and titles.
function ChatHeader({ session, onClose }: Pick<Props, 'session' | 'onClose'>) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const { board, activeConversation } = session
  const rows = useMemo(() => chatHistory(board), [board.messages, board.conversationStarts])
  const title =
    rows.find((row) => row.id === activeConversation)?.title || (rows.length ? '新会话' : '画布对话')
  const filtered = rows.filter((row) =>
    (row.title || '新会话').toLowerCase().includes(search.trim().toLowerCase()),
  )
  function switchChat(id?: string) {
    setOpen(false)
    if (id) session.selectConversation(id)
    else session.newConversation()
    focusInput()
  }
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3">
      <strong className="min-w-0 truncate text-sm font-medium" title={title}>
        {title}
      </strong>
      <div className="flex shrink-0 items-center gap-1 text-muted-foreground">
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next)
            setSearch('')
          }}
        >
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="历史会话" title="历史会话">
              <History />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            aria-label="历史会话"
            align="end"
            alignOffset={-68}
            collisionPadding={16}
            className="flex max-h-[min(65dvh,360px)] w-72 max-w-[calc(100vw-48px)] flex-col gap-0.5 rounded-xl border-border p-2"
          >
            {rows.length > 0 && (
              <div data-slot="aui_thread-list-search" className="relative px-0.5 py-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  aria-label="搜索会话"
                  placeholder="搜索会话"
                  className="h-8 ps-8 text-sm"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            )}
            <div
              data-slot="aui_thread-list-items"
              className="flex min-h-0 flex-col gap-0.5 overflow-y-auto overscroll-contain"
            >
              {filtered.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  aria-current={row.id === activeConversation}
                  className="flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-start text-sm transition-colors hover:bg-muted focus-visible:bg-muted aria-current:bg-muted"
                  onClick={() => switchChat(row.id)}
                >
                  <span className="min-w-0 flex-1 truncate">{row.title || '新会话'}</span>
                  {row.updated > 0 && (
                    <time
                      className="text-xs text-muted-foreground"
                      dateTime={new Date(row.updated).toISOString()}
                    >
                      {chatDate.format(row.updated)}
                    </time>
                  )}
                </button>
              ))}
              {!filtered.length && (
                <p className="px-2.5 py-4 text-sm text-muted-foreground">
                  {rows.length ? '没有匹配的会话' : '发出第一条消息后，可以在这里找回会话。'}
                </p>
              )}
            </div>
          </PopoverContent>
        </Popover>
        <TooltipIconButton
          tooltip="新建会话"
          title="新建会话"
          className="size-8"
          onClick={() => switchChat()}
        >
          <SquarePen />
        </TooltipIconButton>
        <TooltipIconButton tooltip="收起对话" title="收起对话" className="size-8" onClick={onClose}>
          <Minus />
        </TooltipIconButton>
      </div>
    </div>
  )
}

function CanvasSuggestions() {
  const { editor, setRefs } = useCanvasTools()
  const aui = useAui()
  const suggestions = [
    { label: '查看当前大纲', prompt: '请查看画布中的思维导图，概括当前大纲。' },
    { label: '整理一份资料', prompt: '请把这份资料整理成一张思维导图。', attach: true },
  ]
  return (
    <div className="aui-thread-welcome-suggestions flex w-full flex-col">
      {suggestions.map((item) => (
        <div
          key={item.label}
          className="aui-thread-welcome-suggestion-display fade-in slide-in-from-bottom-2 animate-in fill-mode-both duration-200"
        >
          <button
            type="button"
            className="aui-thread-welcome-suggestion group hover:bg-foreground/[0.03] focus-visible:ring-ring/50 flex w-full items-baseline gap-2.5 rounded-md px-2 py-2 text-start text-sm transition-colors outline-none focus-visible:ring-1 motion-reduce:transition-none"
            disabled={!editor}
            onClick={() => {
              aui.composer().setText(item.prompt)
              if (item.attach) setRefs(true)
              else aui.composer().send()
            }}
          >
            <span
              aria-hidden
              className="text-muted-foreground/60 group-hover:text-foreground font-mono text-xs transition-colors motion-reduce:transition-none"
            >
              {'>'}
            </span>
            <span className="aui-thread-welcome-suggestion-text-1 text-foreground">{item.label}</span>
          </button>
        </div>
      ))}
    </div>
  )
}
function CanvasAttachments() {
  const { selectedSkill, clearSkill, mention, setRefId } = useCanvasTools()
  useEffect(() => {
    if (selectedSkill) focusInput()
  }, [selectedSkill])
  if (!selectedSkill && !mention) return null
  return (
    <div className="flex flex-wrap gap-1">
      {selectedSkill && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          title="取消本次技能"
          className="max-w-full"
          onClick={clearSkill}
        >
          <span className="truncate">{selectedSkill.title}</span>
          <X />
        </Button>
      )}
      {mention && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          title="取消引用"
          className="max-w-full"
          onClick={() => setRefId('')}
        >
          <span className="truncate">@ {mention.name}</span>
          <X />
        </Button>
      )}
    </div>
  )
}
function CanvasActions() {
  const { agent, editor, refs, setRefs, setRefId } = useCanvasTools()
  const items = editor && refs ? entries(editor).filter((i) => i.kind !== 'folder') : []
  return (
    <>
      <Popover open={refs} onOpenChange={setRefs}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            type="button"
            size="icon"
            title="引用画布文件"
            aria-label="引用画布文件"
            className="size-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
          >
            <Plus />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          className="w-72 max-w-[calc(100vw-52px)] rounded-xl border-border p-0"
          collisionPadding={16}
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <Command>
            <CommandInput placeholder="引用画布文件" aria-label="搜索画布文件" />
            <CommandList className="max-h-[min(38dvh,260px)]">
              <CommandEmpty>{items.length ? '没有匹配的文件' : '暂无文件'}</CommandEmpty>
              {items.map((item) => (
                <CommandItem
                  key={item.id}
                  value={item.id}
                  keywords={[item.name, item.path]}
                  onSelect={() => {
                    setRefId(item.id)
                    setRefs(false)
                    focusInput()
                  }}
                >
                  <span className="truncate" title={item.path}>
                    {item.path}
                  </span>
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {agent.models.length > 0 && <ChatModelPicker agent={agent} />}
    </>
  )
}
function PendingRequest() {
  const { agent } = useCanvasTools()
  if (agent.request)
    return (
      <div className="max-h-[42dvh] overflow-y-auto overscroll-contain">
        <AgentDecision key={agent.request.id} request={agent.request} decide={agent.decide} />
      </div>
    )
  return agent.error ? (
    <p
      className="rounded-md border border-destructive/20 bg-destructive/5 p-3 text-sm wrap-anywhere text-destructive"
      role="alert"
    >
      {agent.error}
    </p>
  ) : null
}
const slots = {
  Suggestions: CanvasSuggestions,
  ComposerContext: CanvasAttachments,
  ComposerExtra: CanvasActions,
  BeforeComposer: PendingRequest,
}

export function Conversation({
  session,
  editor,
  agent,
  selectedSkill,
  clearSkill,
  onClose,
  onDocument,
  onNotice,
}: Props) {
  const [refs, setRefs] = useState(false)
  const [refId, setRefId] = useState('')
  const { board, activeConversation } = session
  const history = useMemo(
    () => board.messages.filter((m) => conversationOf(m) === activeConversation),
    [board.messages, activeConversation],
  )
  const mention = editor && refId ? entries(editor).find((i) => i.id === refId) : undefined
  function send(text: string) {
    if (!agent.send(text, mention, selectedSkill?.name)) return false
    clearSkill()
    setRefId('')
    setRefs(false)
    return true
  }
  return (
    <aside
      className="conversation floating ts-chat"
      aria-label="画布对话"
      onClick={(e) => {
        const href = (e.target as Element).closest('a')?.getAttribute('href')
        if (!href || /^(https?:\/\/|mailto:)/i.test(href)) return
        e.preventDefault()
        if (!editor) return
        let path = href.replace(/^\.\//, '')
        try {
          path = decodeURIComponent(path)
        } catch {
          /* Literal percent in file name. */
        }
        const item = entries(editor).find((f) => f.path === path || f.id === path)
        if (item) onDocument(item.id)
        else onNotice('当前画布找不到这份文件')
      }}
    >
      <ChatHeader session={session} onClose={onClose} />
      <CanvasContext.Provider
        value={{ agent, editor, refs, setRefs, mention, setRefId, selectedSkill, clearSkill }}
      >
        <AgentThread
          history={history}
          agent={agent}
          slots={slots}
          send={send}
          draftKey={chatDraftKey(board.id, activeConversation)}
        />
      </CanvasContext.Provider>
    </aside>
  )
}
