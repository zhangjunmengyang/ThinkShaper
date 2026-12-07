export const DEFAULT_PRESSURE = 0.5
export const DEFAULT_MAX_POINTS = 200_000

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const B64_LOOKUP = new Map()
for (let i = 0; i < 64; i++) {
  B64_LOOKUP.set(B64_CHARS[i], i)
}

export class LegacyStrokeDecodeError extends Error {
  constructor(code, message) {
    super(`legacyStrokePoints: ${message} (${code})`)
    this.name = 'LegacyStrokeDecodeError'
    this.code = code
  }
}

function base64ByteLengthStrict(base64, what) {
  const len = base64.length
  if (len % 4 !== 0) {
    throw new LegacyStrokeDecodeError(
      'BAD_BASE64_LENGTH',
      `${what} base64 length ${len} is not a multiple of 4`
    )
  }
  let padding = 0
  while (padding < len && base64[len - 1 - padding] === '=') {
    padding++
  }
  if (padding > 2) {
    throw new LegacyStrokeDecodeError(
      'BAD_BASE64_PADDING',
      `${what} has more than two "=" padding characters`
    )
  }
  return (len / 4) * 3 - padding
}

function decodeBase64Strict(base64, what) {
  const len = base64.length
  let padding = 0
  while (padding < len && base64[len - 1 - padding] === '=') {
    padding++
  }
  const bodyEnd = len - padding
  const bytes = new Uint8Array(base64ByteLengthStrict(base64, what))
  let out = 0
  for (let i = 0; i < bodyEnd; i += 4) {
    const c0 = B64_LOOKUP.get(base64[i])
    const c1 = B64_LOOKUP.get(base64[i + 1])
    const c2 = i + 2 < bodyEnd ? B64_LOOKUP.get(base64[i + 2]) : undefined
    const c3 = i + 3 < bodyEnd ? B64_LOOKUP.get(base64[i + 3]) : undefined
    if (c0 === undefined || c1 === undefined) {
      const bad = c0 === undefined ? base64[i] : base64[i + 1]
      throw new LegacyStrokeDecodeError(
        'BAD_BASE64_CHAR',
        `${what}: invalid base64 character ${JSON.stringify(bad)} at index ${
          c0 === undefined ? i : i + 1
        }`
      )
    }
    if (i + 4 <= bodyEnd) {
      if (c2 === undefined || c3 === undefined) {
        const bad = c2 === undefined ? base64[i + 2] : base64[i + 3]
        throw new LegacyStrokeDecodeError(
          'BAD_BASE64_CHAR',
          `${what}: invalid base64 character ${JSON.stringify(bad)} at index ${
            c2 === undefined ? i + 2 : i + 3
          }`
        )
      }
      const bitmap = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3
      bytes[out++] = (bitmap >> 16) & 255
      bytes[out++] = (bitmap >> 8) & 255
      bytes[out++] = bitmap & 255
    } else if (bodyEnd - i === 3) {
      if (c2 === undefined) {
        throw new LegacyStrokeDecodeError(
          'BAD_BASE64_CHAR',
          `${what}: invalid base64 character ${JSON.stringify(base64[i + 2])} at index ${i + 2}`
        )
      }
      const bitmap = (c0 << 18) | (c1 << 12) | (c2 << 6)
      bytes[out++] = (bitmap >> 16) & 255
      bytes[out++] = (bitmap >> 8) & 255
    } else {
      const bitmap = (c0 << 18) | (c1 << 12)
      bytes[out++] = (bitmap >> 16) & 255
    }
  }
  if (out !== bytes.byteLength) {
    throw new LegacyStrokeDecodeError('BAD_BASE64_PADDING', `${what}: inconsistent base64 padding`)
  }
  return bytes
}

export function float16BitsToNumber(bits) {
  const sign = bits >> 15 ? -1 : 1
  const exp = (bits >> 10) & 31
  const frac = bits & 1023
  if (exp === 0) {
    return sign * frac * 2 ** -24
  } // subnormal (incl. +-0)
  if (exp === 31) {
    return frac ? Number.NaN : sign * Infinity
  }
  return sign * 2 ** (exp - 15) * (1 + frac / 1024)
}

