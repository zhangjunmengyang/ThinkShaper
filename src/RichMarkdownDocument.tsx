import { useLayoutEffect, useRef } from 'react'
import { Crepe } from '@milkdown/crepe'
import { editorViewCtx, editorViewOptionsCtx, remarkStringifyOptionsCtx } from '@milkdown/kit/core'
import { uploadConfig } from '@milkdown/kit/plugin/upload'
import { fileText } from './canvas-commands'
import { listenerConfigCtx } from '@milkdown/kit/plugin/listener'
import { documentSlashMenu } from './document-slash-menu'
import { CellSelection } from '@milkdown/kit/prose/tables'
import { TextSelection } from '@milkdown/kit/prose/state'
import { insert } from '@milkdown/kit/utils'
import { needsMarkdownSource } from './markdown-source'
import type { DocumentInput } from './MarkdownSurface'
import '@milkdown/crepe/theme/common/style.css'
import '@milkdown/crepe/theme/frame.css'
import './rich-document.css'

export function RichMarkdownDocument({ value, onChange, label = 'Markdown 正文', hint = '输入 / 选择内容块',
  writable = true, onSourceRequired }: DocumentInput & { onSourceRequired: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<Crepe | null>(null)
  const committed = useRef(value)
  const latest = useRef({ value, onChange, writable, onSourceRequired })
  latest.current = { value, onChange, writable, onSourceRequired }

  useLayoutEffect(() => {
    let active = true
    const root = document.createElement('div')
    host.current!.append(root)
    // Keep ProseMirror's node selection from replacing the native upload label on mousedown.
    root.addEventListener('mousedown', event => {
      if ((event.target as Element).closest('.milkdown-image-inline label.uploader')) {
        event.preventDefault()
        event.stopPropagation()
      }
    }, true)
    root.addEventListener('click', event => {
      const label = (event.target as Element).closest<HTMLLabelElement>('.milkdown-image-inline label.uploader')
      if (label?.control instanceof HTMLInputElement && !label.control.disabled) {
        event.preventDefault()
        event.stopPropagation()
        label.control.click()
      }
    }, true)
    committed.current = latest.current.value
    let inTableCell = false
    const crepe = new Crepe({
      root, defaultValue: committed.current, preserveSource: true,
      featureConfigs: {
        [Crepe.Feature.ImageBlock]: { onUpload:fileText, inlineUploadButton:'选择图片', blockUploadButton:'选择图片',
          inlineUploadPlaceholderText:'粘贴图片地址', blockUploadPlaceholderText:'粘贴图片地址', blockCaptionPlaceholderText:'图片说明' },
        [Crepe.Feature.Placeholder]: { text: hint, mode: 'block' },
        [Crepe.Feature.BlockEdit]: documentSlashMenu(root, () => inTableCell),
      },
    })
    editor.current = crepe
    crepe.setReadonly(!latest.current.writable)
    crepe.editor.config(ctx => {
      ctx.update(uploadConfig.key, options => ({ ...options,
        getInsertPos(event, context, defaultPos) {
          const view = context.get(editorViewCtx)
          const { doc, selection } = view.state
          const pos = doc.resolve(defaultPos)
          // Immediately after a row or column operation the editor can still have a CellSelection.
          if (pos.parent.inlineContent) return defaultPos
          const td = event.target instanceof Element ? event.target.closest('td,th') : null
          if (td && view.dom.contains(td)) return TextSelection.near(doc.resolve(view.posAtDOM(td, 0))).from
          if (selection instanceof CellSelection) return TextSelection.near(selection.$headCell, 1).from
          return options.getInsertPos?.(event, context, defaultPos) ?? defaultPos
        },
        uploader: async (files, schema, context, pos) => {
        const view = context.get(editorViewCtx)
        const at = view.state.doc.resolve(pos ?? view.state.selection.from)
        if (!at.node(-1)?.type.spec.tableRole?.includes('cell')) return options.uploader(files, schema, context, pos)
        return Promise.all(Array.from(files).filter(f => f.type.startsWith('image/')).map(async file =>
          schema.nodes.image.create({ src:await fileText(file), alt:file.name })))
      } }))
      ctx.set(listenerConfigCtx, { debounce: 0 })
      ctx.update(remarkStringifyOptionsCtx, options => ({ ...options, bullet:'-' as const, listItemIndent:'one' as const }))
      ctx.update(editorViewOptionsCtx, options => ({ ...options,
        attributes: { role:'textbox', 'aria-label':label, 'aria-multiline':'true', spellcheck:'true' },
        handleDOMEvents: { ...options.handleDOMEvents, beforeinput: (view, event) => {
          const input = event as InputEvent
          if (!view.editable || input.inputType !== 'insertText' || input.isComposing || !input.data?.includes('\n')) return false
          input.preventDefault()
          insert(input.data)(ctx)
          return true
        } },
      }))
    })
    crepe.on(listener => listener.selectionUpdated((_ctx, selection) => {
      inTableCell = Boolean(selection.$from.node(-1)?.type.spec.tableRole?.includes('cell'))
    }))
    crepe.on(listener => listener.markdownUpdated((_ctx, markdown) => {
      if (!active) return
      const text = committed.current.endsWith('\n') ? markdown : markdown.replace(/\r?\n$/, '')
      if (text === committed.current) return
      committed.current = text
      latest.current.onChange(text)
    }))
    const ready = crepe.create().catch(() => { if (active) latest.current.onSourceRequired() })
    return () => {
      active = false
      editor.current = null
      root.remove()
      void ready.then(() => crepe.destroy())
    }
  }, [hint, label])

  useLayoutEffect(() => {
    if (!editor.current || value === committed.current) return
    if (needsMarkdownSource(value)) { latest.current.onSourceRequired(); return }
    committed.current = value
    editor.current.setMarkdown(value, { addToHistory:false })
  }, [value])
  useLayoutEffect(() => { editor.current?.setReadonly(!writable) }, [writable])
  return <div ref={host} className="markdown-surface rich-document" />
}
