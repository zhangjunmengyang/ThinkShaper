import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { check, relativeFile } from '../core/document.mjs'

export const skillRoot = fileURLToPath(new URL('../', import.meta.url))
export const version = () =>
  JSON.parse(fs.readFileSync(path.join(skillRoot, 'package.json'), 'utf8')).version
export const codexDir = () =>
  path.resolve(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'))
export const payload = [
  'SKILL.md',
  'package.json',
  'schema.json',
  'scripts',
  'web',
  'agents',
  'LICENSE',
  'README.md',
  'INSTALL.md',
]
export function verify(dir) {
  for (const f of [
    ...payload,
    'scripts/thinkshaper.mjs',
    'scripts/server.mjs',
    'scripts/formats.cjs',
    'web/index.html',
    'web/app.js',
    'web/app.css',
    'web/pdf.min.mjs',
    'web/pdf.worker.min.mjs',
  ]) {
    const file = path.join(dir, f)
    check(
      fs.existsSync(file) && (fs.statSync(file).isDirectory() || fs.statSync(file).size > 0),
      '不完整的安装包，缺少 ' + f,
    )
  }
  check(Number(process.versions.node.split('.')[0]) >= 22, '需要 Node.js 22 或更高版本')
}
export function paths(store) {
  const root = path.dirname(store.file)
  const home = path.resolve(skillRoot)
  return {
    version: version(),
    node: process.version,
    skill: home,
    cli: path.join(home, 'scripts', 'thinkshaper.mjs'),
    project: root,
    file: store.file,
    exists: fs.existsSync(store.file),
    assets: path.join(root, 'thinkshaper', 'assets'),
    exports: path.join(root, 'thinkshaper', 'exports'),
    localState: store.dir,
  }
}
// An artifact is new user-requested output, never an implicit copy of an existing project file.
export function artifact(store, opts, bytes) {
  const name = opts.name
  check(
    typeof name === 'string' &&
      relativeFile(name) &&
      !name.includes('/') &&
      name.length <= 180 &&
      bytes.length &&
      bytes.length <= 64 * 1024 * 1024,
    '请提供单个文件名和 64 MiB 以内的正文',
  )
  const page = opts.page || 'root'
  check(store.display().etag === opts.etag, '画布已有修改，请先重新读取')
  check(store.read().index.get(page)?.kind === 'board', '目标画布不存在')
  const rel = 'thinkshaper/assets/' + name
  check(!store.read().doc.nodes.some((n) => n.path === rel), '此路径已被引用，请使用新名称')
  const dir = paths(store).assets
  for (const folder of [path.dirname(dir), dir]) {
    try {
      fs.mkdirSync(folder)
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
    check(
      fs.lstatSync(folder).isDirectory() && fs.realpathSync(folder) === folder,
      '产物目录不可使用符号链接',
    )
  }
  const target = path.join(dir, name)
  const node = { kind: 'file', parent: page, path: rel, title: opts.title?.trim() || name }
  check(node.title.length <= 500, '标题过长')
  fs.writeFileSync(target, bytes, { flag: 'wx', mode: 0o600 })
  try {
    const tx = store.transact('apply', {
      actor: 'agent',
      etag: opts.etag,
      ops: [{ op: 'add', node }],
    })
    return { file: store.file, artifact: target, path: rel, id: tx.created[0], etag: tx.etag }
  } catch (error) {
    throw Error('原件已保留在 ' + target + '。尚未添加引用。' + error.message)
  }
}

export function defaultFile(cwd = process.cwd()) {
  const names = fs.readdirSync(cwd).filter((n) => n.endsWith('.thinkshaper') && !n.startsWith('.'))
  if (names.includes('project.thinkshaper')) return path.join(cwd, 'project.thinkshaper')
  check(names.length <= 1, '发现多张画布，请用 --file 选择')
  return path.join(cwd, names[0] || 'project.thinkshaper')
}
