import { expect, test } from '@playwright/test'
import { bytes, pageRows, pageText, toolReplyBytes } from '../src/tool-budget'

test('一万条索引和长中文正文按预算逐页读完', () => {
  const rows = Array.from({ length: 10000 }, (_, i) => ({
    ref: '卡片-' + i,
    path: '很长的中文文件夹/'.repeat(5) + i + '😀.md',
  }))
  const seen = new Set<string>()
  let cursor: string | undefined,
    peak = 0
  do {
    const result = pageRows(
      rows,
      { view: 'map', files: rows.length },
      'stable',
      cursor,
    )
    peak = Math.max(peak, bytes(result))
    for (const row of result.items) {
      expect(seen.has(row.ref)).toBe(false)
      seen.add(row.ref)
    }
    cursor = result.next ?? undefined
  } while (cursor)
  expect(seen.size).toBe(rows.length)
  expect(peak).toBeLessThanOrEqual(toolReplyBytes)
  const text = '引号"、换行\n、链接\\、表情🌿'.repeat(1000)
  let offset = 0,
    output = ''
  do {
    const result = pageText(text, { kind: 'note' }, offset)
    expect(bytes(result)).toBeLessThanOrEqual(toolReplyBytes)
    output += result.content
    offset = result.nextOffset ?? 0
  } while (offset)
  expect(output).toBe(text)
  console.log('10000 entries, max compact JSON bytes:', peak)
})

test('文件的六个工具、陈旧写入、恢复单个文件和逐层预览', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const result = await page.evaluate(async () => {
    const bridge = (window as any).thinkshaper,
      a = bridge.workspace('甲'),
      b = bridge.workspace('乙')
    const path = '整理/笔记.md'
    const created = await a.write({ path, content: '第一版' })
    const original = await a.read({ path })
    await b.read({ path })
    await b.edit({ path, old: '第一', new: '第二' })
    let rejected = false
    try {
      await a.write({ path, content: '过时的草稿' })
    } catch {
      rejected = true
    }
    await a.read({ path })
    await a.move({ from: path, to: '归档/会议.md' })
    const moved = await a.read({ path: '归档/会议.md' })
    await a.delete({ path: '归档/会议.md' })
    const history = await a.list({ path: created.ref, history: true })
    await a.write({
      path,
      from: created.ref + '@' + original.etag.split('@').at(-1),
    })
    const restored = await a.read({ path })
    return {
      rejected,
      moved: moved.ref === original.ref,
      content: restored.content,
      actions: history.items.map((r: any) => r.action),
    }
  })
  expect(result).toEqual({
    rejected: true,
    moved: true,
    content: '第一版',
    actions: ['删除', '移动', '修改', '新增'],
  })
  await page.locator('button[title="画布文件夹"]').click()
  await page.getByRole('button', { name: 'Agent 视图' }).click()
  await page.getByRole('button', { name: '体验设计.md' }).click()
  await page
    .locator('.agent-files')
    .getByRole('button', { name: /交互节奏/ })
    .click()
  await expect(page.locator('.agent-rows')).toContainText('创建与展开')
  await expect(page.locator('.agent-rows')).not.toContainText('空间布局')
})

test('两个窗口的编辑草稿并排选择，保留文件历史', async ({ page, context }) => {
  await page.goto('/')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  await page.evaluate(async () => {
    await (window as any).thinkshaper
      .workspace('甲')
      .write({ path: '共同编辑.md', content: '最初的文字' })
  })
  await page.locator('button[title="画布文件夹"]').click()
  await page.getByRole('button', { name: '共同编辑.md', exact: true }).click()
  await page.getByRole('button', { name: '编辑', exact: true }).click()
  await page.getByLabel('文件内容').fill('窗口一的草稿')
  const other = await context.newPage()
  await other.goto('/')
  await other.getByRole('tree', { name: '体验设计' }).waitFor()
  await other.evaluate(async () => {
    const t = (window as any).thinkshaper.workspace('另一窗口')
    await t.read({ path: '共同编辑.md' })
    await t.write({ path: '共同编辑.md', content: '窗口二的修改' })
  })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.locator('.file-conflict')).toContainText('窗口一的草稿')
  await expect(page.locator('.file-conflict')).toContainText('窗口二的修改')
  await page.getByRole('button', { name: '采用这份修改' }).click()
  await expect(page.locator('.file-conflict')).toHaveCount(0)
  await expect
    .poll(() =>
      other.evaluate(async () => {
        const t = (window as any).thinkshaper.workspace()
        return (await t.read({ path: '共同编辑.md' })).content
      }),
    )
    .toBe('窗口一的草稿')
  await page.reload()
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const history = await page.evaluate(async () => {
    const t = (window as any).thinkshaper.workspace()
    return (await t.list({ path: '共同编辑.md', history: true })).items
  })
  expect(history.some((r: any) => r.action === '冲突稿')).toBe(true)
})

test('恢复已删除的文件夹同时找回子目录和子文件', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tree', { name: '体验设计' }).waitFor()
  const result = await page.evaluate(async () => {
    const fs = (window as any).thinkshaper.workspace()
    await fs.write({ path: '资料/研究/摘要.md', content: '原始资料' })
    const folder = await fs.read({ path: '资料' })
    const tree = await fs.list()
    await fs.delete({ path: '资料', expect: folder.etag })
    const changes = await fs.list({ since: tree.version })
    await fs.write({ path: '资料', from: folder.ref + '@' + tree.version })
    const child = await fs.read({ path: '资料/研究/摘要.md' })
    return {
      content: child.content,
      deleted: changes.items.filter((e: any) => e.action === '删除').length,
    }
  })
  expect(result).toEqual({ content: '原始资料', deleted: 3 })
})
