import type { ComponentType } from 'react'
import { FileText } from 'lucide-react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Pdf, ImageViewer } from './media'
import type { Item } from '../../core/types'
import { isMarkdown } from '../../core/outline.mjs'
import type { resourceFormat } from '../../core/resources.mjs'

type Props = {
  n: Item
  data: string
  full: boolean
  preview: boolean
  page?: number
  open?: () => void
}
type Renderer = ReturnType<typeof resourceFormat>['renderer']

export const renderers: Record<Renderer, ComponentType<Props>> = {
  html: ({ n, preview, data }) => (
    <iframe
      title={n.title}
      inert={preview}
      tabIndex={preview ? -1 : undefined}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={data}
    />
  ),
  image: ({ n, data, full }) =>
    full ? <ImageViewer src={data} alt={n.title} /> : <img src={data} alt={n.title} />,
  video: ({ data }) => <video controls playsInline src={data} />,
  audio: ({ data }) => <audio controls src={data} />,
  pdf: ({ n, data, full, open, page }) =>
    full ? (
      <Pdf id={n.id} src={data} initial={page} />
    ) : (
      <button className="pdf-cover" onClick={open}>
        <FileText size={28} /> 阅读 PDF
      </button>
    ),
  text: ({ n, data, full }) => {
    if (!full)
      return (
        <div className="excerpt">
          {n.body ||
            data
              .slice(0, 550)
              .replace(/[#*_\x60>]/g, '')
              .trim()}
        </div>
      )
    if (!isMarkdown(n.path)) return <pre>{data}</pre>
    return (
      <div className="prose">
        <Markdown
          remarkPlugins={[remarkGfm]}
          components={{ img: ({ alt }) => <em>{alt || '图片引用'}</em> }}
        >
          {data}
        </Markdown>
      </div>
    )
  },
}
