import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { project } from '../../src/cli/project.mjs'
import { run, options, update, patch, copyDemo } from '../project.mjs'
import { change } from '../../src/core/document.mjs'
import { page, inlineText, waitForCamera, expect } from './setup.mjs'

test('sidebar selection, focused Markdown, live source updates and draft conflict', async (t) => {
  const opts = options('sidebar')
  copyDemo(opts.file)
  const p = await page(582, 765)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const { url } = await run('open', opts)
  await p.goto(url)
  const store = project(opts.file, opts.session)
  await p.locator('[data-branch="canvas"] .branch-name').click()
  await p.locator('[data-branch="ref"] .branch-name').click({ modifiers: ['Shift'] })
  await expect.poll(() => store.context().selected.map((n) => n.id)).toEqual(['canvas', 'ref'])
  await p.getByTitle('取消选择').click()
  await p.locator('.filename').first().click()
  await expect(p.locator('dialog .prose h1')).toContainText('ThinkShaper')
  fs.writeFileSync(path.join(path.dirname(opts.file), 'docs/agent-canvas.md'), '# 原件变更')
  await expect(p.locator('dialog .prose h1')).toContainText('原件变更')
  await p.getByTitle('返回画布', { exact: true }).click()
  await p.locator('[data-id="direction"] .snippet').dblclick()
  await p.locator('.reader .prose p').first().click()
  await p.getByLabel('正文', { exact: true }).fill('保留我的想法')
  await expect.poll(() => store.context().editing).toBe(true)
  await expect(p.locator('dialog form')).toHaveCount(0)
  await expect(p.locator('dialog details,dialog select')).toHaveCount(0)
  await patch(
    opts,
    store.context().etag,
    update('direction', {
      title: 'Agent 修改',
      from: 'core',
      source: 'docs/agent-canvas.md#第一次使用',
    }),
  )
  await p.keyboard.press('Escape')
  await expect(p.locator('.write-conflict')).toBeVisible()
  await expect(p.getByLabel('正文', { exact: true })).toHaveText('保留我的想法')
  await expect(p.locator('.reader-head strong')).toHaveText('Agent 修改')
  await p.getByText('放弃草稿，查看最新内容').click()
  await p.locator('.reader .prose p').first().click()
  await p.getByLabel('正文', { exact: true }).fill('保留我的想法')
  await p.getByTitle('返回画布').click()
  await expect(p.locator('dialog.reader')).toHaveCount(0)
  await expect.poll(() => store.branch('direction').nodes[0].body).toBe('保留我的想法')
  const kept = store.branch('direction').nodes[0]
  assert.equal(kept.title, 'Agent 修改')
  assert.equal(kept.from, 'core')
  assert.equal(kept.source, 'docs/agent-canvas.md#第一次使用')
  await p.getByTitle('进入子画布').click()
  await expect(p.locator('.crumb')).toContainText('首版计划')
  await expect.poll(() => store.context().page).toBe('plan')
  await p.getByTitle('文字', { exact: true }).click()
  await expect(p.locator('dialog')).toHaveCount(0)
  await inlineText(p, '一条新便签')
  await expect.poll(() => store.exportMD()).toContain('一条新便签')
  const note = store.read().doc.nodes.at(-1)
  assert.equal(note.parent, 'plan')
  assert.equal(note.from, undefined)
  assert.equal(note.source, undefined)
  await p.getByTitle('上一级').click()
  await p.getByTitle('撤销', { exact: true }).click()
  await expect.poll(() => store.exportMD()).not.toContain('一条新便签')
  await p.getByTitle('重做', { exact: true }).click()
  await expect.poll(() => store.exportMD()).toContain('一条新便签')
  await p.close()
  await expect.poll(() => store.context().panelConnected).toBe(false)
})

test('sidebar selection clears if closing WebKit drops the final leave request', async (t) => {
  const opts = options('tab-close')
  copyDemo(opts.file)
  const { url } = await run('open', opts)
  const store = project(opts.file, opts.session)
  const p = await page(752, 739)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.addInitScript(() => {
    const send = window.fetch
    window.fetch = (url, ...args) =>
      url === '/leave' ? Promise.reject(Error('tab closed')) : send(url, ...args)
  })
  const connected = p.waitForResponse((r) => r.url().endsWith('/events') && r.status() === 200)
  await p.goto(url)
  await connected
  await p.locator('[data-id="direction"] strong').click()
  await expect.poll(() => store.context().editing).toBe(true)
  await p.close()
  await expect.poll(() => store.context().panelConnected).toBe(false)
  assert.deepEqual(store.context().selected, [])
})

test('Orca-style host buffer accepts edits and preserves conflicting text', async (t) => {
  const p = await page(520, 790)
  t.after(() => p.close())
  await p.addInitScript(() => {
    window.orca = {
      document: {
        async session(opts) {
          const state = {
            value: opts.decode({ text: '' }),
            readOnly: false,
            onReplace(fn) {
              window.replace = fn
            },
            change(d) {
              this.value = d
            },
            async flush() {
              window.saved = opts.encode(this.value).text
            },
          }
          window.state = state
          window.merge = opts.merge
          return state
        },
      },
    }
  })
  await p.goto(
    new URL('../../plugins/thinkshaper/skills/thinkshaper/web/index.html', import.meta.url).href,
  )
  await p.getByTitle('文字', { exact: true }).click()
  await inlineText(p, '本地')
  await expect(p.locator('.paper')).toContainText('本地')
  const result = await p.evaluate(() => {
    const base = JSON.parse(window.saved),
      outside = structuredClone(base),
      mine = structuredClone(base)
    outside.nodes[1].title = '外部'
    mine.nodes[1].title = '草稿'
    return window.merge(base, outside, mine)
  })
  assert.equal(result.nodes[1].title, '外部')
  assert.match(result.nodes[2].body, /草稿/)
  await p.getByTitle('显示为导图').click()
  await expect(p.locator('.central .branch-name')).toHaveText('本地')
  await waitForCamera(p)
  await p.getByTitle('编辑 Markdown 源码').click()
  const source = p.getByLabel('Markdown 原文')
  await expect(p.locator('dialog.reader[data-phase=open]')).toBeVisible()
  await expect(source).toBeFocused()
  await source.fill('# 本地\n- 分支')
  await source.press('Escape')
  await expect(p.locator('dialog.reader')).toHaveCount(0)
  const saved = await p.evaluate(() => JSON.parse(window.saved))
  assert.equal(saved.nodes[1].body, '# 本地\n- 分支')
  assert.equal(saved.nodes.length, 2)
  await expect(p.getByRole('button', { name: '分支', exact: true })).toBeVisible()
})

