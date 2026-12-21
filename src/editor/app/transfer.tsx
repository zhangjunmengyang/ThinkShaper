import { useEffect, useState } from 'react'
import { FileText } from 'lucide-react'
import { Dialog, type Apply } from './dialogs'
import { item, type Item } from '../../core/types'
import { api, request } from '../../hosts/index'
import { importCanvas, exportCanvas } from '../../core/canvas.mjs'

export type Transfer = {
  kind: 'bundle' | 'export' | 'import' | 'files'
  file?: File
  paths?: string[]
}
type Preview = {
  warnings: string[]
  files: string[]
  description: string
  label: string
  blocked?: boolean
  save: () => Promise<void>
}
export function download(name: string, text: Blob | string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    typeof text === 'string' ? new Blob([text], { type: 'text/plain;charset=utf-8' }) : text,
  )
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export function TransferDialog({
  mode,
  page,
  etag,
  apply,
  close,
  locate,
}: {
  mode: Transfer
  page: Item
  etag: string
  apply: Apply
  close: () => void
  locate: (id: string) => void
}) {
  const [preview, set] = useState<Preview>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const [chosen, pick] = useState(new Set<string>())
  const add = async (nodes: Item[]) => {
    await apply(
      nodes.map((node) => ({ op: 'add', node })),
      etag,
    )
    locate(nodes[0].id)
  }
  useEffect(() => {
    let active = true
    async function prepare(): Promise<Preview> {
      if (mode.kind === 'bundle') {
        const { stamp, files, size, limit, missing } = await api('inventory')
        const warnings = ['请检查文件清单，包内含原文。网页的外部依赖不会自动打包。']
        if (missing.length) warnings.push('无法包含以下原件，请修复引用后重试。', ...missing)
        if (size > limit)
          warnings.push('总大小超过 64 MiB。可从「更多」下载画布副本，原文件需单独保存。')
        return {
          description:
            '画布和 ' + files.length + ' 份原件，共 ' + (size / 1048576).toFixed(2) + ' MiB',
          files: files.map((f) => f.path),
          warnings,
          blocked: !!missing.length || size > limit,
          label: '下载 ZIP',
          save: async () =>
            download('ThinkShaper.zip', await (await request('bundle', { stamp })).blob()),
        }
      }
      if (mode.kind === 'import') {
        if (!mode.file || mode.file.size > 12 * 1024 * 1024)
          throw Error('请选择 12 MiB 内的 .canvas 文件')
        const { nodes, edges, areas, files, warnings } = importCanvas(
          await mode.file.text(),
          page.id,
        )
        if (files.length) warnings.unshift('以下文件会从当前项目读取，请确认路径。')
        return {
          description: nodes.length + ' 张卡片 · ' + edges + ' 条连线 · ' + areas + ' 个区域',
          files,
          warnings,
          label: '加入当前画布',
          save: () => add(nodes),
        }
      }
      if (mode.kind === 'files') {
        const names = new Set(mode.paths)
        const paths = await api('matches', { names: [...names] })
        const missing = [...names].filter((name) => !paths.some((p) => p.split('/').pop() === name))
        return {
          files: paths,
          description: '请确认要添加的文件。原件保留在当前位置。',
          warnings: missing.length
            ? ['未找到以下文件。放进项目目录后，可用回形针添加。', ...missing]
            : [],
          label: '添加到画布',
          save: async () => {},
        }
      }
      const source = await api('index')
      const { data, warnings } = exportCanvas(source, page.id, undefined)
      return {
        description: '仅导出当前画布的内容、位置和关系。原件保留相对路径。',
        files: [],
        warnings,
        label: '下载 .canvas',
        save: async () =>
          download(
            page.title.replace(/[\\/:*?"<>|]/g, '_') + '.canvas',
            JSON.stringify(data, null, 2) + '\n',
          ),
      }
    }
    prepare()
      .then((v) => {
        if (active) set(v)
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [mode])
  async function save() {
    if (!preview || busy) return
    wait(true)
    try {
      if (mode.kind === 'files')
        await add(
          [...chosen].map((path) => ({
            ...item('file', page.id),
            path,
            title: path.split('/').pop()!.slice(0, 500),
          })),
        )
      else await preview.save()
      close()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog
      label={
        {
          import: '导入 JSON Canvas',
          export: '导出 JSON Canvas',
          bundle: '便携包',
          files: '添加文件',
        }[mode.kind]
      }
      hide={() => {
        if (!busy) close()
      }}
    >
      {preview ? (
        <>
          <p>{preview.description}</p>
          <div className="results manifest">
            {preview.warnings.map((s, i) => (
              <small key={i}>{s}</small>
            ))}
            {preview.files.map((path, i) => (
              <label key={i}>
                {mode.kind === 'files' ? (
                  <input
                    type="checkbox"
                    checked={chosen.has(path)}
                    onChange={() =>
                      pick((old) => {
                        const next = new Set(old)
                        if (next.has(path)) next.delete(path)
                        else next.add(path)
                        return next
                      })
                    }
                  />
                ) : (
                  <FileText size={15} />
                )}
                {path}
              </label>
            ))}
          </div>
        </>
      ) : (
        !error && <p>正在读取…</p>
      )}
      {error && (
        <p role="alert" className="fault">
          {error}
        </p>
      )}
      <div className="actions">
        <button disabled={busy} onClick={close}>
          取消
        </button>
        {preview && (
          <button
            className="primary"
            onClick={save}
            disabled={busy || preview.blocked || (mode.kind === 'files' && !chosen.size)}
          >
            {busy ? '处理中…' : preview.label}
          </button>
        )}
      </div>
    </Dialog>
  )
}
