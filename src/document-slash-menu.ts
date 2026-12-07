import { flip, hide as hideClipped, offset, shift, size, type ComputePositionConfig } from '@floating-ui/dom'
import type { BlockEditFeatureConfig } from '@milkdown/crepe/feature/block-edit'
import { commandsCtx, editorViewCtx } from '@milkdown/kit/core'
import { clearTextInCurrentBlockCommand } from '@milkdown/kit/preset/commonmark'
import { addColAfterCommand, addRowAfterCommand } from '@milkdown/kit/preset/gfm'
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state'
import type { Ctx } from '@milkdown/kit/ctx'
import { renderDocumentCommands } from './document-command-list'

export function documentSlashMenu(root: HTMLElement, inCell: () => boolean): BlockEditFeatureConfig {
  const panel = root.closest('dialog')
  const bounds = () => ({
    boundary: panel ?? undefined,
    padding: { top: (panel?.querySelector('header')?.offsetHeight ?? 0) + 6, bottom: 8, left: 8, right: 8 },
  })
  const position: ComputePositionConfig = {
    strategy: 'fixed',
    placement: 'bottom-start',
    middleware: [
      offset(6), flip(bounds), shift(bounds), size(() => ({
        ...bounds(),
        apply({ availableWidth, availableHeight, elements }) {
          elements.floating.style.setProperty('--command-width', Math.max(0, availableWidth) + 'px')
          elements.floating.style.setProperty('--command-height', Math.max(0, availableHeight) + 'px')
        },
      })),
      hideClipped(bounds),
    ],
  }
  return {
    renderMenu: context => renderDocumentCommands(context, position),
    slashMenu: { floatingUIOptions: position },
    textGroup: { label: '文本', text: { label: '正文' }, h1: { label: '一级标题' }, h2: { label: '二级标题' },
      h3: { label: '三级标题' }, h4: null, h5: null, h6: null, quote: { label: '引用' }, divider: { label: '分隔线' } },
    listGroup: { label: '列表', bulletList: { label: '无序列表' }, orderedList: { label: '有序列表' }, taskList: { label: '待办清单' } },
    advancedGroup: { label: '内容块', image: { label: '图片' }, codeBlock: { label: '代码块' }, table: { label: '表格' }, math: { label: '公式' } },
    buildMenu(builder) {
      if (inCell()) {
        const items = builder.getGroup('advanced').group.items
        const icon = (key: string) => items.find(item => item.key === key)!.icon
        const cell = builder.clear().addGroup('cell', '单元格')
        const onCell = (run: (ctx: Ctx) => void) => (ctx: Ctx) => {
          const view = ctx.get(editorViewCtx)
          if (!view.state.selection.$from.node(-1)?.type.spec.tableRole?.includes('cell')) return
          ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key)
          run(ctx)
        }
        cell.addItem('image', { label: '图片', icon: icon('image'), onRun: onCell(ctx => {
          const view = ctx.get(editorViewCtx)
          view.dispatch(view.state.tr.replaceSelectionWith(view.state.schema.nodes.image.create({ src: '' })))
        }) })
        cell.addItem('math', { label: '行内公式', icon: icon('math'), onRun: onCell(ctx => {
          const view = ctx.get(editorViewCtx)
          const tr = view.state.tr.replaceSelectionWith(view.state.schema.nodes.math_inline.create({ value: 'x' }))
          view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, view.state.selection.from)))
        }) })
        cell.addItem('row', { label: '在下方插入行', icon: icon('table'), onRun: onCell(ctx => ctx.get(commandsCtx).call(addRowAfterCommand.key)) })
        cell.addItem('column', { label: '在右侧插入列', icon: icon('table'), onRun: onCell(ctx => ctx.get(commandsCtx).call(addColAfterCommand.key)) })
        return
      }
      builder.getGroup('text').addItem('callout', {
        label: '高亮块',
        icon: '<svg viewBox="0 0 24 24"><path d="M3 4h18v16H3zm2 2v12h14V6zm2 2h2v8H7zm5 1h5v2h-5zm0 4h4v2h-4z"/></svg>',
        onRun(ctx) {
          const view = ctx.get(editorViewCtx)
          if (view.state.selection.$from.node(-1)?.type.spec.tableRole?.includes('cell')) return
          ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key)
          const { schema, selection } = view.state
          const title = schema.nodes.paragraph.create(null, schema.text('重点', [schema.marks.strong.create()]))
          const quote = schema.nodes.blockquote.create(null, [title, schema.nodes.paragraph.create()])
          const start = selection.$from.before()
          const tr = view.state.tr.replaceWith(start, selection.$from.after(), quote)
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, start + quote.nodeSize - 2)).scrollIntoView())
          view.focus()
        },
      })
    },
  }
}
