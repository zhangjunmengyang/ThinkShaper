import { useLayoutEffect, useMemo, useState, type PropsWithChildren } from 'react'
import {
  AssistantRuntimeProvider,
  useAuiState,
  useExternalStoreRuntime,
  type ThreadMessageLike,
  type ToolCallMessagePartComponent,
} from '@assistant-ui/react'
import { Globe, ShieldCheck, Terminal } from 'lucide-react'
import type { AgentStep, Message } from './boards'
import type { CanvasAgent, Decision } from './use-canvas-agent'
import { Thread, type ThreadComponents, type ThreadGroupPart } from './assistant-ui/thread.aui'
import { ToolTimeline } from './assistant-ui/tool-timeline'
import { ToolCall } from './assistant-ui/tool-call'
import { TerminalBlock } from './assistant-ui/terminal-block'
import { ApprovalCard } from './assistant-ui/approval-card'
import { OptionText, row } from './assistant-ui/option-list'
import { ShimmerLabel, paper, inkButton, ghostButton } from './assistant-ui/surfaces'
import { Input } from './assistant-ui/ui/input'
import { cn } from './assistant-ui/cn'

const labels: Record<string, string> = {
  canvas_list: '查看画布',
  canvas_read: '读取资料',
  canvas_write: '写入画布',
  canvas_edit: '编辑文档',
  canvas_move: '移动文件',
  canvas_delete: '删除文件',
  canvas_extract: '提取素材',
  canvas_attach: '添加附件',
  skill_list: '查找技能',
  skill_read: '读取技能',
  bash: '运行命令',
  webfetch: '读取网页',
  websearch: '搜索网页',
  edit: '修改文件',
  write: '写入文件',
  read: '读取文件',
  glob: '查找文件',
  grep: '搜索内容',
  question: '询问你',
  todowrite: '更新计划',
  external_directory: '访问工作目录外的文件',
}
const states = { running: '进行中', completed: '已完成', error: '失败', cancelled: '已停止' }

type Row = Message & { liveStatus?: string }
function convertMessage(row: Row, index: number): ThreadMessageLike {
  const steps = (Array.isArray(row.steps) ? row.steps : []).filter(
    (s) =>
      s &&
      typeof s.id === 'string' &&
      typeof s.name === 'string' &&
      Object.hasOwn(states, s.state) &&
      (!s.target || typeof s.target === 'string') &&
      (!s.detail || typeof s.detail === 'string'),
  )
  return {
    id: String(index),
    role: row.role,
    content: [
      ...steps.map((s) => ({
        type: 'tool-call' as const,
        toolCallId: s.id,
        toolName: s.name,
        args: { target: s.target || '' },
        result: s.state === 'running' ? undefined : s.state,
        isError: s.state === 'error',
        artifact: s,
      })),
      ...(row.text ? [{ type: 'text' as const, text: row.text }] : []),
    ],
    status:
      row.role === 'user'
        ? undefined
        : row.liveStatus
          ? { type: 'running' }
          : { type: 'complete', reason: 'stop' },
    metadata: {
      custom: {
        label: row.liveStatus || [row.engine, row.model].filter(Boolean).join(' · ') || '画布助手',
      },
    },
  }
}

function Activity({ group, children }: PropsWithChildren<{ group: ThreadGroupPart }>) {
  const [expanded, setExpanded] = useState<boolean>()
  const live = useAuiState((s) => s.message.status?.type === 'running')
  const parts = useAuiState((s) => s.message.parts)
  const steps = group.indices.flatMap((i) => {
    const part = parts[i]
    return part?.type === 'tool-call' ? [part.artifact as AgentStep] : []
  })
  const failed = steps.filter((step) => step.state === 'error').length
  const cancelled = steps.some((step) => step.state === 'cancelled')
  const count = steps.length + ' 步'
  return (
    <ToolTimeline
      steps={[]}
      stats={[]}
      visibleSteps={steps.length}
      open={expanded ?? (live || failed > 0)}
      onOpenChange={setExpanded}
      streaming={live}
      activeLabel={'正在执行 · ' + count}
      restingLabel={
        (cancelled ? '已停止' : '执行记录') + ' · ' + count + (failed ? ' · ' + failed + ' 步失败' : '')
      }
      className="agent-log mb-3 max-w-full"
    >
      {children}
    </ToolTimeline>
  )
}

const Step: ToolCallMessagePartComponent = ({ artifact }) => {
  const [open, setOpen] = useState(false)
  const step = artifact as AgentStep
  const command = step.name === 'bash' ? step.target : undefined
  const label = labels[step.name] || step.name
  const running = step.state === 'running'
  const failed = step.state === 'error'
  const output = command && /^\s*\(no output\)\s*$/i.test(step.detail || '') ? '' : step.detail || ''
  const lines = output ? output.split('\n') : []
  const duration =
    step.duration && step.duration >= 1000 ? ' · ' + Math.round(step.duration / 1000) + ' 秒' : ''
  return (
    <div data-step-state={step.state} className="min-w-0">
      <ToolCall
        className="max-w-full"
        label={label + (step.state === 'cancelled' ? ' · 已停止' : '')}
        activeLabel={label}
        query={command || step.target || ''}
        request={step.target || label}
        result={output || states[step.state] + duration}
        running={running}
        failed={failed}
        cancelled={step.state === 'cancelled'}
        open={open}
        onOpenChange={setOpen}
      >
        {command ? (
          <TerminalBlock
            className="mt-2 mb-1 max-w-full"
            command={command}
            lines={failed ? [] : lines}
            stderr={failed ? (lines.length ? lines : ['执行失败']) : undefined}
            done={!running}
            cancelled={step.state === 'cancelled'}
            visibleCount={lines.length || 1}
            maxCollapsedLines={6}
            resultLabel={states[step.state]}
            durationMs={step.duration}
          />
        ) : undefined}
      </ToolCall>
    </div>
  )
}

