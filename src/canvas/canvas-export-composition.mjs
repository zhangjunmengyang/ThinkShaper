// E40 candidate: pure composition math for canvas PNG/SVG export framing.
// Reviewed Hermes E40 candidate. Returned bounds map to the editor Box fields.
// Dependency-free; performs no file lookup, DOM or metadata access.

const RASTER_MAX_DIMENSION = 8192
const RASTER_MAX_AREA = 16777216 // 4096 * 4096

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v)
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi)

/**
 * @param {{ bounds: {x:number,y:number,w:number,h:number}, density?: 1|2, background?: boolean }} input
 * @returns {{ bounds: {x:number,y:number,w:number,h:number}, width: number, height: number, scale: number, padding: number }}
 */
export function composeCanvasExport(input) {
  if (input === null || typeof input !== 'object') {
    throw new TypeError('composeCanvasExport: expected an options object')
  }
  const { bounds, density = 1, background = true } = input
  if (bounds === null || typeof bounds !== 'object') {
    throw new TypeError('composeCanvasExport: bounds must be an object {x,y,w,h}')
  }
  const { x, y, w, h } = bounds
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
    throw new TypeError('composeCanvasExport: bounds.x and bounds.y must be finite numbers')
  }
  if (!isFiniteNumber(w) || !isFiniteNumber(h)) {
    throw new TypeError('composeCanvasExport: bounds.w and bounds.h must be finite numbers')
  }
  if (!(w > 0) || !(h > 0)) {
    throw new TypeError(
      'composeCanvasExport: bounds.w and bounds.h must be strictly positive (reversed bounds rejected)'
    )
  }
  if (density !== 1 && density !== 2) {
    throw new TypeError('composeCanvasExport: density must be exactly 1 or 2')
  }
  if (typeof background !== 'boolean') {
    throw new TypeError('composeCanvasExport: background must be a boolean')
  }

  // Equal margin on all four sides keeps the content center invariant.
  const padding = clamp(0.06 * Math.max(w, h), 24, 120)
  const outX = x - padding
  const outY = y - padding
  const outW = w + 2 * padding
  const outH = h + 2 * padding
  if (![outX, outY, outW, outH, outX + outW, outY + outH].every(isFiniteNumber)) {
    throw new TypeError('composeCanvasExport: derived geometry is not finite')
  }

  // Analytic cap: honor density only while raster limits hold (no truncation:
  // raster sizes use Math.ceil, so scale may be reduced below 1 for huge boxes).
  const sqrtHW = Math.sqrt(outW) * Math.sqrt(outH) // avoids outW*outH overflow
  let scale = Math.min(
    density,
    RASTER_MAX_DIMENSION / outW,
    RASTER_MAX_DIMENSION / outH,
    Math.sqrt(RASTER_MAX_AREA) / sqrtHW
  )
  if (!isFiniteNumber(scale) || !(scale > 0)) {
    throw new RangeError('composeCanvasExport: derived scale is not a positive finite number')
  }

  const fits = (value) => {
    const width = Math.ceil(outW * value),
      height = Math.ceil(outH * value)
    return (
      width >= 1 &&
      height >= 1 &&
      width <= RASTER_MAX_DIMENSION &&
      height <= RASTER_MAX_DIMENSION &&
      width * height <= RASTER_MAX_AREA
    )
  }
  if (!fits(scale)) {
    let low = 0,
      high = scale
    for (let i = 0; i < 48; i++) {
      const mid = low + (high - low) / 2
      if (fits(mid)) {
        low = mid
      } else {
        high = mid
      }
    }
    scale = low
  }
  if (!fits(scale)) {
    throw new RangeError('Canvas export exceeds raster limits')
  }
  const width = Math.ceil(outW * scale),
    height = Math.ceil(outH * scale)

  return {
    bounds: { x: outX, y: outY, w: outW, h: outH },
    width,
    height,
    scale,
    padding
  }
}
