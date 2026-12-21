import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { project } from '../../src/cli/project.mjs'
import { run, options, copyDemo } from '../project.mjs'
import { page, waitForCamera, expect } from './setup.mjs'

test('inline document edits title, Markdown blocks and original table cell without a form', async (t) => {
  const opts = options('direct-edit')
  copyDemo(opts.file)
  const file = path.join(path.dirname(opts.file), 'docs/agent-canvas.md')
  const raw =
    '\ufeff# 资料\r\n\r\n说明\r\n\r\n| 任务 | 状态 |\r\n| --- | --- |\r\n|  | 未完成 |\r\n\r\n- 存档\r\n  - 归纳\r\n'
  fs.writeFileSync(file, raw)
  const { url } = await run('open', opts)
  const p = await page(752, 739)
  const store = project(opts.file, opts.session)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  const capture = async (name) => {
    if (process.env.THINKSHAPER_TEST_SHOTS)
      await p.screenshot({
        path: path.join(process.env.THINKSHAPER_TEST_SHOTS, 'inline-' + name + '.png'),
      })
  }
  await p.goto(url)
  const title = p.getByLabel('标题', { exact: true })
  const body = p.getByLabel('正文', { exact: true })
  async function replaceCurrent(text) {
    await body.press('Home')
    await body.press('Shift+End')
    await p.keyboard.insertText(text)
  }
  const card = p.locator('[data-id="direction"]')
  const filename = p.locator('[data-id="proposal"] .filename')
  const reader = p.locator('.reader[open][data-phase=open]')
  await expect(filename).toBeVisible()
  await waitForCamera(p)
  const start = await card.locator('strong').boundingBox()
  await p.mouse.move(start.x + 16, start.y + 6)
  await p.mouse.down()
  await p.mouse.move(start.x + 48, start.y + 18, { steps: 5 })
  await p.mouse.up()
  await expect(title).toHaveCount(0)
  await expect
    .poll(async () => (await card.locator('strong').boundingBox()).x)
    .toBeGreaterThan(start.x + 15)
  const old = store.read().index.get('direction')
  await card.locator('strong').click()
  await expect(title).toBeFocused()
  await expect(p.locator('dialog')).toHaveCount(0)
  await title.fill('项目方向')
  await capture('title')
  await title.press('Enter')
  await expect(card.locator('strong')).toHaveText('项目方向')
  assert.equal(store.read().index.get('direction').body, old.body)
  await card.locator('strong').click()
  await title.fill('不保存')
  await title.press('Escape')
  await expect(card.locator('strong')).toHaveText('项目方向')
  await card.locator('.snippet').dblclick()
  await reader.locator('p').first().click()
  await expect(body).toBeFocused()
  await expect(p.locator('form')).toHaveCount(0)
  await body.dispatchEvent('compositionstart')
  await body.fill('zheng')
  await p.waitForTimeout(900)
  assert.equal(store.read().index.get('direction').body, old.body)
  await body.fill('这是修改后的正文。')
  await body.dispatchEvent('compositionend')
  await expect.poll(() => store.read().index.get('direction').body).toBe('这是修改后的正文。')
  await expect(body).toBeFocused()
  await body.fill('这是修改后的正文。还在继续写。')
  await reader.getByTitle('返回画布').click()
  await expect(p.locator('dialog')).toHaveCount(0)
  await expect(card.locator('.snippet')).toHaveText('这是修改后的正文。还在继续写。')
  await filename.click()
  await reader.locator('.reader-head strong').click()
  await title.fill('资料卡')
  await reader.locator('td').last().click()
  await expect(reader.locator('.reader-head strong')).toHaveText('资料卡')
  assert.equal(fs.readFileSync(file, 'utf8'), raw)
  await expect(body).toBeFocused()
  await expect(body.locator('td').last()).toHaveText('未完成')
  await replaceCurrent('已完成')
  await capture('cell')
  await reader.locator('td').first().click()
  await expect(body.locator('td').first()).toHaveText('')
  await replaceCurrent('初稿')
  await reader.locator('.reader-head strong').click()
  await expect(title).toBeFocused()
  await title.fill('资料整理')
  await title.press('Enter')
  await expect(reader.locator('.reader-head strong')).toHaveText('资料整理')
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog')).toHaveCount(0)
  const changed = raw.replace('未完成', '已完成').replace('|  |', '| 初稿 |')
  assert.equal(fs.readFileSync(file, 'utf8'), changed)
  await filename.click()
  await reader.locator('h1').click()
  await expect(body.locator('h1')).toHaveText('资料')
  await replaceCurrent('交付计划')
  await reader.locator('p').first().click()
  await expect(body).toBeFocused()
  await expect(body.locator('p').first()).toHaveText('说明')
  await replaceCurrent('用途')
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog')).toHaveCount(0)
  assert.equal(
    fs.readFileSync(file, 'utf8'),
    changed.replace('资料', '交付计划').replace('说明', '用途'),
  )
  await filename.click()
  await reader.getByText('存档', { exact: true }).click()
  await expect(body.locator('li p').first()).toHaveText('存档')
  await replaceCurrent('新名称')
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog')).toHaveCount(0)
  assert.equal(
    fs.readFileSync(file, 'utf8'),
    changed.replace('资料', '交付计划').replace('说明', '用途').replace('存档', '新名称'),
  )
  await filename.click()
  await reader.locator('p').first().click()
  await replaceCurrent('未保存的草稿')
  fs.writeFileSync(file, '# 别处的变更')
  await p.keyboard.press('Escape')
  await expect(reader.getByRole('alert')).toBeVisible()
  await expect(body.locator('p').first()).toHaveText('未保存的草稿')
  assert.equal(fs.readFileSync(file, 'utf8'), '# 别处的变更')
  await reader.getByText('放弃草稿，查看最新内容').click()
  await expect(reader.locator('h1')).toHaveText('别处的变更')
  await p.keyboard.press('Escape')
  await expect(p.locator('dialog')).toHaveCount(0)
})

