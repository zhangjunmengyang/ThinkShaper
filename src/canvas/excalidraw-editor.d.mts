import type { TLShape, TLShapeId, TLShapePartial, TLPageId } from './canvas-record-types'
import type { ExcalidrawImperativeAPI, AppState, BinaryFiles } from '@excalidraw/excalidraw/types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { Box } from './canvas-geometry.mjs'
type Camera = { x: number; y: number; z: number }
export type Editor = ExcalidrawEditor
export class ExcalidrawEditor {
  constructor(api: ExcalidrawImperativeAPI, container: HTMLElement)
  api: ExcalidrawImperativeAPI
  documentStamp?: number
  disposed?: boolean
  revision: number
  elements: readonly ExcalidrawElement[]
  store: {
    editor: Editor
    schema: { types: { shape: { validate(value: unknown): unknown } } }
    listen(fn: () => void, options?: { scope?: string }): () => void
  }
  shapeUtils: Record<string, { getDefaultProps(): Record<string, unknown> }>
  sideEffects: {
    registerAfterChangeHandler(
      type: string,
      fn: (before: TLShape, after: TLShape) => void
    ): () => void
    registerAfterDeleteHandler(type: string, fn: (shape: TLShape) => void): () => void
  }
  user: { updateUserPreferences(value: Record<string, unknown>): void }
  fonts: { loadRequiredFontsForCurrentPage(): Promise<unknown> }
  receive(elements: readonly ExcalidrawElement[], state: AppState, files: BinaryFiles): void
  arrangeShape(id: string, action: string): void
  pickUp(elementId: string, nativeGesture: boolean): void
  getContainer(): HTMLElement
  getCurrentPageId(): TLPageId
  getPage(id: string): { id: string; name: string } | undefined
  setCurrentPage(id: string): void
  getCurrentPageShapes(): TLShape[]
  getCurrentPageShapeIds(): Set<TLShapeId>
  getShape(id: string | TLShape): TLShape | undefined
  getSelectedShapeIds(): TLShapeId[]
  getSelectedShapes(): TLShape[]
  getEditingShapeId(): TLShapeId | null
  getInstanceState(): { isReadonly: boolean }
  updateInstanceState(value: { isReadonly?: boolean; isGridMode?: boolean }): void
  getHighestIndexForParent(pageId: string): string
  isShapeHidden(id: string): boolean
  getShapeAndDescendantIds(ids: string[]): Set<TLShapeId>
  createShape(shape: Partial<TLShapePartial>): this
  createShapes(shapes: Partial<TLShapePartial>[]): this
  updateShape(shape: TLShapePartial): this
  updateShapes(shapes: TLShapePartial[]): this
  deleteShapes(ids: string[]): void
  groupShapes(ids: string[], options?: { groupId?: string; select?: boolean }): void
  run(fn: () => void): void
  markHistoryStoppingPoint(name: string): string
  finishHistory(): void
  bailToMark(id: string): void
  squashToMark(id: string): void
  select(...ids: string[]): void
  setEditingShape(id: string): void
  getPointInShapeSpace(shape: TLShape, point: { x: number; y: number }): { x: number; y: number }
  getCamera(): Camera
  setCamera(value: Camera, options?: { moving?: boolean }): void
  getZoomLevel(): number
  stopCameraAnimation(): void
  finishCameraMotion(): void
  getViewportScreenBounds(): Box
  getViewportPageBounds(): Box
  updateViewportScreenBounds(container?: HTMLElement): void
  pageToScreen(point: { x: number; y: number }): { x: number; y: number }
  screenToPage(point: { x: number; y: number }): { x: number; y: number }
  getPointInShapeSpace(shape: TLShape, point: {x: number; y: number}): {x: number; y: number}
  getShapePageBounds(id: string | TLShape): Box | null
  getShapeAtPoint(point: { x: number; y: number }): TLShape | undefined
  getCurrentPageBounds(): Box | null
  zoomToFit(): void
  load(snapshot: Record<string, unknown>): void
  snapshot(): Record<string, unknown>
  toImage(
    ids: string[],
    options?: {
      format?: 'png' | 'svg'
      background?: boolean
      padding?: number
      scale?: number
      bounds?: Box
      pixelRatio?: number
      compose?: boolean
      density?: 1 | 2
    }
  ): Promise<{ blob: Blob; width: number; height: number }>
  dispose(): void
}
