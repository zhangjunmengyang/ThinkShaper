// Runs without npm dependencies, browser, credentials or an installed agent.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  realpathSync,
  mkdtempSync,
  mkdirSync,
  cpSync,
  readFileSync,
  writeFileSync,
  rmSync,
  lstatSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Windows may return an 8.3 alias for TEMP. Use its canonical name for both
// the copy and the Node subprocess while keeping the Unicode path components.
function sandbox(t) {
  const temp = mkdtempSync(path.join(realpathSync.native(tmpdir()), 'thinkshaper-'))
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 }))
  return temp
}

function copySkill(destination) {
  const source = fileURLToPath(
    new URL('../plugins/thinkshaper/skills/thinkshaper', import.meta.url),
  )
  cpSync(source, destination, {
    recursive: true,
    filter(file) {
      assert(
        !lstatSync(file).isSymbolicLink(),
        'The standalone package must not depend on symlinks',
      )
      return path.basename(file) !== '.DS_Store'
    },
  })
  for (const name of ['install.mjs', 'thinkshaper.mjs']) {
    const script = path.join('scripts', name)
    assert.deepEqual(
      readFileSync(path.join(destination, script)),
      readFileSync(path.join(source, script)),
    )
  }
}

test('portable CLI, Unicode paths, JSON Canvas, guarded writes, sharing and local server', async (t) => {
  const temp = sandbox(t)
  const home = path.join(temp, '独立 安装')
  const cwd = path.join(temp, '我的 project')
  copySkill(home)
  mkdirSync(cwd)
  const cli = path.join(home, 'scripts', 'thinkshaper.mjs')
  const exec = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, [cli, ...args], {
        cwd,
        env: { ...process.env, THINKSHAPER_STATE_DIR: path.join(temp, 'state') },
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    )
  assert.match(exec('--help').usage, /thinkshaper/)
  const init = exec('init', '--title', 'Demo')
  const notes = path.join(cwd, '资料 文档.md')
  writeFileSync(notes, '# 手册\n\n适用于所有宿主\n')
  const source = path.join(cwd, 'sample.canvas')
  const box = { y: 0, width: 320, height: 210 }
  const canvas = {
    nodes: [
      { ...box, id: 'A', x: 0, type: 'text', text: '# A\n\nFirst' },
      { ...box, id: 'B', x: 360, type: 'file', file: '资料 文档.md', subpath: '#手册' },
      { ...box, id: 'C', x: 720, type: 'link', url: 'https://example.org/' },
      { id: 'area', x: -5, y: -25, width: 700, height: 300, type: 'group', label: '范围' },
    ],
    edges: [
      { id: 'one', fromNode: 'A', toNode: 'B', label: '参考' },
      { id: 'two', fromNode: 'C', toNode: 'B' },
      { id: 'three', fromNode: 'B', toNode: 'A' },
    ],
  }
  writeFileSync(source, JSON.stringify(canvas))
  assert.equal(exec('preview-canvas', '--input', source).areas, 1)
  assert.equal(exec('context').etag, init.etag)
  const saved = exec('import-canvas', '--input', source, '--etag', init.etag)
  assert.equal(saved.edges, 3)
  assert.equal(exec('search', '--q', '所有宿主').hits[0].line, 3)
  assert.equal(exec('export-canvas', '--output', 'copy.canvas').count, 4)
  const exported = JSON.parse(readFileSync(path.join(cwd, 'copy.canvas'), 'utf8'))
  assert.equal(exported.nodes.find((n) => n.type === 'file').subpath, '#手册')
  assert.equal(exported.edges.find((e) => e.label).label, '参考')
  assert.throws(() => exec('export-canvas', '--output', 'copy.canvas'))
  assert.equal(exec('preview-canvas', '--input', 'copy.canvas').edges, 3)
  canvas.nodes[1].file = '../forbidden.md'
  writeFileSync(source, JSON.stringify(canvas))
  assert.throws(() => exec('import-canvas', '--input', source, '--etag', saved.etag))
  assert.equal(exec('context').etag, saved.etag)
  const listing = exec('bundle')
  assert.equal(listing.files.length, 1)
  writeFileSync(notes, '# Original changed\n')
  assert.throws(() => exec('bundle', '--tag', listing.stamp, '--output', 'share.zip'))
  assert.equal(exec('bundle', '--output', 'share.zip').count, 1)
  assert.throws(() => exec('bundle', '--output', 'share.zip'))
  const open = exec('open')
  try {
    const { origin, hash } = new URL(open.url)
    const index = await fetch(origin)
    assert.equal(index.status, 200)
    assert.match(await index.text(), /ThinkShaper/)
    assert.equal((await fetch(origin + '/app.js')).status, 200)
    assert.equal((await fetch(origin + '/index', { method: 'POST' })).status, 403)
    const doc = await fetch(origin + '/index', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + hash.slice(1) },
    })
    assert.equal((await doc.json()).nodes.length, 4)
  } finally {
    exec('stop')
  }
  const undo = exec('undo', '--etag', saved.etag)
  assert.equal(undo.revision, 2)
  assert.equal(exec('context').total, 0)
  assert.equal(readFileSync(notes, 'utf8'), '# Original changed\n')
})

