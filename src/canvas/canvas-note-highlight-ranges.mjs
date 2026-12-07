export function noteHighlightRanges(saved, text) {
  if (!saved || typeof saved.text !== 'string' || !Array.isArray(saved.ranges)) {
    return []
  }
  const before = saved.text
  let prefix = 0,
    suffix = 0
  while (prefix < Math.min(before.length, text.length) && before[prefix] === text[prefix]) {
    prefix++
  }
  while (
    suffix < Math.min(before.length, text.length) - prefix &&
    before.at(-1 - suffix) === text.at(-1 - suffix)
  ) {
    suffix++
  }
  return saved.ranges.flatMap(({ start, end }) => {
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end > before.length ||
      start >= end
    ) {
      return []
    }
    if (end <= prefix) {
      return [{ start, end }]
    }
    if (start >= before.length - suffix) {
      const delta = text.length - before.length
      return [{ start: start + delta, end: end + delta }]
    }
    return []
  })
}

export function toggleNoteHighlight(saved, text, start, end) {
  const ranges = noteHighlightRanges(saved, text)
  const covered = ranges.some((r) => r.start <= start && r.end >= end)
  const next = ranges.flatMap((r) => {
    if (r.end <= start || r.start >= end) {
      return [r]
    }
    return [
      r.start < start ? { start: r.start, end: start } : null,
      r.end > end ? { start: end, end: r.end } : null
    ].filter(Boolean)
  })
  if (!covered) {
    next.push({ start, end })
  }
  next.sort((a, b) => a.start - b.start)
  const merged = []
  for (const range of next) {
    const last = merged.at(-1)
    if (last && last.end >= range.start) {
      last.end = Math.max(last.end, range.end)
    } else {
      merged.push(range)
    }
  }
  return { text, ranges: merged }
}
