export type TLShapeId = string
export type TLPageId = string
export type RichText = { type: string; text?: string; content?: RichText[]; [key: string]: unknown }
export type TLShape = {
  id: TLShapeId
  typeName: 'shape'
  type: string
  parentId: string
  x: number
  y: number
  rotation: number
  opacity: number
  isLocked: boolean
  index: string
  props: Record<string, unknown>
  meta: Record<string, unknown>
}
export type TLShapePartial<T extends TLShape = TLShape> = Partial<Omit<T, 'id' | 'type'>> &
  Pick<T, 'id' | 'type'>
