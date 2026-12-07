import { memo } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

const plugins = [remarkGfm]
const components: Components = {
  table: ({ children }) => <div className="chat-table"><table>{children}</table></div>,
  a: ({ href, children, title }) => {
    if (!href) return <>{children}</>
    const external = /^(https?:\/\/|mailto:)/i.test(href)
    return <a href={href} title={title}
      target={external && !window.thinkshaperDesktopKey ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}>{children}</a>
  },
}

export const ChatMarkdown = memo(function ChatMarkdown({ text }: { text: string }) {
  return <div className="chat-markdown"><Markdown remarkPlugins={plugins} components={components} skipHtml>{text}</Markdown></div>
})
