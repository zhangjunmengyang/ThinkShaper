import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { project } from '../../src/cli/project.mjs'
import { run, options, add, patch, copyDemo } from '../project.mjs'
import { page, expect } from './setup.mjs'

test('continuous editing supports mouse and keyboard selection, joins, undo after save and select all', async (t) => {
  const opts = options('continuous-edit')
  copyDemo(opts.file)
  const file = path.join(path.dirname(opts.file), 'docs/agent-canvas.md')
  const gap = '\r\n\r\n[docs]: https://example.org "标题"\r\n\r\n<!-- 编辑备注 -->\r\n\r\n'
  const start = '\ufeff# 资料\r\n\r\n'
  const end = '- [ ] **原样** [保留链接][docs]\r\n'
  const raw = start + '甲乙丙丁' + gap + '春夏秋冬\r\n\r\n东西南北\r\n\r\n' + end
  const joined = (text) => start + text + gap + end
  fs.writeFileSync(file, raw)
  const { url } = await run('open', opts)
  const p = await page(752, 739)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await p.goto(url)
  await p.locator('[data-id=proposal] .filename').click()
  const reader = p.locator('dialog.reader[data-phase=open]')
  const body = reader.getByRole('textbox', { name: '正文', exact: true })
  await expect(body).toHaveCount(1)
  const paras = body.locator(':scope > p')
  const which = () =>
    p.evaluate(() => getSelection().focusNode?.parentElement?.closest('p')?.textContent)
  const key = (k) => p.keyboard.press(k)
  await paras.first().click()
  await key('ArrowDown')
  await expect.poll(which).toBe('春夏秋冬')
  await key('ArrowUp')
  await expect.poll(which).toBe('甲乙丙丁')
  await key('Home')
  await key('ArrowRight')
  await key('Shift+ArrowDown')
  await key('Shift+ArrowDown')
  await expect
    .poll(() => p.evaluate(() => getSelection().toString().replace(/\s/g, '')))
    .toBe('乙丙丁春夏秋冬东')
  await key('Backspace')
  await expect(paras).toHaveCount(1)
  await expect(paras.first()).toHaveText('甲西南北')
  await expect.poll(() => fs.readFileSync(file, 'utf8')).toBe(joined('甲西南北'))
  await key('ControlOrMeta+z')
  await expect(paras).toHaveCount(3)
  await expect.poll(() => fs.readFileSync(file, 'utf8')).toBe(raw)
  // Undo restores the original selection. Collapse it before starting a new drag.
  await key('ArrowRight')
  const point = (el) =>
    el.evaluate((n) => {
      const range = document.createRange()
      range.setStart(n.firstChild, 2)
      range.collapse(true)
      const b = range.getBoundingClientRect()
      return [b.x, b.y + b.height / 2]
    })
  const a = await point(paras.first()),
    b = await point(paras.last())
  await p.mouse.move(...a)
  await p.mouse.down()
  await p.mouse.move(...b, { steps: 10 })
  await p.mouse.up()
  await expect
    .poll(() => p.evaluate(() => getSelection().toString().replace(/\s/g, '')))
    .toBe('丙丁春夏秋冬东西')
  const session = project(opts.file, opts.session)
  const context = () => session.context().passage
  await expect.poll(() => context()?.quote.replace(/\s/g, '')).toBe('丙丁春夏秋冬东西')
  if (process.env.THINKSHAPER_TEST_SHOTS)
    await p.screenshot({ path: path.join(process.env.THINKSHAPER_TEST_SHOTS, 'continuous.png') })
  await p.keyboard.insertText('交接')
  await expect.poll(context).toBeUndefined()
  await expect(paras.first()).toHaveText('甲乙交接南北')
  await key('Enter')
  await expect(paras).toHaveText(['甲乙交接', '南北'])
  await key('Backspace')
  await expect(paras).toHaveText(['甲乙交接南北'])
  await key('ControlOrMeta+a')
  await expect
    .poll(() => p.evaluate(() => getSelection().toString().replace(/\s/g, '')))
    .toBe('资料甲乙交接南北原样保留链接')
  await expect.poll(() => context()?.quote).toContain('甲乙交接南北')
  await key('ArrowRight')
  await key('Escape')
  await expect(p.locator('dialog')).toHaveCount(0)
  await expect.poll(context).toBeUndefined()
  assert.equal(fs.readFileSync(file, 'utf8'), joined('甲乙交接南北'))
  await p.locator('[data-id=proposal] .filename').click()
  await expect(body.locator('a')).toHaveAttribute('href', 'https://example.org')
  await expect(body.locator('a')).toHaveText('保留链接')
  // A new keyboard selection must also survive an immediate return to the canvas.
  await paras.first().click()
  await key('End')
  await key('Shift+Home')
  await key('Escape')
  await expect(p.locator('dialog')).toHaveCount(0)
  await expect.poll(context).toEqual({ id: 'proposal', line: 3, quote: '甲乙交接南北' })
})

test('continuous editing replaces the entire embedded body and keeps the card title', async (t) => {
  const opts = options('continuous-note')
  const { url, etag } = await run('open', opts)
  const store = project(opts.file, opts.session)
  const p = await page(700, 720)
  t.after(async () => {
    await p.close()
    await run('stop', opts)
  })
  await patch(
    opts,
    etag,
    add({ id: 'memo', kind: 'note', title: '随记', body: '第一段\n\n第二段\n\n第三段' }),
  )
  await p.goto(url)
  const snippet = p.locator('[data-id=memo] .snippet')
  await snippet.dblclick()
  const body = p
    .locator('dialog.reader[data-phase=open]')
    .getByRole('textbox', { name: '正文', exact: true })
  const paras = body.locator('p')
  const key = (k) => p.keyboard.press(k)
  await paras.first().click()
  await key('End')
  await key('Delete')
  await expect(paras).toHaveText(['第一段第二段', '第三段'])
  await key('ControlOrMeta+z')
  await expect(paras).toHaveCount(3)
  await key('ControlOrMeta+a')
  await key('Backspace')
  await expect(body).toHaveAttribute('data-empty', 'true')
  await p.keyboard.insertText('新的第一段')
  await key('Enter')
  await p.keyboard.insertText('新的第二段')
  await expect.poll(() => store.read().index.get('memo').body).toBe('新的第一段\n\n新的第二段')
  await key('Escape')
  await expect(p.locator('dialog')).toHaveCount(0)
  assert.equal(store.read().index.get('memo').title, '随记')
  await snippet.dblclick()
  await expect(paras).toHaveText(['新的第一段', '新的第二段'])
})
