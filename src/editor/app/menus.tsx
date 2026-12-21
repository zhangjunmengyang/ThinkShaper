import {
  Keyboard,
  Undo2,
  FileUp,
  SquarePlus,
  Download,
  FileText,
  Pencil,
  History,
  PanelTop,
} from 'lucide-react'
import { type Item, type Snapshot, type Kind, type Patch } from '../../core/types'
import { api, capabilities, type Mutation } from '../../hosts/index'
import { Dialog } from './dialogs'

import { download, type Transfer } from './transfer'

type Props = {
  menu: string
  show: (s: string) => void
  snap: Snapshot
  all: Map<string, Item>
  page: Item
  kids: Map<string | null, Item[]>
  find: (n: Item, line?: number) => void
  rename: (node: Item, place: 'page') => void
  create: (kind: Kind) => void
  exchange: (next: Transfer) => void
  doAction: (ops: Patch[], action?: Mutation) => void
  upload: React.RefObject<HTMLInputElement | null>
  canvasFile: React.RefObject<HTMLInputElement | null>
}
export function ProjectMenus({
  menu,
  show,
  snap,
  all,
  page,
  kids,
  find,
  rename,
  create,
  exchange,
  doAction,
  upload,
  canvasFile,
}: Props) {
  return (
    <>
      {' '}
      {menu === 'changes' && (
        <Dialog label="最近更改" hide={() => show('')}>
          <div className="results">
            {snap.changed.map((row) => (
              <button
                key={row.id + row.fields.join()}
                disabled={!all.has(row.id)}
                onClick={() => find(all.get(row.id)!, row.line)}
              >
                <span>
                  {row.title}
                  <small>
                    {row.fields
                      .map(
                        (k) =>
                          ({
                            added: '新增',
                            removed: '移除',
                            title: '标题',
                            body: '正文',
                            parent: '归属',
                            x: '横向',
                            y: '纵向',
                            from: '连线',
                            links: '关联',
                            edgeLabel: '连线名称',
                            markdown: 'Markdown 原文',
                            area: '区域',
                            z: '图层',
                            folded: '折叠',
                          })[k] || k,
                      )
                      .join('、')}
                  </small>
                  {row.line && (
                    <small>
                      {row.path} · 第 {row.line} 行
                    </small>
                  )}
                  {row.before && <del>{row.before}</del>}
                  {row.after && <ins>{row.after}</ins>}
                </span>
              </button>
            ))}
            {!snap.changed.length && <p>暂无变动记录</p>}
            {snap.undo && (
              <button
                onClick={() => {
                  show('')
                  doAction([], 'undo')
                }}
              >
                <Undo2 size={16} />
                撤销上轮
              </button>
            )}
          </div>
        </Dialog>
      )}
      {menu === 'help' && (
        <Dialog label="画布快捷键" hide={() => show('')}>
          <div className="results keys">
            {[
              ['推进到卡片或导图分支', '双击 / Shift 2'],
              ['聚焦多选范围', 'Shift 2'],
              ['全选当前画布卡片', '⌘ A / Ctrl A'],
              ['创建副本', '⌘ D / Ctrl D'],
              ['微移卡片 1 / 10', '方向键 / Shift 方向键'],
              ['从选中卡片连线', '拖动连接点'],
              ['编辑连线名称', '双击连线'],
              ['断开选中连线', 'Delete / ⌫'],
              ['返回上个位置', 'Esc'],
              ['适应画布', 'Shift 1'],
              ['平移画布', '双指滑动 / 空格拖动'],
              ['放大或缩小', '双指捏合 / Ctrl 滚轮'],
              ['查找卡片和原文', '⌘ F / Ctrl F'],
              ['写文字', '双击空白处 / N'],
              ['完成输入 / 取消', 'Enter / Esc'],
              ['文字换行', 'Shift Enter'],
              ['拖动时关闭吸附', 'Option / Alt'],
              ['重命名', 'F2'],
              ['导图子分支、同级分支', 'Tab / Enter'],
              ['导图父分支', 'Shift Tab'],
              ['撤销', '⌘ Z / Ctrl Z'],
            ].map(([title, key]) => (
              <div key={title}>
                {title}
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
        </Dialog>
      )}
      {menu === 'more' && (
        <Dialog label="画布" hide={() => show('')}>
          <div className="results menu">
            <button onClick={() => show('help')}>
              <Keyboard />
              画布快捷键
            </button>
            <button onClick={() => rename(page, 'page')}>
              <Pencil />
              重命名画布
            </button>
            {capabilities.files && (
              <button onClick={() => upload.current?.click()}>
                <FileUp />
                从文件导入导图
              </button>
            )}
            <button onClick={() => canvasFile.current?.click()}>
              <FileUp />
              导入 JSON Canvas
            </button>
            <button onClick={() => create('board')}>
              <SquarePlus />
              新建子画布
            </button>
            <button onClick={() => show('changes')}>
              <History />
              最近更改
            </button>
            <button
              onClick={() => {
                show('')
                doAction([{ op: 'arrange', id: page.id }])
              }}
              disabled={!kids.get(page.id)?.length}
            >
              <PanelTop />
              重新排列当前画布
            </button>
            <button
              onClick={async () => {
                download('project.thinkshaper', JSON.stringify(await api('index'), null, 2) + '\n')
                show('')
              }}
            >
              <Download />
              下载画布副本
            </button>
            {capabilities.files && (
              <button
                onClick={() => {
                  show('')
                  exchange({ kind: 'bundle' })
                }}
              >
                <Download />
                下载便携包
              </button>
            )}
            <button
              onClick={() => {
                show('')
                exchange({ kind: 'export' })
              }}
            >
              <Download />
              导出 JSON Canvas
            </button>
            <button
              onClick={async () => {
                download('project.md', (await api('export')).text)
                show('')
              }}
            >
              <FileText />
              导出 Markdown
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
