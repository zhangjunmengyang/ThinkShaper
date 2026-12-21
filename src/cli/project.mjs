import { projectViews, planEdit, sourceOf } from '../core/views.mjs'
import { isMarkdown } from '../core/outline.mjs'
import { createHash } from 'node:crypto'
const digest = (raw) => createHash('sha256').update(raw).digest('hex').slice(0, 24)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  blank,
  validate,
  check,
  id,
  change,
  relativeFile,
  diff,
  descendants,
  incoming,
  markdown,
} from '../core/document.mjs'

function delta(n, edit) {
  const a = edit.before.text.split(/\r\n?|\n/),
    b = edit.text.split(/\r\n?|\n/)
  let i = 0,
    lastA = a.length,
    lastB = b.length
  while (i < lastA && a[i] === b[i]) i++
  while (lastA > i && lastB > i && a[lastA - 1] === b[lastB - 1]) {
    lastA--
    lastB--
  }
  return {
    id: n.id,
    title: n.title,
    path: n.path,
    fields: ['markdown'],
    line: i + 1,
    before: a
      .slice(i, Math.min(lastA, i + 3))
      .join('\n')
      .slice(0, 280),
    after: b
      .slice(i, Math.min(lastB, i + 3))
      .join('\n')
      .slice(0, 280),
  }
}
const maxDoc = 12 * 1024 * 1024
const encode = (value) => JSON.stringify(value, null, 2) + '\n'
export function atomic(file, raw, expected, mode = 0o600) {
  const temp = file + '.' + id() + '.tmp'
  try {
    fs.writeFileSync(temp, raw, { flag: 'wx', mode })
    if (expected === null) {
      fs.linkSync(temp, file)
    } else {
      if (expected !== undefined)
        check(digest(fs.readFileSync(file)) === expected, '文件已改变，请重新读取', 409)
      fs.renameSync(temp, file)
    }
  } finally {
    fs.rmSync(temp, { force: true })
  }
}
function stateJSON(file, otherwise = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    if (e.code === 'ENOENT') return otherwise
    throw e
  }
}
export function resolveProject(file) {
  const root = fs.realpathSync(path.dirname(path.resolve(file)))
  check(file.endsWith('.thinkshaper'), '请选择 .thinkshaper 项目文件')
  return path.join(root, path.basename(file))
}
export function project(input, session = 'default') {
  const file = resolveProject(input)
  const root = path.dirname(file)
  const dir = path.join(
    process.env.THINKSHAPER_STATE_DIR || path.join(os.homedir(), '.thinkshaper', 'state'),
    digest(file),
  )
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const local = (name) => path.join(dir, name)
  const history = local('history.json')
  const log = () => stateJSON(history, { past: [], future: [] })
  const channel = digest(session)
  const liveFile = local('panel-' + channel + '.json')
  const service = local('service-' + channel + '.json')
  const lock = local('write.lock')
  function locked(work) {
    try {
      fs.mkdirSync(lock)
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      if (Date.now() - fs.statSync(lock).mtimeMs > 60000) {
        fs.rmdirSync(lock)
        return locked(work)
      }
      check(false, '另一个编辑器正在保存，请稍后重试', 409)
    }
    try {
      return work()
    } finally {
      fs.rmdirSync(lock)
    }
  }
  function init(title = path.basename(root) || '项目', doc = blank(title)) {
    return locked(() => {
      if (!fs.existsSync(file)) atomic(file, encode(validate(doc)), null)
      return read()
    })
  }
  let cache
  function read() {
    const stat = fs.lstatSync(file)
    check(stat.isFile() && stat.size <= maxDoc, '请选择不超过 12 MiB 的普通画布文件')
    const key = [stat.ino, stat.size, stat.ctimeMs, stat.mtimeMs].join(':')
    if (cache?.key === key) return cache.value
    const raw = fs.readFileSync(file, 'utf8')
    const doc = validate(JSON.parse(raw))
    const value = { doc, etag: digest(raw), index: new Map(doc.nodes.map((n) => [n.id, n])) }
    cache = { key, value, raw, maps: doc.nodes.filter((n) => n.view === 'map'), view: undefined }
    return value
  }
  function readText(n) {
    check(
      n.kind === 'file' && isMarkdown(n.path) && relativeFile(n.path),
      '请选择项目内的 Markdown',
    )
    const a = asset(n.id, undefined, n)
    check(a.size <= 2e6, 'Markdown 超过 2 MB')
    const raw = fs.readFileSync(a.file)
    check(!raw.includes(0), '无法编辑二进制文件')
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw)
    return { text, tag: digest(raw) }
  }
  function prepareWrite({ n, text, tag }) {
    const before = readText(n)
    check(tag === before.tag, 'Markdown 原件已有修改，请先重新读取。草稿仍在。', 409)
    check(
      Buffer.byteLength(text) <= 2e6 && !text.includes('\0'),
      'Markdown 超过 2 MB 或包含无效字符',
    )
    const target = path.resolve(root, n.path),
      stat = fs.lstatSync(target)
    check(stat.isFile() && stat.nlink === 1, '请选择普通文件，不能写入链接')
    return { file: target, n, before, text, mode: stat.mode & 0o777 }
  }
  function source(key) {
    const { doc, index } = read()
    return sourceOf(doc, index.get(key), readText)
  }
  function display() {
    const raw = read()
    const marks = []
    for (const n of cache.maps)
      if (n.kind === 'file') {
        try {
          marks.push(asset(n.id, raw.doc, n).tag)
        } catch {
          marks.push('missing')
        }
      }
    const etag = raw.etag + (marks.length ? ':' + digest(marks.join('/')) : '')
    if (cache.view?.etag === etag) return cache.view
    const result = projectViews(raw.doc, readText)
    const index =
      result.doc === raw.doc ? raw.index : new Map(result.doc.nodes.map((n) => [n.id, n]))
    check(index.size === result.doc.nodes.length, '分支 ID 冲突，请更换卡片 ID')
    return (cache.view = { ...result, index, etag })
  }
  function transact(action, { etag, ops, actor }) {
    return locked(() => {
      const prev = read()
      const view = display()
      check(etag === view.etag, '画布已有修改，请重读后再操作。你的草稿仍在。', 409)
      let { past, future, head } = log()
      if (head !== prev.etag) {
        past = []
        future = []
      }
      let edit,
        remap,
        create,
        doc,
        created = []
      const record = {
        actor: actor === 'user' ? 'user' : 'agent',
        time: Date.now(),
        etag: prev.etag,
      }
      if (action === 'undo' || action === 'redo') {
        const [src, dest] = action === 'undo' ? [past, future] : [future, past]
        check(src.length, '没有可恢复的记录')
        const restore = src.pop()
        doc = { ...stateJSON(local(restore.etag + '.json')), revision: prev.doc.revision + 1 }
        if (restore.edit) {
          const { path: target, tag, content } = restore.edit
          edit = prepareWrite({
            n: prev.doc.nodes.find(
              (n) =>
                n.path === target &&
                n.kind === 'file' &&
                (!restore.edit.id || n.id === restore.edit.id),
            ) || { kind: 'file', path: target },
            text: fs.readFileSync(local(content + '.md'), 'utf8'),
            tag,
          })
        }
        dest.push(record)
      } else {
        if (ops?.length === 1 && ops[0].op === 'externalize') {
          const op = ops[0],
            n = prev.index.get(op.id)
          check(n && ['map', 'note'].includes(n.kind), '请选择内嵌 Markdown 或原生导图')
          check(
            relativeFile(op.path) && /\.(md|markdown)$/i.test(op.path),
            '请填写项目里的 .md 相对路径',
          )
          const filePath = path.resolve(root, op.path)
          check(
            fs.realpathSync(path.dirname(filePath)) === path.dirname(filePath) &&
              !fs.existsSync(filePath),
            '文件已存在或路径不安全',
          )
          const raw =
            n.kind === 'note' && !n.body.trim() ? '# ' + n.title + '\n' : sourceOf(prev.doc, n).text
          check(Buffer.byteLength(raw) <= 2e6, 'Markdown 超过 2 MB')
          const ids = descendants(prev.doc.nodes, n.id)
          const ref = {
            ...n,
            kind: 'file',
            body: '',
            path: op.path,
            view: n.kind === 'map' ? (n.view === 'document' ? null : 'map') : n.view,
          }
          if (ref.view === 'map' || n.kind === 'map') {
            const preview = projectViews({ nodes: [{ ...ref, view: 'map' }] }, () => ({
              text: raw,
            }))
            check(
              preview.trees.has(n.id) &&
                (n.kind !== 'map' || preview.doc.nodes.length === ids.size),
              '转换会改变导图结构，请先导出副本',
            )
          }
          doc = validate({
            ...prev.doc,
            revision: prev.doc.revision + 1,
            nodes: prev.doc.nodes
              .filter((r) => !ids.has(r.id) || r === n)
              .map((r) => (r === n ? ref : r)),
          })
          create = { file: filePath, text: raw }
        } else {
          const plan = planEdit(prev.doc, view, ops)
          if (plan.write) edit = prepareWrite(plan.write)
          if (plan.ops) ({ doc, created } = change(prev.doc, plan.ops))
          else doc = { ...prev.doc, revision: prev.doc.revision + 1 }
          remap = plan.remap
          if (plan.created) created = plan.created
          for (const op of ops) {
            if (op.set?.view === 'map' || op.node?.view === 'map') {
              const ref = doc.nodes.find((n) => n.id === (op.id || op.node?.id)) || doc.nodes.at(-1)
              const p = projectViews({ nodes: [ref] }, readText)
              check(p.trees.has(ref.id), p.sources[ref.id]?.error || '无法展开导图')
            }
          }
        }
        past.push(record)
        future = []
      }
      const raw = encode(action === 'apply' ? doc : validate(doc))
      check(Buffer.byteLength(raw) <= maxDoc, '画布过大，请将资料改为文件引用')
      const next = digest(raw)
      const trim = (items) => items.slice(-Math.max(1, Math.min(40, Math.floor(24e6 / raw.length))))
      const archive = local(prev.etag + '.json')
      if (!fs.existsSync(archive)) atomic(archive, cache.raw)
      if (edit) {
        const content = edit.before.tag
        if (!fs.existsSync(local(content + '.md')))
          atomic(local(content + '.md'), edit.before.text, null)
        record.delta = delta(edit.n, edit)
        record.edit = { id: edit.n.id, path: edit.n.path, content, tag: digest(edit.text) }
        atomic(edit.file, edit.text, content, edit.mode)
      }
      if (create) atomic(create.file, create.text, null)
      try {
        atomic(file, raw, prev.etag)
      } catch (error) {
        if (edit) atomic(edit.file, edit.before.text, digest(edit.text), edit.mode)
        throw error
      }
      past = trim(past)
      future = trim(future)
      const changed = diff(prev.doc, doc)
      if (record.delta) changed.push(record.delta)
      atomic(history, encode({ head: next, past, future, changed }))
      const keep = new Set([...past, ...future].map((r) => r.etag + '.json'))
      for (const r of [...past, ...future]) if (r.edit) keep.add(r.edit.content + '.md')
      for (const name of fs.readdirSync(dir))
        if (/^[a-f0-9]{24}\.(?:json|md)$/.test(name) && !keep.has(name))
          fs.rmSync(local(name), { force: true })
      return {
        doc,
        etag: doc.nodes.some((n) => n.view === 'map' && n.kind === 'file') ? display().etag : next,
        created,
        changed,
        remap,
      }
    })
  }
  function panel(data) {
    if (data) {
      check(
        Array.isArray(data.selected) &&
          data.selected.length <= 500 &&
          data.selected.every((s) => typeof s === 'string' && s.length <= 128),
        '选区无效',
      )
      const state = {
        client: String(data.client || '').slice(0, 60),
        page: String(data.page).slice(0, 128),
        selected: data.selected,
        edge:
          !data.selected.length &&
          typeof data.edge?.from === 'string' &&
          typeof data.edge?.id === 'string' &&
          data.edge.from.length <= 128 &&
          data.edge.id.length <= 128
            ? { from: data.edge.from, id: data.edge.id }
            : undefined,
        passage:
          data.passage &&
          data.selected.length === 1 &&
          data.selected[0] === data.passage.id &&
          typeof data.passage.quote === 'string'
            ? {
                id: data.passage.id,
                quote: data.passage.quote.slice(0, 1800),
                line: Number(data.passage.line) || undefined,
                page: Number(data.passage.page) || undefined,
              }
            : undefined,
        editing: Boolean(data.editing),
        etag: String(data.etag).slice(0, 80),
        time: Date.now(),
      }
      atomic(liveFile, encode(state))
      return state
    }
    const state = stateJSON(liveFile)
    if (!state || Date.now() - state.time > 45000) return null
    return state
  }
  function leave(data) {
    if (panel()?.client === data.client) fs.rmSync(liveFile, { force: true })
  }
  function context({ since, page, offset = 0, limit = 60 } = {}) {
    const { doc, etag, index: all, sources, owners } = display()
    const state = panel()
    const board = page || (all.has(state?.page) ? state.page : 'root')
    const info = (n) => ({
      id: n.id,
      title: n.title,
      kind: n.kind,
      markdown: owners.get(n.id)?.ref.kind || sources[n.id]?.kind,
      markdownRoot: owners.get(n.id)?.ref.id,
      parent: n.parent,
      path: n.path || owners.get(n.id)?.ref.path,
      source: n.source,
      from: n.from,
      links: n.links,
      edgeLabel: n.edgeLabel,
      anchor: n.anchor,
      line:
        owners.get(n.id)?.data.get(n.id)?.i != null
          ? owners.get(n.id).data.get(n.id).i + 1
          : undefined,
      area: n.area,
      z: n.z,
      body: n.body.slice(0, 220),
    })
    const selection = state?.selected || []
    // A line is a distinct selection. Never infer one from a pair of cards or
    // trust client-sent labels after the document has changed.
    let edge
    if (state?.edge && state.etag === etag && state.page === board && !selection.length) {
      const { from, id } = state.edge
      const a = all.get(from),
        b = all.get(id)
      if (a?.parent === board && b?.parent === board) {
        const link = incoming(b).find((l) => l.from === from)
        if (link) edge = { from, id, label: link.label, source: info(a), target: info(b) }
      }
    }
    const direct = doc.nodes.filter((n) => n.parent === board)
    const { past, head } = log()
    const prev = head === read().etag && past.find((p) => p.etag === since?.split(':')[0])
    const changes =
      since === etag ? [] : prev ? diff(stateJSON(local(prev.etag + '.json')), read().doc) : null
    if (prev && changes && since !== etag)
      for (const step of past.slice(past.indexOf(prev))) if (step.delta) changes.push(step.delta)
    return {
      file,
      etag,
      edge,
      passage: state?.passage && all.has(state.passage.id) ? state.passage : undefined,
      revision: doc.revision,
      panelConnected: !!state,
      page: board,
      editing: !!state?.editing,
      stale: !!state && state.etag !== etag,
      selected: selection.filter((k) => all.has(k)).map((k) => info(all.get(k))),
      missing: selection.filter((k) => !all.has(k)),
      changes,
      boards: doc.nodes
        .filter((n) => n.kind === 'board')
        .slice(0, 60)
        .map(info),
      total: direct.length,
      items: direct.slice(offset, offset + limit).map(info),
    }
  }
  function branch(key) {
    const { doc, etag } = display()
    const ids = descendants(doc.nodes, key)
    const nodes = doc.nodes.filter((n) => ids.has(n.id))
    check(nodes.length, '找不到该节点')
    return { etag, nodes }
  }
  function snapshot() {
    const current = display()
    const { head, past, future, changed } = log()
    return {
      doc: current.doc,
      sources: current.sources,
      etag: current.etag,
      undo: head === read().etag && past.length > 0,
      redo: head === read().etag && future.length > 0,
      changed: head === read().etag ? changed || [] : [],
    }
  }
  function asset(key, doc = read().doc, known) {
    const node = known || read().index.get(key)
    check(node?.kind === 'file' && relativeFile(node.path), '该文件未被引用', 404)
    let p = path.resolve(root, node.path)
    const ext = path.extname(p).toLowerCase()
    if (ext === '.mindnode' && fs.lstatSync(p).isDirectory()) p = path.join(p, 'contents.xml')
    check(
      p.startsWith(root + path.sep) && fs.realpathSync(p) === p,
      '文件必须位于项目内部，不能通过符号链接打开',
    )
    const stat = fs.statSync(p)
    check(stat.isFile(), '只能引用文件')
    return {
      file: p,
      size: stat.size,
      modified: stat.mtimeMs,
      ext,
      tag: stat.ino + '-' + stat.ctimeMs + '-' + stat.mtimeMs + '-' + stat.size,
    }
  }
  function scan(q = '', names) {
    const dirs = [''],
      results = []
    let count = 0
    while (dirs.length && results.length < 120 && count < 20000) {
      const current = dirs.shift()
      let list
      try {
        list = fs.readdirSync(path.join(root, current), { withFileTypes: true })
      } catch {
        continue
      }
      for (const d of list) {
        const p = current ? current + '/' + d.name : d.name
        if (!relativeFile(p) || d.isSymbolicLink()) continue
        if (d.isDirectory() && /\.mindnode$/i.test(d.name)) {
          if (names ? names.has(d.name) : p.toLowerCase().includes(q.toLowerCase())) results.push(p)
          continue
        }
        if (d.isDirectory()) {
          if (
            ![
              'vendor',
              'release',
              'dist',
              'build',
              'out',
              'coverage',
              'test-results',
              '__pycache__',
            ].includes(d.name)
          )
            dirs.push(p)
        } else if (d.isFile()) {
          count++
          if (names ? names.has(d.name) : p.toLowerCase().includes(q.toLowerCase())) results.push(p)
          if (results.length >= 120) break
        }
      }
    }
    return results
  }
  return {
    file,
    dir,
    service,
    liveFile,
    init,
    read,
    transact,
    context,
    branch,
    snapshot,
    display,
    source,
    readText,
    panel,
    leave,
    asset,
    scan,
    exportMD: (key) => markdown(read().doc, key),
  }
}
