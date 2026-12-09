// Reader for browser clips. Resolve resources against their source, then prefer the archived copy.
import { useMemo } from 'react'
import Markdown, { defaultUrlTransform, type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import type { Capture } from './collection'

const blocks: Components = {
  table: ({ children }) => <div className="clip-table" tabIndex={0}><table>{children}</table></div>,
  img: ({ src, alt, title, width, height }) => <img src={src} alt={alt ?? ''} title={title} width={width} height={height} loading="lazy" decoding="async" referrerPolicy="no-referrer" />,
  a: ({ href, children, title }) => <a href={href} title={title} target={href?.startsWith('#') ? undefined : '_blank'} rel="noopener noreferrer">{children}</a>,
  p: ({ node, children }) => {
    const parts = node?.children.filter(n => n.type !== 'text' || n.value.trim())
    const images = parts?.length && parts.every(n => n.type === 'element' && (n.tagName === 'img' ||
      n.tagName === 'a' && n.children.some(c => c.type === 'element' && c.tagName === 'img') &&
      n.children.every(c => c.type === 'text' ? !c.value.trim() : c.type === 'element' && c.tagName === 'img')))
    return <p className={images && parts.length > 1 ? 'clip-gallery' : undefined}>{children}</p>
  },
}

export function ClipArticle({ item }: { item: Capture }) {
  const images = useMemo(() => new Map(item.clip?.images.filter(i => i.local).map(i => [i.url, i.local!])), [item.clip])
  function resolve(raw: string) {
    if (!raw || raw.startsWith('#')) return raw
    try {
      const url = new URL(raw, item.url)
      // CommonMark percent-encodes brackets in redacted signatures.
      const alias = url.href.replace(/%5B/ig, '[').replace(/%5D/ig, ']')
      const archived = images.get(alias) ?? images.get(url.href)
      if (archived) return archived
      return defaultUrlTransform(url.href)
    } catch { return '' }
  }
  return <article className="clip-article"><Markdown remarkPlugins={[remarkGfm]}
    rehypePlugins={[rehypeRaw, rehypeSanitize]} components={blocks} urlTransform={resolve}>{item.originalText}</Markdown></article>
}
