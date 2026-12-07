import type { Editor } from './canvas-engine'

const names = [
  'ink',
  'ink-grey',
  'ink-blue',
  'ink-green',
  'ink-orange',
  'ink-yellow',
  'ink-violet',
  'ink-red',
  'frame',
  'region',
  ...['blue', 'green', 'violet', 'red', 'yellow', 'orange', 'edge', 'highlight'].map(
    (name) => `region-${name}`
  ),
  'border',
  'black',
  'grey',
  'blue',
  'light-blue',
  'green',
  'light-green',
  'yellow',
  'orange',
  'violet',
  'light-violet',
  'red',
  'light-red',
  'white'
]
const palettes = new WeakMap<Editor, Map<string, Record<string, string>>>()

// Resolve tokens once per editor/theme so SVG exports contain actual colors too.
export function canvasPalette(editor: Editor, mode: 'light' | 'dark') {
  let themes = palettes.get(editor)
  if (!themes) {
    themes = new Map()
    palettes.set(editor, themes)
  }
  let palette = themes.get(mode)
  if (!palette) {
    const style = getComputedStyle(editor.getContainer())
    palette = Object.fromEntries(
      names.map((name) => [name, style.getPropertyValue(`--canvas-paper-${name}-${mode}`).trim()])
    )
    themes.set(mode, palette)
  }
  return palette
}

export function canvasInk(palette: Record<string, string>, color: string) {
  return palette[`ink-${color.replace('light-', '')}`] ?? palette.ink
}
