// Bound the actual compact JSON in UTF-8, including escaping and navigation.
export const toolReplyBytes = 1400
const encoder = new TextEncoder()
export const bytes = (value: unknown) =>
  encoder.encode(JSON.stringify(value)).length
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
    result.next = key + '.' + (i + 1)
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
  return result
}
export function pageText(
  text: string,
  header: Record<string, unknown>,
  offset = 0,
  limit = 1400,
) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > text.length)
    throw Error('无效的正文起点')
  const result = {
    ...header,
    offset,
    length: text.length,
    content: '',
    nextOffset: null as number | null,
  }
  let end = offset
  for (const char of text.slice(
    offset,
    offset + Math.max(2, Math.min(limit, 1400)) + 2,
  )) {
    if (end - offset + char.length > Math.max(2, limit)) break
    const before = result.content
    result.content += char
    result.nextOffset = end + char.length
    if (bytes(result) > toolReplyBytes) {
      result.content = before
      break
    }
    end += char.length
  }
  result.nextOffset = end < text.length ? end : null
  if (end === offset && end < text.length) throw Error('正文元信息超过预算')
  return result
}
