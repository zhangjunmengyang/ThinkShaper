import type { RichText } from './canvas-record-types'
export class Box {
  constructor(x?: number, y?: number, w?: number, h?: number)
  x: number
  y: number
  w: number
  h: number
  readonly center: { x: number; y: number }
  readonly maxX: number
  readonly maxY: number
  static Common(boxes: { x: number; y: number; w: number; h: number }[]): Box
  expandBy(n: number): this
  clone(): Box
  toJson(): { x: number; y: number; w: number; h: number }
  containsPoint(p: { x: number; y: number }): boolean
}
export function createShapeId(value?: string): string
export function nativeId(id: string): string
export function toRichText(text?: string): RichText
export function compressLegacySegments(segments: unknown[]): unknown[]
export function textFromRichText(node: unknown): string