test('formatted editing keeps the rendered text, caret, marks, links and fences in place', async (t) => {
  const opts = options('rich-edit')
  copyDemo(opts.file)
  const file = path.join(path.dirname(opts.file), 'docs/agent-canvas.md')
  const raw = [
    '# 富文本编辑',
    '',
    '在 **核心能力** 上改字，保留 _斜体_、~~旧版~~、[链接](https://example.org/a?q=2 "原始标题") 和 \x60代码\x60。',
    '',
    '保留 &amp; 符号和 \\*星号\\*，',
    '下一行继续。',
    '',
    '普通文字',
    '',
    '- [ ] __校对__ 文稿',
    '',
    '| 任务 | 状态 |',
    '| --- | --- |',
    '| 初稿 | **讨论中** |',
    '',
    '~~~js',
    'const count = 42',
    '~~~',
    '',
  ].join('\r\n')
  fs.writeFileSync(file, raw)
  const { url } = await run('open', opts)
  const p = await page(752, 739)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.goto(url)
  const filename = p.locator('[data-id=proposal] .filename')
  const reader = p.locator('.reader[open][data-phase=open]')
  const body = p.getByRole('textbox', { name: '正文', exact: true })
  await filename.click()
  const first = reader.locator('p').first()
  const box = await first.boundingBox()
  const bold = first.locator('strong')
  const rect = await bold.boundingBox()
  const weight = await bold.evaluate((el) => getComputedStyle(el).fontWeight)
  await bold.click()
  await expect(body).toBeFocused()
  await expect(body).toHaveAttribute('contenteditable', 'true')
  await expect(first).toHaveText('在 核心能力 上改字，保留 斜体、旧版、链接 和 代码。')
  await expect(first.locator('strong')).toHaveCSS('font-weight', weight)
  assert.deepEqual(await first.locator('strong').boundingBox(), rect)
  assert.deepEqual(await first.boundingBox(), box)
  await expect(first.locator('em')).toHaveText('斜体')
  await expect(body.locator('del')).toHaveText('旧版')
  await expect(first.locator('code')).toHaveText('代码')
  await expect(body.locator('a')).toHaveAttribute('href', 'https://example.org/a?q=2')
  await p.keyboard.insertText('新')
  await expect(first.locator('strong')).toHaveText('核心新能力')
  if (process.env.THINKSHAPER_TEST_SHOTS)
    await p.screenshot({ path: path.join(process.env.THINKSHAPER_TEST_SHOTS, 'formatted.png') })
  await reader.getByText(/下一行继续/).click()
  await expect(body.locator('p').nth(1)).toHaveText('保留 & 符号和 *星号*， 下一行继续。')
  await body.press('End')
  await p.keyboard.insertText('补充。')
  await reader.getByText('普通文字', { exact: true }).click()
  const plain = body.locator('p').nth(2)
  await expect(plain).toHaveText('普通文字')
  await body.press('Home')
  await body.press('Shift+End')
  await body.press('ControlOrMeta+b')
  await expect(plain.locator('strong')).toHaveText('普通文字')
  await body.press('ControlOrMeta+z')
  await expect(plain.locator('strong')).toHaveCount(0)
  await body.press('ControlOrMeta+i')
  await expect(plain.locator('em')).toHaveText('普通文字')
  await reader.getByText('校对', { exact: true }).click()
  await expect(body.locator('li strong')).toHaveText('校对')
  await p.keyboard.insertText('正')
  await reader.locator('td strong').click()
  await expect(body.locator('td strong')).toHaveText('讨论中')
  await body.press('End')
  await p.keyboard.insertText('期')
  await reader.locator('pre code').click()
  await expect(body.locator('pre code')).toHaveText('const count = 42')
  await body.press('End')
  await p.keyboard.insertText('0')
  await body.press('Escape')
  await expect(p.locator('dialog')).toHaveCount(0)
  const expected = raw
    .replace('核心能力', '核心新能力')
    .replace('下一行继续。', '下一行继续。补充。')
    .replace('普通文字', '*普通文字*')
    .replace('校对', '校正对')
    .replace('讨论中', '讨论中期')
    .replace('42', '420')
  assert.equal(fs.readFileSync(file, 'utf8'), expected)
  await filename.click()
  await expect(reader.locator('td strong')).toHaveText('讨论中期')
  await expect(reader.locator('pre code')).toHaveText('const count = 420')
  await expect(reader.locator('li strong').first()).toHaveText('校正对')
  await expect(reader.locator('p em').last()).toHaveText('普通文字')
})
