const MAX_INPUT_CHARS = 20000 // hard bound per input string (throws)
const MAX_OCCURRENCES = 1000 // bound on ambiguous candidate list (explicit)
const MAX_LINES = 5000 // bound on visual line model (throws)

export const __bounds = { MAX_INPUT_CHARS, MAX_OCCURRENCES, MAX_LINES }

// Graphemes: Intl.Segmenter only, explicit failure otherwise.
const segmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('en', { granularity: 'grapheme' })
    : null

function requireSegmenter() {
  if (!segmenter) {
    throw new Error('Intl.Segmenter unavailable: refusing invented grapheme fallback')
  }
  return segmenter
}

function graphemeBoundaries(str) {
  const bounds = []
  for (const g of requireSegmenter().segment(str)) {
    bounds.push(g.index)
  }
  bounds.push(str.length)
  return bounds
}

function graphemeIndexOfOffset(str, offset) {
  if (offset <= 0) {
    return 0
  }
  let g = 0
  for (const seg of requireSegmenter().segment(str)) {
    if (seg.index >= offset) {
      return g
    }
    g += 1
  }
  return g
}

// Alignment: originalText (source) -> text (visual, with measured wrap breaks)

// Native text owns line breaks; only line-end whitespace can disappear during wrapping.
export function alignSourceToVisual(originalText, text) {
  const map = new Int32Array(originalText.length).fill(-1)
  let oi = 0
  let ti = 0
  while (oi < originalText.length) {
    if (ti < text.length && originalText[oi] === text[ti]) {
      map[oi++] = ti++
      continue
    }
    if (text[ti] === '\n' || ti === text.length) {
      while (oi < originalText.length && /[^\S\n]/u.test(originalText[oi])) {
        oi++
      }
      if (oi === originalText.length) {
        break
      }
      if (text[ti] === '\n') {
        if (originalText[oi] !== '\n') {
          ti++
        }
        continue
      }
    }
    return null
  }
  return ti === text.length ? map : null
}

function segmentsOfMatch(map, text, matchStart, matchEnd) {
  const spans = []
  let cur = null
  for (let oi = matchStart; oi < matchEnd; oi++) {
    const ti = map[oi]
    if (ti < 0) {
      continue
    } // wrap-consumed source char: no visual box
    if (cur && ti === cur.end) {
      cur.end = ti + 1
    } else {
      cur = { start: ti, end: ti + 1 }
      spans.push(cur)
    }
  }
  const out = []
  const lineEndOf = (ti) => {
    const nl = text.indexOf('\n', ti)
    return nl === -1 ? text.length : nl
  }
  for (const s of spans) {
    let from = s.start
    while (from < s.end) {
      const le = Math.min(lineEndOf(from), s.end)
      if (le > from) {
        out.push({ start: from, end: le })
      }
      if (le >= s.end) {
        break
      }
      from = le + 1 // skip the visual newline
    }
  }
  // compute line index per span (text offsets -> line numbers)
  const lineStarts = [0]
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') {
      lineStarts.push(i + 1)
    }
  }
  for (const seg of out) {
    let lo = 0
    let hi = lineStarts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (lineStarts[mid] <= seg.start) {
        lo = mid
      } else {
        hi = mid - 1
      }
    }
    seg.lineIndex = lo
  }
  return out.sort((a, b) => a.start - b.start)
}

// Measurement
function measureWidth(measureText, slice) {
  const r = measureText(slice)
  const w = typeof r === 'number' ? r : r && r.width
  if (typeof w !== 'number' || !Number.isFinite(w) || w < 0) {
    throw new TypeError('measureText must return { width: finite >= 0 }')
  }
  return w
}

// Match collection (grapheme-aligned, bounded, never silently truncated)
function collectMatches(originalText, quote, bounds) {
  const boundarySet = new Set(bounds)
  const matches = []
  let occurrencesTruncated = false
  let at = originalText.indexOf(quote)
  while (at !== -1) {
    const end = at + quote.length
    if (boundarySet.has(at) && boundarySet.has(end)) {
      if (matches.length >= MAX_OCCURRENCES) {
        occurrencesTruncated = true
        break // explicit bound, see occurrencesTruncated flag
      }
      matches.push({ start: at, end })
    }
    at = originalText.indexOf(quote, at + 1)
  }
  return { matches, occurrencesTruncated }
}

