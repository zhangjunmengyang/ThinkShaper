import { useEffect, useState } from 'react'
import {
  Layers3,
  ChevronRight,
  Search,
  X,
  FileUp,
  Check,
  SquareDashed,
  Workflow,
  ListTree,
  Lightbulb,
} from 'lucide-react'
import { listBoards } from './boards'
export const templates = [
  {
    name: '灵感发散',
    description: '从一个问题开始，收集不同的可能。',
    icon: Lightbulb,
    branches: [
      { title: '观察到的现象', children: ['记录一个瞬间'] },
      { title: '可能的解释', children: ['换个角度'] },
      { title: '下一步尝试', children: ['最小实验'] },
    ],
  },
  {
    name: '阅读笔记',
    description: '整理原文、观点和自己的问题。',
    icon: ListTree,
    branches: [
      { title: '作者的观点', children: ['核心论点'] },
      { title: '原文摘录', children: ['值得保留的一句话'] },
      { title: '我的思考', children: ['还有什么疑问？'] },
    ],
  },
  {
    name: '项目规划',
    description: '梳理目标、里程碑和手头的行动。',
    icon: Workflow,
    branches: [
      { title: '项目目标', children: ['成功的标准'] },
      { title: '里程碑', children: ['第一阶段'] },
      { title: '行动清单', children: ['本周要做的事'] },
    ],
  },
]
export function Library({
  active,
  onClose,
  onOpen,
  onCreate,
  onImport,
}: {
  active: string
  onClose: () => void
  onOpen: (id: string) => void
  onCreate: (i?: number) => void
  onImport: () => void
}) {
  const [boards, setBoards] = useState<Awaited<ReturnType<typeof listBoards>>>(
      [],
    ),
    [query, setQuery] = useState(''),
    [error, setError] = useState('')
  useEffect(() => {
    void listBoards()
      .then(setBoards)
      .catch(() => setError('读取画布列表失败'))
  }, [])
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section className="library floating" role="dialog" aria-label="我的画布">
        <header>
          <div>
            <Layers3 />
            <strong>我的画布</strong>
          </div>
          <button className="icon" title="关闭画布库" onClick={onClose}>
            <X />
          </button>
        </header>
        <main>
          <h2>创建画布</h2>
          <div className="templates">
            <button onClick={() => onCreate()}>
              <span className="template-art blank">
                <SquareDashed />
              </span>
              <b>空白画布</b>
              <small>自由摆放想法和资料。</small>
            </button>
            {templates.map((t, i) => (
              <button key={t.name} onClick={() => onCreate(i)}>
                <span className={'template-art t' + i}>
                  <t.icon />
                </span>
                <b>{t.name}</b>
                <small>{t.description}</small>
              </button>
            ))}
          </div>
          <div className="list-title">
            <h2>最近编辑</h2>
            <button className="text-button" onClick={onImport}>
              <FileUp size={15} />
              导入画布
            </button>
          </div>
          <div className="file-search">
            <Search size={15} />
            <input
              placeholder="搜索画布"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="board-list">
            {boards
              .filter((b) =>
                b.title.toLowerCase().includes(query.toLowerCase()),
              )
              .map((b) => (
                <button key={b.id} onClick={() => onOpen(b.id)}>
                  <span className="board-glyph">
                    <Layers3 />
                  </span>
                  <b>{b.title}</b>
                  <small>
                    {new Date(b.updated).toLocaleDateString('zh-CN')}
                  </small>
                  {b.id === active ? (
                    <Check size={16} />
                  ) : (
                    <ChevronRight size={15} />
                  )}
                </button>
              ))}
            {!error &&
              !boards.some((b) =>
                b.title.toLowerCase().includes(query.toLowerCase()),
              ) && <p className="minor">没有匹配的画布</p>}
            {error && <p role="alert">{error}</p>}
          </div>
        </main>
      </section>
    </div>
  )
}
