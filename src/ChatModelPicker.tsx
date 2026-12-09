import type { CanvasAgent } from './use-canvas-agent'
import {
  ModelSelectorRoot,
  ModelSelectorTrigger,
  ModelSelectorContent,
  ModelSelectorSearch,
  ModelSelectorList,
} from './assistant-ui/model-selector'

export function ChatModelPicker({ agent }: { agent: CanvasAgent }) {
  const name = agent.models.find((m) => m.id === agent.selected)?.name || '未选择'
  return (
    <ModelSelectorRoot models={agent.models} value={agent.selected} onValueChange={agent.choose}>
      <ModelSelectorTrigger
        size="sm"
        variant="ghost"
        disabled={!!agent.status}
        title={name}
        aria-label={'选择对话模型，当前为' + name}
        className="min-w-0 gap-1 rounded-full px-1.5 text-[13px] text-muted-foreground"
      >
        <span className="truncate">{name}</span>
      </ModelSelectorTrigger>
      <ModelSelectorContent
        searchable
        side="top"
        align="end"
        collisionBoundary={document.querySelector('.conversation')}
        collisionPadding={8}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          document
            .querySelector<HTMLButtonElement>('.conversation [data-slot=model-selector-trigger]')
            ?.focus()
        }}
        className="model-popover max-w-(--radix-popover-content-available-width) border-border"
      >
        <ModelSelectorSearch aria-label="搜索模型" />
        <ModelSelectorList aria-label="可用模型" className="max-h-[min(300px,42dvh)]" />
      </ModelSelectorContent>
    </ModelSelectorRoot>
  )
}
