import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask, TextLayer } from 'pdfjs-dist'

export function ImageViewer({ src, alt }: { src: string; alt: string }) {
  const [large, enlarge] = useState(false)
  return (
    <div className={'picture' + (large ? ' original' : '')}>
      <img
        src={src}
        alt={alt}
        title={large ? '适应窗口' : '查看原图'}
        onClick={() => enlarge(!large)}
      />
    </div>
  )
}
const pages = new Map<string, number>()
const load = () => {
  const url = '/pdf.min.mjs'
  return import(/* @vite-ignore */ url) as Promise<typeof import('pdfjs-dist')>
}
export function Pdf({ id, src, initial }: { id: string; src: string; initial?: number }) {
  const [doc, ready] = useState<PDFDocumentProxy>()
  const [page, go] = useState(initial || pages.get(id) || 1)
  const [width, size] = useState(0),
    [error, fail] = useState('')
  const host = useRef<HTMLDivElement>(null),
    surface = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let task: PDFDocumentLoadingTask | undefined,
      dead = false
    const ro = new ResizeObserver((e) => size(Math.floor(e[0].contentRect.width)))
    ro.observe(host.current!)
    load()
      .then(async (lib) => {
        if (dead) return
        lib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
        task = lib.getDocument({ url: src })
        const pdf = await task.promise
        if (!dead) {
          go((p) => Math.min(p, pdf.numPages))
          ready(pdf)
        }
      })
      .catch(() => {
        if (!dead) fail('无法预览这份 PDF，请打开原件。')
      })
    return () => {
      dead = true
      ro.disconnect()
      void task?.destroy()
    }
  }, [src])
  useEffect(() => {
    if (!doc || !width) return
    let dead = false,
      task: RenderTask | undefined,
      text: TextLayer | undefined
    const shell = surface.current!
    pages.set(id, page)
    Promise.all([doc.getPage(page), load()])
      .then(async ([sheet, lib]) => {
        if (dead) return
        const base = sheet.getViewport({ scale: 1 }),
          scale = Math.min(width / base.width, 5000 / base.height)
        const viewport = sheet.getViewport({ scale })
        const canvas = document.createElement('canvas'),
          layer = document.createElement('div')
        const ratio = Math.min(
          devicePixelRatio,
          2,
          4096 / Math.max(viewport.width, viewport.height),
        )
        canvas.width = Math.round(viewport.width * ratio)
        canvas.height = Math.round(viewport.height * ratio)
        layer.className = 'pdf-text'
        layer.style.setProperty('--total-scale-factor', String(scale * sheet.userUnit))
        task = sheet.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] })
        await task.promise
        if (dead) return
        shell.style.width = viewport.width + 'px'
        shell.replaceChildren(canvas, layer)
        shell.dataset.pdfPage = String(page)
        text = new lib.TextLayer({
          textContentSource: sheet.streamTextContent(),
          container: layer,
          viewport,
        })
        await text.render()
        sheet.cleanup()
      })
      .catch(() => {
        if (!dead) fail('未能完整读取此页。')
      })
    return () => {
      dead = true
      task?.cancel()
      text?.cancel()
    }
  }, [width, doc, page])
  function turn(next: number) {
    go(next)
    fail('')
    host.current!.closest('.reader-body')!.scrollTop = 0
  }
  return (
    <div ref={host} className="pdf">
      <div className="pdf-tools">
        <button title="上一页" disabled={!doc || page <= 1} onClick={() => turn(page - 1)}>
          <ChevronLeft size={16} />
        </button>
        {doc ? (
          <span>
            {page} / {doc.numPages}
          </span>
        ) : (
          'PDF'
        )}
        <button
          title="下一页"
          disabled={!doc || page >= doc.numPages}
          onClick={() => turn(page + 1)}
        >
          <ChevronRight size={16} />
        </button>
        <a href={src} rel="noreferrer" target="_blank" title="打开 PDF">
          <ArrowUpRight size={16} />
        </a>
      </div>
      {error && <p className="fault">{error}</p>}
      <div ref={surface} className="pdf-page" />
    </div>
  )
}
