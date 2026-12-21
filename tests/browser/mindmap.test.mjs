import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { project } from '../../src/cli/project.mjs'
import { root, run, options, add, patch, copyDemo } from '../project.mjs'
import { blank } from '../../src/core/document.mjs'
import { page, inlineText, waitForCamera, expect } from './setup.mjs'

test('canvas tree without a separate editor, inline typing, siblings, wrapping, moving and undo', async (t) => {
  const opts = options('keys')
  copyDemo(opts.file)
  const p = await page(582, 765)
  const { url } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const store = project(opts.file, opts.session)
  const at = (id) => store.read().index.get(id)
  const press = (k) => p.keyboard.press(k)
  await p.goto(url)
  await p.locator('[data-branch="canvas"] .branch-name').click()
  await press('Tab')
  const input = p.getByLabel('分支标题')
  const entry = async (value) => {
    await input.fill(value)
    await press('Enter')
    await expect(input).toHaveCount(0)
    await expect(p.locator('.branch.current .branch-name')).toHaveText(value)
    return p.locator('.branch.current').getAttribute('data-branch')
  }
  const first = await entry('想法')
  assert.equal(at(first).parent, 'canvas')
  await press('Enter')
  const second = await entry('证据')
  assert.equal(at(second).parent, 'canvas')
  await press('Control+Shift+ArrowUp')
  await expect
    .poll(() =>
      store
        .read()
        .doc.nodes.filter((n) => n.parent === 'canvas')
        .map((n) => n.id),
    )
    .toEqual([second, first])
  await press('Shift+Tab')
  const parent = await entry('材料')
  assert.equal(at(second).parent, parent)
  await press('ArrowRight')
  await expect(p.locator('.branch.current')).toHaveAttribute('data-branch', second)
  await press('F2')
  await entry('原始证据')
  assert.equal(at(second).title, '原始证据')
  await press('ArrowLeft')
  // Reproduce rapid shortcuts while a persisted edit is still on its way back.
  await p.route('**/apply', async (route) => {
    const response = await route.fetch()
    await new Promise((resolve) => setTimeout(resolve, 100))
    await route.fulfill({ response })
  })
  await press('Control+Period')
  await expect.poll(() => at(parent).folded).toBe(true)
  await press('ArrowRight')
  await expect.poll(() => at(parent).folded).toBe(false)
  await p.locator('[data-branch="' + second + '"] .branch-name').click({ button: 'right' })
  await p.getByRole('menuitem', { name: '新增子分支' }).click()
  await input.fill('不保存')
  await press('Escape')
  await expect(input).toHaveCount(0)
  assert(!store.exportMD().includes('不保存'))
  await press('Control+d')
  await expect.poll(() => store.read().doc.nodes.filter((n) => n.parent === parent).length).toBe(2)
  await press('Backspace')
  await expect.poll(() => store.read().doc.nodes.filter((n) => n.parent === parent).length).toBe(1)
  await press('Control+z')
  await expect.poll(() => store.read().doc.nodes.filter((n) => n.parent === parent).length).toBe(2)
  await press('Escape')
  await expect(p.locator('.mind-editor')).toHaveCount(0)
})

test('new tree on a blank canvas, branch insertion, IME, blur and root drag', async (t) => {
  const opts = options('inline')
  const { url } = await run('open', opts)
  const p = await page(582, 720)
  const store = project(opts.file, opts.session)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.goto(url)
  await p.getByTitle('思维导图', { exact: true }).click()
  await inlineText(p, '方向', '中心主题')
  const root = p.locator('.central .branch-name')
  await expect(root).toHaveText('方向')
  await expect(p.locator('dialog')).toHaveCount(0)
  await p.keyboard.press('Tab')
  const input = p.getByLabel('分支标题')
  await expect(input).toBeFocused()
  await input.fill('第一步')
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
  await expect(input).toBeFocused()
  await p.keyboard.press('Tab')
  await expect(input).toHaveValue('')
  await input.fill('目标')
  await p.mouse.click(18, 74)
  await expect(input).toHaveCount(0)
  const at = (name) => store.read().doc.nodes.find((n) => n.title === name)
  assert.equal(at('第一步').parent, at('方向').id)
  assert.equal(at('目标').parent, at('第一步').id)
  await p.getByTitle('适应画布').click()
  await waitForCamera(p)
  const initialX = at('方向').x
  const box = await root.boundingBox()
  await p.mouse.move(box.x + 20, box.y + 16)
  await p.mouse.down()
  await p.mouse.move(box.x + 50, box.y + 36, { steps: 5 })
  await p.mouse.up()
  await expect.poll(() => at('方向').x).toBeGreaterThan(initialX)
  await root.click()
  await p.keyboard.press('Space')
  await expect(input).toHaveValue('方向')
  await p.keyboard.press('Escape')
  await p.getByTitle('添加子分支').click()
  await expect(input).toBeFocused()
  await p.keyboard.press('Escape')
})

