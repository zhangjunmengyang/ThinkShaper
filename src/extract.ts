import { unzipSync, strFromU8 } from 'fflate'
export async function extractText(file: File) {
  if (/\.(txt|md|csv|jsonl)$/i.test(file.name)) return file.text()
  if (/\.json$/i.test(file.name)) {
    const raw = await file.text()
    const data = JSON.parse(raw)
    if (data.schema === 'web_capture/0.1')
      return (
        [
          data.page?.title ?? data.title,
          data.canonical_url ?? data.url,
          data.content?.body_markdown,
          data.content?.transcript?.text,
        ]
          .filter(Boolean)
          .join('\n') || raw
      )
    if (Array.isArray(data.segments))
      return data.segments.map((s: any) => s.text || '').join('\n')
    return raw
  }
  if (/\.(docx|pptx)$/i.test(file.name)) {
    const zip = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: (f) =>
        (f.name === 'word/document.xml' ||
          /^ppt\/slides\/slide\d+\.xml$/.test(f.name)) &&
        f.originalSize < 25_000_000,
    })
    const paths = Object.keys(zip).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    )
    const text = paths
      .map((path) => {
        const xml = new DOMParser().parseFromString(
          strFromU8(zip[path]),
          'application/xml',
        )
        return Array.from(xml.getElementsByTagNameNS('*', 'p'))
          .map((p) =>
            Array.from(p.getElementsByTagNameNS('*', 't'))
              .map((t) => t.textContent)
              .join(''),
          )
          .filter(Boolean)
          .join('\n')
      })
      .join('\n')
    return text
  }
  if (/\.pdf$/i.test(file.name)) {
    const pdf = await import('pdfjs-dist')
    pdf.GlobalWorkerOptions.workerSrc = (
      await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    ).default
    const doc = await pdf.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
    }).promise
    try {
      const pages = []
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i)
        const content = await page.getTextContent()
        pages.push(
          content.items
            .map((v) => ('str' in v ? v.str + (v.hasEOL ? '\n' : ' ') : ''))
            .join('')
            .trim(),
        )
        page.cleanup()
      }
      return pages.join('\n')
    } finally {
      await doc.destroy()
    }
  }
  return ''
}
