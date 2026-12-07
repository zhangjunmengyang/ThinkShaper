import { autoUpdate, computePosition, type ComputePositionConfig } from '@floating-ui/dom'
import { posToDOMRect } from '@milkdown/kit/prose'
import { editorViewCtx } from '@milkdown/kit/core'
import type { SlashMenuRenderContext, SlashMenuState } from '@milkdown/crepe/feature/block-edit'

// Crepe owns filtering, command execution and placement. Keep input and dismissal scoped
// to the document that opened the menu, including when it is docked beside the file tree.
export function renderDocumentCommands({ container, ctx, run, hide }: SlashMenuRenderContext, position: ComputePositionConfig) {
  const host = container.ownerDocument
  const win = host.defaultView!
  const ui = document.createElement('div')
  const tabs = document.createElement('nav')
  const groups = document.createElement('div')
  tabs.className = 'tab-group'
  groups.className = 'menu-groups'
  groups.id = 'document-commands-' + crypto.randomUUID()
  groups.setAttribute('role', 'listbox')
  groups.setAttribute('aria-label', '文档命令')
  ui.append(tabs, groups)
  container.append(ui)

  let items: SlashMenuState['groups'][number]['items'] = []
  let rows: HTMLElement[] = []
  let active = 0
  let events: AbortController | undefined

  function select(index: number, scroll = false) {
    active = Math.max(0, Math.min(index, items.length - 1))
    rows.forEach((row, i) => {
      row.classList.toggle('hover', i === active)
      row.setAttribute('aria-selected', String(i === active))
    })
    const row = rows[active]
    if (!row) return
    const group = row.closest<HTMLElement>('.menu-group')!
    for (const tab of tabs.querySelectorAll('li')) tab.classList.toggle('selected', tab.dataset.group === group.dataset.group)
    ctx.get(editorViewCtx).dom.setAttribute('aria-activedescendant', row.id)
    if (scroll) {
      const item = row.getBoundingClientRect(), list = groups.getBoundingClientRect()
      if (item.top < list.top) groups.scrollTop -= list.top - item.top
      else if (item.bottom > list.bottom) groups.scrollTop += item.bottom - list.bottom
    }
  }

  function close() {
    if (!events) return
    events.abort()
    events = undefined
    const editor = ctx.get(editorViewCtx).dom
    editor.removeAttribute('aria-controls')
    editor.removeAttribute('aria-activedescendant')
  }

  function listen() {
    if (events) return
    events = new AbortController()
    const signal = events.signal
    const view = ctx.get(editorViewCtx)
    view.dom.setAttribute('aria-controls', groups.id)
    view.dom.addEventListener('keydown', event => {
      if (event.isComposing || view.composing || event.keyCode === 229) {
        // Keep the browser's candidate confirmation. Both the menu and the table keymap handle Enter.
        event.stopImmediatePropagation()
        return
      }
      if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
      switch (event.key) {
        case 'ArrowDown': select(active + 1, true); break
        case 'ArrowUp': select(active - 1, true); break
        case 'ArrowRight':
        case 'ArrowLeft': {
          const group = rows[active]?.closest('.menu-group')
          const sibling = event.key === 'ArrowRight' ? group?.nextElementSibling : group?.previousElementSibling
          const target = sibling?.querySelector<HTMLElement>('[data-index]')
          if (target) select(Number(target.dataset.index), true)
          break
        }
        case 'Enter': if (items[active]) run(items[active]); break
        case 'Escape': hide(); break
        case 'Tab': hide(); return
        default: return
      }
      event.preventDefault()
      event.stopPropagation()
    }, { capture: true, signal })
    host.addEventListener('pointerdown', event => {
      if (!container.contains(event.target as Node)) hide()
    }, { capture: true, signal })
    host.addEventListener('focusin', event => {
      if (!view.dom.contains(event.target as Node) && !container.contains(event.target as Node)) hide()
    }, { capture: true, signal })
    const node = view.domAtPos(view.state.selection.from).node
    const anchor = {
      contextElement: node instanceof Element ? node : node.parentElement ?? view.dom,
      getBoundingClientRect: () => {
        const { from, to } = view.state.selection
        return posToDOMRect(view, from, to)
      },
    }
    const stopPositioning = autoUpdate(anchor, container, () => {
      void computePosition(anchor, container, position).then(({x, y, middlewareData}) => {
        if (signal.aborted) return
        if (middlewareData.hide?.referenceHidden) { hide(); return }
        container.style.left = x + 'px'
        container.style.top = y + 'px'
      })
    })
    signal.addEventListener('abort', stopPositioning, {once:true})
    win.addEventListener('blur', hide, { signal })
  }

  return {
    update(state: SlashMenuState) {
      if (!state.show) { close(); return }
      items = state.groups.flatMap(group => group.items)
      rows = []
      tabs.replaceChildren()
      groups.replaceChildren()
      groups.scrollTop = 0
      const tabList = document.createElement('ul')
      for (const group of state.groups) {
        const tab = document.createElement('li')
        tab.dataset.group = group.key
        tab.textContent = group.label
        tab.onpointerdown = event => { event.preventDefault(); select(group.range[0], true) }
        tabList.append(tab)
        const section = document.createElement('div'), heading = document.createElement('h6'), list = document.createElement('ul')
        section.className = 'menu-group'
        section.dataset.group = group.key
        heading.textContent = group.label
        section.append(heading, list)
        groups.append(section)
        for (const item of group.items) {
          const row = document.createElement('li'), icon = document.createElement('span'), label = document.createElement('span')
          row.dataset.index = String(item.index)
          row.id = groups.id + '-' + item.key
          row.setAttribute('role', 'option')
          icon.className = 'milkdown-icon'
          icon.setAttribute('aria-hidden', 'true')
          icon.innerHTML = item.icon // Static icons from the configured editor commands.
          label.textContent = item.label
          row.append(icon, label)
          row.onpointermove = () => { if (active !== item.index) select(item.index) }
          row.onpointerdown = event => event.preventDefault()
          row.onclick = () => run(item)
          list.append(row)
          rows.push(row)
        }
      }
      tabs.append(tabList)
      listen()
      select(0)
    },
    destroy() { close(); ui.remove() },
  }
}