function Indicator() {
  const label = useAuiState((s) => s.message.metadata.custom.label)
  const hasSteps = useAuiState((s) => s.message.parts.some((p) => p.type === 'tool-call'))
  return hasSteps ? null : (
    <ShimmerLabel className="text-muted-foreground text-sm">{String(label)}</ShimmerLabel>
  )
}

// BoardSession remains the source of truth, including imported and background chats.
export function AgentThread({
  history,
  agent,
  draftKey,
  send,
  slots,
}: {
  history: Message[]
  agent: CanvasAgent
  draftKey: string
  send: (text: string) => boolean
  slots: ThreadComponents
}) {
  const messages = useMemo<Row[]>(
    () =>
      agent.status
        ? [
            ...history,
            { role: 'assistant', liveStatus: agent.status, text: agent.answer, steps: agent.steps },
          ]
        : history,
    [history, agent.status, agent.answer, agent.steps],
  )
  const runtime = useExternalStoreRuntime<Row>({
    messages,
    convertMessage,
    isRunning: !!agent.status,
    onNew: async (message) => {
      const text = message.content.map((p) => (p.type === 'text' ? p.text : '')).join('\n')
      if (!send(text.trim())) runtime.thread.composer.setText(text)
    },
    onCancel: async () => agent.cancel(),
  })
  useLayoutEffect(() => {
    const composer = runtime.thread.composer
    const draft = sessionStorage.getItem(draftKey)
    if (draft) composer.setText(draft)
    return composer.subscribe(() => {
      const text = composer.getState().text
      if (text) sessionStorage.setItem(draftKey, text)
      else sessionStorage.removeItem(draftKey)
    })
  }, [runtime, draftKey])
  const components = useMemo<ThreadComponents>(
    () => ({ ...slots, ToolGroup: Activity, ToolFallback: Step, Indicator }),
    [slots],
  )
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Thread components={components} />
    </AssistantRuntimeProvider>
  )
}

export function AgentDecision({
  request,
  decide,
}: {
  request: Decision
  decide: CanvasAgent['decide']
}) {
  const questions = request.questions || []
  const [selected, setSelected] = useState<string[][]>(() => questions.map(() => []))
  const [custom, setCustom] = useState<string[]>(() => questions.map(() => ''))
  const answers = selected.map((row, i) => (custom[i].trim() ? [...row, custom[i].trim()] : row))
  const action = request.action || ''
  if (request.type === 'approval')
    return (
      <ApprovalCard
        state="request"
        title={'允许' + (labels[action] || action) + '？'}
        subtitle="仅限本次操作"
        icon={
          action === 'bash' ? (
            <Terminal className="size-4" />
          ) : action.startsWith('web') ? (
            <Globe className="size-4" />
          ) : (
            <ShieldCheck className="size-4" />
          )
        }
        command={request.body}
        className="max-w-full"
        description={
          action === 'bash'
            ? '命令将在本机运行，可能访问画布以外的文件和网络。'
            : action === 'websearch'
              ? '搜索词将发送给 Exa。'
              : undefined
        }
        allowOnceLabel="允许这一次"
        denyLabel="拒绝"
        onDeny={() => decide(request.id, false)}
        onAllowOnce={() => decide(request.id, true)}
      />
    )
  return (
    <div role="group" aria-label="需要补充信息" className={cn(paper, 'space-y-3 rounded-[20px] p-4')}>
      {questions.map((q, i) => (
        <fieldset key={i} className="min-w-0">
          <legend className="mb-2 text-sm font-medium">{q.question}</legend>
          {q.options.map((o) => (
            <label key={o.label} className={cn(row, 'cursor-pointer hover:bg-muted')}>
              <input
                type={q.multiple ? 'checkbox' : 'radio'}
                name={'question-' + i}
                className="mt-1 accent-foreground"
                checked={selected[i].includes(o.label)}
                onChange={(e) => {
                  const next = !q.multiple
                    ? [o.label]
                    : e.target.checked
                      ? [...selected[i], o.label]
                      : selected[i].filter((v) => v !== o.label)
                  setSelected(selected.map((v, j) => (i === j ? next : v)))
                  if (!q.multiple) setCustom(custom.map((v, j) => (i === j ? '' : v)))
                }}
              />
              <OptionText option={{ id: o.label, ...o }} />
            </label>
          ))}
          {q.custom !== false && (
            <Input
              aria-label="填写其他回答"
              placeholder="填写其他回答"
              value={custom[i]}
              onChange={(e) => {
                setCustom(custom.map((v, j) => (i === j ? e.target.value : v)))
                if (!q.multiple) setSelected(selected.map((v, j) => (i === j ? [] : v)))
              }}
            />
          )}
        </fieldset>
      ))}
      <div className="flex justify-end gap-2 text-sm">
        <button
          type="button"
          className={cn(ghostButton, 'h-8 px-3')}
          onClick={() => decide(request.id, false)}
        >
          跳过
        </button>
        <button
          type="button"
          className={cn(inkButton, 'h-8 rounded-full px-3 disabled:opacity-50')}
          disabled={answers.some((row) => !row.length)}
          onClick={() => decide(request.id, true, answers)}
        >
          继续
        </button>
      </div>
    </div>
  )
}
