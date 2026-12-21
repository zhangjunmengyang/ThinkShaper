import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { project } from '../../src/cli/project.mjs'
import { root, run, options, add, update, patch } from '../project.mjs'
import { blank, change } from '../../src/core/document.mjs'

test('CLI on a clean project, guarded batches, independent selections and recovery', async () => {
  const opts = options('round')
  const cmd = (...args) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [path.resolve('plugins/thinkshaper/skills/thinkshaper/scripts/thinkshaper.mjs'), ...args],
        { cwd: path.dirname(opts.file), encoding: 'utf8' },
      ),
    )
  const base = cmd('init', '--title', '项目')
  const x = await patch(
    opts,
    base.etag,
    add({ id: 'm', kind: 'map', title: '方向' }),
    add({ id: 't', parent: 'm', kind: 'topic', title: '分支', body: '原文' }),
  )
  const client = project(opts.file, opts.session)
  const saved = fs.readFileSync(opts.file, 'utf8')
  client.panel({ page: 'root', selected: ['t'], editing: true, etag: x.etag })
  assert.equal(client.context().selected[0].body, '原文')
  assert.equal(project(opts.file, 'other').context().selected.length, 0)
  assert.equal(fs.readFileSync(opts.file, 'utf8'), saved)
  await assert.rejects(patch(opts, base.etag, update('t', { title: '过期' })), /重读/)
  await assert.rejects(patch(opts, x.etag, update('m', { parent: 'm' })))
  const y = await patch(opts, x.etag, update('t', { title: '新标题' }))
  assert.equal(client.context().stale, true)
  assert.deepEqual(client.context({ since: x.etag }).changes[0].fields, ['title'])
  assert.equal(cmd('read', '--id', 't').nodes[0].body, '原文')
  const z = await run('undo', { ...opts, etag: y.etag })
  assert.equal(client.branch('t').nodes[0].title, '分支')
  await run('redo', { ...opts, etag: z.etag })
  assert.match(client.exportMD(), /新标题/)
  assert.equal(client.context().revision, 4)
})

test('exported legacy snapshots are copied, with unsupported objects reported', async () => {
  const opts = options('legacy'),
    input = path.join(root, 'old.json')
  const raw = JSON.stringify({
    title: '旧资料',
    snapshot: {
      excalidraw: {
        scenes: {
          p: {
            elements: [
              { type: 'text', id: 'note', text: '笔记\n原文' },
              { type: 'image', id: 'img' },
            ],
          },
        },
      },
    },
  })
  fs.writeFileSync(input, raw)
  const report = await run('import-legacy', { ...opts, input })
  assert.equal(report.unsupported[0].id, 'img')
  assert.match((await run('export', opts)).markdown, /原文/)
  await assert.rejects(run('import-legacy', { ...opts, input }))
  assert.equal(fs.readFileSync(input, 'utf8'), raw)
})

test('only ordinary referenced project files can be previewed', async (t) => {
  const opts = options('access')
  for (const f of [
    '../sibling',
    '/root',
    '.env',
    'dir/../x',
    'id_rsa',
    'secret.pem',
    'folder/.git/config',
    'C:\\x',
  ]) {
    assert.throws(() => change(blank('test'), [add({ kind: 'file', title: 'bad', path: f })]))
  }
  const { url, etag } = await run('open', opts)
  t.after(() => run('stop', opts))
  const { origin, hash } = new URL(url)
  const headers = { Authorization: 'Bearer ' + hash.slice(1) }
  assert.equal((await fetch(origin + '/state', { method: 'POST' })).status, 403)
  assert.equal(
    (
      await fetch(origin + '/state', {
        method: 'POST',
        headers: { ...headers, origin: 'https://example.org' },
      })
    ).status,
    403,
  )
  const outside = path.join(root, 'outside.md')
  fs.writeFileSync(outside, 'outside')
  fs.symlinkSync(outside, path.join(path.dirname(opts.file), 'linked.md'))
  await patch(opts, etag, add({ id: 'f', title: 'link', kind: 'file', path: 'linked.md' }))
  const response = await fetch(origin + '/asset', {
    method: 'POST',
    headers,
    body: JSON.stringify({ id: 'f' }),
  })
  assert.equal(response.status, 400)
  assert.equal((await run('open', opts)).url, url)
  assert.equal((await run('stop', opts)).stopped, true)
  assert.notEqual((await run('open', opts)).url, url)
})
