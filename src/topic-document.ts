import { branchIds, type Topic } from './canvas/canvas-mind-map'
import { createShapeId } from './canvas/canvas-geometry.mjs'

export function outlineText(topics: Topic[], rootId?: string, bullets = false) {
  const root = topics.find((t) => (rootId ? t.id === rootId : !t.parent))
  if (!root) throw Error('主题已移除')
  const children = Map.groupBy(topics, (t) => t.parent)
  const lines: string[] = []
  const stack = [{ topic: root, depth: 0 }]
  while (stack.length) {
    const { topic, depth } = stack.pop()!
    lines.push((bullets ? '  '.repeat(depth) + '- ' : depth ? '  '.repeat(depth - 1) + '- ' : '# ') + topic.title)
    if (topic.body && !bullets) {
      for (const line of topic.body.split('\n'))
        lines.push('  '.repeat(depth) + '> ' + line)
    }
    for (const child of (children.get(topic.id) ?? []).toReversed())
      stack.push({ topic: child, depth: depth + 1 })
  }
  return lines.join('\n')
}

// Markdown lists and headings are topics. Quoted lines carry a topic's Markdown
// body verbatim, including its own lists, headings, code fences and blank lines.
export function replaceBranchMarkdown(
  topics: Topic[],
  rootId: string,
  markdown: string,
  bullets = false,
) {
  const root = topics.find((t) => t.id === rootId)
  if (!root) throw Error('主题已移除')
  const lines = markdown.replace(/\r\n?/g, '\n').trim().split('\n')
  if (bullets) {
    // The selected branch always retains its root, even when the user clears its title.
    if (!lines[0].trim() || /^[-*+]\s*$/.test(lines[0])) lines[0] = '- ' + root.title
    const rows = lines.filter(line => line.trim() && !/^\s*[-*+]\s*$/.test(line))
    let lastDepth = 0
    lines.length = 0
    for (const [i, row] of rows.entries()) {
      const match = /^(\s*)(?:[-*+]\s+)?(.*)$/.exec(row)!
      const title = match[2].trim()
      const depth = i ? Math.max(1, Math.min(lastDepth + 1, Math.floor(match[1].replace(/\t/g, '  ').length / 2))) : 0
      lines.push(i ? '  '.repeat(depth - 1) + '- ' + title : '# ' + title)
      lastDepth = depth
    }
  }
  const title = (lines.shift() || '').trim().replace(/^#\s+/, '')
  if (!title) throw Error('文档需要一个标题')
  const parsed = [{ title, depth: 0, lines: [] as string[] }]
  let headingDepth = 0
  let fence = ''
  for (const line of lines) {
    const last = parsed.at(-1)!
    const quote = line.match(/^\s*> ?(.*)$/)
    const marker = line.trimStart().match(/^(`{3,}|~{3,})/)
    if (fence || marker) {
      last.lines.push(line)
      if (!fence) fence = marker![1]
      else if (line.trim().startsWith(fence)) fence = ''
      continue
    }
    if (quote) {
      last.lines.push(quote[1])
      continue
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/)
    const bullet = line.match(/^(\s*)(?:[-*+•]|\d+[.)])\s+(.+)$/)
    if (!heading && !bullet) {
      last.lines.push(line)
      continue
    }
    if (heading) headingDepth = Math.max(1, heading[1].length - 1)
    const depth = heading
      ? headingDepth
      : headingDepth +
        1 +
        Math.floor(bullet![1].replace(/\t/g, '  ').length / 2)
    parsed.push({
      title: (heading || bullet)![2].trim(),
      depth: Math.min(depth, last.depth + 1),
      lines: [],
    })
  }
  const branch = branchIds(topics, [rootId])
  const old = topics.filter((t) => t.id !== rootId && branch.has(t.id))
  const byTitle = Map.groupBy(old, (t) => t.title)
  const byParent = Map.groupBy(old, (t) => t.parent)
  const remainingTitles = new Map(
    [...Map.groupBy(parsed.slice(1), (row) => row.title)].map(([key, rows]) => [
      key,
      rows.length,
    ]),
  )
  const used = new Set<string>()
  const parents: string[] = []
  const next = parsed.map((row, i) => {
    const parent = i ? parents[row.depth - 1] : root.parent
    const siblings = byParent.get(parent) ?? []
    const named = byTitle.get(row.title) ?? []
    const prior =
      i === 0
        ? root
        : (siblings.find((t) => t.title === row.title && !used.has(t.id)) ??
          (named.length === 1 && !used.has(named[0].id)
            ? named[0]
            : undefined) ??
          siblings.find(
            (t) => !used.has(t.id) && !remainingTitles.get(t.title),
          ))
    if (i)
      remainingTitles.set(row.title, (remainingTitles.get(row.title) ?? 1) - 1)
    const id = prior?.id ?? createShapeId()
    used.add(id)
    parents.splice(row.depth, parents.length, id)
    return {
      ...prior,
      id,
      parent,
      title: row.title,
      body: bullets ? prior?.body : row.lines.join('\n').replace(/^\n+|\n+$/g, ''),
    }
  })
  // Keep the root in its existing sibling slot even if descendants precede it in storage.
  return topics.flatMap((t) =>
    t.id === rootId ? next : branch.has(t.id) ? [] : [t],
  )
}