// Main API
export function locateCanvasQuote(element, quote, options = {}) {
  if (element == null || typeof element !== 'object') {
    throw new TypeError('element required')
  }
  if (typeof quote !== 'string') {
    throw new TypeError('quote must be a string')
  }
  const { occurrence, measureText } = options || {}
  if (typeof measureText !== 'function') {
    throw new TypeError('measureText is required')
  }
  requireSegmenter()
  if (quote.trim().length === 0) {
    throw new TypeError('quote is empty')
  }
  if (quote.length > MAX_INPUT_CHARS) {
    throw new TypeError('quote exceeds bound')
  }

  const {
    text,
    originalText = text,
    fontSize,
    lineHeight,
    width,
    height,
    textAlign = 'left',
    angle = 0,
    x = 0,
    y = 0
  } = element
  if (typeof text !== 'string') {
    throw new TypeError('element.text must be a string (authoritative geometry)')
  }
  if (typeof originalText !== 'string') {
    throw new TypeError('element.originalText must be a string')
  }
  for (const [name, v] of Object.entries({
    fontSize,
    lineHeight,
    width,
    x,
    y,
    angle,
    ...(height === undefined ? {} : { height })
  })) {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new TypeError(`invalid ${name}`)
    }
  }
  if (fontSize <= 0 || lineHeight <= 0 || width < 0 || (height !== undefined && height < 0)) {
    throw new TypeError('invalid text geometry')
  }
  if (originalText.length > MAX_INPUT_CHARS || text.length > MAX_INPUT_CHARS) {
    throw new TypeError(`input exceeds bound (${MAX_INPUT_CHARS} chars)`)
  }
  const lineCount = text.split('\n').length // blank lines kept: they shift y
  if (lineCount > MAX_LINES) {
    throw new Error(`visual line model exceeds bound (${MAX_LINES} lines)`)
  }

  const notFound = (reason) => ({ status: 'not_found', quote, segments: [], reason })
  const bounds = graphemeBoundaries(originalText)
  const { matches, occurrencesTruncated } = collectMatches(originalText, quote, bounds)

  if (matches.length === 0) {
    return notFound('quote_absent_from_original_text')
  }
  let idx
  if (occurrence == null) {
    if (matches.length > 1) {
      return {
        status: 'ambiguous',
        quote,
        occurrences: matches.length,
        occurrencesTruncated,
        candidates: matches, // bounded, explicit — never a fake box
        segments: []
      }
    }
    idx = 0
  } else {
    if (!Number.isInteger(occurrence) || occurrence < 0 || occurrence >= matches.length) {
      return notFound('occurrence_out_of_range')
    }
    idx = occurrence
  }
  const match = matches[idx]

  // Map source offsets onto the authoritative visual text.
  const map = alignSourceToVisual(originalText, text)
  if (!map) {
    return notFound('source_visual_misaligned')
  }
  const visualSpans = segmentsOfMatch(map, text, match.start, match.end)
  if (visualSpans.length === 0) {
    return notFound('match_fully_consumed_by_wrap')
  }

  const lh = fontSize * lineHeight // same convention as excalidraw-text-bounds.mjs
  const lines = text.split('\n')
  const segments = []
  for (const span of visualSpans) {
    const line = lines[span.lineIndex]
    const beforeRaw = line.slice(0, span.start - lineStartOf(text, span.start))
    const segRaw = text.slice(span.start, span.end)
    const lineW = measureWidth(measureText, line)
    const align =
      textAlign === 'center' ? (width - lineW) / 2 : textAlign === 'right' ? width - lineW : 0
    segments.push({
      lineIndex: span.lineIndex,
      start: span.start,
      end: span.end,
      text: segRaw,
      rect: {
        x: align + measureWidth(measureText, beforeRaw),
        y: span.lineIndex * lh,
        w: measureWidth(measureText, segRaw),
        h: lh
      }
    })
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of segments) {
    minX = Math.min(minX, s.rect.x)
    minY = Math.min(minY, s.rect.y)
    maxX = Math.max(maxX, s.rect.x + s.rect.w)
    maxY = Math.max(maxY, s.rect.y + s.rect.h)
  }
  return {
    status: 'found',
    quote,
    occurrence: idx,
    start: match.start,
    end: match.end,
    graphemes: {
      start: graphemeIndexOfOffset(originalText, match.start),
      end: graphemeIndexOfOffset(originalText, match.end)
    },
    localRect: { x: minX, y: minY, w: maxX - minX, h: maxY - minY },
    elementRect: { x, y, w: width, h: height ?? lineCount * lh },
    element: { x, y, width, height: height ?? lineCount * lh, angle, textAlign },
    segments
  }
}

function lineStartOf(text, ti) {
  const nl = text.lastIndexOf('\n', ti - 1)
  return nl + 1
}
