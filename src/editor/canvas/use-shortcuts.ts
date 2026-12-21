import { useEffect } from 'react'
type Shortcuts = {
  escape: (e: KeyboardEvent) => void
  selectAll: () => void
  hasSelection: boolean
  cardSelection: boolean
  duplicate: () => void
  dragging: () => boolean
  nudge: (key: string, step: number) => void
  finishNudge: () => void
  zoom: (factor: number) => void
  fit: () => void
  focusSelection: () => void
}
export function useShortcuts({
  escape,
  selectAll,
  hasSelection,
  cardSelection,
  duplicate,
  dragging,
  nudge,
  finishNudge,
  zoom,
  fit,
  focusSelection,
}: Shortcuts) {
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        (e.target as Element)?.closest('input,textarea,[contenteditable=true]') ||
        document.querySelector('dialog[open],.live-reader[popover],.context-menu')
      )
        return
      const cmd = e.ctrlKey || e.metaKey
      if (e.key === 'Escape') return escape(e)
      const canvasTarget = !(e.target as Element)?.closest(
        'header,nav,.zoom,button:not(.branch-name),a,select',
      )
      if (cmd && e.key.toLowerCase() === 'a' && canvasTarget && !e.altKey) {
        e.preventDefault()
        if (!e.repeat) selectAll()
      } else if (cmd && e.key.toLowerCase() === 'd' && cardSelection && !e.altKey) {
        e.preventDefault()
        if (!e.repeat) duplicate()
      } else if (
        canvasTarget &&
        cardSelection &&
        !cmd &&
        !e.altKey &&
        e.key.startsWith('Arrow') &&
        !dragging()
      ) {
        e.preventDefault()
        nudge(e.key, e.shiftKey ? 10 : 1)
      } else if (cmd && ['+', '=', '-', '0'].includes(e.key)) {
        e.preventDefault()
        if (e.key === '0') zoom(0)
        else zoom(e.key === '-' ? 1 / 1.25 : 1.25)
      } else if (e.shiftKey && e.code === 'Digit1') {
        e.preventDefault()
        fit()
      } else if (e.shiftKey && e.code === 'Digit2' && hasSelection) {
        e.preventDefault()
        focusSelection()
      }
    }
    window.addEventListener('keydown', shortcut, true)
    const release = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow')) finishNudge()
    }
    const finishMove = () => finishNudge()
    window.addEventListener('keyup', release, true)
    window.addEventListener('blur', finishMove)
    window.addEventListener('pointerdown', finishMove, true)
    return () => {
      window.removeEventListener('keydown', shortcut, true)
      window.removeEventListener('keyup', release, true)
      window.removeEventListener('blur', finishMove)
      window.removeEventListener('pointerdown', finishMove, true)
    }
  })
}
