import { FONT_FAMILY } from '@excalidraw/excalidraw'
import { ownerId } from './excalidraw-shapes.mjs'
import { nativePoint } from './excalidraw-element-geometry.mjs'
import { pointBounds } from './canvas-geometry.mjs'
import { locateCanvasQuote } from './canvas-native-text-layout.mjs'

export function nativeTextFont(element) {
  const family = Object.entries(FONT_FAMILY).find(([, id]) => id === element.fontFamily)?.[0]
  const names = [
    family,
    ...(element.fontFamily === FONT_FAMILY.Excalifont ? ['Xiaolai'] : []),
    'Segoe UI Emoji'
  ]
  return `${element.fontSize}px ${names
    .filter(Boolean)
    .map((name) => `"${name}"`)
    .join(', ')}`
}

export function nativeQuotedBounds(editor, id, quote) {
  const element = editor.elements.find(
    (e) => !e.isDeleted && e.type === 'text' && ownerId(e) === id
  )
  if (!element || !quote) {
    return []
  }
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d')
  if (!context) {
    return []
  }
  context.font = nativeTextFont(element)
  let result
  try {
    result = locateCanvasQuote(element, quote, { measureText: (text) => context.measureText(text) })
  } catch {
    return []
  }
  if (result.status !== 'found') {
    return []
  }
  return result.segments.map(({ rect: { x, y, w, h } }) =>
    pointBounds(
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h]
      ].map((point) => editor.getPointInShapeSpace(id, nativePoint(element, point)))
    ).toJson()
  )
}
