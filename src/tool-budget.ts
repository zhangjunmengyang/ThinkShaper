import { textBytes, toolReplyBytes } from '../integrations/pi/tool-budget.mjs'
export { toolReplyBytes }
export const bytes = (value: unknown) =>
  textBytes(JSON.stringify(value))
export const short = (value: string, limit = 48) =>
  value.length <= limit ? value : value.slice(0, limit - 1) + '…'
export function stamp(value: string) {
  let h = 2166136261
  for (let i = 0; i < value.length; i++)
    h = Math.imul(h ^ value.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}
export function pageRows<T>(
  rows: T[],
  header: Record<string, unknown>,
  key: string,
  cursor?: string,
  limit = 100,
) {
  const [token, offset] = cursor?.split('.') || [key, '0']
  const start = Number(offset)
  if (
    token !== key ||
    !Number.isSafeInteger(start) ||
    start < 0 ||
    start > rows.length
  )
    throw Error('目录已变化，请从第一页重新读取')
  const items: T[] = []
  const result = {
    ...header,
    total: rows.length,
    items,
    next: null as string | null,
  }
  for (
    let i = start;
    i < rows.length && items.length < Math.max(1, Math.min(limit, 100));
    i++
  ) {
    items.push(rows[i])
    result.next = i + 1 < rows.length ? key + '.' + (i + 1) : null
    if (bytes(result) > toolReplyBytes) {
      items.pop()
      break
    }
  }
  if (start < rows.length && !items.length) throw Error('单条索引信息超过预算')
  result.next =
    start + items.length < rows.length
      ? key + '.' + (start + items.length)
      : null
  if (bytes(result) > toolReplyBytes) throw Error('索引信息超过单页预算')
  return result
}
export function pageText(
  text: string,
  header: Record<string, unknown>,
  offset = 0,
  limit = toolReplyBytes,
) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > text.length)
    throw Error('无效的正文起点')
  const splitPair = (end: number) =>
    end > 0 && end < text.length &&
    text.charCodeAt(end - 1) >= 0xd800 && text.charCodeAt(end - 1) <= 0xdbff &&
    text.charCodeAt(end) >= 0xdc00 && text.charCodeAt(end) <= 0xdfff
  if (splitPair(offset)) throw Error('起点位于字符中间，请使用上页的 nextOffset')
  const page = (end: number) => ({
    ...header,
    offset,
    length: text.length,
    content: text.slice(offset, end),
    nextOffset: end < text.length ? end : null,
  })
  let end = Math.min(text.length, offset + Math.max(2, Math.min(limit, toolReplyBytes)))
  if (splitPair(end)) end--
  // Measure the actual JSON envelope including escaped content and the continuation.
  if (bytes(page(end)) > toolReplyBytes) {
    let low = offset
    let high = end
    while (low < high) {
      let mid = Math.ceil((low + high) / 2)
      if (splitPair(mid)) mid++
      if (bytes(page(mid)) <= toolReplyBytes) low = mid
      else high = mid - (splitPair(mid - 1) ? 2 : 1)
    }
    end = low
  }
  if (end < text.length) {
    const lastBreak = text.slice(offset, end).lastIndexOf('\n')
    if (lastBreak >= 0) end = offset + lastBreak + 1
  }
  const result = page(end)
  if ((end === offset && end < text.length) || bytes(result) > toolReplyBytes)
    throw Error('正文元信息超过单页预算')
  return result
}

export type LinePosition = { line: number; column: number; index: number }

export function pageLines(text: string, etag: string, line = 1, column = 0, limit = toolReplyBytes, resume?: LinePosition) {
  if (!Number.isSafeInteger(line) || line < 1 || !Number.isSafeInteger(column) || column < 0 ||
      !Number.isSafeInteger(limit) || limit < 1) throw Error('行号和行数从 1 开始，列从 0 开始')
  let start = 0
  if (resume?.line === line && resume.column === column) {
    start = resume.index
  } else {
    for (let n = 1; n < line; n++) {
      const newline = text.indexOf('\n', start)
      if (newline < 0) throw Error('起始行超过文件末尾')
      start = newline + 1
    }
    if (column && (column > text.length - start || text.slice(start, start + column).includes('\n')))
      throw Error('续读列超过行末')
    start += column
  }
  const window = text.slice(start, start + toolReplyBytes)
  let boundary = 0
  for (let n = 0; n < limit && boundary < window.length; n++) {
    const newline = window.indexOf('\n', boundary)
    boundary = newline < 0 ? window.length : newline + 1
  }
  const chunk = pageText(text, { view: 'lines', etag, line, column }, start, boundary)
  const content = chunk.content.slice(0, boundary)
  const rows = content.split('\n')
  const next = start + content.length < text.length ? {
    offset: line + rows.length - 1,
    column: rows.length === 1 ? column + content.length : rows.at(-1)!.length,
  } : null
  if (resume && next) Object.assign(resume, { line: next.offset, column: next.column, index: start + content.length })
  return { view: 'lines' as const, content, etag, next }
}
