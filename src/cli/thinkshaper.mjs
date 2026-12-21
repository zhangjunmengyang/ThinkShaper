#!/usr/bin/env node
import { defaultFile, paths, artifact, verify, skillRoot } from './paths.mjs'
import { search } from './search.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { project } from './project.mjs'
import { importCanvas, exportCanvas } from '../core/canvas.mjs'
import { bundle, inventory, importDiagram, exportDiagram } from './exchange.mjs'
import { check } from '../core/document.mjs'
import { migrate } from './legacy.mjs'

const env = process.env
const sessionKey = env.CODEX_THREAD_ID || env.ORCA_TERMINAL_ID || env.CLAUDE_SESSION_ID || 'default'
async function running(store, cmd = 'alive') {
  try {
    const d = JSON.parse(fs.readFileSync(store.service, 'utf8'))
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(d.origin)) return
    const r = await fetch(d.origin + '/' + cmd, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + d.token },
      signal: AbortSignal.timeout(800),
    })
    if (!r.ok) return
    const data = await r.json()
    if (cmd === 'stop' || data.file === store.file) return d
  } catch {}
}
async function open(store, session, host) {
  let info = await running(store)
  const reused = !!info
  if (!info) {
    const lock = store.service + '.opening'
    let ours = false
    try {
      if (fs.existsSync(lock) && Date.now() - fs.statSync(lock).mtimeMs > 15000)
        fs.rmSync(lock, { force: true })
      try {
        fs.writeFileSync(lock, '', { flag: 'wx' })
        ours = true
      } catch (e) {
        if (e.code !== 'EEXIST') throw e
      }
      if (ours) {
        info = await running(store)
        if (!info) {
          fs.rmSync(store.liveFile, { force: true })
          const p = spawn(
            process.execPath,
            [fileURLToPath(new URL('./server.mjs', import.meta.url)), store.file, session],
            { detached: true, stdio: 'ignore', windowsHide: true },
          )
          p.unref()
        }
      }
      for (let i = 0; !info && i < 80; i++) {
        await delay(60)
        info = await running(store)
      }
      check(info, '无法启动本地面板，请检查 Node 版本和目录权限')
    } finally {
      if (ours) fs.rmSync(lock, { force: true })
    }
  }
  const url = info.origin + '/#' + info.token
  if (host === 'finder') return { url, reused }
  const output = { ...store.context(), locations: paths(store), url, reused }
  if (host === 'orca' && !output.panelConnected) {
    try {
      execFileSync(
        env.ORCA_CLI_COMMAND || 'orca',
        ['tab', 'create', '--url', url, '--split', 'right', '--json'],
        { timeout: 12000, stdio: 'pipe' },
      )
      output.opened = 'orca'
    } catch (e) {
      output.warning = 'Orca 分屏未能打开，请使用返回的本地 URL。' + (e.code || '')
    }
  }
  return output
}
export async function run(cmd, opts = {}) {
  if (cmd === 'help' || cmd === '--help' || !cmd)
    return {
      usage: 'thinkshaper <command> [--file project.thinkshaper] [--session ID]',
      start: 'open [--host orca] [--title NAME]',
      inspect: [
        'doctor',
        'paths',
        'context [--since ETAG]',
        'read [--id ID]',
        'source --id ID',
        'files [--q QUERY]',
        'search --q TEXT',
      ],
      edit: [
        'init',
        'artifact --name NAME --etag ETAG < CONTENT',
        'apply --input PATCH.json',
        'undo --etag ETAG',
        'redo --etag ETAG',
      ],
      transfer: [
        'export',
        'preview-map --input PATH',
        'import-map --input PATH --etag ETAG',
        'export-map --id ID --output FILE',
        'preview-canvas --input FILE',
        'import-canvas --input FILE --etag ETAG',
        'export-canvas --output FILE',
        'bundle [--output FILE.zip]',
        'import-legacy --input FILE --file NEW.thinkshaper',
      ],
      close: 'stop',
    }
  const session = opts.session || sessionKey
  const root = opts.project || process.cwd()
  const store = project(opts.file ? path.resolve(root, opts.file) : defaultFile(root), session)
  switch (cmd) {
    case 'doctor':
      verify(skillRoot)
      if (fs.existsSync(store.file)) store.read()
      return { ok: true, ...paths(store), connected: !!store.panel() }
    case 'paths':
      return paths(store)
    case 'artifact':
      return artifact(store, opts, opts.bytes || fs.readFileSync(0))
    case 'init':
    case 'open':
      store.init(opts.title)
      return cmd === 'open'
        ? open(store, session, opts.host)
        : { ...store.context(), locations: paths(store) }
    case 'context':
      return {
        locations: paths(store),
        ...store.context({
          ...opts,
          offset: Number(opts.offset || 0),
          limit: Number(opts.limit || 60),
        }),
      }
    case 'source':
      return { ...store.source(opts.id), etag: store.display().etag }
    case 'preview-map':
    case 'import-map':
      return importDiagram(store, opts, cmd === 'preview-map')
    case 'preview-canvas':
    case 'import-canvas': {
      check(
        opts.input && fs.statSync(opts.input).size <= 12 * 1024 * 1024,
        '请选择 12 MiB 内的 .canvas 文件',
      )
      const { nodes, ...details } = importCanvas(fs.readFileSync(opts.input, 'utf8'), opts.page)
      const preview = { count: nodes.length, ...details }
      if (cmd === 'preview-canvas') return preview
      const saved = store.transact('apply', {
        actor: 'agent',
        etag: opts.etag,
        ops: nodes.map((node) => ({ op: 'add', node })),
      })
      return { ...preview, created: saved.created, etag: saved.etag }
    }
    case 'export-canvas': {
      check(opts.output, '请用 --output 选择新文件')
      const { data, warnings } = exportCanvas(store.read().doc, opts.page)
      fs.writeFileSync(opts.output, JSON.stringify(data, null, 2) + '\n', {
        flag: 'wx',
        mode: 0o600,
      })
      return { output: opts.output, count: data.nodes.length, warnings }
    }
    case 'bundle': {
      const list = inventory(store)
      if (!opts.output) return list
      const bytes = await bundle(store, opts.tag || list.stamp)
      fs.writeFileSync(opts.output, bytes, { flag: 'wx', mode: 0o600 })
      return { output: opts.output, count: list.files.length, bytes: bytes.length }
    }
    case 'export-map': {
      check(opts.output, '请用 --output 选择新文件')
      const bytes = await exportDiagram(
        store,
        opts.id,
        opts.format || path.extname(opts.output).slice(1),
      )
      fs.writeFileSync(opts.output, bytes, { flag: 'wx', mode: 0o600 })
      return { output: opts.output, bytes: bytes.length }
    }
    case 'read':
      return store.branch(opts.id || 'root')
    case 'search':
      return search(store, opts.q)
    case 'files':
      return store.scan(opts.q)
    case 'apply':
    case 'undo':
    case 'redo': {
      const data = opts.patch || {}
      const tx = store.transact(cmd, {
        ops: data.ops || data,
        etag: data.etag || opts.etag,
        actor: 'agent',
      })
      return {
        etag: tx.etag,
        revision: tx.doc.revision,
        created: tx.created,
        remap: tx.remap,
        changed: tx.changed,
      }
    }
    case 'export':
      return { markdown: store.exportMD(opts.id) }
    case 'stop':
      return { stopped: !!(await running(store, 'stop')) }
    case 'import-legacy': {
      check(
        opts.input && opts.file && !fs.existsSync(store.file),
        '请指定 --input 旧文件和 --file 新文件，不能覆盖原件',
      )
      const { doc, ...note } = migrate(JSON.parse(fs.readFileSync(opts.input, 'utf8')))
      store.init(doc.nodes[0].title, doc)
      return { ...note, file: store.file, nodes: doc.nodes.length }
    }
    default:
      throw Error(
        'Commands: doctor, paths, artifact, init, open, context, read, search, files, apply, undo, redo, export, stop, source, preview-map, import-map, export-map, preview-canvas, import-canvas, export-canvas, bundle, import-legacy',
      )
  }
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const {
      positionals: [cmd],
      values: o,
    } = parseArgs({
      args: process.argv.slice(2).map((a) => (a === '--help' ? 'help' : a)),
      allowPositionals: true,
      options: Object.fromEntries(
        [
          'project',
          'name',
          'file',
          'session',
          'host',
          'input',
          'format',
          'output',
          'tag',
          'title',
          'page',
          'id',
          'etag',
          'since',
          'q',
          'offset',
          'limit',
        ].map((k) => [k, { type: 'string' }]),
      ),
    })
    if (cmd === 'apply') o.patch = JSON.parse(fs.readFileSync(o.input || 0, 'utf8'))
    const out = await run(cmd, o)
    console.log(cmd === 'export' ? out.markdown : JSON.stringify(out))
  } catch (e) {
    console.error(JSON.stringify({ error: e.message }))
    process.exitCode = 1
  }
}
