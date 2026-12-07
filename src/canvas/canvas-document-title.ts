export function markdownTitle(markdown: string, fallback: string): string {
  let fence = ''
  let frontmatter = false
  let previous = ''
  const lines = markdown
    .replace(/^\uFEFF/, '')
    .slice(0, 65536)
    .split(/\r?\n/)
  for (const [index, line] of lines.entries()) {
    if (index === 0 && line === '---') {
      frontmatter = true
      continue
    }
    if (frontmatter) {
      if (line === '---' || line === '...') {
        frontmatter = false
      }
      continue
    }
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (marker) {
      if (!fence) {
        fence = marker
      } else if (marker[0] === fence[0] && marker.length >= fence.length) {
        fence = ''
      }
      previous = ''
      continue
    }
    if (fence) {
      continue
    }
    const heading = /^ {0,3}#\s+(.+?)(?:\s+#+)?\s*$/.exec(line)?.[1]
    const title = heading ?? (/^ {0,3}=+\s*$/.test(line) ? previous : '')
    if (title) {
      return (
        title
          .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
          .replace(/<[^>]*>/g, '')
          .replace(/[`*_~]/g, '')
          .trim() || fallback
      )
    }
    previous = line.trim()
  }
  return fallback
}

export function fileCoverTitle(meta: Record<string, unknown>) {
  const file = meta.attachment as { name?: string; text?: string } | undefined
  const name = String(
    meta.workspaceName || file?.name || meta.rightooSourceTitle || '文档',
  )
  if (!meta.markdownFile && !/\.(md|markdown)$/i.test(file?.name || name))
    return name
  return markdownTitle(
    file?.text ?? String(meta.documentPreview || ''),
    name.replace(/\.(md|markdown)$/i, ''),
  )
}
