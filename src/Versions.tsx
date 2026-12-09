import { useEffect, useState } from 'react'
import { BookmarkPlus, History, Copy } from 'lucide-react'
import type { BoardSession, Board } from './boards'
import { saveVersion, listVersions, getVersion, newBoard } from './boards'
export function Versions({
  session,
  onRestore,
  onNotice,
}: {
  session: BoardSession
  onRestore: (b: Board) => void
  onNotice: (s: string) => void
}) {
  const [versions, setVersions] = useState<
      Awaited<ReturnType<typeof listVersions>>
    >([]),
    [name, setName] = useState(''),
    [busy, setBusy] = useState(false)
  const reload = () => listVersions(session.board.id).then(setVersions)
  useEffect(() => {
    void reload().catch(() => onNotice('版本读取失败'))
  }, [session])
  async function save() {
    if (busy) return
    setBusy(true)
    try {
      await session.flush()
      await saveVersion(
        session.board,
        name.trim() || '画布页版本 ' + (versions.length + 1),
      )
      setName('')
      await reload()
      onNotice('版本已保存在本机')
    } catch {
      onNotice('版本保存失败')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="version-list">
      <h2>命名快照</h2>
      <p className="minor">保存当前页的一个版本，之后可在这张画布中打开为独立页面。</p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder="版本名称（可选）"
        />
        <button className="solid" disabled={busy}>
          <BookmarkPlus size={15} />
          保存版本
        </button>
      </form>
      {!versions.length && <p className="minor">暂无已保存版本</p>}
      {versions.map((v) => (
        <div key={v.id}>
          <History size={17} />
          <span>
            <b>{v.label}</b>
            <small>{new Date(v.time).toLocaleString('zh-CN')}</small>
          </span>
          <button
            title="打开版本副本"
            onClick={() =>
              void getVersion(v.id)
                .then((board) => {
                  if (board)
                    onRestore({
                      ...board,
                      id: newBoard().id,
                      revision: 0,
                      title: board.title + ' · ' + v.label,
                    })
                })
                .catch(() => onNotice('读取版本失败'))
            }
          >
            <Copy size={14} />
            打开副本
          </button>
        </div>
      ))}
    </div>
  )
}
