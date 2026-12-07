import {
  type BoardSession,
  fileHead,
  fileHistory,
  readFileVersion,
  type FileMeta,
} from './boards'
import type { Editor } from './canvas/canvas-engine'
import { createShapeId } from './canvas/canvas-engine'
import { markdownFileCard } from './canvas-commands'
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
  const { shape } = file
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
    if ((expect ?? seen.get(item.id)) !== rev) throw stale()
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
  // Tools issued by a single client execute in order, even with concurrent callers.
  let queue = Promise.resolve<unknown>(null)
  const change = <T>(fn: () => Promise<() => T>) => {
    const work = queue.then(async () => {
      await session.refresh()
      const snapshot = session.board.snapshot,
        revision = session.board.revision
      if (editor.disposed) throw Error('画布已切换，请重新打开工作区')
      const apply = await fn()
      return session.asAuthor(actor, () => {
        if (
          session.board.revision !== revision ||
          session.board.snapshot !== snapshot
        )
          throw stale()
        return apply()
      })
    })
    queue = work.catch(() => {})
    return work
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
  return {
    async list(q: Query = {}) {
      await session.refresh()
      const all = files(),
        key = stamp(
          JSON.stringify([
            session.board.id,
            session.board.revision,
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
            by: short(r.actor, 20),
          })),
          { view: q.history ? 'history' : 'changes' },
          key,
          q.cursor,
          q.limit,
        )
      }
      const overview = !Object.keys(q).some(
        (k) => !['limit', 'cursor'].includes(k),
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
      const depth = q.depth ?? (overview || q.path ? 1 : Infinity)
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
            : Number(b.kind === 'folder') - Number(a.kind === 'folder') ||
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
                name: short(session.board.title || '未命名画布', 32),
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
      return pageRows(directory.rows, directory.header, key, q.cursor, q.limit)
    },
    async read({
      path,
      version,
      offset = 0,
      limit,
      expect,
      scope,
      topic,
      cursor,
    }: {
      path: string
      version?: number
      offset?: number
      limit?: number
      expect?: string
      scope?: 'outline' | 'source' | 'metadata' | 'content' | 'markdown'
      topic?: string
      cursor?: string
    }) {
      await session.refresh()
      if (path === '.' && scope === 'metadata' && version === undefined) {
        const b = session.board
        const metadata = {
          view: 'metadata',
          kind: 'canvas',
          ref: b.id,
          name: b.title,
          description: canvasDescription(b.description, files()),
          descriptionSource: b.description ? 'custom' : 'auto',
          revision: b.revision,
          updated: b.updated,
        }
        return bytes(metadata) <= toolReplyBytes
          ? metadata
          : pageText(
              JSON.stringify(metadata),
              { view: 'metadata', encoding: 'json' },
              offset,
              limit,
            )
      }
      const old = version !== undefined ? await past(path, version) : undefined
      const item = old?.file.entry || lookup(path)
      if (!item) throw Error('文件不存在')
      const m = old?.meta || (await head(item.id)),
        tag = old ? etag(item, m) : await tagFor(item, m)
      if (expect && tag !== expect) throw stale()
      if (!old) {
        seen.set(item.id, tag)
        readPaths.set(item.path, item.id)
      }
      const shape = old?.file.shape ?? editor.getShape(item.id)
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
          descriptionSource: shape?.meta.workspaceDescription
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
      kind,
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
        if (kind !== 'note' && kind !== 'map' && kind !== 'file')
          throw Error('请选择便签、Markdown 文档或思维导图')
        if (typeof name !== 'string' || !name.trim() || name.includes('/'))
          throw Error('请输入文件名称，目录请用 folder')
        const filename = /\.md$/i.test(name) ? name : name + '.md'
        const path = folder ? folder + '/' + filename : filename
        pathParts(path)
        if (lookup(path)) throw Error('同名文件已存在，请换一个名称')
        const purpose = cleanDescription(description)
        if (!purpose || typeof content !== 'string')
          throw Error('请提供内容和一句描述')
        const origin = source ? lookup(source) : undefined
        if (source && !origin) throw Error('来源文件不存在，请重新查看目录')
        if (origin?.kind === 'folder' || (sourceExpect && !origin))
          throw Error('请选择具体来源文件')
        const originHead = origin ? await head(origin.id) : undefined
        if (origin) {
          const expected = sourceExpect ?? seen.get(origin.id)
          if (expected && expected !== etag(origin, originHead)) throw stale()
        }
        const rootTitle = name.replace(/\.md$/i, '')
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
        const file = kind === 'file' ? markdownFileCard(filename, content) : null
        const note = kind === 'note' ? noteDocumentParts(content) : null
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
              type: file?.type ?? (topics ? 'mindmap' : 'note'),
              meta: {
                ...file?.meta,
                ...note?.meta,
                workspaceName: filename,
                workspaceDescription: purpose,
                createdAt: Date.now(),
                ...(origin
                  ? {
                      sourceId: origin.id,
                      sourceName: origin.name,
                      sourceRevision: originHead?.revision,
                    }
                  : {}),
              },
              props:
                topics && layout
                  ? { topics, w: layout.w, h: layout.h }
                  : file?.props ?? { w: 192, h: 140, ...note?.props },
            })
          })
          return { ref: id, kind, name: filename }
        }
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
    }: {
      path: string
      content?: string
      description?: string
      from?: string
      expect?: string
      topic?: string
      format?: 'markdown'
    }) {
      return change(async () => {
        const existing = lookup(path)
        path = existing?.path ?? path
        pathParts(path)
        if (!existing && !from && (expect || readPaths.has(path))) throw stale()
        if (existing) await check(path, expect)
        if (topic || format === 'markdown') {
          if (!existing || from || typeof content !== 'string' || description !== undefined)
            throw Error('请指定已有文档及其 Markdown 正文')
          return () => {
            writeObjectMarkdown(editor, existing, content, topic)
            return { ref: existing.id, topic }
          }
        }
        if (description !== undefined && typeof description !== 'string')
          throw Error('描述必须是文字')
        const metadata =
          description === undefined
            ? {}
            : { workspaceDescription: cleanDescription(description) }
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
              applyFile(editor, id, {
                ...value,
                shape: {
                  ...value.shape,
                  ...position,
                  parentId: parent,
                  meta: {
                    ...value.shape.meta,
                    ...metadata,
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
                  const parentId = parents.get(child.shape.parentId) ?? id
                  applyFile(editor, childId, {
                    ...child,
                    shape: { ...child.shape, parentId },
                  })
                  parents.set(child.shape.id, childId)
                }
              }
            } else if (existing) {
              if (content !== undefined) editEntry(editor, existing, content)
              editor.updateShape({
                id,
                type: editor.getShape(id)!.type,
                meta: {
                  ...(content !== undefined && editor.getShape(id)?.meta.workspaceName ? { workspaceName: name } : {}),
                  ...metadata,
                },
              })
            } else {
              const note = noteDocumentParts(content!)
              editor.createShape({
                id,
                type: 'note',
                parentId: parent,
                ...freePosition(editor, parent),
                meta: { ...note.meta, workspaceName: name, ...metadata },
                props: { ...note.props, w: 192, h: 140 },
              })
            }
          })
          return { ref: id }
        }
      })
    },
    edit({
      path,
      old,
      new: replacement,
      replaceAll = false,
      expect,
    }: {
      path: string
      old: string
      new: string
      replaceAll?: boolean
      expect?: string
    }) {
      return change(async () => {
        const item = await check(path, expect)
        if (item.kind !== 'map' && !usesTextContent(item, editor.getShape(item.id)!))
          throw Error('请选择文字文件')
        if (
          !old ||
          !item.text.includes(old) ||
          (!replaceAll && item.text.indexOf(old) !== item.text.lastIndexOf(old))
        )
          throw Error('原文未唯一匹配')
        return () => {
          editEntry(
            editor,
            item,
            replaceAll
              ? item.text.split(old).join(replacement)
              : item.text.replace(old, () => replacement),
          )
          return { ref: item.id }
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
