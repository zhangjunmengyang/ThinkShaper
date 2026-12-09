import { attachFile } from './canvas-commands'
import { projectIdOf } from './boards'
import {collectionRequest, type CaptureRow, type Capture} from './collection'
import { processMedia } from './knowledge'
import {
  type BoardSession,
  fileHead,
  fileHistory,
  readFileVersion,
  type FileMeta,
} from './boards'
import type { Editor } from './canvas/canvas-engine'
import { createShapeId } from './canvas/canvas-engine'
import { migrateMarkdownCard } from './canvas/note-document'
import { layoutMindMap, type Topic } from './canvas/canvas-mind-map'
import {
  entries,
  parseOutline,
  noteDocumentParts,
  editEntry,
  objectMarkdown,
  writeObjectMarkdown,
  usesTextContent,
  projectEntries,
  cleanDescription,
  canvasDescription,
  type Entry,
} from './files'
import type { StoredFile } from './file-history'
import {
  bytes,
  toolReplyBytes,
  short,
  stamp,
  pageRows,
  pageText,
  pageLines,
  type LinePosition,
} from './tool-budget'

type Query = {
  path?: string
  depth?: number
  kind?: string
  match?: string
  by?: string
  color?: string
  since?: number | string
  history?: boolean
  limit?: number
  cursor?: string
  sort?: 'name' | 'recent'
}
const pathParts = (path: string) => {
  const parts = path.split('/')
  if (
    !parts.length ||
    parts.some(
      (p) =>
        !p ||
        p === '.' ||
        p === '..' ||
        p.trim() !== p ||
        p.length > 96 ||
        /[\\:\u0000-\u001f]/.test(p),
    )
  )
    throw Error('请输入有效的相对文件路径')
  return parts
}
function freePosition(editor: Editor, parent = editor.getCurrentPageId()) {
  const shapes = editor
    .getCurrentPageShapes()
    .filter((s) => s.parentId === parent)
  const bounds = shapes.flatMap((s) => editor.getShapePageBounds(s) ?? [])
  const origin =
    parent === editor.getCurrentPageId()
      ? editor.getViewportPageBounds()
      : editor.getShapePageBounds(parent)
  const x = bounds.length
    ? Math.max(...bounds.map((b) => b.maxX)) + 36
    : (origin?.x ?? 0) + 32
  const y = bounds.length
    ? Math.min(...bounds.map((b) => b.y))
    : (origin?.y ?? 0) + 42
  if (parent === editor.getCurrentPageId()) return { x, y }
  return editor.getPointInShapeSpace(editor.getShape(parent)!, { x, y })
}
function destination(editor: Editor, path: string) {
  const parts = pathParts(path),
    name = parts.pop()!
  let parent = editor.getCurrentPageId(),
    prefix = ''
  for (const part of parts) {
    prefix = prefix ? prefix + '/' + part : part
    const found = entries(editor).find((f) => f.path === prefix)
    if (found && found.kind !== 'folder') throw Error('路径中已有同名文件')
    if (found) {
      parent = found.id
      continue
    }
    const id = createShapeId()
    editor.createShape({
      id,
      type: 'frame',
      parentId: parent,
      ...freePosition(editor, parent),
      props: { name: part, w: 460, h: 280 },
    })
    parent = id
  }
  return { parent, name }
}
function checkEditable(editor: Editor, item?: Entry) {
  if (
    editor.getInstanceState().isReadonly ||
    (item && editor.getShape(item.id)?.isLocked)
  )
    throw Error('此对象只读')
}
export function applyFile(editor: Editor, id: string, file?: StoredFile) {
  const current = editor.getShape(id)
  checkEditable(editor, current ? ({ id } as Entry) : undefined)
  if (!file) {
    if (current) editor.deleteShapes([id])
    return
  }
  if (file.asset) editor.api.addFiles([file.asset])
  const shape = migrateMarkdownCard(file.shape)
  const parent = editor.getShape(shape.parentId)
    ? shape.parentId
    : editor.getCurrentPageId()
  if (current)
    editor.updateShape({
      ...shape,
      meta: {
        ...shape.meta,
        workspaceDescription: shape.meta.workspaceDescription || '',
        workspaceMarkdown: shape.meta.workspaceMarkdown ?? null,
        noteHeadingPrefix: shape.meta.noteHeadingPrefix ?? null,
        noteMarkdownTail: shape.meta.noteMarkdownTail ?? null,
        sourceId: shape.meta.sourceId ?? '',
        sourceName: shape.meta.sourceName ?? '',
        sourceRevision: shape.meta.sourceRevision ?? null,
      },
      id,
      parentId: parent,
      x: current.x,
      y: current.y,
    })
  else editor.createShape({ ...shape, id, parentId: parent })
}
const etag = (item: Entry, meta?: FileMeta) =>
  stamp(item.id) + '@' + (meta?.revision ?? 0)
