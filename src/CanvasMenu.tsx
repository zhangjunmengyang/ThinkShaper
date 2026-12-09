import { useEffect, useRef, useState, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import {
  Scissors,
  Copy,
  ClipboardPaste,
  CopyPlus,
  Trash2,
  Layers,
  ArrowUpToLine,
  ArrowDownToLine,
  ArrowUp,
  ArrowDown,
  FlipHorizontal2,
  FlipVertical2,
  Paintbrush,
  LockKeyhole,
  MoreHorizontal,
  Image,
  Square,
  Check,
  ChevronRight,
  ChevronLeft,
  Type,
  Pencil,
  Workflow,
  SquarePlus,
  PanelTopClose,
  Scan,
  FolderOpen,
  Network,
  Group,
  Link2,
  Plus,
  StickyNote,
  Maximize,
  FileImage,
  Frame,
  SquareMousePointer,
} from 'lucide-react'
import type { Editor } from './canvas/canvas-engine'
import {
  duplicateCanvasObject,
  topicMenuEvent,
  type MenuAction,
  type MenuRequest,
} from './canvas/context-actions'
import { addNote, focusShapes } from './canvas-commands'
import { createMindMap } from './canvas/canvas-mind-map'
const icons: Record<string, typeof Copy> = {
  cut: Scissors,
  copy: Copy,
  paste: ClipboardPaste,
  duplicateSelection: CopyPlus,
  deleteSelectedElements: Trash2,
  arrange: Layers,
  bringForward: ArrowUp,
  sendBackward: ArrowDown,
  bringToFront: ArrowUpToLine,
  sendToBack: ArrowDownToLine,
  flipHorizontal: FlipHorizontal2,
  flipVertical: FlipVertical2,
  appearance: Paintbrush,
  copyStyles: Paintbrush,
  pasteStyles: ClipboardPaste,
  toggleElementLock: LockKeyhole,
  more: MoreHorizontal,
  output: Image,
  copyAsPng: FileImage,
  copyAsSvg: Frame,
  copyText: Type,
  edit: Pencil,
  child: Workflow,
  sibling: SquarePlus,
  parent: Network,
  fold: PanelTopClose,
  locate: Scan,
  open: FolderOpen,
  group: Group,
  hyperlink: Link2,
  copyElementLink: Link2,
  add: Plus,
  note: StickyNote,
  map: Network,
  fit: Maximize,
  selectAll: SquareMousePointer,
  wrapSelectionInFrame: Frame,
}
const labels: Record<string, string> = {
  cut: '剪切',
  copy: '复制',
  duplicateSelection: '创建副本',
  wrapSelectionInFrame: '放入新区域',
  removeAllElementsFromFrame: '移出区域',
  selectAllElementsInFrame: '选中区域内对象',
  copyAsPng: '复制为 PNG',
  copyAsSvg: '复制为 SVG',
  copyText: '复制文字',
  copyStyles: '复制样式',
  copyElementLink: '复制对象链接',
  addToLibrary: '添加到素材库',
  gridMode: '显示网格',
  objectsSnapMode: '对象吸附',
  stats: '画布统计',
  zenMode: '专注模式',
  viewMode: '只读模式',
  toggleCropEditor: '裁剪图片',
  textAutoResize: '文字自动宽度',
  wrapTextInContainer: '将文字放入容器',
}
const short = (value: string) =>
  value
    .replace(/Cmd\+|Command\+/g, '⌘')
    .replace(/Shift\+/g, '⇧')
    .replace(/Option\+|Alt\+/g, '⌥')
    .replace(/Delete/g, '⌫')
type Panel = { group: MenuAction; left: number; top: number; inline: boolean }
export function CanvasMenu({
  editor,
  backgroundPicker,
  onFile,
  onError,
}: {
  editor: Editor
  backgroundPicker: React.ReactNode
  onFile: (id: string) => void
  onError: (s: string) => void
}) {
  const [menu, setMenu] = useState<MenuRequest | null>(null),
    [sub, setSub] = useState<Panel | null>(null)
  const root = useRef<HTMLDivElement>(null),
    child = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ onFile, onError })
  callbacks.current = { onFile, onError }
  const close = () => {
    setMenu(null)
    setSub(null)
    if (editor.api.getAppState().contextMenu)
      editor.api.updateScene({ appState: { contextMenu: null } })
  }
  useEffect(() => {
    const container = editor.getContainer()
    let point = { x: 0, y: 0 },
      frame = 0,
      native: Element | null = null
    function show(m: MenuRequest) {
      setMenu(m)
      setSub(null)
    }
    function topic(event: Event) {
      const data = (event as CustomEvent<MenuRequest & { shapeId: string }>)
        .detail
      editor.api.updateScene({ appState: { contextMenu: null } })
      const group: MenuAction = {
        id: 'map',
        label: '整张导图',
        divider: true,
        children: [
          {
            id: 'open',
            label: '查看大纲文件',
            run: () => callbacks.current.onFile(data.shapeId),
          },
          {
            id: 'duplicateSelection',
            label: '复制整张导图',
            run: () => duplicateCanvasObject(editor, data.shapeId),
          },
          {
            id: 'locate',
            label: '定位整张导图',
            run: () => focusShapes(editor, [data.shapeId]),
          },
          {
            id: 'deleteSelectedElements',
            label: '删除整张导图',
            divider: true,
            run: () => editor.deleteShapes([data.shapeId]),
          },
        ],
      }
      const arrange = {
        id: 'arrange',
        label: '导图图层',
        children: [
          ['bringForward', '上移一层'],
          ['sendBackward', '下移一层'],
          ['bringToFront', '置于顶层'],
          ['sendToBack', '置于底层'],
        ].map(([id, label]) => ({
          id,
          label,
          run: () => editor.arrangeShape(data.shapeId, id),
        })),
      }
      show({ ...data, items: [...data.items, arrange, group] })
    }
    function capture(e: MouseEvent) {
      point = { x: e.clientX, y: e.clientY }
      native = null
      schedule()
      const target = e.target as Element
      if (target.closest('input,textarea,[contenteditable=true],[data-topic]'))
        return
      const shape = editor.getShapeAtPoint(editor.screenToPage(point))
      if (
        shape?.type === 'mindmap' &&
        !shape.isLocked &&
        !editor.getInstanceState().isReadonly &&
        editor.api.getAppState().activeTool.type === 'selection'
      ) {
        const rootTopic = container.querySelector(
          '[data-mind-map="' + CSS.escape(shape.id) + '"] [data-root]',
        )
        if (rootTopic) {
          e.preventDefault()
          e.stopImmediatePropagation()
          rootTopic.dispatchEvent(
            new MouseEvent('contextmenu', {
              bubbles: true,
              cancelable: true,
              clientX: point.x,
              clientY: point.y,
              button: 2,
            }),
          )
          return
        }
      }
      if (target.closest('[data-file-card]')) {
        e.preventDefault()
        e.stopImmediatePropagation()
        container.querySelector('canvas.interactive')?.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: point.x,
            clientY: point.y,
            button: 2,
          }),
        )
      }
    }
    async function copyImage(format: 'png' | 'svg') {
      const selected = editor.getSelectedShapeIds(),
        ids = selected.length
          ? selected
          : editor.getCurrentPageShapes().map((s) => s.id)
      const pending = editor
        .toImage(ids, { format, compose: true })
        .then((v) => v.blob)
      if (format === 'svg')
        await navigator.clipboard.writeText(await (await pending).text())
      else
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': pending }),
        ])
    }
    function sync() {
      const list = container.querySelector('.context-menu')
      if (!list) {
        if (native) {
          native = null
          if (!editor.api.getAppState().contextMenu)
            setMenu((prev) =>
              prev?.items.some((x) => x.id === 'map' && x.children)
                ? prev
                : null,
            )
        }
        return
      }
      if (list === native) return
      native = list
      const actions = new Map<string, MenuAction>()
      for (const node of list.querySelectorAll<HTMLElement>(
        'li[data-testid]',
      )) {
        const id = node.dataset.testid!,
          button = node.querySelector('button')
        if (!button) continue
        actions.set(id, {
          id,
          label:
            labels[id] ||
            node.querySelector('.context-menu-item__label')?.textContent ||
            id,
          shortcut: short(node.querySelector('kbd')?.textContent || ''),
          checked: button.classList.contains('checkmark'),
          run:
            id === 'copyAsPng'
              ? () => copyImage('png')
              : id === 'copyAsSvg'
                ? () => copyImage('svg')
                : () => button.click(),
        })
      }
      const items: MenuAction[] = []
      const take = (...ids: string[]) =>
        ids.flatMap((id) => {
          const a = actions.get(id)
          actions.delete(id)
          return a ? [a] : []
        })
      function group(id: string, label: string, list: MenuAction[]) {
        if (list.length) items.push({ id, label, children: list })
      }
      const blank = actions.has('selectAll'),
        pt = editor.screenToPage(point)
      if (blank) {
        items.push(
          {
            id: 'note',
            label: '新建便签',
            run: () => {
              addNote(editor, pt)
            },
          },
          {
            id: 'map',
            label: '新建思维导图',
            run: () => createMindMap(editor, '中心主题', pt),
          },
        )
        items.push(...take('paste', 'selectAll'))
        items.push({
          id: 'fit',
          label: '适应画布',
          divider: true,
          run: () => focusShapes(editor),
        })
      } else {
        items.push(...take('cut', 'copy', 'paste', 'duplicateSelection'))
        const selected = editor.getSelectedShapeIds(),
          id = selected[0]
        if (selected.length === 1 && editor.getShape(id)?.type === 'note')
          items.unshift({
            id: 'edit',
            label: '编辑便签',
            run: () => editor.setEditingShape(id),
          })
        group(
          'arrange',
          '排列与图层',
          take(
            'bringForward',
            'sendBackward',
            'bringToFront',
            'sendToBack',
            'flipHorizontal',
            'flipVertical',
            'group',
            'ungroup',
            'wrapSelectionInFrame',
            'selectAllElementsInFrame',
            'removeAllElementsFromFrame',
          ),
        )
      }
      group('output', '复制为…', take('copyAsPng', 'copyAsSvg', 'copyText'))
      const last = take('toggleElementLock', 'deleteSelectedElements')
      group('more', '更多操作', [...actions.values()])
      if (last.length) last[0].divider = true
      items.push(...last)
      show({ ...point, items })
    }
    const schedule = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          sync()
        })
    }
    const observer = new MutationObserver((records) => {
      if (
        records.some((r) =>
          [...r.addedNodes, ...r.removedNodes].some(
            (n) =>
              n instanceof Element &&
              (n.matches('.context-menu,.popover') ||
                n.querySelector('.context-menu')),
          ),
        )
      )
        schedule()
    })
    observer.observe(container, { childList: true, subtree: true })
    container.addEventListener(topicMenuEvent, topic)
    container.addEventListener('contextmenu', capture, true)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      container.removeEventListener(topicMenuEvent, topic)
      container.removeEventListener('contextmenu', capture, true)
    }
  }, [editor])
  useEffect(() => {
    if (!menu) return
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.board-context')) close()
    }
    const dismiss = () => {
      if (!root.current?.querySelector('input[type=color]:focus')) close()
    }
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('resize', dismiss)
    window.addEventListener('blur', dismiss)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('blur', dismiss)
    }
  }, [menu, editor])
  useLayoutEffect(() => {
    if (menu && root.current) {
      const el = root.current
      el.style.left =
        Math.max(6, Math.min(menu.x, innerWidth - el.offsetWidth - 6)) + 'px'
      el.style.top =
        Math.max(6, Math.min(menu.y, innerHeight - el.offsetHeight - 6)) + 'px'
      el.focus({ preventScroll: true })
    }
  }, [menu])
  if (!menu) return null
  function openSub(item: MenuAction, row: HTMLElement, keyboard = false) {
    if (!item.children?.length) return
    const r = row.getBoundingClientRect(),
      box = root.current!.getBoundingClientRect(),
      width = 206,
      inline = innerWidth < 450
    const left = inline
      ? box.left
      : box.right + 3 + width <= innerWidth
        ? box.right + 3
        : Math.max(6, box.left - width - 3)
    const height = item.children.length * 31 + 20 + (inline ? 35 : 0)
    setSub({
      group: item,
      left,
      top: Math.max(
        6,
        Math.min(inline ? box.top : r.top - 5, innerHeight - height - 6),
      ),
      inline,
    })
    if (keyboard)
      requestAnimationFrame(() =>
        child.current?.querySelector<HTMLElement>('button')?.focus(),
      )
  }
  function invoke(item: MenuAction) {
    try {
      const work = item.run?.()
      close()
      if (work)
        void work.catch(() =>
          callbacks.current.onError('操作未完成，请检查剪贴板或文件权限。'),
        )
    } catch {
      close()
      callbacks.current.onError('操作未完成')
    }
  }
  function keys(e: React.KeyboardEvent<HTMLElement>, secondary: boolean) {
    const el = e.currentTarget,
      buttons = Array.from(
        el.querySelectorAll<HTMLButtonElement>('[role=menuitem]'),
      ),
      i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const direction = e.key === 'ArrowDown' ? 1 : -1
      buttons[
        i < 0
          ? direction > 0
            ? 0
            : buttons.length - 1
          : (i + direction + buttons.length) % buttons.length
      ]?.focus()
    } else if (e.key === 'Escape' || (e.key === 'ArrowLeft' && secondary)) {
      if (secondary) {
        const name = sub?.group.id
        setSub(null)
        root.current
          ?.querySelector<HTMLElement>('[data-command="' + name + '"]')
          ?.focus()
      } else close()
    } else if (e.key === 'ArrowRight' && !secondary) {
      const b = buttons[i],
        item = menu?.items.find((a) => a.id === b?.dataset.command)
      if (item?.children) openSub(item, b, true)
    } else if (e.key === 'Tab') close()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  function rows(items: MenuAction[], secondary = false) {
    return items.map((item) => {
      const Icon = icons[item.id] || Square
      return (
        <button
          type="button"
          role="menuitem"
          key={item.id}
          data-command={item.id}
          className={
            (item.divider ? 'separate ' : '') +
            (item.id === 'deleteSelectedElements' ? 'danger ' : '') +
            (sub?.group.id === item.id ? 'current' : '')
          }
          aria-haspopup={item.children ? 'menu' : undefined}
          aria-expanded={item.children ? sub?.group.id === item.id : undefined}
          onMouseEnter={(e) => {
            if (secondary) return
            if (item.children) openSub(item, e.currentTarget)
            else setSub(null)
          }}
          onClick={(e) =>
            item.children
              ? openSub(item, e.currentTarget, e.detail === 0)
              : invoke(item)
          }
        >
          <Icon />
          <span>{item.label}</span>
          {item.children ? (
            <ChevronRight className="trailing" />
          ) : item.checked ? (
            <Check className="trailing" />
          ) : item.shortcut ? (
            <kbd>{item.shortcut}</kbd>
          ) : null}
        </button>
      )
    })
  }
  return createPortal(
    <>
      <div
        ref={root}
        className="board-context"
        role="menu"
        aria-label="画布右键菜单"
        tabIndex={-1}
        style={{
          left: menu.x,
          top: menu.y,
          visibility: sub?.inline ? 'hidden' : undefined,
        }}
        onKeyDown={(e) => keys(e, false)}
        onPointerDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      >
        {rows(menu.items)}
        {menu.items.some((item) => item.id === 'fit') && !editor.getInstanceState().isReadonly && (
          <div onMouseEnter={() => setSub(null)}>{backgroundPicker}</div>
        )}
      </div>
      {sub && (
        <div
          ref={child}
          className="board-context sub"
          role="menu"
          aria-label={sub.group.label}
          onKeyDown={(e) => keys(e, true)}
          style={{ left: sub.left, top: sub.top }}
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          {sub.inline && (
            <button role="menuitem" onClick={() => setSub(null)}>
              <ChevronLeft />
              <span>返回</span>
            </button>
          )}
          {rows(sub.group.children!, true)}
        </div>
      )}
    </>,
    document.body,
  )
}