test('install in a clean Codex home, open a different workspace and locate artifacts', async (t) => {
  const temp = sandbox(t)
  const env = {
    ...process.env,
    CODEX_HOME: path.join(temp, 'codex home'),
    THINKSHAPER_STATE_DIR: path.join(temp, 'state'),
    CODEX_THREAD_ID: 'trial',
  }
  const checkout = path.join(temp, 'download')
  copySkill(checkout)
  const workspace = path.join(temp, '用户空间')
  mkdirSync(workspace)
  const cli = path.join(env.CODEX_HOME, 'skills', 'thinkshaper', 'scripts', 'thinkshaper.mjs')
  const installer = path.join(checkout, 'scripts', 'install.mjs')
  const cmd = (script, args, input) =>
    JSON.parse(
      execFileSync(process.execPath, [script, ...args], {
        env,
        cwd: temp,
        input,
        encoding: 'utf8',
        stdio: 'pipe',
      }),
    )
  const install = (...args) => cmd(installer, ['--project', workspace, ...args])
  const run = (action, args = [], input) =>
    cmd(cli, [action, '--project', workspace, ...args], input)
  assert.throws(() => cmd(installer, ['--open']))
  const first = install()
  assert.equal(first.status, 'installed')
  assert.equal(first.locations.exists, false)
  assert.equal(run('doctor').ok, true)
  assert.equal(install().status, 'reused')
  const custom = path.join(first.installed, 'README.md')
  writeFileSync(custom, 'test customization')
  assert.throws(() => install())
  assert.equal(readFileSync(custom, 'utf8'), 'test customization')
  const upgraded = install('--upgrade')
  assert.equal(readFileSync(path.join(upgraded.backup, 'README.md'), 'utf8'), 'test customization')
  const result = install('--open')
  try {
    assert.equal(result.status, 'reused')
    const metadata = readFileSync(path.join(result.installed, 'agents/openai.yaml'), 'utf8')
    for (const size of ['small', 'large']) {
      const icon = metadata.match(new RegExp(`icon_${size}: "([^"]+)"`))?.[1]
      assert.ok(icon && existsSync(path.join(result.installed, icon)), `Missing ${size} skill icon`)
    }
    const { locations } = result
    assert.equal(locations.file, path.join(realpathSync(workspace), 'project.thinkshaper'))
    assert.equal(locations.exports, path.join(realpathSync(workspace), 'thinkshaper', 'exports'))
    assert.equal(existsSync(locations.assets), false)
    assert.equal(existsSync(locations.exports), false)
    assert.equal(existsSync(path.join(checkout, 'project.thinkshaper')), false)
    assert.equal(existsSync(path.join(result.installed, 'project.thinkshaper')), false)
    rmSync(checkout, { recursive: true, force: true })
    const { etag } = run('context')
    assert.equal(run('paths').exists, true)
    const html = '<h1>First</h1>'
    const created = run('artifact', ['--name', 'example.html', '--etag', etag], html)
    assert.equal(created.artifact, path.join(locations.assets, 'example.html'))
    assert.equal(created.path, 'thinkshaper/assets/example.html')
    assert.equal(readFileSync(created.artifact, 'utf8'), html)
    assert.throws(() => run('artifact', ['--name', '../other.md', '--etag', created.etag], 'bad'))
    assert.throws(() =>
      run('artifact', ['--name', 'example.html', '--etag', created.etag], 'replacement'),
    )
    assert.equal(readFileSync(created.artifact, 'utf8'), html)
    const { origin, hash } = new URL(result.panel.url)
    const request = (route, body) =>
      fetch(origin + '/' + route, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + hash.slice(1) },
        body: JSON.stringify(body),
      })
    assert.equal(await (await request('asset', { id: created.id })).text(), html)
    await request('panel', {
      client: 'example',
      page: 'root',
      selected: [created.id],
      etag: created.etag,
    })
    const connected = run('context')
    assert.equal(connected.panelConnected, true)
    assert.equal(connected.selected[0].path, created.path)
    run('undo', ['--etag', created.etag])
    assert.equal(run('context').total, 0)
    assert.equal(readFileSync(created.artifact, 'utf8'), html)
  } finally {
    run('stop')
  }
})
