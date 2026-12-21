import { readFile } from 'node:fs/promises'
import { setImmediate } from 'node:timers/promises'
import { isMarkdown } from '../core/outline.mjs'
import { check } from '../core/document.mjs'

// Bounded and session-local. A query never walks the project directory.
const cache = new Map()
let bytes = 0
async function text(a) {
  const old = cache.get(a.file)
  if (old) {
    cache.delete(a.file)
    if (old.tag === a.tag) {
      cache.set(a.file, old)
      return old.text
    }
    bytes -= old.text.length * 2
  }
  const data = await readFile(a.file, 'utf8')
  if (data.includes('\0')) return ''
  const prior = cache.get(a.file)
  if (prior) bytes -= prior.text.length * 2
  cache.set(a.file, { tag: a.tag, text: data })
  bytes += data.length * 2
  while (bytes > 16 * 1024 * 1024 || cache.size > 1024) {
    const key = cache.keys().next().value
    bytes -= cache.get(key).text.length * 2
    cache.delete(key)
  }
  return data
}
export async function search(store, q, abort = () => false) {
  check(typeof q === 'string' && q.trim() && q.length <= 200, '请输入 1 至 200 个字符')
  const needle = q.trim().toLowerCase(),
    hits = []
  const { doc } = store.read()
  let skipped = 0,
    total = 0,
    truncated = false,
    start = performance.now()
  for (const n of doc.nodes) {
    if (performance.now() - start > 6) {
      await setImmediate()
      start = performance.now()
    }
    if (abort()) break
    let value
    if (n.kind === 'file' && isMarkdown(n.path)) {
      try {
        const a = store.asset(n.id, doc, n)
        if (a.size > 2e6) {
          skipped++
          continue
        }
        if ((total += a.size) > 64 * 1024 * 1024) return { hits, skipped, truncated: true }
        value = await text(a)
      } catch {
        skipped++
        continue
      }
    } else if (n.kind === 'note') value = n.body
    else continue
    if (!value.toLowerCase().includes(needle)) continue
    let line = 0,
      heading = '',
      count = 0
    for (const raw of value.split(/\r\n?|\n/)) {
      line++
      const at = raw.toLowerCase().indexOf(needle)
      if (/^#{1,6}\s/.test(raw)) heading = raw.replace(/^#+\s+/, '').slice(0, 80)
      if (at < 0) continue
      hits.push({
        id: n.id,
        line,
        heading,
        path: n.path,
        excerpt: raw.slice(Math.max(0, at - 30), at + needle.length + 60).trim(),
      })
      if (hits.length >= 80) return { hits, skipped, truncated: true }
      if (++count >= 8) {
        truncated = true
        break
      }
    }
  }
  return { hits, skipped, truncated }
}