const stale = () => Error('文件已变化，请重新读取后再修改')
export function createWorkspaceTools(
  editor: Editor,
  session: BoardSession,
  actor = 'Agent',
) {
  const seen = new Map<string, string>(),
    readPaths = new Map<string, string>()
  let last: typeof editor.elements | null = null,
    cache: Entry[] = []
  const files = () => {
    if (editor.disposed) throw Error('画布已切换，请重新打开工作区')
    if (last !== editor.elements) {
      last = editor.elements
      cache = entries(editor)
    }
    return cache
  }
  const lookup = (path: string) =>
    files().find((f) => f.path === path || f.id === path)
  const head = (id: string) => fileHead(session.board.id, id)
  const tagFor = async (item: Entry, meta?: FileMeta) => {
    const tag = etag(item, meta)
    if (item.kind !== 'folder') return tag
    const heads = new Map(
      (await fileHistory(session.board.id, undefined, true)).map((h) => [
        h.id,
        h.revision,
      ]),
    )
    const tree = files()
      .filter((e) => e.path.startsWith(item.path + '/'))
      .map((e) => [e.id, e.path, heads.get(e.id) || 0])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
    return tag + '-' + stamp(JSON.stringify(tree))
  }
  const check = async (path: string, expect?: string) => {
    const item = lookup(path)
    if (!item) throw Error('文件不存在或已移动')
    const rev = await tagFor(item, await head(item.id))
    const previous = expect ?? seen.get(item.id)
    if (previous === undefined) throw Error('修改已有文件前请先读取，或传入 expect')
    if (previous !== rev) throw stale()
    checkEditable(editor, item)
    return item
  }
  const past = async (path: string, version: number) => {
    const id = lookup(path)?.id
    const rows = await fileHistory(session.board.id, id)
    const matched = rows.find(
      (r) =>
        r.revision <= version &&
        r.action !== '冲突稿' &&
        (r.id === path || r.id === id || r.path === path),
    )
    if (!matched || matched.action === '删除') throw Error('该版本中没有此文件')
    const result = await readFileVersion(matched)
    if (!result?.value) throw Error('版本内容不可用')
    return { file: result.value, meta: matched }
  }
  const change = <T extends { ref: string }>(fn: () => Promise<() => T>, restores?: Map<string, number>) =>
    session.queueFileAction(async () => {
      await session.refresh()
      const snapshot = session.board.snapshot,
        revision = session.board.revision
      if (editor.disposed) throw Error('画布已切换，请重新打开工作区')
      const apply = await fn()
      if (session.board.revision !== revision || session.board.snapshot !== snapshot) throw stale()
      const result = apply()
      await session.flush(actor, true, restores)
      const savedRevision = session.board.revision
      const item = lookup(result.ref)
      if (item && item.kind !== 'folder') {
        const saved = await head(result.ref)
        if (saved?.revision === savedRevision && saved.actor === actor && saved.action !== '删除') {
          seen.set(result.ref, etag(item, saved))
          readPaths.set(item.path, result.ref)
        }
      }
      return result
    })
  const findFolder='finds:'
  const projectParams=()=>new URLSearchParams({kind:'find',scope:projectIdOf(session.board)})
  async function projectFind(ref:string) {
    const id=ref.slice(findFolder.length)
    if(!/^[a-f0-9-]{36}$/i.test(id))throw Error('请从画布见闻目录选取具体资料')
    const entry=await collectionRequest<Capture>('/'+id+'?'+projectParams())
    if(entry.kind!=='find' || entry.scope!==projectIdOf(session.board))throw Error('这份见闻不属于当前画布')
    return entry
  }
  async function findDirectory(q:Query) {
    const params=projectParams()
    if(q.match)params.set('q',q.match)
    if(q.cursor) {
      if(!/^f\d+$/.test(q.cursor))throw Error('无效的见闻目录游标')
      params.set('before',q.cursor.slice(1))
    }
    const page=await collectionRequest<{items:CaptureRow[];next:number|null}>('?'+params)
    const records=page.items.map(item=>({ref:findFolder+item.id,kind:'file',name:short(item.title,36),path:'画布见闻/'+short(item.title,36),description:short(item.excerpt,40)}))
    const result=pageRows(records,{view:'directory'},'find',undefined,q.limit)
    if(result.items.length && (result.items.length<records.length || page.next))result.next='f'+page.items[result.items.length-1].seq
    return result
  }
  async function fileSource(source?: string, sourceExpect?: string) {
    if(source?.startsWith(findFolder)){
      const entry=await projectFind(source)
      const tag=stamp(entry.id)+'@'+entry.revision
      if((sourceExpect ?? seen.get(source) ?? tag)!==tag)throw stale()
      return {sourceId:source,sourceName:entry.title,sourceRevision:entry.revision,originCaptureId:entry.id}
    }
    const origin = source ? lookup(source) : undefined
    if (source && !origin) throw Error('来源文件不存在，请重新查看目录')
    if (origin?.kind === 'folder' || (sourceExpect && !origin))
      throw Error('请选择具体来源文件')
    if (!origin) return {}
    const originHead = await head(origin.id)
    const expected = sourceExpect ?? seen.get(origin.id)
    if (expected && expected !== etag(origin, originHead)) throw stale()
    return { sourceId: origin.id, sourceName: origin.name, sourceRevision: originHead?.revision }
  }
  async function prepareFile(path: string, kind: 'map' | 'note', content: string,
    purpose: string | undefined, source?: string, sourceExpect?: string) {
    const filename = pathParts(path).at(-1)!
    const provenance = await fileSource(source, sourceExpect)
    const rootTitle = filename.replace(/\.md$/i, '')
    if (!rootTitle.trim()) throw Error('请输入文件名称')
    let topics: Topic[] | null = null
    if (kind === 'map') {
      // The filename supplies the root. Accept both a full outline and a list of branches.
      topics = /^#\s+/.test(content.trim())
        ? parseOutline(content)
        : parseOutline(content, rootTitle)
      topics[0].title = rootTitle
    }
    const layout = topics && layoutMindMap(topics)
    const note = kind === 'note' ? noteDocumentParts(content, purpose) : null
    return () => {
      checkEditable(editor)
      const id = createShapeId()
      editor.run(() => {
        const { parent } = destination(editor, path)
        const position = freePosition(editor, parent)
        editor.createShape({
          id,
          parentId: parent,
          ...position,
          type: topics ? 'mindmap' : 'note',
          meta: {
            workspaceDescription: purpose,
            ...note?.meta,
            workspaceName: filename,
            createdAt: Date.now(),
            ...provenance,
          },
          props:
            topics && layout
              ? { topics, w: layout.w, h: layout.h }
              : { w: 192, h: 140, ...note?.props },
        })
      })
      return { ref: id, kind, name: filename }
    }
  }
  type DirectoryRow = {
    ref: string
    name: string
    path: string
    kind: Entry['kind']
    description: string
  }
  let directory:
    | { key: string; rows: DirectoryRow[]; header: Record<string, unknown> }
    | undefined
  let lastRead: { key: string; text: string; position: LinePosition } | undefined
  return {
    async attachFile({name,token}: {name:string;token:string}, signal?:AbortSignal) {
      if (!/^[a-f0-9-]{36}$/i.test(token)) throw Error('无效的附件标识')
      const response = await fetch('/api/agent/artifacts/' + token, {signal})
      if (!response.ok) throw Error('附件传输失败')
      const file = new File([await response.blob()], name)
      return session.queueFileAction(async () => {
        await session.refresh()
        signal?.throwIfAborted()
        if (editor.disposed || editor.getInstanceState().isReadonly) throw Error('当前画布不可写')
        const at = freePosition(editor)
        const ref = await attachFile(editor, file, {x:at.x+220, y:at.y+175})
        await session.flush(actor,true)
        return {ref,path:lookup(ref)?.path || name}
      })
    },
    async extract({path, target, mode = 'extract'}: {path:string; target:string; mode?:'extract'|'compile'}, signal?: AbortSignal) {
      const source = lookup(path)
      pathParts(target)
      if (lookup(target)) throw Error('目标文件已存在，请选择新的笔记路径')
      if (!source?.data?.startsWith('data:')) throw Error('请指定已放入画布的本地媒体附件')
      const tag = await tagFor(source,await head(source.id))
      const blob = await (await fetch(source.data, {signal})).blob()
      const result = await processMedia(blob,source.name,mode,signal)
      signal?.throwIfAborted()
      return change(async () => {
        if (lookup(target)) throw Error('目标文件已存在，请换一个路径')
        const title = target.split('/').at(-1)!.replace(/\.md$/i,'')
        return prepareFile(target,'note','# '+title+'\n\n> 来源：'+source.name+'\n\n'+result.text+(result.bundle ? '\n\n[下载完整知识包](/api/knowledge/bundles/'+result.bundle+'.zip)' : ''),
          '来自 '+source.name, source.id,tag)
      })
    },
    async list(q: Query = {}) {
      await session.refresh()
      if(q.path===findFolder)return findDirectory(q)
      let findCount=0
      if(!q.path && !q.history && !q.kind && !q.match && !q.by && !q.since && !q.color) {
        const params=projectParams()
        params.set('view','count')
        try { findCount=(await collectionRequest<{count:number}>('?'+params)).count } catch { /* Local canvas files remain readable offline. */ }
      }
      const all = files(),
        key = stamp(
          JSON.stringify([
            session.board.id,
            session.board.revision,findCount,
            { ...q, cursor: undefined, limit: undefined },
          ]),
        )
      if (directory?.key === key)
        return pageRows(
          directory.rows,
          directory.header,
          key,
          q.cursor,
          q.limit,
        )
      const folder = q.path ? lookup(q.path) : undefined
      const byPath = folder ? folder.path : q.path
      const versionSince =
        q.since !== undefined && /^\d+$/.test(String(q.since))
          ? Number(q.since)
          : null
      if (q.history || (versionSince !== null && !q.kind && !q.color)) {
        const rows = (
          await fileHistory(
            session.board.id,
            folder?.kind === 'folder' ? undefined : folder?.id,
          )
        ).filter(
          (r) =>
            (versionSince === null || r.revision > versionSince) &&
            (!q.by || r.actor === q.by) &&
            (!q.match ||
              r.path.toLowerCase().includes(q.match.toLowerCase())) &&
            (!byPath ||
              r.id === q.path ||
              r.path === byPath ||
              r.id === folder?.id ||
              r.path.startsWith(byPath + '/')),
        )
        return pageRows(
          rows.map((r) => ({
            ref: r.id,
            v: r.revision,
            path: short(r.path),
            action: r.action,
            restoredFrom: r.restoredFrom,
            by: short(r.actor, 20),
          })),
          { view: q.history ? 'history' : 'changes' },
          key,
          q.cursor,
          q.limit,
        )
      }
      const overview = !Object.keys(q).some(
        (k) => !['depth', 'limit', 'cursor'].includes(k),
      )
      const needHeads = q.by || q.since !== undefined || q.sort === 'recent'
      const heads = new Map(
        (needHeads
          ? await fileHistory(session.board.id, undefined, true)
          : []
        ).map((h) => [h.id, h]),
      )
      const counts: Record<string, number> = {}
      for (const e of all) counts[e.kind] = (counts[e.kind] || 0) + 1
      const prefix = byPath ? byPath + '/' : ''
      const depth = q.depth ?? Infinity
      const duration =
        typeof q.since === 'string' && q.since.match(/^(\d+)([mhd])$/)
      const after = duration
        ? Date.now() -
          Number(duration[1]) *
            ({ m: 60000, h: 3600000, d: 86400000 }[duration[2]] ?? 0)
        : null
      const matched = all
        .filter((e) => {
          const h = heads.get(e.id)
          return (
            e.path.startsWith(prefix) &&
            e.path.slice(prefix.length).split('/').length <= depth &&
            (!q.kind || q.kind === e.kind) &&
            (!q.by || h?.actor === q.by) &&
            (!q.color || editor.getShape(e.id)?.props.color === q.color) &&
            (q.since === undefined ||
              (after !== null
                ? (h?.time || 0) >= after
                : (h?.revision || 0) > Number(q.since))) &&
            (!q.match ||
              (e.path + ' ' + e.description + ' ' + e.text.slice(0, 2000))
                .toLowerCase()
                .includes(q.match.toLowerCase()))
          )
        })
        .sort((a, b) =>
          q.sort === 'recent'
            ? (heads.get(b.id)?.time || 0) - (heads.get(a.id)?.time || 0)
            : (depth === 1 && Number(b.kind === 'folder') - Number(a.kind === 'folder')) ||
              a.path.localeCompare(b.path),
        )
      directory = {
        key,
        rows: matched.map((e) => ({
          ref: e.id,
          name: short(e.name, 36),
          path: short(e.path),
          kind: e.kind,
          get description() {
            return short(e.description, 40)
          },
        })),
        header: overview
          ? {
              view: 'map',
              canvas: {
                name: short(session.board.title || '未命名画布页', 32),
                description: short(
                  canvasDescription(session.board.description, all),
                  48,
                ),
              },
              files: all.length,
              counts,
              version: session.board.revision,
              expand: "read({path:ref,scope:'metadata'}) / list({path:ref})",
            }
          : { view: 'directory' },
      }
      if(findCount)directory.rows.unshift({ref:findFolder,name:'画布见闻',path:'画布见闻',kind:'folder',description:findCount+' 份资料'})
      return pageRows(directory.rows, directory.header, key, q.cursor, q.limit)
    },
    async read({
      path,
      version,
      offset,
      column,
      limit,
      expect,
      scope,
      topic,
      cursor,
    }: {
      path: string
      version?: number
      offset?: number
      column?: number
      limit?: number
      expect?: string
      scope?: 'lines' | 'outline' | 'source' | 'metadata' | 'content' | 'markdown'
      topic?: string
      cursor?: string
    }) {
      await session.refresh()
      if(path.startsWith(findFolder)){
        if(version!==undefined || topic)throw Error('见闻资料请按当前版本读取')
        const item=await projectFind(path), tag=stamp(item.id)+'@'+item.revision
        const previous=expect ?? ((column || (offset??0)>(scope==='lines'?1:0)) ? seen.get(path) : undefined)
        if(previous && previous!==tag)throw stale()
        seen.set(path,tag)
        if(scope==='metadata')return {ref:path,view:'metadata',kind:'file',name:short(item.title),description:short(item.note),source:short(item.url || item.filename),etag:tag}
        const text=[item.title,item.note,item.knowledge || item.originalText,item.url || item.filename].filter(Boolean).join('\n\n')
        return scope==='lines' ? pageLines(text,tag,offset,column,limit) : pageText(text,{ref:path,view:'content',etag:tag},offset,limit)
      }
      if (path === '.' && (scope === 'metadata' || scope === 'lines') && version === undefined) {
        const b = session.board
        const tag = stamp(b.id) + '@' + b.revision
        if (expect && expect !== tag) throw stale()
        const metadata = {
          view: 'metadata',
          kind: 'canvas',
          ref: b.id,
          name: b.title,
          description: canvasDescription(b.description, files()),
          descriptionSource: b.description ? 'custom' : 'auto',
          revision: b.revision,
          etag: tag,
          updated: b.updated,
        }
        return bytes(metadata) <= toolReplyBytes
          ? metadata
          : pageText(
              JSON.stringify(metadata),
              { view: 'metadata', encoding: 'json', etag: tag },
              offset,
              limit,
            )
      }
      const old = version !== undefined ? await past(path, version) : undefined
      const item = old?.file.entry || lookup(path)
      if (!item) throw Error('文件不存在')
      const m = old?.meta || (await head(item.id)),
        tag = old ? etag(item, m) : await tagFor(item, m)
      const continuing = column || cursor || (offset ?? 0) > (scope === 'lines' ? 1 : 0)
      const expected = expect ?? (continuing && !old ? seen.get(item.id) : undefined)
      if (expected && tag !== expected) throw stale()
      if (!old) {
        seen.set(item.id, tag)
        readPaths.set(item.path, item.id)
      }
      const shape = old?.file.shape ?? editor.getShape(item.id)
      if (scope === 'lines') {
        if (item.kind === 'folder') return { ref: item.id, kind: 'folder', expand: 'canvas_list({path})', etag: tag }
        const key = JSON.stringify([item.id, tag, topic])
        if (lastRead?.key !== key) {
          const text = shape && (topic || item.kind === 'map' || shape.meta.workspaceMarkdown)
            ? objectMarkdown(shape, item, topic) : item.text
          if (!text && item.data) return { ref: item.id, kind: item.kind, etag: tag, expand: 'canvas_read({path,scope:"source"})' }
          lastRead = { key, text, position: { line: 1, column: 0, index: 0 } }
        }
        return pageLines(lastRead.text, tag, offset, column, limit, lastRead.position)
      }
      if (scope === 'markdown' || (topic && scope === 'content')) {
        if (!shape) throw Error('文档不存在')
        return pageText(objectMarkdown(shape, item, topic), {
          view: 'markdown', ref: item.id, topic, path: short(item.path), etag: tag,
        }, offset, limit)
      }
      if (scope === 'metadata' && topic) {
        const topics = shape?.props.topics as Topic[] | undefined
        const node = topics?.find(t => t.id === topic)
        if (!node || !topics) throw Error('主题已移除')
        const children = topics.filter(t => t.parent === topic)
        const meta = {
          view: 'metadata', ref: item.id, topic, parent: node.parent, etag: tag,
          name: short(node.title, 44),
          description: short(cleanDescription(node.body?.slice(0, 400) || children.slice(0, 3).map(t => t.title).join('、') || node.title), 52),
          children: children.length, source: shape?.meta.sourceId || undefined,
          expand: "read({path:ref,scope:'outline',topic})",
          markdown: "read({path:ref,scope:'markdown',topic})",
        }
        return bytes(meta) <= toolReplyBytes ? meta :
          pageText(JSON.stringify(meta), {view:'metadata', encoding:'json', etag:tag}, offset, limit)
      }
      if (scope === 'metadata') {
        // Older history records predate descriptions. Project their stored shape, never the live revision.
        const description =
          item.description ??
          (item.kind === 'folder'
            ? '历史文件夹'
            : shape &&
              projectEntries(
                [shape],
                old?.file.asset ? { [old.file.asset.id]: old.file.asset } : {},
              )[0]?.description)
        const metadata = {
          view: 'metadata',
          ref: item.id,
          path: item.path,
          name: item.name,
          kind: item.kind,
          description,
          expand:
            item.kind === 'folder'
              ? 'list({path:ref})'
              : item.kind === 'map'
                ? "read({path:ref,scope:'outline'})"
                : item.data && !item.text
                  ? "read({path:ref,scope:'source'})"
                  : "read({path:ref,scope:'content'})",
          markdown: item.kind === 'map'
            ? "read({path:ref,scope:'markdown',topic})"
            : "read({path:ref,scope:'markdown'})",
          descriptionSource: (shape?.type === 'note' ? description : shape?.meta.workspaceDescription)
            ? 'custom'
            : 'auto',
          source: shape?.meta.sourceId || undefined,
          sourceRevision: shape?.meta.sourceRevision ?? undefined,
          sourceName:
            shape?.meta.sourceName ||
            (shape?.meta.attachment as { name?: string } | undefined)?.name ||
            undefined,
          mime: item.data?.slice(0, 100).match(/^data:([^;,]+)/)?.[1],
          etag: tag,
          revision: m?.revision ?? 0,
          by: m?.actor,
          updated: m?.time,
        }
        return bytes(metadata) <= toolReplyBytes
          ? metadata
          : pageText(
              JSON.stringify(metadata),
              { view: 'metadata', encoding: 'json', etag: tag },
              offset,
              limit,
            )
      }
      if (scope === 'outline' && item.kind !== 'map')
        throw Error('此文件没有导图分支')
      if (scope === 'source' && !item.data)
        throw Error(
          '此文件没有二进制原件，可按 metadata 中的来源引用读取原始资料',
        )
      if (item.kind === 'folder')
        return pageText(
          '',
          {
            ref: item.id,
            path: short(item.path),
            kind: 'folder',
            etag: tag,
            expand: 'list({path:ref,depth:1})',
          },
          0,
        )
      if (scope === 'outline' && item.kind === 'map') {
        const topics = shape?.props.topics as Topic[],
          parent = topic || topics.find((t) => t.parent === null)?.id
        const counts = new Map<string, number>()
        for (const t of topics)
          if (t.parent) counts.set(t.parent, (counts.get(t.parent) || 0) + 1)
        return pageRows(
          topics
            .filter((t) => t.parent === parent)
            .map((t) => ({
              ref: t.id,
              title: short(t.title),
              children: counts.get(t.id) || 0,
            })),
          {
            view: 'outline',
            sourceRevision: shape?.meta.sourceRevision ?? undefined,
            source: shape?.meta.sourceId
              ? short(String(shape.meta.sourceId), 64)
              : undefined,
            etag: tag,
            title: short(topics.find((t) => t.id === parent)?.title || '导图'),
          },
          stamp(tag + parent),
          cursor,
          limit,
        )
      }
      if (scope === 'source' && item.data) {
        return pageText(
          item.data,
          { ref: item.id, etag: tag, encoding: 'data-url' },
          offset,
          limit,
        )
      }
      return pageText(
        item.text,
        {
          ref: item.id,
          path: short(item.path),
          kind: item.kind,
          etag: tag,
          by: short(m?.actor || '你', 20),
          sourceRevision: shape?.meta.sourceRevision ?? undefined,
          source: shape?.meta.sourceId
            ? short(String(shape.meta.sourceId), 64)
            : undefined,
          media:
            item.data && !item.text
              ? {
                  mime: item.data.slice(5, item.data.indexOf(';')).slice(0, 72),
                  encodedLength: item.data.length,
                }
              : undefined,
        },
        offset,
        limit,
      )
    },
    create({
      kind: requestedKind,
      name,
      folder,
      content,
      description,
      source,
      sourceExpect,
    }: {
      kind: 'note' | 'map' | 'file'
      name: string
      folder?: string
      content: string
      description: string
      source?: string
      sourceExpect?: string
    }) {
      return change(async () => {
        // Older workspace clients used file to create an authored Markdown card.
        const kind = requestedKind === 'file' ? 'note' : requestedKind
        if (kind !== 'note' && kind !== 'map') throw Error('请选择便签或思维导图')
        if (typeof name !== 'string' || !name.trim() || name.includes('/'))
          throw Error('请输入文件名称，目录请用 folder')
        const filename = /\.md$/i.test(name) ? name : name + '.md'
        const path = folder ? folder + '/' + filename : filename
        pathParts(path)
        if (lookup(path)) throw Error('同名文件已存在，请换一个名称')
        const purpose = cleanDescription(description)
        if (!purpose || typeof content !== 'string')
          throw Error('请提供内容和一句描述')
        return prepareFile(path, kind, content, purpose, source, sourceExpect)
      })
    },
    write({
      path,
      content,
      description,
      from,
      expect,
      topic,
      format,
      kind, source: sourcePath, sourceExpect,
    }: {
      path: string
      content?: string
      description?: string
      from?: string
      expect?: string
      topic?: string
      format?: 'markdown' | 'bullets'
      kind?: 'note' | 'map'
      source?: string
      sourceExpect?: string
    }) {
      const restores = new Map<string, number>()
      return change(async () => {
        const existing = lookup(path)
        path = existing?.path ?? path
        pathParts(path)
        if (!existing && !from && (expect || readPaths.has(path))) throw stale()
        if (kind !== undefined && kind !== 'note' && kind !== 'map')
          throw Error('kind 应为 note 或 map')
        if (description !== undefined && typeof description !== 'string') throw Error('描述必须是文字')
        if (!existing && !from && !topic && typeof content === 'string')
          return prepareFile(path, kind ?? 'note', content, description === undefined ? undefined : cleanDescription(description), sourcePath, sourceExpect)
        if (existing && kind && existing.kind !== kind) throw Error('文件已存在且类型不同')
        if (from && (sourcePath !== undefined || sourceExpect !== undefined || kind))
          throw Error('复制或恢复请单独使用 from')
        if (existing) await check(path, expect)
        if (topic || format === 'markdown' || format === 'bullets') {
          if (!existing || from || typeof content !== 'string' || description !== undefined || sourcePath || sourceExpect)
            throw Error('请指定已有文档及其 Markdown 正文')
          return () => {
            writeObjectMarkdown(editor, existing, content, topic, format === 'bullets')
            return { ref: existing.id, topic }
          }
        }
        const metadata = {
          ...await fileSource(sourcePath, sourceExpect),
          ...(description === undefined ? {} : { workspaceDescription: cleanDescription(description) }),
        }
        if (
          !from &&
          typeof content !== 'string' &&
          !(existing && description !== undefined)
        )
          throw Error('缺少文件内容')
        const match = from?.match(/^(.*)@(\d+)$/)
        const source = from
          ? match
            ? (await past(match[1], Number(match[2]))).file
            : undefined
          : undefined
        const live = from && !match ? lookup(from) : undefined
        if (from && !source && !live) throw Error('未找到来源文件')
        const value =
          source ??
          (live ? { entry: live, shape: editor.getShape(live.id)! } : undefined)
        let descendants: StoredFile[] = []
        if (value?.entry.kind === 'folder') {
          if (existing || path.startsWith(value.entry.path + '/'))
            throw Error('请选择空闲的目标路径')
          const prefix = value.entry.path + '/'
          if (match) {
            const latest = new Map<string, FileMeta>()
            for (const row of await fileHistory(session.board.id)) {
              if (
                row.revision <= Number(match[2]) &&
                row.action !== '冲突稿' &&
                !latest.has(row.id)
              )
                latest.set(row.id, row)
            }
            const rows = [...latest.values()].filter(
              (r) => r.action !== '删除' && r.path.startsWith(prefix),
            )
            descendants = (
              await Promise.all(rows.map(readFileVersion))
            ).flatMap((v) => (v?.value ? [v.value] : []))
          } else {
            descendants = files()
              .filter((e) => e.path.startsWith(prefix))
              .map((entry) => ({ entry, shape: editor.getShape(entry.id)! }))
          }
          descendants.sort(
            (a, b) =>
              a.entry.path.split('/').length - b.entry.path.split('/').length,
          )
        }
        if (
          existing &&
          !value &&
          content !== undefined &&
          existing.kind !== 'map' && !usesTextContent(existing, editor.getShape(existing.id)!)
        )
          throw Error('此文件不能写入文字')
        return () => {
          checkEditable(editor, existing)
          let id = existing?.id ?? createShapeId()
          editor.run(() => {
            const { parent, name } = destination(editor, path)
            if (value) {
              if (
                !existing &&
                match &&
                !editor.getShape(value.shape.id) &&
                value.entry.path === path
              )
                id = value.shape.id
              const position =
                existing ||
                (id === value.shape.id && value.shape.parentId === parent)
                  ? {}
                  : freePosition(editor, parent)
              if (match && id === value.shape.id) restores.set(id, Number(match[2]))
              const note = value.shape.type === 'note' && description !== undefined
                ? noteDocumentParts(value.entry.text, cleanDescription(description)) : undefined
              applyFile(editor, id, {
                ...value,
                shape: {
                  ...value.shape,
                  props: { ...value.shape.props, ...note?.props },
                  ...position,
                  parentId: parent,
                  meta: {
                    ...value.shape.meta,
                    ...metadata,
                    ...note?.meta,
                    workspaceName: name,
                  },
                },
              })
              if (value.entry.kind === 'folder') {
                if (value.shape.type === 'frame')
                  editor.updateShape({ id, type: 'frame', props: { name } })
                const parents = new Map([[value.shape.id, id]])
                for (const child of descendants) {
                  const restored =
                    match &&
                    path === value.entry.path &&
                    !editor.getShape(child.shape.id)
                  const childId = restored ? child.shape.id : createShapeId()
                  if (restored && match) restores.set(childId, Number(match[2]))
                  const parentId = parents.get(child.shape.parentId) ?? id
                  applyFile(editor, childId, {
                    ...child,
                    shape: { ...child.shape, parentId },
                  })
                  parents.set(child.shape.id, childId)
                }
              }
            } else if (existing) {
              if (editor.getShape(id)?.type === 'note' && (description !== undefined || content !== undefined)) {
                editEntry(editor, existing, content ?? existing.text, description === undefined ? undefined : cleanDescription(description))
              } else if (content !== undefined) editEntry(editor, existing, content)
              editor.updateShape({
                id,
                type: editor.getShape(id)!.type,
                meta: {
                  ...(content !== undefined && editor.getShape(id)?.meta.workspaceName ? { workspaceName: name } : {}),
                  ...metadata,
                },
              })
            }
          })
          return { ref: id }
        }
      }, restores)
    },
    edit({
      path,
      old,
      new: replacement,
      edits,
      replaceAll = false,
      expect,
    }: {
      path: string
      old?: string
      new?: string
      edits?: { oldText: string; newText: string }[]
      replaceAll?: boolean
      expect?: string
    }) {
      return change(async () => {
        const item = await check(path, expect)
        if (item.kind !== 'map' && !usesTextContent(item, editor.getShape(item.id)!))
          throw Error('请选择文字文件')
        if (edits && (old !== undefined || replacement !== undefined || replaceAll))
          throw Error('请使用 edits 或单段 old/new 中的一种')
        const blocks = edits ?? [{ oldText: old, newText: replacement }]
        if (!blocks.length) throw Error('请至少提供一处修改')
        const original = item.text
        const spans: { start: number; end: number; text: string }[] = []
        for (const { oldText, newText } of blocks) {
          if (typeof oldText !== 'string' || !oldText || typeof newText !== 'string')
            throw Error('修改需要非空原文和替换文字')
          let start = original.indexOf(oldText)
          if (start < 0) throw Error('未找到指定原文，请重新读取')
          if (!replaceAll && start !== original.lastIndexOf(oldText))
            throw Error('原文匹配多处，请补充上下文')
          do {
            const end = start + oldText.length
            spans.push({ start, end, text: newText })
            start = replaceAll ? original.indexOf(oldText, end) : -1
          } while (start >= 0)
        }
        spans.sort((a, b) => a.start - b.start)
        const pieces: string[] = []
        let end = 0
        for (const span of spans) {
          if (span.start < end) throw Error('修改范围重叠，请合并为一处修改')
          pieces.push(original.slice(end, span.start), span.text)
          end = span.end
        }
        pieces.push(original.slice(end))
        return () => {
          editEntry(editor, item, pieces.join(''))
          return { ref: item.id, replacements: spans.length }
        }
      })
    },
    move({ from, to, expect }: { from: string; to: string; expect?: string }) {
      return change(async () => {
        pathParts(to)
        const item = await check(from, expect),
          shape = editor.getShape(item.id)!
        if (lookup(to) || to.startsWith(item.path + '/'))
          throw Error('目标路径重名或位于自身目录内')
        return () => {
          editor.run(() => {
            const { parent, name } = destination(editor, to)
            const position =
              shape.parentId === parent ? {} : freePosition(editor, parent)
            editor.updateShape({
              id: item.id,
              type: shape.type,
              parentId: parent,
              ...position,
              meta: { workspaceName: name },
              ...(shape.type === 'frame' ? { props: { name } } : {}),
            })
          })
          return { ref: item.id }
        }
      })
    },
    delete({ path, expect }: { path: string; expect?: string }) {
      return change(async () => {
        const item = await check(path, expect)
        return () => {
          editor.deleteShapes([item.id])
          return { ref: item.id }
        }
      })
    },
  }
}
