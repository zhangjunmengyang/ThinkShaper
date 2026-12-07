import { moveBoundArrows } from './excalidraw-bindings.mjs'

export const DOCUMENT_CARD_WIDTH = 300
export const DOCUMENT_CARD_HEIGHT = 100

export function compactDocumentCards(elements) {
  const compact = elements.map((element) => {
    const saved = element.customData?.rightoo
    const shape = saved?.shape
    if (
      element.isDeleted ||
      element.type !== 'embeddable' ||
      !shape?.meta.documentCard ||
      shape.type === 'video' ||
      shape.meta.attachment?.data?.startsWith('data:video/') ||
      shape.meta.documentCardLayout === 'compact'
    ) {
      return element
    }
    const height = Math.min(element.height, element.width / 3)
    const delta = (element.height - height) / 2
    const scale = shape.props.scale || 1
    return {
      ...element,
      x: element.x + delta * Math.sin(element.angle),
      y: element.y + delta * (1 - Math.cos(element.angle)),
      height,
      version: element.version + 1,
      customData: {
        ...element.customData,
        rightoo: {
          ...saved,
          shape: {
            ...shape,
            props: { ...shape.props, w: element.width / scale, h: height / scale },
            meta: { ...shape.meta, documentCardLayout: 'compact' }
          }
        }
      }
    }
  })
  return moveBoundArrows(compact, elements)
}