function readFloat16LE(dataView, offset) {
  return float16BitsToNumber(dataView.getUint16(offset, true))
}

function assertFiniteNumber(value, what) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new LegacyStrokeDecodeError(
      'BAD_COORDINATE',
      `${what} must be a finite number, got ${
        typeof value === 'number' ? String(value) : (JSON.stringify(value) ?? String(value))
      }`
    )
  }
}

function pointCountForBytes(byteLength, dim, what) {
  if (dim === 2) {
    if (byteLength < 8 || (byteLength - 8) % 4 !== 0) {
      throw new LegacyStrokeDecodeError(
        'BAD_PATH_LENGTH',
        `${what}: 2D path of ${byteLength} bytes does not match float32(2)+float16(2)/point layout`
      )
    }
    return 1 + (byteLength - 8) / 4
  }
  if (byteLength < 12 || (byteLength - 12) % 6 !== 0) {
    throw new LegacyStrokeDecodeError(
      'BAD_PATH_LENGTH',
      `${what}: 3D path of ${byteLength} bytes does not match float32(3)+float16(3)/point layout`
    )
  }
  return 1 + (byteLength - 12) / 6
}

function decodeDeltaPathBytes(bytes, dim) {
  const dataView = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const out = []
  if (dim === 2) {
    let x = dataView.getFloat32(0, true)
    let y = dataView.getFloat32(4, true)
    out.push({ x, y, z: DEFAULT_PRESSURE })
    for (let off = 8; off < bytes.byteLength; off += 4) {
      x += readFloat16LE(dataView, off)
      y += readFloat16LE(dataView, off + 2)
      out.push({ x, y, z: DEFAULT_PRESSURE })
    }
    return out
  }
  let x = dataView.getFloat32(0, true)
  let y = dataView.getFloat32(4, true)
  let z = dataView.getFloat32(8, true)
  out.push({ x, y, z })
  for (let off = 12; off < bytes.byteLength; off += 6) {
    x += readFloat16LE(dataView, off)
    y += readFloat16LE(dataView, off + 2)
    z += readFloat16LE(dataView, off + 4)
    out.push({ x, y, z })
  }
  return out
}

function decodeLegacyAbsoluteF16Bytes(bytes) {
  const dataView = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const out = []
  for (let off = 0; off < bytes.byteLength; off += 6) {
    out.push({
      x: readFloat16LE(dataView, off),
      y: readFloat16LE(dataView, off + 2),
      z: readFloat16LE(dataView, off + 4)
    })
  }
  return out
}

function decodeUncompressedPoints(points, segmentIndex) {
  const out = []
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (p === null || typeof p !== 'object' || Array.isArray(p)) {
      throw new LegacyStrokeDecodeError(
        'BAD_POINT',
        `segment ${segmentIndex} point ${i} is not an object`
      )
    }
    assertFiniteNumber(p.x, `segment ${segmentIndex} point ${i} x`)
    assertFiniteNumber(p.y, `segment ${segmentIndex} point ${i} y`)
    let z = DEFAULT_PRESSURE
    if (p.z !== undefined && p.z !== null) {
      assertFiniteNumber(p.z, `segment ${segmentIndex} point ${i} z`)
      z = p.z
    }
    out.push({ x: p.x, y: p.y, z })
  }
  return out
}