test('Markdown search, selection, citation, change preview, undo and related cards', async (t) => {
  const opts = options('search')
  copyDemo(opts.file)
  const p = await page(752, 739),
    store = project(opts.file, opts.session)
  const f = path.join(path.dirname(opts.file), 'docs/agent-canvas.md')
  fs.writeFileSync(
    f,
    '# Start\n\n' +
      'paragraph\n\n'.repeat(40) +
      'distinctive original\n\n' +
      'paragraph\n\n'.repeat(40),
  )
  const { url } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const query = await run('search', { ...opts, q: 'distinctive' })
  assert.equal(query.hits[0].line, 83)
  await p.goto(url)
  await p.getByTitle('查找', { exact: true }).click()
  await p.locator('.find input').fill('distinctive')
  await p.locator('.results button').filter({ hasText: '第 83 行' }).click()
  await p.waitForSelector('dialog.reader[data-phase=open]')
  const row = p.locator('.located')
  await expect(row).toBeInViewport()
  assert((await row.boundingBox()).y < 150)
  // Drag across the search hit as the first interaction, before the editor has focus.
  const rect = await row.evaluate((el) => {
    const r = document.createRange()
    r.selectNodeContents(el)
    const { x, y, width, height } = r.getBoundingClientRect()
    return { x, y: y + height / 2, width }
  })
  await p.mouse.move(rect.x + 1, rect.y)
  await p.mouse.down()
  await p.mouse.move(rect.x + rect.width - 1, rect.y, { steps: 10 })
  await p.mouse.up()
  await expect.poll(() => store.context().passage?.line).toBe(83)
  assert.equal(store.context().passage.quote, 'distinctive original')
  const chat = await page()
  try {
    await chat.setContent('<textarea></textarea>')
    await chat.bringToFront()
    await chat.locator('textarea').fill('Where does this come from?')
    assert.equal(store.context().passage.quote, 'distinctive original')
  } finally {
    await chat.close()
    await p.bringToFront()
  }
  await expect(p.locator('dialog.reader[data-phase=open]')).toBeVisible()
  await expect(p.getByText('存为引用')).toHaveCount(0)
  await p.keyboard.press('Escape')
  const excerpt = p.getByText('已选原文')
  await expect(excerpt).toBeVisible()
  await expect(p.locator('dialog[open]')).toHaveCount(0)
  await excerpt.click()
  await expect(p.getByText('存为引用')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.getByText('存为引用')).toBeHidden()
  await expect(excerpt).toBeVisible()
  await excerpt.click()
  await p.getByText('存为引用').click()
  const link = p.locator('.backlink')
  await expect(link).toBeVisible()
  fs.writeFileSync(f, 'more\n\n' + fs.readFileSync(f, 'utf8'))
  await link.click()
  await p.waitForSelector('dialog.reader[data-phase=open]')
  await expect(p.locator('.located')).toHaveAttribute('data-line', '85')
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog.reader')).toHaveCount(0)
  const state = store.display(),
    src = store.source('proposal')
  const tx = await patch(opts, state.etag, {
    op: 'markdown',
    id: 'proposal',
    tag: src.tag,
    text: src.text.replace('distinctive', 'changed'),
  })
  assert.equal(tx.changed[0].line, 85)
  assert.equal(store.context({ since: state.etag }).changes[0].before, 'distinctive original')
  await expect.poll(() => store.panel()?.etag).toBe(tx.etag)
  await p.getByTitle('更多', { exact: true }).click()
  await p.getByRole('button', { name: '最近更改' }).click()
  await expect(p.locator('ins')).toHaveText('changed original')
  // The source file can be restored before the index and history lock
  // are committed. The next writer must observe the completed transaction.
  const undo = p.waitForResponse('**/undo')
  await p.getByText('撤销上轮').click()
  const response = await undo
  assert.equal(response.status(), 200)
  const restored = await response.json()
  await expect.poll(() => store.panel()?.etag).toBe(restored.etag)
  assert.equal(store.source('proposal').text, src.text)
  const more = await patch(
    opts,
    restored.etag,
    { op: 'connect', id: 'proposal', from: 'direction', label: '依据' },
    { op: 'connect', id: 'direction', from: 'proposal' },
  )
  assert.equal(more.changed.length, 2)
  await expect(p.locator('.wires text')).toHaveText('依据')
  await p.locator('[data-id="direction"]').click({ button: 'right' })
  await p.getByRole('menuitem', { name: '查看关联' }).click()
  await expect(p.locator('.relation')).toHaveCount(2)
  await p.getByLabel('连线名称').first().fill('引用')
  await p.getByRole('button', { name: '保存', exact: true }).first().click()
  await expect(p.locator('.wires text').filter({ hasText: '引用' })).toHaveCount(1)
})
