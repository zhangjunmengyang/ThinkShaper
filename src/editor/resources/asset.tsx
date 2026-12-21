import type { Reading } from './reader'
import { useEffect, useState, useRef } from 'react'
import { FileText, ArrowUpRight, FileWarning } from 'lucide-react'
import { type Item } from '../../core/types'
import { asset, capabilities } from '../../hosts/index'

import { previewDocument } from './html'
import { renderers } from './renderers'
import { resourceFormat } from '../../core/resources.mjs'
type Resource = { type: string; data: string; error?: string }
export function FileContent({
  n,
  tag,
  full = false,
  open,
  reading,
  expanded,
}: {
  n: Item
  tag?: string
  full?: boolean
  open?: () => void
  reading?: Reading
  expanded?: boolean
}) {
  const [r, set] = useState<Resource>()
  const [revision, update] = useState<string>()
  const current = useRef<string | null>(null)
  useEffect(() => {
    if (tag && current.current && tag !== current.current) update(tag)
  }, [tag])
  useEffect(() => {
    let live = true,
      url = ''
    set(undefined)
    if (!capabilities.files) return
    const controller = new AbortController()
    asset(n.id, controller.signal, full || !!expanded)
      .then(async (response) => {
        const blob = await response.blob()
        current.current = response.headers.get('X-File-Tag')
        if (!live) return
        const data = blob.type.startsWith('text/')
          ? await blob.text()
          : (url = URL.createObjectURL(blob))
        if (live)
          set({
            type: blob.type,
            data: blob.type === 'text/html' && !full ? previewDocument(data) : data,
          })
      })
      .catch((e) => {
        if (live) {
          current.current = 'missing'
          set({ error: e.message, data: '', type: '' })
        }
      })
    return () => {
      live = false
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [n.id, n.path, revision, full])
  useEffect(() => {
    if (expanded && r?.error?.includes('附件较大')) update('expanded')
  }, [expanded, r?.error])
  const { type = '', data = '' } = r || {}
  const Render = renderers[resourceFormat(n.path).renderer]
  const preview = type === 'text/html' && !full && !expanded
  return (
    <div
      className={'resource' + (full ? ' full' : '')}
      role={preview ? 'img' : undefined}
      aria-label={preview ? n.title + '，双击浏览网页' : undefined}
    >
      {!capabilities.files ? (
        <p>{n.path} · 在项目中打开原件</p>
      ) : r?.error ? (
        <p className="fault">
          <FileWarning size={16} />
          {r.error}
        </p>
      ) : !r ? (
        <p>读取中…</p>
      ) : (
        <Render n={n} full={full} preview={preview} open={open} data={data} page={reading?.page} />
      )}
      <button className="filename" onClick={open} disabled={full} title={n.path}>
        <FileText size={15} />
        <span>{n.path?.split('/').pop()}</span>
        {!full && <ArrowUpRight size={16} />}
      </button>
    </div>
  )
}