function segmentPointCount(segment, index) {
  if (segment === null || typeof segment !== 'object' || Array.isArray(segment)) {
    throw new LegacyStrokeDecodeError('BAD_SEGMENT', `segment ${index} is not an object`)
  }
  if (segment.type !== 'free' && segment.type !== 'straight') {
    // Explicitly reject (never silently drop): 'spline' existed in older tldraw
    // segment schemas and stores bezier control points, which cannot be
    // faithfully exposed as raw sample points here.
    throw new LegacyStrokeDecodeError(
      'UNSUPPORTED_SEGMENT_TYPE',
      `segment ${index} has unsupported type ${JSON.stringify(segment.type)}`
    )
  }
  const what = `segment ${index}`
  if (segment.path !== undefined) {
    // current 5.6.2 encoding; path wins over points (SDK migration precedence)
    if (typeof segment.path !== 'string') {
      throw new LegacyStrokeDecodeError('BAD_SEGMENT', `${what} path is not a string`)
    }
    if (segment.path === '') {
      return 0
    } // SDK encodes an empty segment as ""
    const dim = segment.dim === undefined ? 3 : segment.dim
    if (dim !== 2 && dim !== 3) {
      throw new LegacyStrokeDecodeError(
        'BAD_SEGMENT',
        `${what} dim must be 2 or 3, got ${JSON.stringify(segment.dim)}`
      )
    }
    return pointCountForBytes(base64ByteLengthStrict(segment.path, what), dim, what)
  }
  if (segment.points !== undefined) {
    if (typeof segment.points === 'string') {
      if (segment.points === '') {
        return 0
      }
      const bytes = base64ByteLengthStrict(segment.points, what)
      if (bytes % 6 !== 0) {
        throw new LegacyStrokeDecodeError(
          'BAD_PATH_LENGTH',
          `${what}: legacy points string of ${bytes} bytes is not a multiple of 6 (x/y/z float16)`
        )
      }
      return bytes / 6
    }
    if (!Array.isArray(segment.points)) {
      throw new LegacyStrokeDecodeError(
        'BAD_SEGMENT',
        `${what} points must be an array or a legacy base64 string`
      )
    }
    return segment.points.length
  }
  throw new LegacyStrokeDecodeError('BAD_SEGMENT', `${what} has neither "path" nor "points"`)
}

function decodeSegment(segment, index) {
  const what = `segment ${index}`
  if (segment.path !== undefined && typeof segment.path === 'string') {
    if (segment.path === '') {
      return []
    }
    const dim = segment.dim === undefined ? 3 : segment.dim
    return decodeDeltaPathBytes(decodeBase64Strict(segment.path, what), dim)
  }
  if (typeof segment.points === 'string') {
    if (segment.points === '') {
      return []
    }
    return decodeLegacyAbsoluteF16Bytes(decodeBase64Strict(segment.points, what))
  }
  return decodeUncompressedPoints(segment.points, index)
}

export function legacyStrokePoints(segments, options = {}) {
  if (!Array.isArray(segments)) {
    throw new LegacyStrokeDecodeError(
      'BAD_INPUT',
      `segments must be an array, got ${segments === null ? 'null' : typeof segments}`
    )
  }
  const maxPoints = options.maxPoints === undefined ? DEFAULT_MAX_POINTS : options.maxPoints
  if (typeof maxPoints !== 'number' || !Number.isInteger(maxPoints) || maxPoints < 1) {
    throw new LegacyStrokeDecodeError(
      'BAD_INPUT',
      `options.maxPoints must be a positive integer, got ${JSON.stringify(maxPoints)}`
    )
  }
  // Pass 1: bound the whole stroke from cheap lengths, before allocating.
  let total = 0
  for (let i = 0; i < segments.length; i++) {
    total += segmentPointCount(segments[i], i)
    if (total > maxPoints) {
      throw new LegacyStrokeDecodeError(
        'MAX_POINTS_EXCEEDED',
        `stroke decodes to more than ${maxPoints} points`
      )
    }
  }
  // Pass 2: decode.
  const out = []
  for (let i = 0; i < segments.length; i++) {
    for (const p of decodeSegment(segments[i], i)) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) {
        throw new LegacyStrokeDecodeError(
          'CORRUPT_POINT',
          `segment ${i} decoded non-finite coordinate (NaN/Inf inside encoded data)`
        )
      }
      out.push(p)
    }
  }
  return out
}

export function toExcalidrawFreedrawParts(points) {
  if (!Array.isArray(points) || points.length === 0) {
    throw new LegacyStrokeDecodeError(
      'BAD_INPUT',
      'toExcalidrawFreedrawParts requires a non-empty decoded point array'
    )
  }
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const p of points) {
    if (p.x < minX) {
      minX = p.x
    }
    if (p.x > maxX) {
      maxX = p.x
    }
    if (p.y < minY) {
      minY = p.y
    }
    if (p.y > maxY) {
      maxY = p.y
    }
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    points: points.map((p) => [p.x - minX, p.y - minY]),
    pressures: points.map((p) => Math.min(1, Math.max(0, p.z)))
  }
}
