import { Title } from '../ui/title'
import { Reader, isLive } from '../resources/reader'
import { memo } from 'react'
import { Maximize, Waypoints, ChevronRight, ArrowUpRight, Play } from 'lucide-react'
import { type Item } from '../../core/types'
import { Icon } from '../app/dialogs'
import { canMap, canImport } from '../app/sources'
import { FileContent } from '../resources/asset'

import { isWebPage as dataType } from '../../core/resources.mjs'
import type { Actions, SceneProps } from './types'
export const Card = memo(function Card({
  n,
  kids,
  tag,
  act,
  changed,
  embed,
  reading,
  run,
}: {
  n: Item
  kids: SceneProps['childrenByParent']
  tag?: string
  act: Actions
  changed: Set<string>
  embed: boolean
  reading: boolean
  run: (id: string) => void
}) {
  const live = isLive(n)
  const isPage = n.kind === 'board'
  const excerpt =
    n.kind === 'note' && n.body.trim() === n.title
      ? ''
      : n.kind === 'note'
        ? n.body.replace(/^#{1,6}\s+([^\n]+)\n?/, (line, title) =>
            title.trim() === n.title ? '' : line,
          )
        : n.body
  return (
    <>
      <div className="card-title">
        <Icon n={n.view === 'document' ? { ...n, kind: 'note' } : n} size={24} />
        <Title node={n} place="card" />
        {changed.has(n.id) && <span className="change" title="上轮更新" />}
        {(canMap(n) || n.view === 'document') && (
          <button
            className="as-map"
            aria-label="显示为导图"
            title="显示为导图"
            onClick={() => act.source(n, 'toggle')}
          >
            <Waypoints size={17} />
          </button>
        )}
        {live && (
          <button
            className="read-live"
            title={dataType(n) ? '浏览网页' : '放大查看'}
            onClick={() => act.focus(n)}
          >
            <Maximize size={16} />
          </button>
        )}
        {isPage && (
          <button title="进入子画布" onClick={() => act.focus(n)}>
            <ChevronRight />
          </button>
        )}
      </div>
      {canImport(n) ? (
        <button className="import-card" onClick={() => act.source(n, 'convert')}>
          <Waypoints size={17} />
          转换为导图
        </button>
      ) : n.kind === 'file' ? (
        embed ? (
          live ? (
            <Reader n={n} live open={reading} hide={() => act.read()}>
              <FileContent expanded={reading} n={n} tag={tag} open={() => act.focus(n)} />
            </Reader>
          ) : (
            <FileContent n={n} tag={tag} open={() => act.focus(n)} />
          )
        ) : (
          <button className="activate" onClick={() => run(n.id)}>
            <Play size={18} />
            {dataType(n) ? '载入网页预览' : '载入预览'}
          </button>
        )
      ) : null}
      {n.kind !== 'file' && excerpt && <div className="snippet">{excerpt}</div>}
      {n.view === 'document' && (
        <div className="outline-summary">
          {kids
            .get(n.id)
            ?.slice(0, 5)
            .map((row) => (
              <p key={row.id}>{row.title}</p>
            ))}
        </div>
      )}
      {n.kind === 'link' && (
        <a target="_blank" rel="noreferrer" href={n.url}>
          {new URL(n.url!).hostname}
          <ArrowUpRight size={15} />
        </a>
      )}
      {isPage && (
        <>
          <div className="outline-summary">
            {kids
              .get(n.id)
              ?.slice(0, 3)
              .map((k) => (
                <p key={k.id}>{k.title}</p>
              ))}
          </div>
          <small>子画布 · {kids.get(n.id)?.length || 0} 项</small>
        </>
      )}
      {canImport(n) && <small>{n.path}</small>}
      {n.anchor ? (
        <button className="backlink" title={n.source} onClick={() => act.jump(n.anchor!)}>
          回到原文 <ArrowUpRight size={15} />
        </button>
      ) : (
        n.source && (
          <div className="source" title={n.source}>
            {n.source}
          </div>
        )
      )}
    </>
  )
})