test('linked Markdown switches in place, keyboard writes through, reloads external edits and protects drafts', async (t) => {
  const opts = options('linked'),
    file = path.join(path.dirname(opts.file), 'design.md')
  fs.writeFileSync(file, '# 项目计划\n\n## 第一版\n- 项目入口\n\n## 第二版\n')
  const store = project(opts.file, opts.session)
  store.init('项目')
  await patch(
    opts,
    store.context().etag,
    add({ id: 'md', kind: 'file', path: 'design.md', title: '原文' }),
  )
  const p = await page(766, 770)
  const { url } = await run('open', opts)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.goto(url)
  const key = (k) => p.keyboard.press(k)
  const branch = (name) => p.getByRole('button', { name, exact: true })
  const input = p.getByLabel('分支标题')
  await p.getByTitle('显示为导图').click()
  await expect(branch('项目计划')).toBeVisible()
  await waitForCamera(p)
  await branch('第一版').click()
  await key('Tab')
  await expect(input).toBeFocused()
  await input.fill('首次添加')
  await key('Tab')
  await expect(input).toHaveValue('')
  await input.fill('嵌套')
  await key('Enter')
  await expect(branch('嵌套')).toBeVisible()
  await expect.poll(() => store.context().selected[0]?.title).toBe('嵌套')
  const saved = fs.readFileSync(file, 'utf8')
  assert(saved.includes('- 首次添加\n  - 嵌套'))
  await key('F2')
  await input.fill('改名')
  await key('Enter')
  await expect.poll(() => fs.readFileSync(file, 'utf8')).toContain('- 改名')
  await key('Control+z')
  await expect.poll(() => fs.readFileSync(file, 'utf8')).toBe(saved)
  await waitForCamera(p)
  await branch('项目计划').click({ button: 'right' })
  await p.getByRole('menuitem', { name: '编辑 Markdown 源码' }).click()
  const editor = p.getByLabel('Markdown 原文')
  await expect(editor).toHaveValue(saved)
  await editor.fill('# 项目计划\n## 调研\n- 目标\n')
  await p.getByTitle('返回画布').click()
  await expect(branch('调研')).toBeVisible()
  assert.equal(store.read().doc.nodes.length, 2)
  await p.reload()
  await expect(branch('调研')).toBeVisible()
  fs.writeFileSync(file, '# 项目计划\n## 终稿\n')
  await expect(branch('终稿')).toBeVisible()
  await branch('项目计划').click()
  // Select the source as soon as it mounts, before the reader's scheduled
  // initial focus. The next frame must not reset a user's selection.
  await p.evaluate(() => {
    const observer = new MutationObserver(() => {
      const input = document.querySelector('textarea.whole-source')
      if (!input) return
      observer.disconnect()
      input.focus()
      input.select()
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
  await p.getByTitle('编辑 Markdown 源码').click()
  await expect(p.locator('dialog.reader[data-phase=open]')).toBeVisible()
  await expect(editor).toBeFocused()
  assert(
    await editor.evaluate(
      (el) => el.value.length > 0 && el.selectionStart === 0 && el.selectionEnd === el.value.length,
    ),
  )
  await p.keyboard.insertText('本地草稿')
  await expect(editor).toHaveValue('本地草稿')
  fs.writeFileSync(file, '# 其他人改了\n')
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog .write-conflict')).toBeVisible()
  await expect(editor).toHaveValue('本地草稿')
  await branch('放弃草稿，查看最新内容').click()
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog.reader')).toHaveCount(0)
  await p.getByTitle('显示为文档').click()
  await expect(p.locator('.filename')).toContainText('design.md')
  assert.equal(fs.readFileSync(file, 'utf8'), '# 其他人改了\n')
})

test('untitled Markdown, externalize, index and convert a third-party map without changing original', async (t) => {
  const opts = options('conversion-ui'),
    dir = path.dirname(opts.file)
  const bytes =
    '<opml><body><outline text="导入计划"><outline text="分支一"/></outline></body></opml>'
  fs.writeFileSync(path.join(dir, 'outline.opml'), bytes)
  const store = project(opts.file, opts.session)
  const { url } = await run('open', opts),
    p = await page(700, 740)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.goto(url)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  const item = (name) => p.getByRole('menuitem', { name, exact: true }).click()
  await p.getByTitle('文字', { exact: true }).click()
  await inlineText(p, '# 随手写\n- 想法')
  const heading = p.locator('.card-title strong').first()
  await expect(heading).toHaveText('随手写')
  await heading.click({ button: 'right' })
  await item('存为独立 .md 文件')
  await p.getByLabel('项目内路径').fill('idea.md')
  await click('创建并引用')
  await expect(p.locator('.filename')).toHaveText('idea.md')
  assert.equal(fs.readFileSync(path.join(dir, 'idea.md'), 'utf8'), '# 随手写\n- 想法')
  await p.getByTitle('添加文件', { exact: true }).click()
  await p.getByLabel('搜索文件').fill('outline.opml')
  await p.locator('.files button').first().click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await click('转换为导图')
  await expect(p.locator('dialog')).toContainText('分支一')
  await click('创建可编辑副本')
  const centre = p.locator('.central .branch-name')
  await expect(centre).toHaveText('导入计划')
  await expect.poll(() => store.read().doc.nodes.length).toBe(5)
  await waitForCamera(p)
  await centre.click({ button: 'right' })
  await item('导出导图')
  await p.getByLabel('导出格式').selectOption('mm')
  const download = p.waitForEvent('download')
  await click('导出')
  const f = await download
  assert.match(fs.readFileSync(await f.path(), 'utf8'), /分支一/)
  assert.equal(fs.readFileSync(path.join(dir, 'outline.opml'), 'utf8'), bytes)
})

test('preview a dropped Xmind, import from disk, edit as Markdown and return to the same tree', async (t) => {
  const opts = options('upload-ui')
  const store = project(opts.file, opts.session)
  const { url } = await run('open', opts),
    p = await page(766, 760)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.goto(url)
  await expect(p.getByTitle('文字', { exact: true })).toBeVisible()
  const { zipSync, strToU8 } = await import('fflate')
  const data = zipSync({
    'content.json': strToU8(
      JSON.stringify([
        {
          rootTopic: {
            title: '开源计划',
            children: {
              attached: [{ title: '试用', notes: { plain: { content: '这里有备注' } } }],
            },
          },
        },
      ]),
    ),
  })
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  await p.evaluate(
    (bytes) => {
      const dt = new DataTransfer()
      dt.items.add(new File([Uint8Array.from(bytes)], '开源.xmind'))
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true }))
    },
    [...data],
  )
  await expect(p.locator('dialog')).toContainText('试用')
  await click('取消')
  assert.equal(store.read().doc.nodes.length, 1)
  await p.getByLabel('选择导图文件').setInputFiles({
    name: '开源.xmind',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(data),
  })
  await click('创建可编辑副本')
  await expect(p.locator('.central .branch-name')).toHaveText('开源计划')
  const [_, root, topic] = store.read().doc.nodes
  assert.equal(topic.body, '这里有备注')
  assert.equal(root.source, '开源.xmind')
  await waitForCamera(p)
  await click('试用')
  await p.getByTitle('显示为文档').click()
  await expect(p.locator('.outline-summary')).toContainText('试用')
  await p.getByTitle('编辑 Markdown 源码').click()
  const editor = p.getByLabel('Markdown 原文')
  await expect(editor).toHaveValue(/开源计划/)
  await editor.fill(
    (await editor.inputValue()).replace('## 试用', '## 新版试用') + '\n### 安装方式\n',
  )
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog.reader')).toHaveCount(0)
  await expect(p.locator('.outline-summary')).toContainText('新版试用')
  await p.getByTitle('显示为导图').click()
  await expect(p.getByRole('button', { name: '安装方式', exact: true })).toBeVisible()
  const result = store.read()
  assert.equal(result.index.get(topic.id).title, '新版试用')
  assert.equal(result.index.get(topic.id).body, '这里有备注')
  assert.equal(result.doc.nodes.at(-1).parent, topic.id)
})
