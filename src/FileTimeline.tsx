import { useEffect, useState } from 'react'
import { ChevronRight, History } from 'lucide-react'
import {
  fileHistory,
  readFileVersion,
  type FileMeta,
  type BoardSession,
} from './boards'
import { entries } from './files'
import type { Editor } from './canvas/canvas-engine'
import { applyFile, createWorkspaceTools } from './workspace-tools'
import type { Conflict, StoredFile } from './file-history'
function preview(file: StoredFile | undefined) {
  if (!file) return '文件已删除'
  return file.entry.text || file.entry.name
}
export function FileTimeline({
  editor,
  session,
  only,
  onNotice,
}: {
  editor: Editor
  session: BoardSession
  only?: string
  onNotice: (s: string) => void
}) {
  const [rows, setRows] = useState<FileMeta[]>([]),
    [limit, setLimit] = useState(20)
  const [opened, setOpened] = useState<{
    row: FileMeta
    file?: StoredFile
    version: number
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const rev = session.board.revision
  useEffect(() => {
    let active = true
    void fileHistory(session.board.id, only).then(
      (v) => {
        if (active) setRows(v)
      },
      () => onNotice('文件历史读取失败'),
    )
    return () => {
      active = false
    }
  }, [session, rev, only, onNotice])
  async function resolve(c: Conflict, useDraft: boolean) {
    setBusy(true)
    try {
      await session.refresh()
      if (session.board.revision !== rev) {
        onNotice('文件刚刚更新，请查看最新内容后选择')
        return
      }
      if (!session.board.conflicts?.some((item) => item.key === c.key)) return
      if (useDraft) applyFile(editor, c.fileId, c.draft)
      session.change({
        conflicts: session.board.conflicts.filter((item) => item.key !== c.key),
      })
      await session.flush()
      onNotice('已保留所选版本，另一份仍可在历史中查看')
    } catch (e) {
      onNotice(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="file-timeline">
      {(session.board.conflicts || []).map((c) => {
        const current = entries(editor).find((e) => e.id === c.fileId)
        return (
          <section key={c.key} className="file-conflict">
            <h3>{c.path} · 内容冲突</h3>
            <div>
              <section>
                <b>当前文件</b>
                <pre>
                  {current ? current.text || current.name : '文件已删除'}
                </pre>
                <button disabled={busy} onClick={() => void resolve(c, false)}>
                  保留当前版本
                </button>
              </section>
              <section>
                <b>{c.actor}的修改</b>
                <pre>{preview(c.draft)}</pre>
                <button disabled={busy} onClick={() => void resolve(c, true)}>
                  采用这份修改
                </button>
              </section>
            </div>
          </section>
        )
      })}
      <h3>{only ? '此文件的修改' : '文件修改记录'}</h3>
      {rows.length === 0 && (
        <p className="minor">此后的文件修改会自动记在这里。</p>
      )}
      {rows.slice(0, limit).map((row) => {
        const selected = opened?.row === row
        return (
          <section key={[row.revision, row.id, row.action].join('-')}>
            <button
              className="history-row"
              aria-expanded={selected}
              onClick={async () => {
                if (selected) {
                  setOpened(null)
                  return
                }
                try {
                  const from =
                    row.action === '删除'
                      ? rows.find(
                          (r) =>
                            r.id === row.id &&
                            r.revision < row.revision &&
                            r.action !== '冲突稿' &&
                            r.action !== '删除',
                        )
                      : row
                  const version = from && (await readFileVersion(from))
                  setOpened({ row, file: version?.value, version: from?.revision ?? row.revision })
                } catch {
                  onNotice('无法读取版本')
                }
              }}
            >
              <History size={15} />
              <span>
                {row.path}
                <small>
                  {row.actor} · {row.restoredFrom === undefined ? row.action : '恢复自 v' + row.restoredFrom} ·{' '}
                  {new Date(row.time).toLocaleString('zh-CN')}
                </small>
              </span>
              <small>v{row.revision}</small>
              <ChevronRight size={14} />
            </button>
            {selected && (
              <div className="history-preview">
                <pre>{preview(opened.file)}</pre>
                {opened.file && (
                  <button
                    className="compact-action"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true)
                      try {
                        await session.refresh()
                        if (
                          opened.file?.entry.kind === 'folder' &&
                          !editor.getShape(row.id)
                        ) {
                          const version = row.action === '删除' ? row.revision - 1 : opened.version
                          await createWorkspaceTools(
                            editor,
                            session,
                            '你',
                          ).write({
                            path: row.path,
                            from: row.id + '@' + version,
                          })
                        } else {
                          await session.queueFileAction(async () => {
                            await session.refresh()
                            if (session.board.revision !== rev) throw Error('文件刚刚更新，请重新选择版本')
                            applyFile(editor, row.id, opened.file)
                            await session.flush('你', true, new Map([[row.id, opened.version]]))
                          })
                        }
                        onNotice('文件已恢复')
                      } catch (e) {
                        onNotice(String(e))
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    {row.action === '删除' ? '找回删除的文件' : '恢复这个文件'}
                  </button>
                )}
              </div>
            )}
          </section>
        )
      })}
      {rows.length > limit && (
        <button
          className="compact-action"
          onClick={() => setLimit((n) => n + 20)}
        >
          更多记录
        </button>
      )}
    </section>
  )
}
